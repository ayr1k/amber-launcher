// SPDX-License-Identifier: MPL-2.0
// Run after package:editions. The EXE fixture only records --edition and exits.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {access,cp,mkdir,mkdtemp,readFile,realpath,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {_electron} from 'playwright-core';
import qrcode from 'qrcode-generator';

const origin='https://amber.ayuki-ayr1k.com';
const downloadPage=origin+'/#/amberlink';
const indexPath='/mirror/v1/index.json',base='/mirror/v1/amberlink/1.8.0/';
const name='AmberLink-1.8.0-Setup-x64.exe';
const version=JSON.parse(await readFile('package.json','utf8')).version;
assert.equal(process.platform,'win32');
assert.equal(version,'1.8.0');

const temp=await mkdtemp(join(await realpath(tmpdir()),'amberlink-mirror-qa-'));
const fixture=join(temp,'link-fixture.exe');
const compile=[
 '$ErrorActionPreference = "Stop"',
 "$code = @'",
 'using System;',
 'using System.IO;',
 'public static class AmberLinkFixture {',
 ' public static int Main(string[] args) {',
 '  if (args.Length != 2 || args[0] != "--edition" || (args[1] != "amber" && args[1] != "ambere")) return 2;',
 '  File.WriteAllLines(Environment.GetEnvironmentVariable("AMBERLINK_TEST_RECEIPT"), args);',
 '  return 0;',
 ' }',
 '}',
 "'@",
 'Add-Type -TypeDefinition $code -OutputAssembly $env:AMBERLINK_TEST_EXE -OutputType ConsoleApplication',
].join('\n');
try{
 const powershell=join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
 execFileSync(powershell,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(compile,'utf16le').toString('base64')],{
  env:{...process.env,AMBERLINK_TEST_EXE:fixture},windowsHide:true,stdio:'pipe',
 });
 const file=await readFile(fixture);
 const asset=(path,body)=>({path,size:body.length,sha256:createHash('sha256').update(body).digest('hex')});
 const exe=asset(base+name,file);
 const apkName='AmberLink-1.8.0-Android.apk',apk=asset(base+apkName,Buffer.from('Android preview metadata fixture'));
 const metadata=JSON.stringify({schema:1,version,channel:'stable',protocol:1,launcherMajor:1,launcherMinMinor:8,
  files:{windows:{name,size:exe.size,sha256:exe.sha256}}});
 const compatibility=asset(base+'compatibility.json',Buffer.from(metadata));
 const index={schema:1,products:{AmberLink:{repo:'ayr1k/amberLink',versions:{
  [version]:{files:{[name]:exe,[apkName]:apk},compatibility},
 }}}};
 const qr=qrcode(0,'M');qr.addData(downloadPage);qr.make();
 const qrData=qr.createDataURL(5,20);

 for(const [product,edition] of [['AMBER','amber'],['AmberE','ambere']]){
  const profile=join(temp,product),local=join(profile,'local'),game=join(profile,'game'),receipt=join(profile,'installed.txt');
  await mkdir(local,{recursive:true});await mkdir(game);
  await writeFile(join(profile,'storage.json'),JSON.stringify({schema:1,path:game,onboarded:true}));
  // Instrument only a disposable copy of the unpacked application for the fixture digest.
  const bundle=join(profile,'application');
  await cp(resolve('releases',version,product,'win-unpacked'),bundle,{recursive:true});
  const modulePath=join(bundle,'resources','app','desktop','link-installer180.mjs');
  const source=await readFile(modulePath,'utf8');
  const pin=/^const installerSha256='[a-f0-9]{64}';$/m;
  assert.match(source,pin);
  await writeFile(modulePath,source.replace(pin,"const installerSha256='"+exe.sha256+"';"));
  const env={...process.env,AMBER_SMOKE_ROOT:profile,LOCALAPPDATA:local,AMBERLINK_TEST_RECEIPT:receipt};
  delete env.ELECTRON_RUN_AS_NODE;
  const app=await _electron.launch({
   executablePath:join(bundle,product+'.exe'),args:['--qa-ui'],env,chromiumSandbox:true,
  });
  try{
   let page;
   for(let i=0;i<180&&!page;i++){
    page=app.windows().find(w=>w.url().startsWith('amber://app/'));
    if(!page)await new Promise(resolve=>setTimeout(resolve,100));
   }
   assert.ok(page,'could not locate the packaged settings window');
   await page.waitForFunction(()=>!!window.amberDesktop?.amberLink);
   await app.evaluate((_electron,{origin,indexPath,metadata,compatibilityPath,installerPath,body,index})=>{
    const requests=[];
    globalThis.amberLinkMirrorQa={requests,ready:false};
    globalThis.fetch=async(input,options)=>{
     const url=new URL(String(input));
     if(url.origin!==origin)throw Error('Offline AmberLink fixture');
     if(options?.credentials!=='omit'||options?.redirect!=='error'||options?.cache!=='no-store'||
        new Headers(options?.headers).has('authorization'))throw Error('Unexpected mirror request options');
     requests.push(url.pathname);
     if(url.pathname===indexPath)return Response.json(globalThis.amberLinkMirrorQa.ready?index:{schema:1,products:{}});
     if(url.pathname===compatibilityPath)return new Response(metadata);
     if(url.pathname===installerPath)return new Response(Buffer.from(body,'base64'));
     throw Error('Unexpected mirror path');
    };
   },{origin,indexPath,metadata,compatibilityPath:compatibility.path,installerPath:exe.path,body:file.toString('base64'),index});

   await page.evaluate(async()=>{const api=window.amberDesktop;await api.saveSettings({...await api.settings(),language:'en-US'});});
   await page.reload();
   await page.getByRole('button',{name:'Settings',exact:true}).first().click();
   await page.locator('.settings-nav').getByRole('button',{name:'AmberLink',exact:true}).click();
   assert.equal((await page.evaluate(()=>window.amberDesktop.amberLink('state'))).candidate,false);
   assert.equal(await page.getByAltText('Android download QR code').getAttribute('src'),qrData);
   await page.evaluate(()=>{
    Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async value=>{
     window.amberLinkCopiedForQa=value;
    }});
   });
   await page.getByRole('button',{name:'Copy download address',exact:true}).click();
   await page.getByRole('button',{name:'Copied',exact:true}).waitFor();
   assert.equal(await page.evaluate(()=>window.amberLinkCopiedForQa),downloadPage);

   const install=page.getByRole('button',{name:'Install desktop companion',exact:true});
   await install.click();
   await page.getByRole('alert').filter({hasText:'The official AmberLink mirror is temporarily unavailable.'}).waitFor();
   await assert.rejects(access(receipt),{code:'ENOENT'});
   assert.deepEqual(await app.evaluate(()=>globalThis.amberLinkMirrorQa.requests),[indexPath]);
   await app.evaluate(()=>{globalThis.amberLinkMirrorQa.ready=true;});
   await install.click();
   await page.waitForFunction(()=>document.querySelector('.link-settings button.button')?.disabled===false);
   assert.deepEqual((await readFile(receipt,'utf8')).trim().split(/\r?\n/),['--edition',edition]);
   assert.deepEqual(await app.evaluate(()=>globalThis.amberLinkMirrorQa.requests),[indexPath,indexPath,compatibility.path,exe.path]);
   assert.equal(await page.getByRole('alert').count(),0);
   console.log(product+' AMBERLINK_OFFICIAL_MIRROR_SETTINGS_OK');
  }finally{
   await app.evaluate(({app})=>{setImmediate(()=>app.exit(0));return true;}).catch(()=>{});
   await app.close().catch(()=>{});
  }
 }
}finally{
 await rm(temp,{recursive:true,force:true});
}

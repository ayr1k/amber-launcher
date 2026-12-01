// UI coverage for both packaged editions. Isolated dependency markers simulate installer presence.
import {_electron} from 'playwright-core';
import {join,resolve} from 'node:path';
import {mkdtemp,mkdir,writeFile,unlink,readFile} from 'node:fs/promises';
import {randomUUID,randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const out=resolve('review174/link1712');await mkdir(out,{recursive:true});
const version=JSON.parse(await readFile('package.json')).version;
for(const name of ['AMBER','AmberE']){
 const profile=await mkdtemp(join(out,name+'-')),root=join(profile,'local'),dir=join(root,'AmberLink',name.toLowerCase());
 await mkdir(dir,{recursive:true});const library=join(profile,'game');await mkdir(library);
 const instanceId=randomUUID(),instanceDir=join(library,'instances',instanceId);
 await mkdir(instanceDir,{recursive:true});
 await writeFile(join(instanceDir,'instance.json'),JSON.stringify({schema:1,id:instanceId,name:'SDK 2 RC',game:'1.21.1',loader:'fabric',loaderVersion:'0.16.14',status:'installed',icon:'grass',createdAt:new Date().toISOString()}));
 await writeFile(join(instanceDir,'version.json'),JSON.stringify({id:'1.21.1',libraries:[]}));
 await writeFile(join(profile,'storage.json'),JSON.stringify({schema:1,path:library,onboarded:true}));
 const env={...process.env,AMBER_SMOKE_ROOT:profile,LOCALAPPDATA:root};delete env.ELECTRON_RUN_AS_NODE;
 const app=await _electron.launch({executablePath:resolve('releases',version,name,'win-unpacked',name+'.exe'),args:['--qa-ui'],env,chromiumSandbox:true});
 try{
  let main;for(let n=0;n<200&&!main;n++){main=app.windows().find(w=>w.url().startsWith('amber://app/'));if(!main)await new Promise(r=>setTimeout(r,80));}assert.ok(main);
  await main.waitForFunction(()=>!!window.amberDesktop?.amberLink);
  assert.equal((await main.evaluate(()=>window.amberDesktop.amberLink('state'))).installed,false);
  for(const f of ['Uninstall.exe','AmberLink.exe'])await writeFile(join(dir,f),'marker fixture');
  await writeFile(join(dir,'install.id'),randomUUID());
  await writeFile(join(dir,'phone.key'),randomBytes(32));
  const cert=join(profile,'qa-cert.pem'),key=join(profile,'qa-key.pem');
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-keyout',key,'-out',cert,'-days','1','-subj','/CN=disposable-link-test'],{stdio:'ignore'});
  await writeFile(join(dir,'identity.pem'),Buffer.concat(await Promise.all([cert,key].map(f=>readFile(f)))));
  for(const [language,width,height] of [['zh-CN',860,760],['zh-CN',1200,800],['en-US',860,760],['en-US',1200,800]]){
   const zh=language==='zh-CN';await app.evaluate(({BrowserWindow},[w,h])=>{const window=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().startsWith('amber://app/'));window.unmaximize();window.setContentSize(w,h);},[width,height]);
   await main.evaluate(async language=>{const api=window.amberDesktop;await api.saveSettings({...await api.settings(),language,theme:'dark'});},language);await main.reload();
   await main.getByRole('button',{name:zh?'设置':'Settings',exact:true}).first().click();const menu=main.locator('.settings-nav');await menu.getByRole('button',{name:'AmberLink',exact:true}).click();
   const label=zh?'查看实例':'View instances',box=main.getByRole('checkbox',{name:label,exact:true});
   const all=main.getByRole('button',{name:zh?'开启全部权限':'Enable all permissions',exact:true});
   await box.waitFor();await main.locator('.workspace-scroll:visible').first().evaluate(n=>{n.scrollTop=0;});await main.screenshot({path:join(out,name+'-'+language+'-'+width+'x'+height+'-settings.png')});await main.getByRole('button',{name:zh?'配对手机':'Pair phone',exact:true}).click();await main.getByAltText(zh?'手机配对二维码':'Phone pairing QR code').waitFor();await main.screenshot({path:join(out,name+'-'+language+'-'+width+'x'+height+'-pairing.png')});await main.getByRole('button',{name:zh?'取消配对码':'Cancel code',exact:true}).click();await all.click();
   await main.waitForFunction(async()=>{
    const {grants,capabilities}=await window.amberDesktop.amberLink('state');
    return capabilities.length>0&&capabilities.every(k=>grants.includes(k));
   });
   await main.waitForFunction(()=>document.querySelector('.link-permissions-head button')?.disabled&&document.querySelectorAll('.link-settings input[type=checkbox]:not(:checked)').length===0);
   assert.equal(await main.locator('.link-settings input[type=checkbox]:not(:checked)').count(),0);
   const pairActions=await main.locator('.link-pair-actions button').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
   assert.equal(pairActions.length,2);
   assert.ok(pairActions[1].left-pairActions[0].right>=10||pairActions[1].top-pairActions[0].bottom>=10);
   const geometry=await box.evaluate(n=>{const a=n.getBoundingClientRect(),b=n.closest('label').querySelector('.check-title').getBoundingClientRect();return {delta:a.top+a.height/2-b.top-b.height/2,gap:b.left-a.right};});assert.ok(Math.abs(geometry.delta)<1&&geometry.gap>=6,JSON.stringify(geometry));
   await main.getByText(label,{exact:true}).click();
   await main.waitForFunction(async()=>!(await window.amberDesktop.amberLink('state')).grants.includes('instances.read'));
   await main.waitForFunction(()=>!document.querySelector('.link-permissions-head button')?.disabled);
   await main.screenshot({path:join(out,name+'-'+language+'-'+width+'x'+height+'-revoked.png'),animations:'disabled'});
  }
  await unlink(join(dir,'install.id'));await main.getByRole('button',{name:'Choose downloaded candidate EXE'}).waitFor({timeout:12000});
  assert.equal(await main.getByRole('button',{name:'Install desktop companion',exact:true}).count(),0);
  assert.match(await main.evaluate(async()=>{try{await window.amberDesktop.amberLink('install');return 'unexpected success';}catch(e){return e.message;}}),/Official download pending/);
  await main.getByText('The official download is not open yet.',{exact:false}).waitFor();
  await main.screenshot({path:join(out,name+'-uninstalled-en-US.png')});
  const bad=join(profile,'bad.exe');await writeFile(bad,'Invalid candidate');
  await app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});},bad);
  await main.getByRole('button',{name:'Choose downloaded candidate EXE'}).click();
  await main.getByRole('alert').filter({hasText:'Candidate installer mismatch'}).waitFor();
  assert.doesNotMatch(await main.getByRole('alert').innerText(),/remote method|IPC|amber:|\[AMBER/i);
  await main.screenshot({path:join(out,name+'-en-US-1200x800-invalid-exe.png')});
  const kit=resolve('releases',version,name,'win-unpacked/resources/app/desktop/plugin-kit'),pkg=join(profile,'stats.amberplugin');execFileSync(process.execPath,[join(kit,'package.mjs'),'pack',join(kit,'examples/playtime'),pkg]);
  await app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});dialog.showMessageBox=async()=>({response:1});},pkg);
  const api=(...args)=>main.evaluate(args=>window.amberDesktop.plugins(...args),args);
  await api('mode',null,true);await api('import');await api('enable','play-statistics',['playtime.read']);await api('open','play-statistics',{extension:'open'});
  let guest;for(let i=0;i<80&&!guest;i++){guest=app.windows().find(w=>w.url().startsWith('amber-plugin:'));if(!guest)await new Promise(r=>setTimeout(r,100));}
  await guest.getByRole('figure').waitFor();await guest.getByRole('searchbox').fill('not-a-date');assert.equal(await guest.locator('table tr').count(),1);
  await api('settings','play-statistics',{group:'account',pagesize:5});await guest.getByRole('figure').waitFor();await api('restrict','play-statistics',[]);await guest.getByText('Playtime access is turned off.').waitFor();assert.equal(await guest.locator('svg').count(),0);
  const catalog=join(profile,'community.amberplugin');
  execFileSync(process.execPath,[join(kit,'package.mjs'),'pack',join(kit,'examples/community-catalog'),catalog]);
  await app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});},catalog);
  await api('import');await api('enable','community-catalog',['content.provide']);
  await main.waitForFunction(async()=>!!(await window.amberDesktop.plugins('extensions')).sources.length);
  await main.bringToFront();await main.getByRole('button',{name:/^(Downloads|Content download)$/i}).first().click();
  const entry=main.getByRole('button',{name:'Sodium',exact:true}).first();await entry.waitFor();
  await main.screenshot({path:join(out,name+'-catalog-1200x800.png')});
  await entry.click();
  const confirm=main.getByRole('button',{name:/install.*(?:selected|dependenc)/i}).first();
  await confirm.waitFor({timeout:90000});await confirm.click();
  await main.waitForFunction(async id=>(await window.amberDesktop.contentList(id)).some(row=>row.projectId==='AANobbMI'&&row.enabled),instanceId,{timeout:120000});
  await main.getByRole('button',{name:'Tasks',exact:true}).first().click();await main.screenshot({path:join(out,name+'-catalog-task-1200x800.png')});
  await api('restrict','community-catalog',[]);assert.equal((await api('extensions')).sources.length,0);
  console.log(name,'LINK_UI_SDK11_AND_SDK20_CATALOG_INSTALL_OK');
 }finally{await app.evaluate(({app})=>{setImmediate(()=>app.exit(0));return true;}).catch(()=>{});await app.close().catch(()=>{});}
}

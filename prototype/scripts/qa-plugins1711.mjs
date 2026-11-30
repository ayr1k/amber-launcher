// SPDX-License-Identifier: MPL-2.0
// Exercises shipped runtime and ordinary IPC. Only native picker/confirmation
// responses are automated. All state lives in a new disposable QA profile.
import {_electron} from 'playwright-core';
import {checkPluginMenu} from './qa-plugin-menu1711.mjs';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,cp,access,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url)),dev=process.argv.includes('--dev');
const output=resolve(root,'review174/plugins');await mkdir(output,{recursive:true});
const version=JSON.parse(await readFile(join(root,'package.json'))).version;
const delay=ms=>new Promise(ok=>setTimeout(ok,ms));
async function until(fn){let result;for(let i=0;i<70;i++){result=await fn();if(result)return result;await delay(100);}throw Error('Timed out waiting for plugin acceptance condition');}
async function run(name){
 const profile=await mkdtemp(join(output,name+'-'));
 const executablePath=dev?join(root,'node_modules/electron/dist/electron.exe'):join(root,'releases',version,name,'win-unpacked',name+'.exe');
 const kit=dev?join(root,'desktop/plugin-kit'):join(dirname(executablePath),'resources/app/desktop/plugin-kit');
 if(!dev){
  const source=join(root,'desktop/plugin-kit');
  for(const file of await readdir(source,{recursive:true,withFileTypes:true})){
   if(!file.isFile())continue;
   const suffix=join(file.parentPath,file.name).slice(source.length+1);
   assert.deepEqual(await readFile(join(kit,suffix)),await readFile(join(source,suffix)),suffix);
  }
 }
 await mkdir(join(profile,'library'));await writeFile(join(profile,'storage.json'),JSON.stringify({schema:1,path:join(profile,'library'),onboarded:true}));
 const instanceId='725008e3-1d6f-42ab-85df-f54401aad379';
 const instanceDir=join(profile,'library/instances',instanceId);await mkdir(instanceDir,{recursive:true});
 const fixture=JSON.stringify({schema:1,id:instanceId,name:'Acceptance world',game:'1.21.1',status:'installed',icon:'grass',createdAt:new Date().toISOString()});
 await writeFile(join(instanceDir,'instance.json'),fixture);
 const report={name,samples:{},checks:[],dialogDriver:'deterministic responses to native dialog APIs',realGame:false,twoMachineMultiplayer:false};
 let application,main;
 async function start(label,flags=[]){
  const started=performance.now(),env={...process.env,AMBER_SMOKE_ROOT:profile};delete env.ELECTRON_RUN_AS_NODE;
  application=await _electron.launch({executablePath,args:[...(dev?[resolve(root)]:[]),'--qa-ui',...flags],env,chromiumSandbox:true,timeout:30000});
  main=await until(async()=>application.windows().find(w=>w.url().startsWith('amber://app/')));await main.waitForFunction(()=>!!window.amberDesktop?.plugins);
  await main.evaluate(()=>window.amberDesktop.info());const readyMs=Math.round(performance.now()-started);
  await delay(1200);report.samples[label]={readyMs,workingSetKiB:await application.evaluate(({app})=>app.getAppMetrics().reduce((sum,p)=>sum+p.memory.workingSetSize,0))};
 }
 async function close(){if(application){const current=application;application=null;await current.evaluate(({app})=>setImmediate(()=>app.exit(0))&&true).catch(()=>{});await current.close().catch(()=>{});}}
 const api=(...args)=>main.evaluate(args=>window.amberDesktop.plugins(...args),args);
 async function dialogs({path,allow=true,cancel=false}={}){
  await application.evaluate(({dialog},input)=>{
   dialog.showOpenDialog=async()=>({canceled:input.cancel,filePaths:input.path?[input.path]:[]});
   dialog.showSaveDialog=async()=>({canceled:input.cancel,filePath:input.path});
   dialog.showMessageBox=async()=>({response:input.allow?1:0,checkboxChecked:false});
  },{path,allow,cancel});
 }
 const pack=(folder,file)=>{execFileSync(process.execPath,[join(kit,'package.mjs'),'pack',folder,file]);execFileSync(process.execPath,[join(kit,'package.mjs'),'check',file]);};
 async function install(folder,id,grants){
  const file=join(profile,id+'.amberplugin');pack(folder,file);await dialogs({path:file});
  const row=(await api('import')).items.find(r=>r.id===id);assert.equal(row.running,false);
  await api('enable',id,grants);return file;
 }
 const guest=async(title)=>until(async()=>{
  for(const w of application.windows())if(w.url().startsWith('amber-plugin:')&&await w.getByRole('heading',{name:title}).count())return w;
 });
 try{
  await start('defaultOff');
  assert.equal((await api('state')).active,false);
  assert.equal(await main.locator('.primary-nav:visible').getByRole('button',{name:/^(插件|Plugins)$/}).count(),0);
  await assert.rejects(access(join(profile,'community-plugins')));
  await application.evaluate(({clipboard})=>{clipboard.writeText=s=>{globalThis.qaPrompt=s;};});
  assert.match(await api('docs'),/Community SDK 1/);
  await api('prompt');
  const prompt=await application.evaluate(()=>globalThis.qaPrompt);
  assert.ok(prompt.includes('node package.mjs pack')&&prompt.includes('launch(instanceId:string)')&&prompt.includes('交付完整源码'));
  await main.getByRole('button',{name:/^(设置|Settings)$/i}).first().click();
  await main.getByRole('button',{name:/^(开发者模式|Developer mode)$/i}).click();
  await main.getByRole('button',{name:/打开插件说明|Open plugin documentation/i}).click();
  await main.getByRole('heading',{name:/插件作者说明|Plugin author guide/i}).waitFor();
  await main.getByRole('button',{name:/关闭说明|Close guide/i}).click();
  await main.getByRole('checkbox',{name:/允许社区插件|Allow community plugins/i}).click();
  await main.getByRole('button',{name:/导入本地插件|Import local package/i}).waitFor();
  await main.locator('.primary-nav:visible').getByRole('button',{name:/^(插件|Plugins)$/}).click();
  await main.getByText(/还没有安装插件|No plugins installed/).waitFor();
  report.checks.push('developer settings navigation, offline guide, global toggle');
  report.checks.push('default off, no plugin directory');
  await install(join(kit,'examples/health'),'instance-health',['instances.read','tasks.read']);
  await api('open','instance-health',{extension:'dashboard'});const health=await guest(/^(实例健康面板|Instance health)$/);
  await health.getByText('Acceptance world').waitFor();await api('open','instance-health',{extension:'inspect',instanceId});assert.equal(await health.locator('table').count(),1);await health.getByRole('button',{name:/^(刷新|Refresh)$/}).click();
  assert.deepEqual(await health.evaluate(()=>[typeof window.amberDesktop,typeof require,typeof process]),['undefined','undefined','undefined']);
  assert.deepEqual(await application.evaluate(({BrowserWindow})=>{
   const w=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().startsWith('amber-plugin:')),p=w.webContents.getLastWebPreferences();
   return [p.sandbox,p.contextIsolation,p.nodeIntegration,w.webContents.session===BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().startsWith('amber://app/')).webContents.session];
  }),[true,true,false,false]);report.checks.push('health command, custom table and input, isolated Chromium session');
  await install(join(kit,'examples/sessions'),'instance-sessions',['storage','files.write','game.events']);
  await checkPluginMenu({application,main,name,output});
  report.checks.push('Chinese narrow window and English: local and online plugin navigation, themed controls, aligned clickable grants');
  await api('open','instance-sessions',{extension:'options'});const journal=await guest('Journal settings');
  await journal.getByRole('button',{name:/Pause recording/}).click();await journal.getByRole('button',{name:/Resume recording/}).waitFor();
  await journal.getByRole('button',{name:/Resume recording/}).click();await journal.getByRole('button',{name:/Pause recording/}).waitFor();
  await api('open','instance-sessions',{extension:'journal'});
  // Endpoint delivery only. No claim of a physical game launch.
  for(const type of ['game.start','game.stop'])await application.evaluate(({BrowserWindow},type)=>{
   const w=BrowserWindow.getAllWindows().find(w=>w.getTitle().includes('Session journal'));
   w.webContents.send('plugin:event',{type,value:{instanceId:'qa-default',sessionId:'qa-session',at:new Date().toISOString()}});
  },type);
  await journal.getByText(/game.stop/).waitFor();
  const exported=join(await mkdtemp(join(tmpdir(),'amber-export-')),'sessions.txt');await dialogs({path:exported});await journal.getByRole('button',{name:/Export text/}).click();
  await until(async()=>{try{return (await readFile(exported,'utf8')).includes('game.stop');}catch{return false;}});report.checks.push('session event fixture, storage, settings, confirmed text export');
  const source=join(profile,'author-copy');await cp(join(root,'tests/fixtures/plugins/reading-time'),source,{recursive:true});
  const file=await install(source,'reading-time',[]);await api('open','reading-time',{extension:'read'});let reader=await guest('Reading time');
  await reader.getByRole('button',{name:'Choose text'}).click();await reader.getByText(/PERMISSION_DENIED/).waitFor();
  await api('disable','reading-time');await api('enable','reading-time',['files.read']);await api('open','reading-time',{extension:'read'});reader=await guest('Reading time');
  await dialogs({path:exported,cancel:true});await reader.getByRole('button',{name:'Choose text'}).click();await reader.getByText(/DENIED/).waitFor();
  await dialogs({path:exported});await reader.getByRole('button',{name:'Choose text'}).click();await reader.getByText(/words · .*min/).waitFor();
  await api('restrict','reading-time',[]);await reader.getByRole('button',{name:'Choose text'}).click();await reader.getByText(/PERMISSION_DENIED/).waitFor();
  report.checks.push('independent plugin installed, interacted, file refusal and live revocation');
  await close();await start('threeEnabled');assert.equal((await api('state')).items.filter(r=>r.running).length,3);
  await api('open','instance-sessions',{extension:'journal'});await (await guest('Sessions')).getByText(/game.stop/).waitFor();
  await close();await start('safeStartup',['--no-plugins']);assert.equal((await api('state')).safe,true);assert.equal(await main.locator('.primary-nav:visible').getByRole('button',{name:'Plugins',exact:true}).count(),0);assert.equal(application.windows().filter(w=>w.url().startsWith('amber-plugin:')).length,0);
  await close();await start('restored');await dialogs();await api('uninstall','reading-time');await dialogs({path:source});await api('folder');await api('enable','reading-time',[]);
  const original=await readFile(join(source,'main.js'),'utf8');
  await writeFile(join(source,'main.js'),original.replaceAll('Reading time','Updated reader'));await api('reload','reading-time');await api('enable','reading-time',[]);
  await api('open','reading-time',{extension:'read'});await guest('Updated reader');
  await api('rollback','reading-time');await api('enable','reading-time',[]);await api('open','reading-time',{extension:'read'});await guest('Reading time');
  const before=(await api('state')).items.find(r=>r.id==='reading-time').current.digest;
  await writeFile(join(source,'manifest.json'),'{}');await assert.rejects(api('reload','reading-time'));
  assert.equal((await api('state')).items.find(r=>r.id==='reading-time').current.digest,before);
  await dialogs({path:file});await api('replace','reading-time');await api('enable','reading-time',[]);
  await dialogs();await api('uninstall','reading-time');
  const probe=join(profile,'probe');await cp(join(kit,'template'),probe,{recursive:true});
  const manifest=JSON.parse(await readFile(join(probe,'manifest.json'),'utf8'));
  manifest.id='permission-probe';manifest.permissions=['instances.launch'];manifest.domains=['example.org'];await writeFile(join(probe,'manifest.json'),JSON.stringify(manifest));
  await writeFile(join(probe,'main.js'),"amber.commands.register('open',async()=>{let rows=[];for(const fn of [()=>amber.https('https://example.net'),()=>amber.launch("+JSON.stringify(instanceId)+")]){try{await fn();rows.push('unexpected success');}catch(e){rows.push(e.message);}}await amber.render({tag:'main',children:[{tag:'h1',text:'Grant probe'},{tag:'p',text:rows.join(' | ')}]});});");
  await dialogs({path:probe});await api('folder');await api('enable','permission-probe',['instances.launch','https:example.org']);await dialogs({allow:false});
  await api('open','permission-probe',{extension:'open'});const probeUI=await guest('Grant probe');await probeUI.getByText(/DOMAIN_DENIED.*DENIED/).waitFor();
  assert.equal((await main.evaluate(()=>window.amberDesktop.status())).processes.some(p=>p.state==='running'),false);
  await dialogs();await api('uninstall','permission-probe');report.checks.push('ungranted HTTPS host rejected and launch confirmation denied without game process');
  const stalled=join(profile,'stalled');await cp(join(kit,'template'),stalled,{recursive:true});await writeFile(join(stalled,'main.js'),'while (true) {}');
  await dialogs({path:stalled});await api('folder');await assert.rejects(api('enable','my-plugin',[]));
  const result=await api('state');assert.equal(result.items.find(r=>r.id==='my-plugin').running,false);assert.equal(result.items.find(r=>r.id==='instance-health').running,true);
  await api('mode',null,false);assert.equal(application.windows().filter(w=>w.url().startsWith('amber-plugin:')).length,0);
  report.checks.push('restart storage and grants, safe startup, validated reload, replacement, rollback, uninstall, infinite-loop containment, global stop');
  assert.equal(await readFile(join(instanceDir,'instance.json'),'utf8'),fixture);report.checks.push('pre-existing managed instance unchanged');
  return report;
 }catch(error){if(application){for(const win of application.windows())if(win.url().startsWith('amber-plugin:'))console.error((await win.locator('body').innerText().catch(()=>'' )).slice(-700));}throw error;}finally{await close();}
}
const reports=[];for(const name of dev?['AMBER']:['AMBER','AmberE']){reports.push(await run(name));console.log(JSON.stringify(reports.at(-1)));}
await writeFile(join(output,'result.json'),JSON.stringify(reports,null,2));

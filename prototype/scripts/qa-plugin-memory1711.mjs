import {_electron} from 'playwright-core';
import {mkdir,mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
const dir=resolve('review174/plugins'),reports=[];
const delay=ms=>new Promise(ok=>setTimeout(ok,ms));
for(const name of ['AMBER','AmberE']){
 const root=resolve('releases/1.7.11',name,'win-unpacked'),appPath=join(root,name+'.exe'),kit=join(root,'resources/app/desktop/plugin-kit');
 const profile=await mkdtemp(join(dir,'bench-'+name+'-'));await mkdir(join(profile,'library'));
 await writeFile(join(profile,'storage.json'),JSON.stringify({schema:1,path:join(profile,'library'),onboarded:false}));
 const runs=[];let app;
 try{
 for(const mode of ['prepare','off','on','off','on','off','on']){
  const started=performance.now(),env={...process.env,AMBER_SMOKE_ROOT:profile};delete env.ELECTRON_RUN_AS_NODE;
  app=await _electron.launch({executablePath:appPath,args:['--qa-ui'],env,chromiumSandbox:true});
  let main;for(let i=0;i<100&&!main;i++){main=app.windows().find(p=>p.url().startsWith('amber://app/'));if(!main)await delay(50);}
  await main.waitForFunction(()=>!!window.amberDesktop?.plugins);
  await main.evaluate(()=>window.amberDesktop.info());const startupMs=Math.round(performance.now()-started);
  const api=(...args)=>main.evaluate(args=>window.amberDesktop.plugins(...args),args);
  if(mode==='prepare'){
   await api('mode',null,true);
   for(const dir of ['health','sessions']){
    const path=join(kit,'examples',dir),manifest=JSON.parse(await readFile(join(path,'manifest.json')));
    await app.evaluate(({dialog},path)=>{dialog.showOpenDialog=async()=>({filePaths:[path],canceled:false});dialog.showMessageBox=async()=>({response:1});},path);
    await api('folder');await api('enable',manifest.id,manifest.permissions);
   }
  }else{
   const s=await api('state');assert.equal(s.active,mode==='on');
   await delay(7000);const samples=[];
   for(let i=0;i<3;i++){await delay(1000);samples.push(await app.evaluate(({app})=>app.getAppMetrics().reduce((s,m)=>s+m.memory.workingSetSize,0)));}
   runs.push({mode,startupMs,workingSetKiB:samples.sort((a,b)=>a-b)[1]});
  }
  await api('mode',null,mode==='off');
  await app.evaluate(({app})=>{setImmediate(()=>app.exit());return true;});await app.close().catch(()=>{});app=null;
 }
 }finally{if(app)await app.close().catch(()=>{});}
 reports.push({name,runs});console.log(JSON.stringify(reports.at(-1)));await writeFile(join(dir,'idle-resources.json'),JSON.stringify(reports,null,2));
}


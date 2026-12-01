// Run before and after the real NSIS upgrade using the same isolated user data.
import {_electron} from 'playwright-core';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const [phase,exe,profile,kit]=process.argv.slice(2),library=join(profile,'library');
if(phase==='before'){
 await mkdir(library,{recursive:true});await writeFile(join(profile,'storage.json'),JSON.stringify({schema:1,onboarded:true,path:library}));
}
const env={...process.env,AMBER_SMOKE_ROOT:profile};delete env.ELECTRON_RUN_AS_NODE;
const app=await _electron.launch({executablePath:exe,args:['--qa-ui'],env,chromiumSandbox:true});
try{
 let main;for(let i=0;i<150&&!main;i++){main=app.windows().find(w=>w.url().startsWith('amber://app/'));if(!main)await new Promise(r=>setTimeout(r,100));}
 assert.ok(main,'Installed launcher did not reach its main window');await main.waitForFunction(()=>!!window.amberDesktop?.plugins);
 const api=(...args)=>main.evaluate(args=>window.amberDesktop.plugins(...args),args);
 if(phase==='before'){
  const sample=join(profile,'source'),file=join(profile,'journal.amberplugin');await mkdir(sample);
  await writeFile(join(sample,'manifest.json'),JSON.stringify({id:'upgrade-regression',name:'Upgrade regression',version:'1.0.0',sdk:{min:1,max:1},entry:'main.js',extensions:[{id:'open',title:'Read value',point:'tool'}],permissions:['storage'],domains:[]}));
  await writeFile(join(sample,'main.js'),"amber.commands.register('open',async()=>{let v=await amber.storage.get();if(!v){await amber.storage.set('saved with SDK 1.0');v='initialized';}await amber.render({tag:'h1',text:v});});");
  execFileSync(process.execPath,[join(kit,'package.mjs'),'pack',sample,file]);
  await app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});dialog.showMessageBox=async()=>({response:1});},file);
  await api('mode',null,true);await api('import');await api('enable','upgrade-regression',['storage']);
 }
 const s=await api('state'),row=s.items.find(r=>r.id==='upgrade-regression');assert.ok(row.running);assert.deepEqual(row.grants,['storage']);
 await api('open','upgrade-regression',{extension:'open'});let plugin;for(let i=0;i<100&&!plugin;i++){plugin=app.windows().find(w=>w.url().startsWith('amber-plugin:'));if(!plugin)await new Promise(r=>setTimeout(r,100));}assert.ok(plugin);
 await plugin.getByRole('heading',{name:phase==='before'?'initialized':'saved with SDK 1.0'}).waitFor();
 assert.equal(JSON.parse(await readFile(join(profile,'community-plugins','upgrade-regression.data.json'))),'saved with SDK 1.0');
 console.log(phase,'SDK10_GRANTS_DATA_AND_COMMAND_OK');
}finally{await app.evaluate(({app})=>{setImmediate(()=>app.exit());return true;}).catch(()=>{});await app.close().catch(()=>{});}

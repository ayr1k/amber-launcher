// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fromFolder,validate} from '../desktop/plugin-kit/package.mjs';
import {PluginStore} from '../desktop/plugin-store.mjs';
import {publicV4,httpsText} from '../desktop/plugin-network.mjs';
import {createEngine} from '../src/plugins/engine.mjs';
const kit=new URL('../desktop/plugin-kit/',import.meta.url);
const {fileURLToPath}=await import('node:url');
const sample=()=>fromFolder(fileURLToPath(new URL('examples/health/',kit)).replace(/[\\/]$/,''));
const bootstrap=await readFile(new URL('../src/plugins/guest.js',import.meta.url),'utf8');
test('package compatibility, bounded assets and relative names',async()=>{
 const good=await sample();assert.equal(validate(good),good);
 for(const mutate of [p=>p.files['../outside.js']='',p=>p.manifest.sdk.min=2,p=>p.manifest.nameI18n={'zh-CN':42},p=>p.manifest.extensions[0].titleI18n={'en-US':'x'.repeat(81)},p=>p.manifest.permissions.push('shell'),p=>p.manifest.entry='https://example.org/x.js',p=>p.files['main.js']='%']){
  const p=structuredClone(good);mutate(p);assert.throws(()=>validate(p));
 }
});
test('durable revisions and failed import preserve active registry',async()=>{
 const root=await mkdtemp(join(tmpdir(),'amber-plugin-store-')),s=new PluginStore(root);await s.open();const p=await sample();
 const id=await s.install(p,'test');assert.equal(s.registry[id].enabled,false);const digest=s.registry[id].current.digest;
 p.manifest.sdk.min=2;await assert.rejects(s.install(p,'bad',false,id));assert.equal(s.registry[id].current.digest,digest);
 p.manifest.sdk.min=1;p.manifest.version='1.0.1';await s.install(p,'test',false,id);assert.equal(s.registry[id].previous.digest,digest);
 const restart=new PluginStore(root);await restart.open();assert.equal((await restart.load(restart.registry[id].current)).manifest.version,'1.0.1');
});
test('network policy rejects private ranges, non HTTPS, undeclared domains and URL credentials',async()=>{
 for(const ip of ['127.0.0.1','10.0.0.1','100.64.0.1','192.168.1.1','169.254.1.1','172.31.9.2','224.0.0.1','::1'])assert.equal(publicV4(ip),false);
 assert.equal(publicV4('1.1.1.1'),true);
 for(const url of ['http://example.org','https://x.example.org','https://user@example.org','https://example.org:8443'])await assert.rejects(httpsText(url,['example.org'],new AbortController().signal));
});
test('standard JS, command callbacks, no ambient host globals, bounded execution',async()=>{
 const calls=[],faults=[];
 const engine=await createEngine(bootstrap,"amber.commands.register('check',()=>amber.log([typeof process,typeof require,typeof window,typeof fetch,typeof eval,typeof Function,typeof (async()=>{}).constructor,[1,2,3].reduce((a,b)=>a+b,0)].join(',')))",[],m=>calls.push(m),e=>faults.push(e));
 engine.deliver({type:'command',value:{id:'check'}});assert.equal(calls[0].value,'undefined,undefined,undefined,undefined,undefined,undefined,undefined,6');
 engine.deliver({type:'reply',key:calls[0].key,value:null});engine.dispose();assert.deepEqual(faults,[]);
 await assert.rejects(createEngine(bootstrap,'while(true){}',[],()=>{},()=>{}),/interrupt|timed out/i);
});

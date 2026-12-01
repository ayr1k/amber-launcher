import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,unlink,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID,createHash} from 'node:crypto';
import {createServer,connect} from 'node:net';
import {createInterface} from 'node:readline';
import {once} from 'node:events';
import {LinkPhone} from '../desktop/link-phone.mjs';
import {validLinkCommand} from '../desktop/link-game1712.mjs';
import {AmberLinkHost} from '../desktop/amberlink-host.mjs';
import {playSummary} from '../desktop/play-summary1712.mjs';
import {readSettings,validateFields} from '../desktop/plugin-kit/settings.mjs';

test('Link time presets and numeric ticks are valid single-line game and room commands',()=>{
 for(const value of ['day','night','noon','midnight','0','13000'])assert.ok(validLinkCommand('/time set '+value),value);
 assert.ok(validLinkCommand('/weather rain'));
 assert.ok(validLinkCommand('/'+'a'.repeat(255)));
 for(const value of ['time set night',null,'/'+'a'.repeat(256),'/time set\nnight','/time set\rnight','/time set\0night']){
  assert.equal(validLinkCommand(value),false);
 }
});

test('a reused map channel rechecks pairing and capability on every frame',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'amberlink-frames-')),token='1'.repeat(64);
 await writeFile(join(directory,'phone.key'),createHash('sha256').update(token).digest());
 let granted=true;
 const phone=new LinkPhone({directory,installation:async()=>'id',phoneRequest:async()=>{
  if(!granted)throw Error('DENIED');
  return {x:12};
 }});
 const server=createServer(s=>phone.serve(s));phone.listener=server;phone.id='id';
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
 for(const failure of ['DENIED','AUTH']){
  granted=true;const s=connect(server.address().port,'127.0.0.1');t.after(()=>s.destroy());
  const lines=createInterface({input:s})[Symbol.asyncIterator]();
  async function request(key){s.write(JSON.stringify({action:'map.read',keep:true,token:key})+'\n');return JSON.parse((await lines.next()).value);}
  assert.deepEqual(await request(token),{data:{x:12},keep:true});
  granted=failure!=='DENIED';
  assert.equal((await request(failure==='AUTH'?'2'.repeat(64):token)).code,failure);
  assert.equal((await lines.next()).done,true);
 }
});

test('installed edition, individual grants, revocation, uninstall and reinstall',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'amberlink-host-'))),dir=join(root,'amber');
 const marker=join(dir,'install.id');let confirmed=false;
 const h=new AmberLinkHost({directory:dir,preferences:join(root,'grants.json'),handlers:{instances:async()=>['A'],rooms:async()=>['B']},uninstall:{confirm:async()=>confirmed,run:async p=>{assert.equal(p,join(dir,'Uninstall.exe'));await unlink(marker);}}});
 t.after(()=>h.stop());assert.equal((await h.state()).installed,false);
 await mkdir(dir);for(const f of ['AmberLink.exe','Uninstall.exe'])await writeFile(join(dir,f),'fixture');await writeFile(marker,randomUUID());
 assert.deepEqual((await h.state()).grants,[]);await h.manage('grant','instances',true);
 const {port,token}=JSON.parse(await readFile(join(dir,'session.json'))),request=(key,auth)=>fetch('http://127.0.0.1:'+port+'/'+key,{headers:{Authorization:'Bearer '+auth}});
 assert.equal((await request('instances','invalid')).status,403);assert.deepEqual(await (await request('instances',token)).json(),['A']);assert.equal((await request('rooms',token)).status,403);
 assert.deepEqual((await h.manage('grant-all')).grants,['instances','rooms']);
 assert.deepEqual(await (await request('rooms',token)).json(),['B']);
 await h.manage('grant','instances',false);assert.equal((await request('instances',token)).status,403);
 await h.manage('uninstall');assert.deepEqual((await h.state()).grants,['rooms']);confirmed=true;await h.manage('uninstall');assert.equal((await h.state()).installed,false);
 await writeFile(marker,randomUUID());assert.deepEqual((await h.state()).grants,[]);
});
test('observed segments split at midnight and unknowns never become zero',()=>{
 const stamp=s=>+new Date('2026-10-'+s),a=stamp('02T23:50:00'),b=stamp('03T00:20:00');
 const journal={enabled:true,sessions:[{startedAt:new Date(a).toISOString(),accountId:'private-account-id',instanceId:'i',segments:[[a,b]]},{startedAt:'2026-10-04T12:00:00',instanceId:'i',state:'historical',segments:[]}]};
 const q={from:'2026-10-02',to:'2026-10-05'};
 assert.deepEqual(playSummary(journal,[],q).rows.map(r=>r.observedMs),[600000,1200000,null,null]);
 const byAccount=playSummary(journal,[],{...q,group:'account'});assert.equal(byAccount.rows[0].observedMs,1800000);assert.ok(!JSON.stringify(byAccount).includes('private-account-id'));
 journal.recordedRanges=[[stamp('05T00:00:00'),stamp('06T00:00:00')]];assert.equal(playSummary(journal,[],q).rows.at(-1).observedMs,0);
});
test('default and stored values are validated, instance settings respect revocation',()=>{
 const m={permissions:['instances.read'],settings:[{key:'target',type:'instance',label:{'zh-CN':'实例','en-US':'Instance'},default:''}]};
 validateFields(m);assert.deepEqual(readSettings(m,{target:'i'},[]),{target:''});assert.deepEqual(readSettings(m,{target:'i'},m.permissions),{target:'i'});
 assert.throws(()=>validateFields({...m,permissions:[]}));
});

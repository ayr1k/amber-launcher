// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {CurseForge141} from '../desktop/curseforge141.mjs';
import {download} from '../desktop/download.mjs';
import {createCurseForgeBackend,createCurseForgeCdnAdapter,curseForgeServiceUserAgent} from '../worker/curseforge180.mjs';
import {startCurseForgeStagingRelay} from '../worker/curseforge-staging-relay180.mjs';
import {curseForgeBackendOrigin, curseForgeBackendPrefix} from '../desktop/curseforge-approved180.mjs';

const base = curseForgeBackendOrigin + curseForgeBackendPrefix;
const api = 'https://api.curseforge.com/v1/';
const edge = 'https://edge.forgecdn.net/files/123/456/fixture.jar';
const handoff = 'https://mediafilez.forgecdn.net'+new URL(edge).pathname;
const tokenizedEdge = edge+'?ticket=fixture-download-ticket';
const project = {id:123,gameId:432,classId:6,name:'Fixture',summary:'Fixture mod',allowModDistribution:true};
const bytes = Buffer.from('isolated approved download fixture');
const hash = createHash('sha1').update(bytes).digest('hex');
const asset = {id:456,gameId:432,modId:123,isAvailable:true,displayName:'Fixture',fileName:'fixture.jar',releaseType:1,
  downloadUrl:tokenizedEdge,fileLength:bytes.length,hashes:[{algo:1,value:hash}],gameVersions:['1.21.1','Fabric']};
const context = {identity:'fixture-trusted-client',region:'fixture-region',allowed:true};
const fileRoute = 'mods/123/files/456/content';

test('isolated staging uses a real loopback listener and admits only its approved file',async t=>{
  const id=248787, fileId=7854442, projectPath='/v1/mods/'+id;
  const scopedProject={...project,id,name:'AppleSkin'};
  const scopedFile={...asset,id:fileId,modId:id,downloadUrl:edge};
  const seen=[];
  const key='fixture-only-server-key';
  const relay=await startCurseForgeStagingRelay({
    apiKey:key,
    async fetcher(input,options){
      const url=new URL(input);
      const headers=new Headers(options.headers);
      seen.push(url.origin==='https://api.curseforge.com'?url.pathname:url.origin);
      assert.equal(headers.get('x-api-key'),url.href===handoff?null:key);
      for(const name of ['x-amber-preview-session','authorization','cookie','x-forwarded-for']){
        assert.equal(headers.has(name),false);
      }
      if(url.href===handoff) return new Response(bytes);
      if(url.href===edge) return Response.redirect(handoff,302);
      assert.equal(url.origin,'https://api.curseforge.com');
      if(url.pathname==='/v1/mods/search') return Response.json({data:[scopedProject],pagination:{totalCount:1}});
      if(url.pathname===projectPath) return Response.json({data:scopedProject});
      if(url.pathname===projectPath+'/files') return Response.json({data:[scopedFile]});
      if(url.pathname===projectPath+'/files/'+fileId) return Response.json({data:scopedFile});
      if(url.pathname===projectPath+'/files/'+fileId+'/download-url') return Response.json({data:edge});
      assert.fail('unexpected upstream path');
    },
  });
  t.after(()=>relay.close());
  const local=new URL('/api/curseforge/v1/',relay.origin);
  const transfer=`mods/${id}/files/${fileId}/content`;
  assert.equal(new URL(relay.origin).hostname,'127.0.0.1');
  assert.equal((await fetch(new URL(transfer,local))).status,403);
  assert.equal((await fetch(new URL('mods/search?gameId=432&searchFilter=other',local),{headers:relay.headers})).status,404);
  assert.equal((await fetch(new URL(`mods/${id}/files/1/content`,local),{headers:relay.headers})).status,404);
  assert.deepEqual(seen,[]);

  const request=route=>fetch(new URL(route,local),{
    headers:{...relay.headers,Authorization:'incoming-fixture',Cookie:'incoming-fixture','X-Forwarded-For':'incoming-fixture'},
  });
  assert.equal((await (await request('mods/search?gameId=432&searchFilter=AppleSkin')).json()).data[0].id,id);
  assert.equal((await (await request(`mods/${id}`)).json()).data.id,id);
  assert.equal((await (await request(`mods/${id}/files`)).json()).data[0].id,fileId);
  const response=await request(transfer);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal(createHash('sha1').update(Buffer.from(await response.arrayBuffer())).digest('hex'),hash);
  assert.deepEqual(seen,['/v1/mods/search',projectPath,projectPath+'/files',projectPath,projectPath+'/files/'+fileId,
    projectPath+'/files/'+fileId+'/download-url',new URL(edge).origin,new URL(handoff).origin]);
});

function fixture(changes={}){
  const seen = {api:[],client:[],cdn:[]};
  const setup = {
    apiKey:'fixture-only-server-key',isEnabled:()=>true,
    authorizeRequest:audience=>audience?.allowed?{id:audience.identity,region:audience.region}:null,
    async fetcher(url,options){
      seen.api.push(url);
      assert.ok(url.startsWith(api),url);
      const headers=new Headers(options.headers);
      assert.equal(headers.get('x-api-key'),'fixture-only-server-key');
      assert.equal(headers.get('user-agent'),curseForgeServiceUserAgent);
      assert.equal(headers.has('x-forwarded-for'),false);
      assert.equal(options.redirect,'manual');
      assert.equal(options.cache,'no-store');
      const relative=url.slice(api.length);
      if(relative.startsWith('mods/search?')) return Response.json({data:[project],pagination:{totalCount:1}});
      if(relative==='mods/123') return Response.json({data:{...project,...changes.project}});
      if(relative.startsWith('mods/123/files?')) return Response.json({data:[asset]});
      if(relative==='mods/123/files/456') return Response.json({data:{...asset,...changes.file}});
      assert.fail('Unexpected upstream request '+relative);
    },
    async openDownload({url,userAgent,audience,start}){
      // This fake CDN rejects anonymous requests. The provider-specific
      // fixture adapter alone grants the capability to read the response.
      assert.equal(url,tokenizedEdge);
      assert.equal(userAgent,curseForgeServiceUserAgent);
      assert.equal(audience.region,context.region);
      seen.cdn.push(url);
      const content=changes.stream||bytes;
      return new Response(content.subarray(start),{
        status:changes.streamStatus||(start?206:200),
        headers:{...(start?{'Content-Range':`bytes ${start}-${bytes.length-1}/${bytes.length}`}:{}),
          'Set-Cookie':'fixture-upstream-cookie','Location':'https://example.invalid/should-not-leak'}
      });
    },
    ...changes.setup
  };
  if(changes.useCdnAdapter){
    setup.openDownload=createCurseForgeCdnAdapter({
      apiKey:setup.apiKey,
      async fetcher(input,options){
        const url=String(input);
        const headers=new Headers(options.headers);
        assert.equal(headers.get('x-api-key'),url===handoff?null:setup.apiKey);
        assert.equal(options.redirect,'manual');
        assert.equal(options.credentials,'omit');
        assert.equal(options.cache,'no-store');
        if(url===api+'mods/123/files/456/download-url'){
          seen.api.push(url);
          return Response.json({data:changes.officialUrl??edge});
        }
        seen.cdn.push(url);
        if(url===edge){
          return Response.redirect(changes.cdnRedirect??handoff,302);
        }
        assert.equal(url,handoff);
        for(const name of ['Authorization','Cookie','Referer']) assert.equal(headers.has(name),false);
        assert.equal(options.referrerPolicy,'no-referrer');
        const range=headers.get('range');
        const start=range?Number(/^bytes=(\d+)-$/.exec(range)[1]):0;
        assert.equal(range,changes.expectedRange??null);
        return new Response((changes.stream??bytes).subarray(start),{
          status:changes.streamStatus??(start?206:200),
          headers:start?{'Content-Range':'bytes '+start+'-'+(bytes.length-1)+'/'+bytes.length}:{},
        });
      },
    });
  }
  const handle=createCurseForgeBackend(setup);
  const browser=async (url,options)=>{
    assert.ok(url.startsWith(base),url);
    const headers=new Headers(options.headers);
    for(const key of ['x-api-key','authorization','cookie','x-forwarded-for']) assert.equal(headers.has(key),false);
    assert.equal(options.redirect,'manual');
    seen.client.push(url);
    return handle(new Request(url,options),context);
  };
  return {handle,browser,seen};
}

test('native CurseForge search, details, versions and install use protected streaming and client SHA-1',async t=>{
  const env={AMBER_CURSEFORGE_APPROVED_API_BASE:base,AMBER_CURSEFORGE_PROVIDER_APPROVAL_ID:'local-contract-fixture'};
  for(const [key,value] of Object.entries(env)){
    const previous=process.env[key];
    t.after(()=>{if(previous===undefined) delete process.env[key];else process.env[key]=previous;});
    process.env[key]=value;
  }
  const root=await mkdtemp(join(tmpdir(),'amber-cf-service-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const {browser,seen}=fixture({useCdnAdapter:true,expectedRange:'bytes=3-'});
  const native=new CurseForge141({fetcher:browser});
  const results=await native.search({game:'1.21.1',loader:'fabric'},{query:'fixture'});
  assert.equal(results.hits[0].id,'cf-123');
  const details=await native.project(results.hits[0].id);
  assert.equal(details.title,'Fixture');
  const versions=await native.versions(details.id,{game:'1.21.1',loader:'fabric'});
  assert.deepEqual(versions.map(version=>version.id),['cf-123-456']);
  const response=await native.version(versions[0].id);
  const selected=response.files[0];
  assert.equal(selected.url,edge);
  const path=join(root,selected.filename);
  const file={url:selected.url,hash:selected.hashes.sha1,size:selected.size,versionId:response.id,path};
  await writeFile(path+'.amber-'+hash+'.part',bytes.subarray(0,3));
  await download(file,{root,fetcher:browser});
  assert.deepEqual(await readFile(path),bytes);
  assert.ok(seen.client.includes(base+fileRoute));
  assert.deepEqual(seen.cdn,[edge,handoff]);
  assert.ok(seen.api.includes(api+'mods/123/files/456/download-url'));
  assert.ok(seen.api.includes(api+'mods/123/files/456'));
  const corrupt=Buffer.alloc(bytes.length,9);
  await assert.rejects(download({...file,path:join(root,'wrong.jar')},{root,fetcher:fixture({useCdnAdapter:true,stream:corrupt}).browser}),{code:'DOWNLOAD_CHECKSUM'});
  await assert.rejects(readFile(join(root,'wrong.jar')),{code:'ENOENT'});
  const denied=fixture({project:{allowModDistribution:false}});
  await assert.rejects(download({...file,path:join(root,'denied.jar')},{root,fetcher:denied.browser}),{code:'CURSEFORGE_DISTRIBUTION'});
  assert.equal(denied.seen.cdn.length,0);
  for(const streamStatus of [401,403]){
    const restricted=fixture({useCdnAdapter:true,streamStatus});
    const code=streamStatus===401?'CURSEFORGE_CDN_AUTH':'DOWNLOAD_RESTRICTED';
    await assert.rejects(download({...file,path:join(root,'restricted.jar')},{root,fetcher:restricted.browser}),{code});
    assert.deepEqual(restricted.seen.cdn,[edge,handoff]);
  }
});

test('file relay performs no CDN retry against another origin or a mismatched official file',async()=>{
  const {handle,seen}=fixture({
    useCdnAdapter:true,cdnRedirect:'https://mediafilez.forgecdn.net/files/123/456/fixture.jar?ticket=fixture-only',
  });
  const refused=await handle(new Request(base+fileRoute),context);
  assert.equal(refused.status,502);
  assert.equal(refused.headers.get('location'),null);
  assert.equal(await refused.text(),'');
  assert.deepEqual(seen.cdn,[edge]);
  const mismatched=fixture({useCdnAdapter:true,officialUrl:'https://edge.forgecdn.net/files/123/789/fixture.jar'});
  assert.equal((await mismatched.handle(new Request(base+fileRoute),context)).status,502);
  assert.deepEqual(mismatched.seen.cdn,[]);
  const redirectedUrl=fixture({useCdnAdapter:true,officialUrl:handoff});
  assert.equal((await redirectedUrl.handle(new Request(base+fileRoute),context)).status,502);
  assert.deepEqual(redirectedUrl.seen.cdn,[]);
  const denied=fixture({useCdnAdapter:true,project:{allowModDistribution:false}});
  assert.equal((await denied.handle(new Request(base+fileRoute),context)).status,403);
  assert.deepEqual(denied.seen.api,[api+'mods/123']);
});

test('service accepts a short read-only route list and applies audience, quota and kill switch before fetch',async()=>{
  let enabled=false, now=0;
  const {handle,seen}=fixture({setup:{isEnabled:()=>enabled,clock:()=>now,requestsPerMinute:3,requestsPerIdentity:3}});
  const send=(route,options=undefined,audience=context)=>handle(new Request(base+route,options),audience);
  assert.equal((await send('mods/123')).status,503);
  enabled=true;
  assert.equal((await send('mods/123',undefined,{...context,allowed:false})).status,403);
  assert.equal((await send('mods/123',{method:'POST'})).status,405);
  for(const route of ['mods/2147483648','mods/123/files/0456/content','mods/123/files/456/content?url=https://evil.invalid/',
    'mods/123/files/456/download-url','mods/search?gameId=432&gameId=999','mods/search?gameId=999','mods/search?gameId=432&pageSize=51']){
    assert.equal((await send(route)).status,404,route);
  }
  assert.equal(seen.api.length,0);
  const first=await send(fileRoute);
  assert.equal(first.headers.get('cache-control'),'no-store');
  assert.equal(first.headers.get('location'),null);
  assert.equal(first.headers.get('set-cookie'),null);
  assert.deepEqual(Buffer.from(await first.arrayBuffer()),bytes);
  assert.equal((await send('mods/123')).headers.get('retry-after'),'60');
  assert.equal((await send('mods/123',undefined,{...context,identity:'other-client'})).status,429);
  now=60000;
  const response=await send('mods/123/files/456');
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal((await response.json()).data.downloadUrl,edge);
});

test('file delivery requires explicit author permission',async()=>{
  for(const [label,allowModDistribution] of [['null',null],['missing',undefined]]){
    const {handle,seen}=fixture({project:{allowModDistribution}});
    const response=await handle(new Request(base+fileRoute),context);
    assert.equal(response.status,403,label);
    assert.deepEqual(seen.api,[api+'mods/123'],label);
    assert.deepEqual(seen.cdn,[],label);
  }
});

test('stream never resolves to another file or domain and proxy rejects invalid ranges and body size',async()=>{
  for(const file of [{modId:12},{id:999},{isAvailable:false},{downloadUrl:'https://example.invalid/file.jar'},{downloadUrl:null},{hashes:[]}]){
    const {handle,seen}=fixture({file});
    const response=await handle(new Request(base+fileRoute),context);
    assert.equal(response.status,403);
    assert.deepEqual(seen.cdn,[]);
  }
  const {handle,seen}=fixture();
  const response=await handle(new Request(base+fileRoute,{headers:{Range:'bytes=0-1,4-6'}}),context);
  assert.equal(response.status,416);
  assert.equal(seen.api.length,0);
  const over=fixture({stream:Buffer.alloc(bytes.length+1)});
  const additional=await over.handle(new Request(base+fileRoute),context);
  await assert.rejects(additional.arrayBuffer(),/verified size/);
  const redirect=fixture({streamStatus:302});
  const refused=await redirect.handle(new Request(base+fileRoute),context);
  assert.equal(refused.status,502);
  assert.equal(refused.headers.get('Location'),null);
});

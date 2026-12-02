// SPDX-License-Identifier: MPL-2.0
import {curseForgeBackendOrigin,curseForgeBackendPrefix,curseForgeBackendRoute,curseForgeUpstream} from '../desktop/curseforge-approved180.mjs';
import {readContentJson} from '../desktop/content-sources176.mjs';
import {curseForgeFileURL} from '../desktop/curseforge-delivery176.mjs';
import {CurseForgeCdnError,officialCurseForgeCdnURL,openCurseForgeCdn} from './curseforge-cdn180.mjs';

export const curseForgeServiceUserAgent = 'AMBER-CurseForge/1.8 (+https://amber.ayuki-ayr1k.com)';
const fileLimit = 600_000_000;
const noStore = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const unavailable = status => new Response(null,{status,headers:noStore});
const limited = seconds => new Response(null,{status:429,headers:{...noStore,'Retry-After':String(seconds)}});

function upstreamFailure(response){
  const status = [401,403,404,416,429].includes(response.status)?response.status:502;
  const retry = response.headers.get('retry-after');
  void response.body?.cancel().catch(()=>{});
  return new Response(null,{status,headers:{...noStore,...(status===429&&/^\d{1,6}$/.test(retry||'')?{'Retry-After':retry}:{})}});
}

function publicFileMetadata(row){
  const url=curseForgeFileURL(row.downloadUrl);
  if(!url) return {...row,downloadUrl:null};
  // This URL identifies the official file for the existing client. Authorization
  // and any provider-issued query parameters stay inside the server.
  const safe=new URL(url);
  safe.search='';
  return {...row,downloadUrl:safe.href};
}

function limitBody(length){
  let count=0;
  return new TransformStream({
    transform(chunk,controller){
      count+=chunk.byteLength;
      if(count>length) throw Error('CurseForge download exceeded its verified size');
      controller.enqueue(chunk);
    },
    flush(){
      if(count!==length) throw Error('CurseForge download did not match its verified size');
    }
  });
}

// Injectable provider adapter for staging; hosting must still authorize the
// real caller and explicitly mount the service.
export function createCurseForgeCdnAdapter({apiKey,fetcher=fetch}){
  if(typeof apiKey!=='string'||!apiKey.trim()) throw Error('CurseForge service key required');
  return async function openDownload({url,projectId,fileId,start,signal,userAgent}){
    if(![projectId,fileId].every(id=>/^[1-9][0-9]{0,9}$/.test(id))){
      throw new CurseForgeCdnError('invalid download identity');
    }
    const lookup=await fetcher(curseForgeUpstream+'/v1/mods/'+projectId+'/files/'+fileId+'/download-url',{
      signal,redirect:'manual',credentials:'omit',cache:'no-store',
      headers:{Accept:'application/json','User-Agent':userAgent,'x-api-key':apiKey}
    });
    if(lookup.status!==200) return lookup;
    const {data}=await readContentJson(lookup);
    const official=officialCurseForgeCdnURL(data);
    if(official.pathname!==new URL(url).pathname){
      throw new CurseForgeCdnError('download path differs from file metadata');
    }
    return openCurseForgeCdn(official.href,{apiKey,fetcher,start,signal,userAgent});
  };
}

// Isolated handler. Hosting must supply the agreed identity/region check and
// download method. Nothing in the application mounts or enables this handler.
export function createCurseForgeBackend({
  isEnabled, authorizeRequest, apiKey, openDownload, fetcher=fetch, clock=Date.now,
  requestOrigin=curseForgeBackendOrigin, requestsPerMinute=60, requestsPerIdentity=12
}={}){
  if(typeof isEnabled!=='function'||typeof authorizeRequest!=='function'||typeof openDownload!=='function'||
     typeof apiKey!=='string'||!apiKey.trim()||![requestsPerMinute,requestsPerIdentity].every(n=>Number.isSafeInteger(n)&&n>0)){
    throw Error('CurseForge backend requires its service key, policy and quota');
  }
  const origin = new URL(requestOrigin);
  if (origin.protocol !== 'https:' || origin.origin !== requestOrigin) throw Error('Invalid CurseForge relay origin');
  let window=-1, total=0;
  const byIdentity=new Map();
  function takeQuota(identity, cost){
    const now=clock(), minute=Math.floor(now/60000);
    if(window!==minute){window=minute;total=0;byIdentity.clear();}
    const previous=byIdentity.get(identity)||0;
    if(total+cost>requestsPerMinute||previous+cost>requestsPerIdentity){
      return limited(Math.ceil((60000-now%60000)/1000));
    }
    total+=cost;
    byIdentity.set(identity,previous+cost);
  }

  function callMetadata(path, signal){
    return fetcher(curseForgeUpstream+'/v1'+path,{
      signal, redirect:'manual', credentials:'omit', cache:'no-store',
      headers:{Accept:'application/json','User-Agent':curseForgeServiceUserAgent,'x-api-key':apiKey}
    });
  }

  async function serveFile(request, signal, {projectId,fileId}, audience){
    const range=request.headers.get('range');
    const startMatch=/^bytes=(\d{1,9})-$/.exec(range||'');
    if(range!==null&&!startMatch) return unavailable(416);
    const projectPath='/mods/'+projectId;
    const projectResponse=await callMetadata(projectPath,signal);
    if(projectResponse.status!==200) return upstreamFailure(projectResponse);
    const {data:project}=await readContentJson(projectResponse);
    if(String(project?.id)!==projectId||project.gameId!==432||project.allowModDistribution!==true||project.isAvailable===false) return unavailable(403);
    const fileResponse=await callMetadata(projectPath+'/files/'+fileId,signal);
    if(fileResponse.status!==200) return upstreamFailure(fileResponse);
    const {data:file}=await readContentJson(fileResponse);
    const checkedURL=curseForgeFileURL(file?.downloadUrl);
    if(String(file?.modId)!==projectId||String(file?.id)!==fileId||file.gameId!==432||file.isAvailable===false||!checkedURL||
       !Number.isSafeInteger(file.fileLength)||file.fileLength<1||file.fileLength>fileLimit||
       !Array.isArray(file.hashes)||!file.hashes.some(entry=>entry?.algo===1&&/^[a-f0-9]{40}$/i.test(entry.value))){
      return unavailable(403);
    }
    const start=startMatch?Number(startMatch[1]):0;
    if(start>=file.fileLength) return unavailable(416);
    // The approved provider adapter must resolve bytes for exactly this file.
    // It must use the genuine audience/region and never follow arbitrary redirects.
    const response=await openDownload({url:checkedURL,projectId,fileId,start,audience,signal,userAgent:curseForgeServiceUserAgent});
    if(![200,206].includes(response.status)) return upstreamFailure(response);
    const partial=response.status===206;
    const length=partial?file.fileLength-start:file.fileLength;
    const contentRange=`bytes ${start}-${file.fileLength-1}/${file.fileLength}`;
    const encoded=response.headers.get('content-encoding');
    const declaredLength=response.headers.get('content-length');
    if(!response.body||encoded&&encoded!=='identity'||declaredLength!==null&&declaredLength!==String(length)||
      partial&&(!range||response.headers.get('content-range')!==contentRange)){
      void response.body?.cancel().catch(()=>{});
      return unavailable(502);
    }
    return new Response(response.body.pipeThrough(limitBody(length),{signal}),{status:response.status,headers:{
      ...noStore,'Content-Type':'application/octet-stream','Content-Length':String(length),
      ...(partial?{'Content-Range':contentRange}:{})
    }});
  }

  return async function handle(request, trustedContext){
    try{
      if(!await isEnabled()) return unavailable(503);
      if(request.method!=='GET') return unavailable(405);
      const url=new URL(request.url);
      if(url.origin!==requestOrigin||!url.pathname.startsWith(curseForgeBackendPrefix)||url.search.length>2048) return unavailable(404);
      const path=url.pathname.slice(curseForgeBackendPrefix.length-1);
      const route=curseForgeBackendRoute(path,url.searchParams);
      if(!route) return unavailable(404);
      const audience=await authorizeRequest(trustedContext);
      if(typeof audience?.id!=='string'||!audience.id||audience.id.length>160) return unavailable(403);
      const quota=takeQuota(audience.id,route.transfer?3:1);
      if(quota) return quota;
      const signal=AbortSignal.any([request.signal,AbortSignal.timeout(route.transfer?600_000:12_000)]);
      if(route.transfer) return await serveFile(request,signal,route,audience);

      const response=await callMetadata(path+url.search,signal);
      if(response.status!==200) return upstreamFailure(response);
      const value=await readContentJson(response);
      const files=path.endsWith('/files');
      if(files){
        if(!Array.isArray(value.data)) return unavailable(502);
        value.data=value.data.filter(row=>String(row?.modId)===route.projectId&&row.gameId===432).map(publicFileMetadata);
      }else if(route.fileId){
        if(String(value?.data?.modId)!==route.projectId||String(value?.data?.id)!==route.fileId||value.data.gameId!==432) return unavailable(502);
        value.data=publicFileMetadata(value.data);
      }else if(route.projectId && (String(value?.data?.id)!==route.projectId||value.data.gameId!==432)){
        return unavailable(404);
      }
      return Response.json(value,{headers:noStore});
    }catch{
      // Never echo upstream errors or response headers. They may contain credentials.
      return unavailable(502);
    }
  };
}

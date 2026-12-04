// SPDX-License-Identifier: MPL-2.0
import {readContentJson} from '../desktop/content-sources176.mjs';

const base = 'https://mod.mcimirror.top/curseforge/v1/';
const paths=[
 ['search','mods/search?gameId=432&classId=6&gameVersion=1.21.1&searchFilter=AppleSkin&index=0&pageSize=50&sortField=1&sortOrder=desc&modLoaderType=6'],
 ['project','mods/248787'],
 ['precise-file','mods/248787/files/7854442']
];
function stamp(value) {
 if (value===undefined||value===null) return value??null;
 if(typeof value!=='string') return {type:typeof value,value:typeof value==='number'?value:undefined};
 if (value.length>120 || !/^[a-zA-Z0-9 ,:=+.\-]+$/.test(value)) return {format:'other'};
 const dates=value.split(/,\s*(?=\d{4}-)/);
 return dates.map(date=>({value:date,format:/^\d{4}-\d\d-\d\dT/.test(date)?'ISO date-time':/^\d+$/.test(date)?'integer text':'other date format',parsed:Number.isFinite(Date.parse(date))?new Date(Date.parse(date)).toISOString():null}));
}
for (const [route,path] of paths) {
 try {
  const res=await fetch(base+path,{method:'GET',redirect:'manual',credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8500),headers:{Accept:'application/json','User-Agent':'AMBER/1.8.0'}});
  const headers=Object.fromEntries(['date','age','sync_at','checked_at','cache-control','cf-cache-status','x-cache'].map(k=>[k,stamp(res.headers.get(k))]));
  const row={at:new Date().toISOString(),route,status:res.status,headers};
  if(res.ok){
    const raw=await readContentJson(res);
    const list=Array.isArray(raw.data)?raw.data:[raw.data];
    const item=list.find(x=>x?.id===(route==='precise-file'?7854442:248787));
    const describe=x=>Object.fromEntries(['sync_at','checked_at'].map(k=>[k,stamp(x?.[k])]));
    row.body={count:list.length,markers:{sync:list.filter(x=>x?.sync_at!=null).length,checked:list.filter(x=>x?.checked_at!=null).length},
      wrapper:describe(raw), item:item?{id:item.id,modId:item.modId,authorAllows:item.allowModDistribution,available:item.isAvailable,fileStatus:item.fileStatus,length:item.fileLength,sha1:item.hashes?.find(hash=>hash.algo===1)?.value,
      ...describe(item)}:null};
  } else await res.body?.cancel();
  console.log(JSON.stringify(row));
  if([401,403,429].includes(res.status))break;
 } catch(error) {
  console.log(JSON.stringify({route,at:new Date().toISOString(),failure:error.cause?.code||error.name}));
  break;
 }
 await new Promise(r=>setTimeout(r,1200));
}

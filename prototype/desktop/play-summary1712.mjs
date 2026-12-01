// SPDX-License-Identifier: MPL-2.0
// Only observed intervals count. Midnight boundaries follow the launcher's local timezone.
function dayKey(time){
 const d=new Date(time),two=n=>String(n).padStart(2,'0');
 return d.getFullYear()+'-'+two(d.getMonth()+1)+'-'+two(d.getDate());
}
function midnight(value){
 if(typeof value!=='string'||!/^\d{4}-\d\d-\d\d$/.test(value))throw Error('INVALID_DATE');
 const d=new Date(value+'T00:00:00');if(dayKey(d)!==value)throw Error('INVALID_DATE');return +d;
}
function nextDay(start){const d=new Date(start);d.setDate(d.getDate()+1);d.setHours(0,0,0,0);return +d;}
export function playSummary(journal,instances,query={},now=Date.now(),accountNames=new Map()){
 const today=dayKey(now),past=new Date(now);past.setDate(past.getDate()-6);
 const from=midnight(query.from??dayKey(past)),end=nextDay(midnight(query.to??today)),group=query.group??'date';
 if(!['date','account','instance'].includes(group)||from>=end||end-from>367*86400000)throw Error('INVALID_RANGE');
 const rows=new Map(),names=new Map(instances.map(i=>[i.id,i.name])),aliases=new Map(),ranges=journal.recordedRanges||[];
 const complete=(a,b)=>ranges.some(([l,r])=>l<=a&&r>=b);
 const whole=complete(from,end);
 function row(key,label,covered){
  if(!rows.has(key))rows.set(key,{label,observedMs:0,coverage:covered?'complete':'unknown'});
  return rows.get(key);
 }
 if(group==='date')for(let d=from;d<end;d=nextDay(d))row(dayKey(d),dayKey(d),complete(d,nextDay(d)));
 for(const s of journal.sessions){
  if(s.accountId&&!aliases.has(s.accountId))aliases.set(s.accountId,'#'+(aliases.size+1));
  const key=group==='account'?s.accountId:s.instanceId;
  const label=group==='account'?(accountNames.get(key)||aliases.get(key)||'—'):(names.get(key)||'—');
  function record(time,ms,partial){
   const item=group==='date'?rows.get(dayKey(time)):row(key,label,whole);
   if(!item)return;
   item.observedMs+=ms;
   if(partial||item.coverage!=='complete'&&ms>0)item.coverage='partial';
  }
  const started=Date.parse(s.startedAt);
  if(started>=from&&started<end)record(started,0,!!s.uncertain||s.state==='historical');
  for(const [start,stop] of s.segments||[]){
   let t=Math.max(from,start);const until=Math.min(stop,end);
   while(t<until){const b=Math.min(until,nextDay(t));record(t,b-t,!!s.uncertain);t=b;}
  }
 }
 if(rows.size>500)throw Error('NARROW_RANGE');
 return {group,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,recording:journal.enabled,rows:[...rows.values()].map(r=>({...r,observedMs:r.observedMs===0&&r.coverage!=='complete'?null:r.observedMs}))};
}

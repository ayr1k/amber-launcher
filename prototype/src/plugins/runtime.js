// This renderer loads only the launcher-owned engine and DOM adapter.
import {createEngine} from './engine.mjs';
import bootstrap from './guest.js?raw';
import {renderTree} from './view.mjs';
const port=window.pluginTransport;
let locale,engine,assets,stopped=false,calls=0,times=[];
const early=[];
const fail=err=>{if(!stopped){stopped=true;port.fault(String(err?.message||err).slice(0,300));}};
function deliver(message){if(message.type==='command')locale=message.value.locale;try{if(!stopped){if(engine)engine.deliver(message);else early.push(message);}}catch(e){fail(e);}}
async function request({key,method,value}){
 if(++calls>4){calls--;fail('Too many concurrent messages');return;}
 // Always finish the current guest invocation before calling back into QuickJS.
 await Promise.resolve();
 try{
  const now=performance.now();times=times.filter(t=>now-t<1000);if(times.length>=32)throw Error('TRAFFIC_LIMIT');times.push(now);
  let result=null;
  if(method==='render')renderTree(value,assets,deliver,locale);
  else if(method==='asset.text'){
   if(typeof value!=='string'||!Object.hasOwn(assets,value)||! /\.(json|txt|css)$/.test(value)||assets[value].length>43000)throw Error('ASSET_DENIED');
   result=new TextDecoder().decode(Uint8Array.from(atob(assets[value]),c=>c.charCodeAt(0)));
  }else result=await port.call(method,value);
  deliver({type:'reply',key,value:result});
 }catch(e){deliver({type:'reply',key,error:e.message});}finally{calls--;}
}
window.addEventListener('unhandledrejection',e=>fail(e.reason));
try{
 const init=await port.init();
 assets=init.files;
 const source=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(assets[init.entry]),c=>c.charCodeAt(0)));
 engine=await createEngine(bootstrap,source,init.grants,request,fail,init.version);
 for(const msg of early)deliver(msg);
 port.listen(deliver);deliver({type:'activate',value:null});if(!stopped)port.ready();
}catch(e){fail(e);}

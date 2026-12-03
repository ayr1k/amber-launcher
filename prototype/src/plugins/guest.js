// Trusted SDK bootstrap evaluated inside QuickJS before the plugin entry.
(() => {
 const send=globalThis.__send;
 delete globalThis.__send;
 for(const fn of [function(){},async function(){},function*(){},async function*(){}]){
  Object.defineProperty(Object.getPrototypeOf(fn),'constructor',{value:undefined,configurable:false,writable:false});
 }
 delete globalThis.Function; delete globalThis.eval;
 const pending=new Map(), listeners=new Map(), commands=new Map();
 let serial=0, capabilities=[];
 function request(method,value=null){
  if(pending.size>=4)return Promise.reject(Error('BUSY'));
  const key=++serial;
  return new Promise((ok,fail)=>{
   const data=JSON.stringify({key,method,value});
   if(data.length>65536)throw Error('MESSAGE_LIMIT');
   pending.set(key,{ok,fail});try{send(data);}catch(e){pending.delete(key);throw e;}
  });
 }
 function on(event,fn){
  if(typeof fn!=='function')throw TypeError('Expected event handler');
  if(!listeners.has(event))listeners.set(event,new Set());
  const group=listeners.get(event);group.add(fn);return ()=>group.delete(fn);
 }
 const api={
  version:/*SDK_MAJOR*/1,minorVersion:1,playtime:(query={})=>request('playtime.read',query),assetText:path=>request('asset.text',path),has:name=>capabilities.includes(name),on,
  commands:{register:(id,fn)=>{if(typeof fn!=='function'||commands.has(id))throw Error('Invalid command');commands.set(id,fn);}},
  libraries:()=>request('libraries.read'),instances:()=>request('instances.read'),tasks:()=>request('tasks.read'),
  settings:{get:()=>request('settings.get')},
  launch:id=>request('instances.launch',id),notify:text=>request('notify',text),
  storage:{get:()=>request('storage.get'),set:data=>request('storage.set',data)},
  files:{readText:()=>request('files.read'),saveText:text=>request('files.write',text)},
  https:url=>request('https',url),render:tree=>request('render',tree),log:text=>request('log',text)
 };
 if(api.version===2){
  api.minorVersion=0;
  api.assets={read:(offset,length)=>request('assets.read',{offset,length})};
  api.background={start:title=>request('tasks.start',title),update:(id,percent)=>request('tasks.update',{id,percent}),finish:id=>request('tasks.finish',id),wait:(id,ms)=>request('tasks.wait',{id,ms})};
  api.plugins={send:(target,body)=>request('plugins.message',{target,body})};
  api.content={publish:(extension,entries)=>request('content.provide',{extension,entries}),
    publishCatalogue:(extension,projects)=>request('content.catalogue',{extension,projects})};
 }
 Object.defineProperty(globalThis,'amber',{value:Object.freeze(api)});
 return async function dispatch(message){
  if(message.type==='permissions'){capabilities=message.value;}
  if(message.type==='init'){capabilities=message.value;return;}
  if(message.type==='reply'){
   const p=pending.get(message.key);if(!p)return;
   pending.delete(message.key);if(message.error)p.fail(Error(message.error));else p.ok(message.value);return;
  }
  if(message.type==='command'){
   const fn=commands.get(message.value.id);if(!fn)throw Error('Command not registered: '+message.value.id);
   await fn(message.value);return;
  }
  for(const fn of listeners.get(message.type)||[])await fn(message.value);
 };
})()

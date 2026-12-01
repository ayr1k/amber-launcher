// SPDX-License-Identifier: MPL-2.0
import variant from '@jitl/quickjs-singlefile-browser-release-sync';
import {newQuickJSWASMModuleFromVariant} from 'quickjs-emscripten-core';

export async function createEngine(bootstrap,entry,grants,send,fault,version=1){
 const module=await newQuickJSWASMModuleFromVariant(variant);
 const runtime=module.newRuntime();
 runtime.setMemoryLimit(16*1024*1024);
 runtime.setMaxStackSize(256*1024);
 let deadline=0;
 runtime.setInterruptHandler(()=>performance.now()>=deadline);
 const vm=runtime.newContext();
 function take(result){
  if(result.error){
   // Never recursively dump guest objects into the host.
   const error=result.error;
   const message=vm.getProp(error,'message');
   const text=vm.typeof(message)==='string'?vm.getString(message).slice(0,300):'Plugin exception';
   message.dispose();error.dispose();throw Error(text);
  }
  return result.value;
 }
 const bridge=vm.newFunction('request',data=>{
  if(vm.typeof(data)!=='string')throw Error('Invalid SDK message');
  const json=vm.getString(data);
  if(json.length>65536)throw Error('MESSAGE_LIMIT');
  send(JSON.parse(json));
 });
 vm.setProp(vm.global,'__send',bridge);bridge.dispose();
 function evaluate(code,file){return take(vm.evalCode(code,file,{type:'global'}));}
 deadline=performance.now()+500;
 const dispatch=evaluate(bootstrap.replace('/*SDK_MAJOR*/1',String(version)),'sdk.js');
 // Capture JSON.parse and a rejection observer before loading guest code.
 const receive=evaluate('(function(parse,then){return (dispatch,json)=>then.call(dispatch(parse(json)),undefined,e=>__fault(String(e).slice(0,300)))})(JSON.parse,Promise.prototype.then)','dispatch.js');
 const failure=vm.newFunction('fault',err=>fault(vm.getString(err).slice(0,300)));
 vm.setProp(vm.global,'__fault',failure);failure.dispose();
 function drain(){
  for(let i=0;i<256&&runtime.hasPendingJob();i++){
   take(runtime.executePendingJobs(1));
   if(performance.now()>=deadline)throw Error('Plugin execution timed out');
  }
  if(runtime.hasPendingJob())throw Error('Plugin microtask budget exceeded');
 }
 function deliver(msg){
  deadline=performance.now()+250;
  const data=vm.newString(JSON.stringify(msg));
  try{take(vm.callFunction(receive,vm.undefined,dispatch,data)).dispose();drain();}finally{data.dispose();}
 }
 deliver({type:'init',value:grants});
 deadline=performance.now()+500;evaluate(entry,'plugin.js').dispose();drain();
 return {deliver,dispose(){receive.dispose();dispatch.dispose();vm.dispose();runtime.dispose();}};
}

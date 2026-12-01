// The listener belongs to the launcher process. Settings only controls enrollment.
import {createServer} from 'node:tls';
import {X509Certificate,createHash,randomBytes,timingSafeEqual} from 'node:crypto';
import {networkInterfaces} from 'node:os';
import {readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {join} from 'node:path';

function local(ip){return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip||'');}
function digest(value){return createHash('sha256').update(value).digest();}
export class LinkPhone{
 constructor(host,port){this.host=host;this.port=port;this.sockets=new Set();this.offer=null;this.lastSeen=0;this.generation=0;}
 path(file){return join(this.host.directory,file);}
 async paired(){try{return (await readFile(this.path('phone.key'))).length===32;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
 async state(){return {paired:await this.paired(),online:!!this.listener&&Date.now()-this.lastSeen<25000,offer:this.offer?.expires>Date.now()?this.offer.url:null};}
 async start(id){
  if(this.listener&&this.id===id)return;
  this.close();
  let pem;try{pem=await readFile(this.path('identity.pem'));}catch(e){if(e.code==='ENOENT')throw Error('请安装新版 AmberLink Windows 依赖。 / Install the updated AmberLink Windows dependency.');throw e;}
  this.pin=new X509Certificate(pem).fingerprint256.replaceAll(':','').toLowerCase();
  const server=createServer({cert:pem,key:pem,minVersion:'TLSv1.2',handshakeTimeout:4000},socket=>this.serve(socket));
  server.maxConnections=8;
  server.on('connection',s=>{const timeout=setTimeout(()=>s.destroy(),10000);timeout.unref();this.sockets.add(s);s.once('close',()=>{clearTimeout(timeout);this.sockets.delete(s);});s.on('error',()=>{});});
  await new Promise((ok,fail)=>{server.once('error',fail);server.listen(this.port,'0.0.0.0',ok);});
  this.listener=server;this.id=id;
  this.watch=setInterval(async()=>{try{const inactive=await this.host.installation()!==id||!this.offer&&!(await this.paired());if(inactive&&this.listener===server)this.close();
   if(this.offer&&Date.now()>=this.offer.expires)this.offer=null;}catch{this.close();}},3000);this.watch.unref();
 }
 async invite(id){
  const ip=Object.values(networkInterfaces()).flat().find(n=>n&&!n.internal&&n.family==='IPv4'&&local(n.address))?.address;
  if(!ip)throw Error('请连接与手机相同的局域网。 / Connect to the same LAN as your phone.');
  await this.start(id);
  const key=randomBytes(16).toString('hex');this.offer={key,expires:Date.now()+180000,url:'amberlink://'+ip+':'+this.port+'/'+this.pin+'/'+key};
 }
 close(){this.generation++;this.id=null;clearInterval(this.watch);this.offer=null;this.lastSeen=0;this.listener?.close();this.listener=null;for(const s of this.sockets)s.destroy();}
 async forget(){this.close();await unlink(this.path('phone.key')).catch(e=>{if(e.code!=='ENOENT')throw e;});await this.host.invalidatePhone();}
 serve(socket){
  if(!local(socket.remoteAddress)&&socket.remoteAddress!=='127.0.0.1'){socket.destroy();return;}
  let buffer=Buffer.alloc(0),mapFrames=0;const opened=Date.now();
  const receive=async chunk=>{
   if(chunk.length+buffer.length>8192){socket.destroy();return;}buffer=Buffer.concat([buffer,chunk]);const end=buffer.indexOf(10);if(end<0)return;
   socket.pause();socket.off('data',receive);let result,keep=false;
   try{
    if(end!==buffer.length-1)throw Error('Invalid frame');
    const req=JSON.parse(buffer.subarray(0,end));buffer=Buffer.alloc(0);
    if(mapFrames&&req.action!=='map.read')throw Error('Invalid map request');
    result={data:await this.dispatch(req,this.id)};
    keep=req.action==='map.read'&&req.keep===true&&++mapFrames<48&&Date.now()-opened<6000;
    if(keep)result.keep=true;
   }
   catch(e){result={error:e.message==='AUTH'?'配对已失效，请重新配对。':e.message==='DENIED'?'此接口未开放，请在启动器设置中授权。':'当前操作不可用，请检查启动器和目标会话。',code:e.message==='AUTH'?'AUTH':e.message==='DENIED'?'DENIED':'UNAVAILABLE'};}
   if(socket.destroyed)return;
   const frame=JSON.stringify(result)+'\n';
   if(!keep){socket.end(frame);return;}
   socket.write(frame,()=>{if(!socket.destroyed){socket.on('data',receive);socket.resume();}});
  };
  socket.on('error',()=>{});socket.on('data',receive);
 }
 async dispatch(req,id){
  const generation=this.generation;
  if(!id||id!==await this.host.installation()||this.id!==id||!this.listener)throw Error('AUTH');
  if(req.action==='pair'){
   if(!this.offer||Date.now()>=this.offer.expires||typeof req.key!=='string'||!timingSafeEqual(digest(req.key),digest(this.offer.key)))throw Error('AUTH');
   this.offer=null;
   const token=randomBytes(32).toString('hex').toUpperCase(),tmp=this.path('phone.key.'+randomBytes(8).toString('hex'));
   try{await writeFile(tmp,digest(token),{flag:'wx',mode:0o600});if(!this.listener||this.id!==id||generation!==this.generation)throw Error('AUTH');await rename(tmp,this.path('phone.key'));}finally{await unlink(tmp).catch(()=>{});}
   this.generation++;await this.host.invalidatePhone();this.lastSeen=Date.now();return {token,name:this.port===47622?'AmberE PC':'AMBER PC'};
  }
  if(typeof req.token!=='string'||req.token.length!==64)throw Error('AUTH');
  const saved=await readFile(this.path('phone.key')).catch(()=>null);
  if(generation!==this.generation||!saved||saved.length!==32||!timingSafeEqual(saved,digest(req.token)))throw Error('AUTH');
  this.lastSeen=Date.now();if(req.action==='connection.status')return {online:true};
  return this.host.phoneRequest(req.action,req.args||{},id);
 }
}

// SPDX-License-Identifier: MPL-2.0
import {lookup} from 'node:dns/promises';
import {request} from 'node:https';
import {isIPv4} from 'node:net';
export function publicV4(ip){
 if(!isIPv4(ip))return false;
 const [a,b,c]=ip.split('.').map(Number);
 return !(a===0||a===10||a===127||a>=224||a===100&&b>=64&&b<=127||
  a===169&&b===254||a===172&&b>=16&&b<=31||a===192&&(b===168||b===0||b===2||b===88&&c===99)||
  a===198&&(b===18||b===19||b===51&&c===100)||a===203&&b===0&&c===113);
}
export async function httpsText(input,domains,signal){
 if(typeof input!=='string'||input.length>2048)throw Error('INVALID_URL');
 const url=new URL(input);
 if(url.protocol!=='https:'||url.port||url.username||url.password||!domains.includes(url.hostname))throw Error('DOMAIN_DENIED');
 // Resolve once; bind the TLS connection to that checked address, retaining SNI.
 const addresses=await lookup(url.hostname,{all:true,family:4});
 signal.throwIfAborted();
 if(!addresses.length||addresses.some(x=>!publicV4(x.address)))throw Error('PRIVATE_NETWORK_DENIED');
 return new Promise((ok,fail)=>{
  const req=request(url,{method:'GET',agent:false,signal,family:4,headers:{accept:'text/plain, application/json','accept-encoding':'identity'},
   lookup:(_host,opts,done)=>opts.all?done(null,[addresses[0]]):done(null,addresses[0].address,4)},res=>{
   if(res.statusCode<200||res.statusCode>=300||!['identity',undefined].includes(res.headers['content-encoding'])){
    res.destroy();fail(Error('HTTP_'+res.statusCode));return;
   }
   let size=0;const chunks=[];
   res.on('data',chunk=>{size+=chunk.length;if(size>32768){req.destroy(Error('RESPONSE_LIMIT'));return;}chunks.push(chunk);});
   res.on('error',fail);res.on('aborted',()=>fail(Error('RESPONSE_ABORTED')));
   res.on('end',()=>ok(Buffer.concat(chunks).toString('utf8')));
  });req.on('error',fail);req.end();
 });
}

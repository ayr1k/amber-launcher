import {open,lstat,realpath,unlink} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {fromFolder,validate,check} from './package.mjs';

const magic=Buffer.from('AMBER2\r\n');
const block=64*1024, maxHeader=5*1024*1024;
export const bulkLimit=64*1024*1024;
const hash=b=>createHash('sha256').update(b).digest('hex');
async function read(fd,size,at){
 const buf=Buffer.alloc(size);let used=0;
 while(used<size){const {bytesRead}=await fd.read(buf,used,size-used,at+used);check(bytesRead,'Incomplete asset');used+=bytesRead;}
 return buf;
}
async function ordinary(path){
 const a=await lstat(path);check(a.isFile()&&!a.isSymbolicLink()&&a.nlink===1,'Expected a regular file');
 const fd=await open(path,'r');try{const b=await fd.stat();check(a.ino===b.ino&&a.dev===b.dev&&b.size===a.size,'File changed');return fd;}catch(e){await fd.close();throw e;}
}
export async function isBulkFile(path){
 const fd=await ordinary(path);try{const b=Buffer.alloc(8);await fd.read(b,0,8,0);return b.equals(magic);}finally{await fd.close();}
}
async function header(fd){
 const pre=await read(fd,12,0);check(pre.subarray(0,8).equals(magic),'Invalid package signature');
 const n=pre.readUInt32LE(8);check(n>0&&n<=maxHeader,'Invalid header size');
 const json=await read(fd,n,12),meta=JSON.parse(json);
 validate(meta.shell);check(meta.shell.manifest.sdk.min===2&&Number.isSafeInteger(meta.size)&&meta.size>0&&meta.size<=bulkLimit,'Invalid bulk size');
 check(Array.isArray(meta.chunks)&&meta.chunks.length===Math.ceil(meta.size/block)&&meta.chunks.every(s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s)),'Invalid asset index');
 check((await fd.stat()).size===12+n+meta.size,'Invalid container length');
 return {meta,offset:12+n,encoded:Buffer.concat([pre,json]),signature:hash(json)};
}
export async function inspectBulk(path,expected){
 const fd=await ordinary(path);try{const h=await header(fd);if(expected)check(h.signature===expected,'Asset index changed');return h;}finally{await fd.close();}
}
export async function verifyBulk(path,output,signal){
 const fd=await ordinary(path);let dest;
 try{
  const h=await header(fd),digest=createHash('sha256');digest.update(h.encoded);
  if(output){dest=await open(output,'wx',0o600);await dest.writeFile(h.encoded);}
  for(let i=0;i<h.meta.chunks.length;i++){
   signal?.throwIfAborted();const chunk=await read(fd,Math.min(block,h.meta.size-i*block),h.offset+i*block);
   check(hash(chunk)===h.meta.chunks[i],'Asset checksum mismatch');digest.update(chunk);if(dest)await dest.writeFile(chunk);
  }
  return {pkg:h.meta.shell,signature:h.signature,digest:digest.digest('hex')};
 }finally{await fd.close();await dest?.close();}
}
export async function readAsset(path,signature,offset,length){
 check(Number.isSafeInteger(offset)&&offset>=0&&Number.isSafeInteger(length)&&length>0&&length<=24576,'Invalid asset range');
 const fd=await ordinary(path);try{
  const h=await header(fd);check(h.signature===signature&&offset+length<=h.meta.size,'Invalid asset range');
  const result=[];let at=offset;
  while(at<offset+length){const i=Math.floor(at/block),start=i*block,chunk=await read(fd,Math.min(block,h.meta.size-start),h.offset+start);
   check(hash(chunk)===h.meta.chunks[i],'Asset checksum mismatch');const end=Math.min(start+chunk.length,offset+length);result.push(chunk.subarray(at-start,end-start));at=end;}
  return Buffer.concat(result).toString('base64');
 }finally{await fd.close();}
}
export async function packBulk(folder,out){
 const root=resolve(folder),shell=await fromFolder(root),path=join(root,'bulk.bin');
 check(await realpath(path)===path,'Invalid asset file');
 const fd=await ordinary(path);let dest,success=false;
 try{
  const size=(await fd.stat()).size;check(size>0&&size<=bulkLimit,'Bulk asset too large');
  const chunks=[];for(let at=0;at<size;at+=block)chunks.push(hash(await read(fd,Math.min(block,size-at),at)));
  const json=Buffer.from(JSON.stringify({shell,size,chunks}));check(json.length<=maxHeader,'Header too large');
  const pre=Buffer.alloc(12);magic.copy(pre);pre.writeUInt32LE(json.length,8);
  dest=await open(out,'wx');await dest.writeFile(pre);await dest.writeFile(json);
  for(let i=0;i<chunks.length;i++){const b=await read(fd,Math.min(block,size-i*block),i*block);check(hash(b)===chunks[i],'Asset changed');await dest.writeFile(b);}
  success=true;
 }finally{await fd.close();if(dest){await dest.close();if(!success)await unlink(out);}}
}

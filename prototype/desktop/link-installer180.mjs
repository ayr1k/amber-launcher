import {createHash} from 'node:crypto';
import {mkdtemp,open,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';

const version='1.8.0',mirrorOrigin='https://amber.ayuki-ayr1k.com';
const indexPath='/mirror/v1/index.json',versionPath='/mirror/v1/amberlink/'+version+'/';
const mirrorRepo='ayr1k/amberLink',maxIndex=1024*1024,maxCompatibility=64000,maxExe=512*1024*1024;
const sha256=/^[a-f0-9]{64}$/;
const installerName='AmberLink-'+version+'-Setup-x64.exe';
// Verified AmberLink 1.8.0 Windows Release asset. The EXE has no Authenticode signature.
const installerSha256='0e6dc561c4fb7aa8171ca43f02efa7fa47be3e3fd0c9c7dbce7ea74576ab7c11';

async function readMirror(path,max,consume,fetcher){
 let response;
 try{
  response=await fetcher(new URL(path,mirrorOrigin),{
   redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(120000),
   headers:{'User-Agent':'AmberLink-setup'},
  });
 }catch{throw Error('Official AmberLink mirror unavailable');}
 if(response.status!==200||response.redirected||!response.body){
  await response.body?.cancel();
  throw Error('Official AmberLink mirror unavailable');
 }
 let size=0;
 for await(const chunk of response.body){
  size+=chunk.byteLength;
  if(size>max)throw Error('Download exceeds limit');
  await consume(chunk);
 }
 return size;
}
async function mirrorJson(path,max,fetcher,expected){
 const chunks=[];
 const size=await readMirror(path,max,chunk=>chunks.push(chunk),fetcher);
 const bytes=Buffer.concat(chunks,size);
 if(expected&&(expected.size!==size||createHash('sha256').update(bytes).digest('hex')!==expected.sha256)){
  throw Error('Compatibility checksum mismatch');
 }
 return JSON.parse(bytes.toString('utf8'));
}
function mirrorAsset(asset,name,maximum){
 const path=versionPath+name;
 if(asset?.path!==path||!Number.isSafeInteger(asset.size)||asset.size<1||asset.size>maximum||
    typeof asset.sha256!=='string'||!sha256.test(asset.sha256)){
  throw Error('Invalid official AmberLink mirror metadata');
 }
 return {path,size:asset.size,sha256:asset.sha256};
}
export async function getLinkInstaller(dir,progress,fetcher=fetch){
 const index=await mirrorJson(indexPath,maxIndex,fetcher);
 if(index?.schema!==1)throw Error('Invalid official AmberLink mirror metadata');
 const product=index.products?.AmberLink,entry=product?.versions?.[version];
 if(!product||!entry)throw Error('Official AmberLink mirror unavailable');
 if(product.repo!==mirrorRepo)throw Error('Invalid official AmberLink mirror metadata');
 const manifest=mirrorAsset(entry.compatibility,'compatibility.json',maxCompatibility);
 const exe=mirrorAsset(entry.files?.[installerName],installerName,maxExe);
 if(exe.sha256!==installerSha256)throw Error('Installer checksum differs from the reviewed release');
 const compatible=await mirrorJson(manifest.path,manifest.size,fetcher,manifest),windows=compatible?.files?.windows;
 if(compatible?.schema!==1||compatible.channel!=='stable'||compatible.version!==version||
    compatible.protocol!==1||compatible.launcherMajor!==1||!Number.isInteger(compatible.launcherMinMinor)||
    compatible.launcherMinMinor<0||compatible.launcherMinMinor>8||
    windows?.name!==installerName||windows.size!==exe.size||windows.sha256!==exe.sha256){
  throw Error('Incompatible AmberLink release');
 }
 const path=join(dir,installerName),fd=await open(path,'wx',0o600),hash=createHash('sha256');
 let size=0;
 try{
  try{
   await readMirror(exe.path,exe.size,async chunk=>{
    await fd.writeFile(chunk);
    hash.update(chunk);
    size+=chunk.byteLength;
    progress(Math.floor(100*size/exe.size));
   },fetcher);
  }finally{await fd.close();}
  if(size!==exe.size||hash.digest('hex')!==exe.sha256){
   throw Error('安装包校验失败 / Installer checksum mismatch');
  }
 }catch(error){
  await rm(path,{force:true}).catch(()=>{});
  throw error;
 }
 return path;
}
const candidate={size:161770512,sha256:'81c3ae82b59c3f8e16f3034caa7c502c35226ee433d9eb48c63c0007ff82f2dd'};
export async function copyCandidate(file,dir,progress){
 const input=await open(file,'r');
 try{
  const stat=await input.stat();
  if(!stat.isFile()||stat.size!==candidate.size)throw Error('候选安装包不匹配 / Candidate installer mismatch');
  const path=join(dir,'AmberLink-1.8.0-rc.1-Setup-x64.exe'),out=await open(path,'wx',0o600);
  const hash=createHash('sha256');let size=0;
  try{for await(const chunk of input.createReadStream({autoClose:false})){
   size+=chunk.length;if(size>candidate.size)throw Error('Candidate size changed');
   await out.writeFile(chunk);hash.update(chunk);progress(Math.floor(100*size/candidate.size));
  }}finally{await out.close();}
  if(size!==candidate.size||hash.digest('hex')!==candidate.sha256)throw Error('候选安装包校验失败 / Candidate installer checksum mismatch');
  return path;
 }finally{await input.close();}
}
export class LinkInstaller{
 phase='idle';percent=0;
 async install(edition,file=null){
  if(this.phase!=='idle'||process.platform!=='win32'||!['amber','ambere'].includes(edition))throw Error('Installation unavailable');
  this.phase='downloading';this.percent=0;let dir;
  try{
   dir=await mkdtemp(join(tmpdir(),'amberlink-setup-'));
   const path=file?await copyCandidate(file,dir,n=>this.percent=n):await getLinkInstaller(dir,n=>this.percent=n);this.phase='installing';
   await new Promise((ok,fail)=>{const child=spawn(path,['--edition',edition],{shell:false});child.once('error',fail);child.once('exit',code=>code===0?ok():fail(Error('Installer exited '+code)));});
  }finally{try{if(dir)await rm(dir,{recursive:true,force:true});}finally{this.phase='idle';this.percent=0;}}
 }
}

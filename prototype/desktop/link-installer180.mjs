import {createHash} from 'node:crypto';
import {mkdtemp,open,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';

const repo='ayr1k/amberLink', version='1.8.0';
const prefix='https://github.com/'+repo+'/releases/download/v'+version+'/';
const origins=new Set(['https://api.github.com','https://github.com','https://release-assets.githubusercontent.com','https://objects.githubusercontent.com']);
const maxExe=512*1024*1024;
async function readUrl(url,max,consume,fetcher){
 const signal=AbortSignal.timeout(120000);
 for(let count=0;count<5;count++){
  const u=new URL(url);
  if(!origins.has(u.origin)||u.username||u.password)throw Error('Untrusted release server');
  const r=await fetcher(u,{redirect:'manual',signal,headers:{'User-Agent':'AmberLink-setup'}});
  if([301,302,303,307,308].includes(r.status)){await r.body?.cancel();url=new URL(r.headers.get('location'),u);continue;}
  if(!r.ok||!r.body){await r.body?.cancel();throw Error('官方发行包暂不可用 / Official release unavailable');}
  let size=0;for await(const chunk of r.body){size+=chunk.length;if(size>max)throw Error('Download exceeds limit');await consume(chunk);}
  return size;
 }
 throw Error('Release redirect limit');
}
async function json(url,max,fetcher,expected){
 const chunks=[];const len=await readUrl(url,max,c=>chunks.push(c),fetcher);const bytes=Buffer.concat(chunks);
 if(expected&&(expected.size!==len||'sha256:'+createHash('sha256').update(bytes).digest('hex')!==expected.digest))throw Error('Compatibility checksum mismatch');
 return JSON.parse(bytes.toString('utf8'));
}
export async function getLinkInstaller(dir,progress,fetcher=fetch){
 const release=await json('https://api.github.com/repos/'+repo+'/releases/tags/v'+version,1024*1024,fetcher);
 if(release.tag_name!=='v'+version||release.draft!==false||release.prerelease!==false)throw Error('Expected stable AmberLink release');
 function asset(name,maximum){
  const found=release.assets.filter(a=>a.name===name);
  const a=found[0];if(found.length!==1||a.browser_download_url!==prefix+name||!/^sha256:[a-f0-9]{64}$/.test(a.digest)||!Number.isSafeInteger(a.size)||a.size<1||a.size>maximum)throw Error('Invalid official release metadata');
  return a;
 }
 const manifest=asset('compatibility.json',16384);
 const compat=await json(manifest.browser_download_url,manifest.size,fetcher,manifest);
 const name='AmberLink-'+version+'-Setup-x64.exe',exe=asset(name,maxExe),file=compat.files?.windows;
 if(compat.schema!==1||compat.protocol!==1||compat.launcherMajor!==1||!Number.isInteger(compat.launcherMinMinor)||compat.launcherMinMinor>8||compat.version!==version||compat.channel!=='stable'||file?.name!==name||'sha256:'+file.sha256!==exe.digest||file.size!==exe.size)throw Error('Incompatible AmberLink release');
 const path=join(dir,name),fd=await open(path,'wx',0o600),hash=createHash('sha256');let bytes=0;
 try{await readUrl(exe.browser_download_url,exe.size,async c=>{await fd.writeFile(c);hash.update(c);bytes+=c.length;progress(Math.floor(100*bytes/exe.size));},fetcher);}finally{await fd.close();}
 if(bytes!==exe.size||'sha256:'+hash.digest('hex')!==exe.digest)throw Error('安装包校验失败 / Installer checksum mismatch');
 return path;
}
const candidate={size:161770512,sha256:'f312c9c443ac4c00cf3ddda918277cd349d9fb82bc167e2faae3ce56c2dc4e15'};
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

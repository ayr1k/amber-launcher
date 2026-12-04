import {exportSource} from './source-archive.mjs';
import {approvedCurseForgePublicBuildBackend} from '../desktop/curseforge-approved180.mjs';
import {directCurseForgeBuildFlag,publicCurseForgeBuildEnvironment,takePublicCurseForgeBuildConfig} from './curseforge-public-client-build180.mjs';
// Build and archive only. There is no publishing operation in this entry point.
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync,readdirSync,statSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const args=process.argv.slice(2),value=flag=>{const i=args.indexOf(flag);return i<0?undefined:args[i+1];};
const publicClient=takePublicCurseForgeBuildConfig(args);
if(publicClient&&(!args.includes('--windows-only')||process.platform!=='win32')){
 throw Error('Public direct packaging requires --windows-only and a Windows build.');
}
const sha=value('--source-sha'),pnpm=value('--pnpm')||process.env.npm_execpath;
if(!/^[a-f0-9]{40}$/.test(sha||'')||!pnpm)throw Error('Use --source-sha EXACT_SHA and --pnpm PATH_TO_PNPM_CJS');
const git=(...a)=>execFileSync('git',a,{cwd:root,encoding:'utf8'}).trim();
if(git('rev-parse','HEAD')!==sha||git('status','--porcelain'))throw Error('Expected clean fixed source');
const pkg=JSON.parse(readFileSync(join(root,'package.json')));
if(!/^\d+\.\d+\.\d+$/.test(pkg.version))throw Error('Stable source version required');
const channel=args.includes('--public')?'public':'local';
if(channel==='public'&&!publicClient)approvedCurseForgePublicBuildBackend();
const run=(...a)=>execFileSync(process.execPath,[pnpm,...a],{cwd:root,stdio:'inherit'});
run('install','--frozen-lockfile');run('exec','install-electron');
const tests=pkg.scripts.test.replace(/^node --test /,'').split(' ');
execFileSync(process.execPath,['--test','--test-concurrency=2',...tests],{cwd:root,stdio:'inherit'});
run('build');run('test:sites');run('release:check');run('desktop:smoke');
if(publicClient){
 execFileSync(process.execPath,[join(root,'scripts/package-editions.mjs'),'--public',directCurseForgeBuildFlag],{
  cwd:root,stdio:'inherit',env:publicCurseForgeBuildEnvironment(publicClient)
 });
}else run(args.includes('--windows-only')?'package:editions':'package:all',...(channel==='public'?['--public']:[]));
const out=join(root,'releases',pkg.version);
exportSource(root,sha,join(out,'source-'+sha+'.zip'));
const files=readdirSync(out).filter(n=>/\.(exe|zip|deb|tar\.gz)$/.test(n)).map(name=>{
 const path=join(out,name);return {name,bytes:statSync(path).size,sha256:createHash('sha256').update(readFileSync(path)).digest('hex')};
});
writeFileSync(join(out,'build-inventory.json'),JSON.stringify({schema:1,sourceSha:sha,version:pkg.version,channel,...(publicClient?{curseForgePublicClientApproval:publicClient.approvalId}:{}),scope:args.includes('--windows-only')?'windows-only':'all-platforms',files},null,2)+'\n');
console.log('VERIFY_ONLY_BUILD_COMPLETE',sha,channel);

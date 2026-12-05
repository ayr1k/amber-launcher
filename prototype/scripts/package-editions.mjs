// SPDX-License-Identifier: MPL-2.0
// Both products are built from this exact source tree. No runtime edition switch.
import {stageJavaVerifier} from './stage-java-verifier.mjs';
import {cp,mkdir,readFile,writeFile,copyFile,access,realpath,lstat,rm} from 'node:fs/promises';
import {resolve,dirname,join,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {EDITION} from '../desktop/edition.mjs';
import {verify as verifySeedEngine} from './verify-seed-engine.mjs';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const pkg=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
import {approvedCurseForgePublicBuildBackend} from '../desktop/curseforge-approved180.mjs';
import {curseForgePublicClientFilename} from '../desktop/curseforge-public-client180.mjs';
import {takePublicCurseForgeBuildConfig} from './curseforge-public-client-build180.mjs';
import {linuxPackagingArguments} from './linux-package-runtime181.mjs';

const publicBuild=process.argv.includes('--public');
const linuxStage=process.argv.includes('--linux-stage');
const targetPlatform=linuxStage?'linux':'win32';
const publicClient=takePublicCurseForgeBuildConfig(process.argv.slice(2),process.env,undefined,targetPlatform);
if(linuxStage && (publicBuild ? !publicClient || process.platform!=='linux' : !process.argv.includes('--stage-only')))
  throw Error('Linux packaging requires either a local stage or the protected native release.');
const crossWindowsDist=process.platform!=='win32' && !publicBuild ? process.env.AMBER_WINDOWS_ELECTRON_DIST : undefined;
if(crossWindowsDist){
 await access(join(crossWindowsDist,'electron.exe'));
 if((await readFile(join(crossWindowsDist,'version'),'utf8')).trim()!==pkg.devDependencies.electron)throw Error('Windows Electron version does not match the lockfile');
}

if(publicClient&&process.platform!==targetPlatform)throw Error('Public direct packaging must run on its target platform.');
const curseForgeBackend=publicBuild&&!publicClient?approvedCurseForgePublicBuildBackend():null;
const {build,Platform,Arch}=await import('electron-builder');
await verifySeedEngine();
const testNotes='LOCAL-TEST-'+pkg.version+'.md';
const provenance={schema:1,version:pkg.version,commit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),taskHead:process.env.AMBER_TASK_HEAD||null,eventSha:process.env.AMBER_EVENT_SHA||null,dirty:!!execFileSync('git',['status','--porcelain'],{cwd:root,encoding:'utf8'}).trim(),channel:process.argv.includes('--public')?'public':'local',workflow:process.env.GITHUB_RUN_ID?`https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`:null,builtAt:new Date().toISOString()};
if(publicClient)provenance.curseForgePublicClientApproval=publicClient.approvalId;
const base=join(root,'releases',pkg.version);
const requested=process.argv.slice(2).filter(x=>!x.startsWith('--'));
const editions=requested.length?requested:(EDITION==='ambere'?['ambere']:['amber','ambere']);
if(editions.some(x=>!['amber','ambere'].includes(x)))throw Error('Expected amber or ambere');
async function run(file,args,cwd){await new Promise((ok,fail)=>{const p=spawn(file,args,{cwd,stdio:'inherit',windowsHide:true,env:{...process.env,ELECTRON_RUN_AS_NODE:''}});p.on('error',fail);p.on('exit',code=>code===0?ok():fail(Error('Build exited '+code)));});}
for(const edition of editions){
 const name=edition==='ambere'?'AmberE':'AMBER',stage=join(base,'stages',name),out=join(base,name);
 // Only remove this product's generated staging directory, never a source or linked directory.
 const stageRoot=join(base,'stages');await mkdir(stageRoot,{recursive:true});
 if((await realpath(stageRoot)).toLowerCase()!==join(await realpath(root),'releases',pkg.version,'stages').toLowerCase())throw Error('Staging must stay inside this workspace');
 try{const entry=await lstat(stage);const canonicalRoot=await realpath(stageRoot),canonicalStage=await realpath(stage);
  if(entry.isSymbolicLink()||!entry.isDirectory()||canonicalStage.toLowerCase()!==join(canonicalRoot,name).toLowerCase())throw Error('Unsafe build staging directory');
  await rm(stage,{recursive:true});
 }catch(e){if(e.code!=='ENOENT')throw e;}
 await mkdir(stage,{recursive:true});
 for(const entry of ['src','desktop','public','build','index.html','vite.config.mjs','LICENSE','THIRD_PARTY_NOTICES.md','RELEASE-ACCEPTANCE.md',testNotes])await cp(join(root,entry),join(stage,entry),{recursive:true,filter:source=>basename(source).toLowerCase()!==curseForgePublicClientFilename});
 await stageJavaVerifier(join(stage,'desktop'),{windows:!linuxStage});
 await copyFile(join(root,'..','CHANGELOG.md'),join(stage,'CHANGELOG.md'));
 const metadata={...pkg,name:edition==='ambere'?'ambere-launcher':pkg.name,description:name+' Minecraft Java launcher',dependencies:{},devDependencies:{}};
 await writeFile(join(stage,'package.json'),JSON.stringify(metadata,null,2));
 await writeFile(join(stage,'desktop/build-provenance.json'),JSON.stringify({...provenance,product:name},null,2));
 await writeFile(join(stage,'desktop/build-channel.mjs'),"export const BUILD_CHANNEL='"+(process.argv.includes('--public')?'public':'local')+"';\n");
 if(edition==='ambere'){
  await rm(join(stage,'desktop/microsoft-skin150.mjs'),{force:true});
  await copyFile(join(root,'editions/ambere/testing.md'),join(stage,'RELEASE-ACCEPTANCE.md'));
  await copyFile(join(root,'editions/ambere/changelog.en.md'),join(stage,'CHANGELOG.md'));
  let source=await readFile(join(stage,'desktop/edition.mjs'),'utf8');await writeFile(join(stage,'desktop/edition.mjs'),source.replace("EDITION = 'amber'","EDITION = 'ambere'"));
  await writeFile(join(stage,'desktop/microsoft-config.mjs'),"// AmberE has no Microsoft application registration.\nexport const MICROSOFT_CLIENT_ID = '';\n");
  let preload=await readFile(join(stage,'desktop/preload.cjs'),'utf8');preload=preload.split('\n').filter(line=>!/^\s*(?:uploadMicrosoftSkin|verifyOwnership|linkOwnership|configureAccount|startMicrosoft|pollMicrosoft|cancelMicrosoft|copyMicrosoft|openMicrosoft):/.test(line)).join('\n');await writeFile(join(stage,'desktop/preload.cjs'),preload);
  for(const kind of ['mark','lockup'])for(const suffix of ['','-mono','-reverse'])await copyFile(join(stage,`public/brand/ambere-${kind}${suffix}.svg`),join(stage,`public/brand/amber-${kind}${suffix}.svg`));
  await copyFile(join(root,'build/ambere.ico'),join(stage,'build/icon.ico'));
  await copyFile(join(root,'build/ambere.png'),join(stage,'public/brand/app-icon.png'));
  for(const file of ['build/installer.nsh','build/installer-preflight.ps1','index.html']){const text=await readFile(join(stage,file),'utf8');await writeFile(join(stage,file),text.replaceAll('AMBER','AmberE').replaceAll('amber-launcher','ambere-launcher'));}
 }
 if(!process.argv.includes('--public'))await copyFile(join(root,testNotes),join(stage,'RELEASE-ACCEPTANCE.md'));
 await rm(join(stage,'desktop/curseforge-build-key.json'),{force:true});
 await rm(join(stage,'desktop/curseforge-approved-backend.json'),{force:true});
 await writeFile(join(stage,'desktop/curseforge-public-client-mode180.mjs'),
  'export const publicCurseForgeClientApprovalId = '+JSON.stringify(publicClient?.approvalId??null)+';\n');
 if(curseForgeBackend)await writeFile(join(stage,'desktop/curseforge-approved-backend.json'),
  JSON.stringify({apiBase:curseForgeBackend,approvalId:process.env.AMBER_CURSEFORGE_PROVIDER_APPROVAL_ID}),{flag:'wx'});
 await run(process.execPath,[join(root,'node_modules/vite/bin/vite.js'),'build','--config',join(stage,'vite.config.mjs')],stage);
 const config={appId:'io.github.ayr1k.'+edition,productName:name,asar:false,npmRebuild:false,electronVersion:pkg.devDependencies.electron,electronDist:crossWindowsDist||join(root,'node_modules/electron/dist'),directories:{output:out,buildResources:join(stage,'build')},files:['desktop/**/*','dist/client/**/*','package.json','LICENSE','THIRD_PARTY_NOTICES.md','!node_modules/**','!desktop/bin/seed-engine-linux-*','!desktop/bin/seed-engine-darwin-*','!desktop/bin/seed-engine-freebsd-*','!desktop/seed-engine134.c','!desktop/vendor/cubiomes/**/*.{c,h}','!desktop/SystemJavaVerifier.cs','!**/*.ttf','!dist/client/assets/sodium.png','!dist/client/assets/lithium.png','!dist/client/assets/iris.png','!dist/client/assets/modmenu.png','!dist/client/assets/fabric-api.png'],extraResources:[{from:join(stage,'desktop/plugin-kit/sdk.d.ts'),to:'app/desktop/plugin-kit/sdk.d.ts'}],extraFiles:[{from:join(root,'PLATFORMS-1.3.5.md'),to:'PLATFORMS-1.3.5.md'},{from:join(stage,'CHANGELOG.md'),to:'CHANGELOG.md'},{from:join(stage,'RELEASE-ACCEPTANCE.md'),to:'RELEASE-ACCEPTANCE.md'}],win:{target:[{target:'nsis',arch:['x64']}],executableName:name,icon:join(stage,'build/icon.ico'),signAndEditExecutable:true},nsis:{oneClick:false,perMachine:false,allowElevation:false,allowToChangeInstallationDirectory:true,createDesktopShortcut:true,createStartMenuShortcut:true,shortcutName:name,deleteAppDataOnUninstall:false,runAfterFinish:false,installerLanguages:['zh_CN','en_US'],displayLanguageSelector:true,include:join(stage,'build/installer.nsh'),installerIcon:join(stage,'build/icon.ico'),uninstallerIcon:join(stage,'build/icon.ico'),artifactName:name+'-${version}-Setup-${arch}.exe'}};
 if(process.argv.includes('--stage-only'))continue;
 const linuxArguments=linuxStage?await linuxPackagingArguments(root,pkg.devDependencies.electron,[edition]):null;
 const clientPath=join(stage,'desktop',curseForgePublicClientFilename);
 const bindingPath=join(stage,'desktop','curseforge-public-client-binding180.mjs');
 try{
  if(publicClient){
   const {binding,...receipt}=publicClient;
   if(binding)await writeFile(bindingPath,'export const publicCurseForgeClientBinding = '+JSON.stringify(binding)+';\n');
   await writeFile(clientPath,JSON.stringify(receipt),{flag:'wx'});
  }
  if(linuxArguments) await run(process.env.AMBER_PYTHON||'python',['-X','utf8',...linuxArguments],root);
  else await build({projectDir:stage,config,targets:Platform.WINDOWS.createTarget('nsis',Arch.x64),publish:'never'});
 }finally{
  if(publicClient)await rm(clientPath,{force:true});
  if(publicClient?.binding)await rm(bindingPath,{force:true});
 }
 if(linuxStage)continue;
 const filename=`${name}-${pkg.version}-Setup-x64.exe`;await access(join(out,filename));await copyFile(join(out,filename),join(base,filename));
 await writeFile(join(base,filename+'.provenance.json'),JSON.stringify({...provenance,product:name},null,2));
 const bytes=await readFile(join(base,filename));await writeFile(join(base,filename+'.sha256'),createHash('sha256').update(bytes).digest('hex')+'  '+filename+'\n');
 console.log('LOCAL_INSTALLER_READY',join(base,filename));
}

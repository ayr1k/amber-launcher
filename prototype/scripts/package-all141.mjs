// SPDX-License-Identifier: MPL-2.0
// Build matching Windows x64 and Linux x64 packages from the same edition stages.
import {readFile,mkdir,access,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';import {fileURLToPath} from 'node:url';import {spawn} from 'node:child_process';
import {directCurseForgeBindingInput,directCurseForgeInput,directCurseForgeBuildFlag} from './curseforge-public-client-build180.mjs';
delete process.env[directCurseForgeInput];
delete process.env[directCurseForgeBindingInput];
if(process.argv.includes(directCurseForgeBuildFlag))throw Error('Public direct packaging is only available through the Windows edition packager.');
const root=fileURLToPath(new URL('..',import.meta.url)),pkg=JSON.parse(await readFile(join(root,'package.json'))),cache=resolve(process.env.AMBER_PLATFORM_CACHE||join(root,'../.qa/platform135-downloads'));
const run=(file,args)=>new Promise((ok,fail)=>{const p=spawn(file,args,{cwd:root,stdio:'inherit',windowsHide:true});p.on('error',fail);p.on('exit',c=>c?fail(Error('Packaging failed: '+c)):ok());});
const flags=process.argv.slice(2), linuxOnly=flags.includes('--linux-only');
await run(process.execPath,[join(root,'scripts/package-editions.mjs'),...flags.filter(flag=>flag!=='--linux-only'),
 ...(linuxOnly?['--stage-only','--linux-stage']:[])]);
await mkdir(cache,{recursive:true});const base=`https://github.com/electron/electron/releases/download/v${pkg.devDependencies.electron}/`;
for(const file of ['SHASUMS256.txt',`electron-v${pkg.devDependencies.electron}-linux-x64.zip`]){try{await access(join(cache,file));}catch{const r=await fetch(base+file);if(!r.ok)throw Error('Runtime download failed: '+r.status);await writeFile(join(cache,file),Buffer.from(await r.arrayBuffer()));}}
await run(process.env.AMBER_PYTHON||'python',['-X','utf8',join(root,'scripts/package-platforms135.py'),'--cache',cache,'--linux-only',...flags.filter(flag=>['amber','ambere'].includes(flag))]);

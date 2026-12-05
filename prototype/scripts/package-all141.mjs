// SPDX-License-Identifier: MPL-2.0
// Build matching Windows x64 and Linux x64 packages from the same edition stages.
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';import {fileURLToPath} from 'node:url';import {spawn} from 'node:child_process';
import {directCurseForgeBindingInput,directCurseForgeInput,directCurseForgeBuildFlag} from './curseforge-public-client-build180.mjs';
import {linuxPackagingArguments} from './linux-package-runtime181.mjs';
delete process.env[directCurseForgeInput];
delete process.env[directCurseForgeBindingInput];
if(process.argv.includes(directCurseForgeBuildFlag))throw Error('Public direct packaging is only available through the Windows edition packager.');
const root=fileURLToPath(new URL('..',import.meta.url)),pkg=JSON.parse(await readFile(join(root,'package.json')));
const run=(file,args)=>new Promise((ok,fail)=>{const p=spawn(file,args,{cwd:root,stdio:'inherit',windowsHide:true});p.on('error',fail);p.on('exit',c=>c?fail(Error('Packaging failed: '+c)):ok());});
const flags=process.argv.slice(2), linuxOnly=flags.includes('--linux-only');
await run(process.execPath,[join(root,'scripts/package-editions.mjs'),...flags.filter(flag=>flag!=='--linux-only'),
 ...(linuxOnly?['--stage-only','--linux-stage']:[])]);
await run(process.env.AMBER_PYTHON||'python',['-X','utf8',...await linuxPackagingArguments(root,pkg.devDependencies.electron,flags.filter(flag=>['amber','ambere'].includes(flag)))]);

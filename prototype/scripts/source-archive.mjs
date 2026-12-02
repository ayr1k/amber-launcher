import {execFileSync} from 'node:child_process';
export function exportSource(checkout,sha,output){
 if(!/^[a-f0-9]{40}$/.test(sha))throw Error('Exact source SHA required');
 const top=execFileSync('git',['rev-parse','--show-toplevel'],{cwd:checkout,encoding:'utf8'}).trim();
 execFileSync('git',['archive','--format=zip','-o',output,sha],{cwd:top});
}

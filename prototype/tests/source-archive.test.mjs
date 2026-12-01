import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {execFileSync} from 'node:child_process';import {unzipSync} from 'fflate';
import {exportSource} from '../scripts/source-archive.mjs';
test('source export invoked from prototype includes repository-level license and docs',t=>{
 const root=mkdtempSync(join(tmpdir(),'amber-source-export-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const repo=join(root,'repo');mkdirSync(join(repo,'prototype'),{recursive:true});mkdirSync(join(repo,'docs'));
 writeFileSync(join(repo,'LICENSE'),'License fixture');writeFileSync(join(repo,'docs','runbook.md'),'Runbook fixture');writeFileSync(join(repo,'prototype','app.js'),'source fixture');
 const git=(...a)=>execFileSync('git',a,{cwd:repo,encoding:'utf8'}).trim();
 git('init');git('add','.');git('-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-m','Fixture');
 const sha=git('rev-parse','HEAD'),out=join(root,'source.zip');
 exportSource(join(repo,'prototype'),sha,out);
 const files=unzipSync(readFileSync(out));assert.ok(files.LICENSE);assert.ok(files['docs/runbook.md']);assert.ok(files['prototype/app.js']);
});

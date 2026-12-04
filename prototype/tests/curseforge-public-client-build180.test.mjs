// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, rmSync, writeFileSync, copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import test from 'node:test';
import {approvedCurseForgeBackend} from '../desktop/curseforge-approved180.mjs';
import {curseKey141} from '../desktop/curseforge-key141.mjs';
import {curseForgePublicClientFilename} from '../desktop/curseforge-public-client180.mjs';
import {directCurseForgeBuildFlag, directCurseForgeInput, publicCurseForgeBuildEnvironment,
  takePublicCurseForgeBuildConfig} from '../scripts/curseforge-public-client-build180.mjs';

const fixture = 'synthetic-public-client-QA-credential-only';
const flags = ['--public',directCurseForgeBuildFlag];
const record = {
  fixture: {
    scope:'amber-and-ambere-windows-public-api-and-edge',
    issuerReference:'synthetic record for offline testing',
    credentialSha256:createHash('sha256').update(fixture).digest('hex')
  }
};
const env = credential => ({AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID:'fixture',[directCurseForgeInput]:credential});
const cleanSystem = () => Object.fromEntries(
  ['PATH','SYSTEMROOT','WINDIR','TEMP','TMP'].flatMap(name=>process.env[name]?[[name,process.env[name]]]:[])
);

test('release input is distinct from the private runtime and backend, fails closed and is consumed before other processes',()=>{
  const unused = env(fixture);
  assert.equal(takePublicCurseForgeBuildConfig(['--public'],unused),null);
  assert.ok(!Object.hasOwn(unused,directCurseForgeInput));
  for(const [selection,inputs,code,approvals] of [
    [flags,{},'CURSEFORGE_PUBLIC_CLIENT_CONFIG',record],
    [flags,env(''),'CURSEFORGE_PUBLIC_CLIENT_CONFIG',record],
    [flags,env(fixture),'CURSEFORGE_PUBLIC_CLIENT_CONFIG',undefined],
    [flags,env('wrong-fingerprint-fixture'),'CURSEFORGE_PUBLIC_CLIENT_CONFIG',record],
    [flags,{...env(fixture),AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID:'unknown'},'CURSEFORGE_PUBLIC_CLIENT_CONFIG',record],
    [flags,{...env(fixture),AMBER_CURSEFORGE_API_KEY:'private-fixture'},'CURSEFORGE_PUBLIC_CLIENT_BUILD_MODE',record],
    [flags,{...env(fixture),AMBER_CURSEFORGE_APPROVED_API_BASE:'https://amber-relay.invalid/api/curseforge/v1/'},'CURSEFORGE_PUBLIC_CLIENT_BUILD_MODE',record],
    [[directCurseForgeBuildFlag],env(fixture),'CURSEFORGE_PUBLIC_CLIENT_BUILD_MODE',record],
    [[...flags,'--stage-only'],env(fixture),'CURSEFORGE_PUBLIC_CLIENT_BUILD_MODE',record],
  ]){
    assert.throws(()=>takePublicCurseForgeBuildConfig(selection,inputs,approvals),error=>{
      assert.equal(error.code,code);
      assert.equal(error.stack.includes(fixture),false);
      return true;
    });
    assert.ok(!Object.hasOwn(inputs,directCurseForgeInput));
  }
  const inputs = env(fixture);
  const config = takePublicCurseForgeBuildConfig(flags,inputs,record);
  assert.deepEqual(config,{schema:1,approvalId:'fixture',credential:fixture});
  assert.ok(!Object.hasOwn(inputs,directCurseForgeInput));
  assert.deepEqual(publicCurseForgeBuildEnvironment(config,{}),env(fixture));
});

test('real Windows packaging entry points fail before dependencies or artifacts when no approval has been committed',()=>{
  const root = fileURLToPath(new URL('..',import.meta.url));
  for(const [file,args,pattern] of [
    ['package-editions.mjs',flags,/lacks a matching issuer-approved/],
    ['release-verify-build.mjs',[...flags,'--windows-only'],/lacks a matching issuer-approved/],
    ['package-all141.mjs',flags,/only available through the Windows edition packager/]
  ]){
    const result = spawnSync(process.execPath,[join(root,'scripts',file),...args],{
      cwd:root,env:{...cleanSystem(),...env(fixture)},encoding:'utf8',windowsHide:true
    });
    assert.equal(result.status,1);
    const output = result.stdout+result.stderr;
    assert.match(output,pattern);
    assert.ok(!output.includes(fixture));
  }
});

test('default runtime preserves private process access and existing backend configuration',t=>{
  const restore = process.env.AMBER_CURSEFORGE_API_KEY;
  process.env.AMBER_CURSEFORGE_API_KEY = 'private-runtime-fixture';
  t.after(()=>{
    if(restore===undefined)delete process.env.AMBER_CURSEFORGE_API_KEY;
    else process.env.AMBER_CURSEFORGE_API_KEY=restore;
  });
  assert.equal(approvedCurseForgeBackend({
    AMBER_CURSEFORGE_APPROVED_API_BASE:'https://amber-relay.invalid/api/curseforge/v1/',
    AMBER_CURSEFORGE_PROVIDER_APPROVAL_ID:'existing-backend-fixture'
  }),'https://amber-relay.invalid/api/curseforge/v1/');
  return curseKey141().then(value=>{assert.equal(value,'private-runtime-fixture');});
});

test('bundled runtime ignores private env and backend and safely rejects lost, corrupt or substituted receipts',t=>{
  const installed = mkdtempSync(join(tmpdir(),'amber-client-runtime-fixture-'));
  t.after(()=>rmSync(installed,{recursive:true,force:true}));
  const tracked = ['curseforge-key141.mjs','curseforge-public-client180.mjs','curseforge-approved180.mjs'];
  for(const name of tracked)copyFileSync(new URL('../desktop/'+name,import.meta.url),join(installed,name));
  writeFileSync(join(installed,'curseforge-public-client-mode180.mjs'),"export const publicCurseForgeClientApprovalId = 'fixture';\n");
  writeFileSync(join(installed,'curseforge-public-client-approvals180.mjs'),
    'export const curseForgePublicClientApprovals = '+JSON.stringify(record)+';\n');
  const key = pathToFileURL(join(installed,'curseforge-key141.mjs')).href;
  const backend = pathToFileURL(join(installed,'curseforge-approved180.mjs')).href;
  const probe = [
    'import assert from "node:assert/strict";',
    'import {curseKey141} from '+JSON.stringify(key)+';',
    'import {approvedCurseForgeBackend} from '+JSON.stringify(backend)+';',
    'assert.equal(approvedCurseForgeBackend(),null);',
    'if(process.argv[1]==="valid"){assert.equal(await curseKey141(),'+JSON.stringify(fixture)+');}',
    'else await assert.rejects(curseKey141(),e=>e.code==="CURSEFORGE_PUBLIC_CLIENT_CONFIG"&&!e.stack.includes('+JSON.stringify(fixture)+'));'
  ].join('\n');
  const probes = [
    ['missing',null],['corrupt','invalid JSON '+fixture],
    ['wrong-id',JSON.stringify({schema:1,approvalId:'unknown',credential:fixture})],
    ['wrong-digest',JSON.stringify({schema:1,approvalId:'fixture',credential:'substituted synthetic credential'})],
    ['valid',JSON.stringify({schema:1,approvalId:'fixture',credential:fixture})]
  ];
  for(const [label,receipt] of probes){
    if(receipt!==null)writeFileSync(join(installed,curseForgePublicClientFilename),receipt);
    const result=spawnSync(process.execPath,['--input-type=module','-e',probe,label],{
      env:{...cleanSystem(),...(label==='valid'?{}:{AMBER_CURSEFORGE_API_KEY:'private-runtime-fixture'}),
        AMBER_CURSEFORGE_APPROVED_API_BASE:'https://amber-relay.invalid/api/curseforge/v1/',
        AMBER_CURSEFORGE_PROVIDER_APPROVAL_ID:'existing-backend-fixture'},
      encoding:'utf8',windowsHide:true
    });
    assert.equal(result.status,0,label);
    assert.equal(result.stdout+result.stderr,'');
  }
  assert.equal(JSON.parse(readFileSync(join(installed,curseForgePublicClientFilename))).approvalId,'fixture');
});

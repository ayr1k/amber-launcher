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
import {directCurseForgeBindingInput, directCurseForgeBuildFlag, directCurseForgeInput, publicCurseForgeBuildEnvironment,
  takePublicCurseForgeBuildConfig} from '../scripts/curseforge-public-client-build180.mjs';

import {assertDirectReleaseProtection,assertReviewedDirectRelease} from '../scripts/curseforge-public-release180.mjs';

const fixture = 'synthetic-public-client-QA-credential-only';
const flags = ['--public',directCurseForgeBuildFlag];
const record = {
  fixture: {
    scope:'amber-and-ambere-windows-public-api-and-edge',
    issuerReference:'synthetic record for offline testing',
    credentialSha256:createHash('sha256').update(fixture).digest('hex')
  }
};
const attested = {fixture:{scope:'amber-and-ambere-windows-public-api-and-edge',
  evidenceSource:'maintainer-attestation',attestedBy:'test-owner',attestedOn:'2026-12-04',issuerReference:null}};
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

test('maintainer attestation requires an independently supplied binding to the exact record and credential',()=>{
  const hash = createHash('sha256').update(fixture).digest('hex');
  const binding = 'fixture:' + hash;
  const disabled = {...env(fixture),[directCurseForgeBindingInput]:binding};
  assert.equal(takePublicCurseForgeBuildConfig([],disabled,attested),null);
  assert.ok(!Object.hasOwn(disabled,directCurseForgeInput));
  assert.ok(!Object.hasOwn(disabled,directCurseForgeBindingInput));

  for (const wrong of [undefined,hash,'other:'+hash,'fixture:'+'0'.repeat(64)]) {
    const inputs = {...env(fixture),[directCurseForgeBindingInput]:wrong};
    assert.throws(()=>takePublicCurseForgeBuildConfig(flags,inputs,attested),error=>{
      assert.equal(error.code,'CURSEFORGE_PUBLIC_CLIENT_CONFIG');
      assert.ok(!error.stack.includes(fixture) && !error.stack.includes(hash));
      return true;
    });
    assert.ok(!Object.hasOwn(inputs,directCurseForgeInput));
    assert.ok(!Object.hasOwn(inputs,directCurseForgeBindingInput));
  }
  const expected = {...env(fixture),[directCurseForgeBindingInput]:binding};
  const config = takePublicCurseForgeBuildConfig(flags,{...expected},attested);
  assert.deepEqual(publicCurseForgeBuildEnvironment(config,{}),expected);
});

test('Linux public packaging requires explicit platform attestation and the same credential binding',()=>{
  const validBinding = 'fixture:' + createHash('sha256').update(fixture).digest('hex');
  const inputs = {...env(fixture),[directCurseForgeBindingInput]:validBinding};
  const linuxApproved = {fixture:{...attested.fixture,linuxAttestation:{attestedBy:'test-owner',attestedOn:'2026-12-05'}}};
  assert.throws(()=>takePublicCurseForgeBuildConfig(flags,{...inputs},attested,'linux'),{code:'CURSEFORGE_PUBLIC_CLIENT_CONFIG'});
  assert.equal(takePublicCurseForgeBuildConfig(flags,{...inputs},linuxApproved,'linux').credential,fixture);
  assert.throws(()=>takePublicCurseForgeBuildConfig(flags,{...env(fixture)},linuxApproved,'linux'),{code:'CURSEFORGE_PUBLIC_CLIENT_CONFIG'});
  assert.throws(()=>takePublicCurseForgeBuildConfig(flags,{...inputs},linuxApproved,'darwin'),{code:'CURSEFORGE_PUBLIC_CLIENT_CONFIG'});
});

test('real Windows packaging entry points fail before dependencies or artifacts when no approval has been committed',()=>{
  const root = fileURLToPath(new URL('..',import.meta.url));
  for(const [file,args,pattern] of [
    ['package-editions.mjs',flags,/lacks a matching reviewed/],
    ['release-verify-build.mjs',[...flags,'--windows-only'],/lacks a matching reviewed/],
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
  const tracked = ['curseforge-key141.mjs','curseforge-public-client180.mjs','curseforge-approved180.mjs',
    'curseforge-public-client-binding180.mjs'];
  for(const name of tracked)copyFileSync(new URL('../desktop/'+name,import.meta.url),join(installed,name));
  writeFileSync(join(installed,'curseforge-public-client-mode180.mjs'),"export const publicCurseForgeClientApprovalId = 'fixture';\n");
  const approval=process.platform==='linux' ? {fixture:{...attested.fixture,
    linuxAttestation:{attestedBy:'test-owner',attestedOn:'2026-12-05'}}} : record;
  writeFileSync(join(installed,'curseforge-public-client-approvals180.mjs'),
    'export const curseForgePublicClientApprovals = '+JSON.stringify(approval)+';\n');
  if (process.platform==='linux') {
    const binding='fixture:'+createHash('sha256').update(fixture).digest('hex');
    writeFileSync(join(installed,'curseforge-public-client-binding180.mjs'),
      'export const publicCurseForgeClientBinding = '+JSON.stringify(binding)+';\n');
  }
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


test('direct release preflight accepts exactly the reviewed manual source and complete authorization record',()=>{
  const sha = 'a'.repeat(40);
  const dispatch = {GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REPOSITORY:'ayr1k/amber-launcher',
    GITHUB_REF:'refs/heads/main',GITHUB_REF_TYPE:'branch',GITHUB_SHA:sha,GITHUB_WORKFLOW_SHA:sha,
    EXPECTED_SOURCE_SHA:sha,AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID:'fixture'};
  assert.equal(assertReviewedDirectRelease(dispatch,sha,false,record),sha);
  assert.equal(assertReviewedDirectRelease(dispatch,sha,false,attested),sha);
  for (const override of [
    {GITHUB_EVENT_NAME:'pull_request'}, {GITHUB_EVENT_NAME:'pull_request_target'},
    {GITHUB_EVENT_NAME:'push'}, {GITHUB_REPOSITORY:'someone-fork/amber-launcher'},
    {GITHUB_REF:'refs/heads/codex/preview'}, {GITHUB_REF:'refs/tags/main',GITHUB_REF_TYPE:'tag'},
    {GITHUB_WORKFLOW_SHA:'b'.repeat(40)}, {GITHUB_SHA:'b'.repeat(40)},
    {EXPECTED_SOURCE_SHA:'not-a-full-commit'}
  ]) assert.throws(()=>assertReviewedDirectRelease({...dispatch,...override},sha,false,record),/clean checkout/);
  assert.throws(()=>assertReviewedDirectRelease(dispatch,'b'.repeat(40),false,record),/clean checkout/);
  assert.throws(()=>assertReviewedDirectRelease(dispatch,sha,true,record),/clean checkout/);
  for (const approvals of [{}, {fixture:{...record.fixture,issuerReference:''}},
    {fixture:{...record.fixture,credentialSha256:'not-a-digest'}},
    {fixture:{...record.fixture,scope:'private-use-only'}},
    {fixture:{...attested.fixture,issuerReference:'pretend-issuer'}},
    {fixture:{...attested.fixture,credentialSha256:'0'.repeat(64)}},
    {fixture:{...attested.fixture,attestedBy:''}}]) {
    assert.throws(()=>assertReviewedDirectRelease(dispatch,sha,false,approvals),/complete authorization record/);
  }
});

test('release protection requires current main, environment reviewers and an exact branch rule',async()=>{
  const sha = 'a'.repeat(40);
  const responses = {
    '/branches/main':{commit:{sha}},
    '/environments/amber-release-build':{name:'amber-release-build',can_admins_bypass:false,
      protection_rules:[{type:'required_reviewers',reviewers:[{type:'User',reviewer:{id:1}}]}],
      deployment_branch_policy:{custom_branch_policies:true}},
    '/environments/amber-release-build/deployment-branch-policies':{total_count:1,branch_policies:[{name:'main',type:'branch'}]}
  };
  const envPoint = '/environments/amber-release-build';
  const policyPoint = envPoint + '/deployment-branch-policies';
  const makeFetch = (changes = {}, token) => async (address,options) => {
    const url = new URL(address);
    assert.equal(url.origin,'https://api.github.com');
    assert.ok(url.pathname.startsWith('/repos/ayr1k/amber-launcher/'));
    assert.equal(options.redirect,'error');
    assert.equal(options.credentials,'omit');
    assert.equal(options.headers.Authorization,token ? 'Bearer ' + token : undefined);
    const route = url.pathname.slice('/repos/ayr1k/amber-launcher'.length);
    const response = (Object.hasOwn(changes,route) ? changes : responses)[route];
    assert.notEqual(response,undefined);
    return response===null ? new Response(null,{status:404}) : Response.json(response);
  };
  await assertDirectReleaseProtection(sha,makeFetch());
  const token = 'synthetic-github-read-token';
  await assertDirectReleaseProtection(sha,makeFetch({},token),token);
  await assert.rejects(assertDirectReleaseProtection(sha,makeFetch({[envPoint]:null},token),token),
    error=>error.message.includes('environment: HTTP 404')&&!error.message.includes(token));
  await assert.rejects(assertDirectReleaseProtection(sha,makeFetch({'/branches/main':{commit:{sha:'b'.repeat(40)}}})),/no longer the main/);
  await assert.rejects(assertDirectReleaseProtection(sha,makeFetch({[envPoint]:null})),/verify current GitHub release protection/);
  for (const changes of [
    {[envPoint]:{...responses[envPoint],can_admins_bypass:true}},
    {[envPoint]:{...responses[envPoint],protection_rules:[{type:'required_reviewers',reviewers:[]}]}},
    {[envPoint]:{...responses[envPoint],deployment_branch_policy:{custom_branch_policies:false}}},
    {[policyPoint]:{total_count:1,branch_policies:[{name:'main',type:'tag'}]}},
    {[policyPoint]:{total_count:1,branch_policies:[{name:'*',type:'branch'}]}},
    {[policyPoint]:{total_count:2,branch_policies:[{name:'main',type:'branch'},{name:'preview',type:'branch'}]}}
  ]) {
    await assert.rejects(assertDirectReleaseProtection(sha,makeFetch(changes)),/needs environment reviewers/);
  }
});

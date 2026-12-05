// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {appendFile,mkdtemp,readFile,stat,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {exportSource} from './source-archive.mjs';

const env=process.env;
const version='1.8.1';
const tag='v'+version+'-windows-linux';
const products=[
  {name:'AMBER',repo:'ayr1k/amber-launcher',sha:env.EXPECTED_SOURCE_SHA},
  {name:'AmberE',repo:'ayr1k/AmberE',sha:env.AMBERE_RELEASE_SOURCE_SHA}
];
const root=resolve('releases',version);
const api='https://api.github.com';
const run=env.GITHUB_RUN_ID;
const snapshot=join(env.RUNNER_TEMP||'.','amber-181-installers.json');
const platformFiles=['Setup-x64.exe','linux-x64.deb'];
const suffix=process.platform==='win32'?platformFiles[0]:platformFiles[1];
const prefix=product=>product.name+'-'+version+'-';
const releasePath=product=>api+'/repos/'+product.repo+'/releases';
const runUrl='https://github.com/ayr1k/amber-launcher/actions/runs/'+run;
const label='Protected build '+run;
const token=env.AMBER_RELEASE_DRAFT_TOKEN;
delete env.AMBER_RELEASE_DRAFT_TOKEN;

function guard() {
  assert.equal(env.GITHUB_ACTIONS,'true');
  assert.equal(env.RUNNER_ENVIRONMENT,'github-hosted');
  assert.equal(env.GITHUB_EVENT_NAME,'workflow_dispatch');
  assert.equal(env.GITHUB_REPOSITORY,'ayr1k/amber-launcher');
  assert.equal(env.GITHUB_REF,'refs/heads/main');
  assert.equal(env.GITHUB_SHA,products[0].sha);
  assert.equal(env.GITHUB_WORKFLOW_SHA,env.GITHUB_SHA);
  assert.match(run??'',/^[1-9]\d*$/);
  assert.equal(env.AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID,'amber-cf-windows-owner-2026-12-04');
  for (const product of products) assert.match(product.sha??'',/^[a-f0-9]{40}$/);
  for (const key of ['AMBER_CURSEFORGE_PUBLIC_CLIENT_CREDENTIAL',
    'AMBER_CURSEFORGE_PUBLIC_CLIENT_BINDING','AMBER_CURSEFORGE_API_KEY']) assert.ok(!Object.hasOwn(env,key));
}

async function verifyAmberESource() {
  const source=products[1];
  const response=await fetch('https://raw.githubusercontent.com/'+source.repo+'/'+source.sha+'/RELEASE-SOURCE.json',
    {redirect:'error',signal:AbortSignal.timeout(20000)});
  assert.ok(response.ok,'AmberE source projection is unavailable');
  const record=await response.json();
  assert.equal(record.product,source.name);
  assert.equal(record.version,version);
  assert.equal(record.upstreamCommit,products[0].sha);
}

async function request(url,{method='GET',json,file,allowed=[]}={}) {
  const host=new URL(url).origin;
  assert.ok(host===api||host==='https://uploads.github.com');
  const headers={Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
  const options={method,headers,redirect:'error',signal:AbortSignal.timeout(180000)};
  if (json) {
    headers['Content-Type']='application/json';
    options.body=JSON.stringify(json);
  }
  if (file) {
    headers['Content-Type']='application/octet-stream';
    headers['Content-Length']=String(file.size);
    options.body=createReadStream(file.path);
    options.duplex='half';
  }
  const response=await fetch(url,options);
  if (allowed.includes(response.status)) return null;
  if (!response.ok) throw Error('GitHub release operation failed (HTTP '+response.status+')');
  return response.json();
}

async function fileIdentity(path,name) {
  const size=(await stat(path)).size;
  assert.ok(size>0,'Empty release asset');
  const hash=createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return {path,name,size,digest:'sha256:'+hash.digest('hex')};
}

async function acceptanceFiles(product) {
  const name=prefix(product)+suffix;
  const installer=await fileIdentity(join(root,name),name);
  const provenance=await fileIdentity(join(root,name+'.provenance.json'),name+'.provenance.json');
  const receipt=JSON.parse(await readFile(provenance.path,'utf8'));
  assert.equal(receipt.version,version);
  assert.equal(receipt.product,product.name);
  assert.equal(receipt.channel,'public');
  assert.equal(receipt.dirty,false);
  assert.equal(receipt.commit,products[0].sha);
  assert.equal(receipt.taskHead,products[0].sha);
  assert.equal(receipt.workflow,runUrl);
  assert.equal(receipt.curseForgePublicClientApproval,env.AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID);
  return [installer,provenance];
}

function releaseNotes(product) {
  return [
    '## 1.8.1 · Windows x64 / Linux x64',
    '',
    'Windows x64 与 Debian / Ubuntu Linux x64 恢复常规双平台发布。减少安装包内冗余文件，优化启动及下载流程。内容下载列表在小窗口内显示更多项目，只有列表本身滚动。',
    '',
    'Windows 从旧版升级时请运行同版别 Setup，Linux 请用软件包管理器安装同版别 DEB。macOS 有限支持和 FreeBSD 历史实验包可从 1.7.12 获取。',
    '',
    'Regular Windows x64 and Debian / Ubuntu Linux x64 releases resume. This release reduces package contents and improves startup and downloads. The catalog fits more items in smaller windows and scrolls within the list.',
    '',
    'To upgrade, run the Setup or install the DEB for your edition. Limited macOS support and archived FreeBSD packages are available from 1.7.12.',
    '',
    'Source: '+product.sha+' | [Protected acceptance]('+runUrl+')'
  ].join('\n');
}

async function findDraft(product,create=false) {
  const endpoint=releasePath(product);
  const checkTag=async candidate=>request(api+'/repos/'+product.repo+'/git/ref/tags/'+candidate,{allowed:[404]});
  assert.equal(await checkTag('v'+version),null,'Numeric release tag would affect legacy clients');
  const tagRef=await checkTag(tag);
  if (tagRef) assert.equal(tagRef.object?.sha,product.sha,'Qualified tag points to different source');
  for (let attempt=0;attempt<2;attempt++) {
    const releases=await request(endpoint+'?per_page=100');
    assert.ok(releases.length<100,'Release inventory requires pagination');
    assert.ok(!releases.some(release=>release.tag_name.toLowerCase()==='v'+version));
    const matches=releases.filter(release=>release.tag_name.toLowerCase()===tag);
    assert.ok(matches.length<=1,'Duplicate qualified release');
    let draft=matches[0];
    if (!draft&&create) draft=await request(endpoint,{method:'POST',allowed:[409,422],json:{
      draft:true,prerelease:false,make_latest:'false',name:product.name+' '+version+' (Windows and Linux)',
      tag_name:tag,target_commitish:product.sha,body:releaseNotes(product)
    }});
    if (!draft) continue;
    assert.ok(draft.draft&&!draft.prerelease&&draft.published_at===null,'Expected an unpublished release draft');
    assert.equal(draft.target_commitish,product.sha,'Release source changed');
    assert.equal(draft.tag_name,tag);
    assert.equal(draft.body,releaseNotes(product),'Draft belongs to a different build');
    return draft;
  }
  throw Error('Unable to locate the exact draft for '+product.name);
}

function assertAsset(asset,expected) {
  assert.equal(asset.name,expected.name);
  assert.equal(asset.state,'uploaded');
  assert.equal(asset.label,label);
  assert.match(asset.digest??'',/^sha256:[0-9a-f]{64}$/);
  assert.ok(Number.isSafeInteger(asset.size)&&asset.size>0);
  if (expected.digest) {
    assert.equal(asset.digest,expected.digest);
    assert.equal(asset.size,expected.size);
  }
}

async function upload(product,draft,file) {
  const existing=(await request(releasePath(product)+'/'+draft.id+'/assets?per_page=100')).find(asset=>asset.name===file.name);
  if (existing) return assertAsset(existing,file);
  const uploadUrl='https://uploads.github.com/repos/'+product.repo+'/releases/'+draft.id+'/assets?'+
    new URLSearchParams({name:file.name,label});
  assertAsset(await request(uploadUrl,{method:'POST',file}),file);
}

async function seal(product) {
  const draft=await findDraft(product);
  const assets=await request(releasePath(product)+'/'+draft.id+'/assets?per_page=100');
  const names=platformFiles.flatMap(platform=>[prefix(product)+platform,prefix(product)+platform+'.provenance.json']);
  const sourceName=prefix(product)+'source.zip',checksumName='SHA256SUMS.txt';
  assert.ok(assets.every(asset=>[...names,sourceName,checksumName].includes(asset.name)),'Unexpected assets in release draft');
  for (const name of names) {
    const asset=assets.find(item=>item.name===name);
    assert.ok(asset,'Missing accepted installer or provenance');
    assertAsset(asset,{name});
  }
  const temp=await mkdtemp(join(env.RUNNER_TEMP,'amber-181-release-'));
  let checkout=process.cwd();
  if (product.name==='AmberE') {
    checkout=join(temp,'ambere');
    const git=(...args)=>execFileSync('git',args,{stdio:['ignore','pipe','pipe']});
    git('init',checkout);
    git('-C',checkout,'fetch','--depth=1','https://github.com/'+product.repo+'.git',product.sha);
  }
  const zip=join(temp,sourceName);
  exportSource(checkout,product.sha,zip);
  const source=await fileIdentity(zip,sourceName);
  await upload(product,draft,source);
  const checksumFile=join(temp,checksumName);
  const sums=names.map(name=>assets.find(asset=>asset.name===name)).concat(source)
    .map(asset=>asset.digest.slice(7)+'  '+asset.name).join('\n')+'\n';
  await writeFile(checksumFile,sums,{flag:'wx'});
  await upload(product,draft,await fileIdentity(checksumFile,checksumName));
  await appendFile(env.GITHUB_STEP_SUMMARY,'\n'+product.name+' draft '+draft.html_url+'\n\n'+sums+'\n');
}

try {
  guard();
  const mode=process.argv[2];
  if (mode==='--check-source') {
    await verifyAmberESource();
  } else if (mode==='--snapshot'||mode==='--stage') {
    const files=await Promise.all(products.map(acceptanceFiles));
    const receipt=JSON.stringify(files);
    if (mode==='--snapshot') {
      await writeFile(snapshot,receipt,{flag:'wx'});
    } else {
      assert.ok(token,'Protected draft writer is unavailable');
      assert.equal(receipt,await readFile(snapshot,'utf8'),'Installer or provenance bytes changed during acceptance');
      for (const [index,product] of products.entries()) {
        const draft=await findDraft(product,true);
        for (const file of files[index]) await upload(product,draft,file);
      }
    }
  } else if (mode==='--seal') {
    assert.ok(token,'Protected draft writer is unavailable');
    await verifyAmberESource();
    for (const product of products) await seal(product);
  } else throw Error('Unknown staging operation');
} catch (error) {
  console.error(error.code==='ERR_ASSERTION'?'Release identity check failed: '+error.message:'Release draft operation failed.');
  process.exitCode=1;
}


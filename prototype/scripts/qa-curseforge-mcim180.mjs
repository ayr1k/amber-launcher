// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createRequire} from 'node:module';
import {createHash, randomUUID} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {access, copyFile, lstat, mkdir, mkdtemp, readFile, readdir, realpath, writeFile} from 'node:fs/promises';
import {dirname, join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {promisify} from 'node:util';
import {_electron} from 'playwright-core';
import {qualifyRecentSample} from './qa-mcim-recent180.mjs';

const run = promisify(execFile);
const allowedEnvironment = () => Object.fromEntries(
  ['SYSTEMROOT','WINDIR','SYSTEMDRIVE','COMSPEC','TEMP','TMP','PATH','PATHEXT','APPDATA','LOCALAPPDATA','USERPROFILE','HOMEDRIVE','HOMEPATH',
   'PROGRAMDATA','ALLUSERSPROFILE','PROGRAMFILES','PROGRAMFILES(X86)','PSMODULEPATH','PROCESSOR_ARCHITECTURE']
    .flatMap(name=>process.env[name] ? [[name,process.env[name]]] : [])
);
const filename = 'appleskin-neoforge-mc1.21-3.0.9.jar';
const relative = 'mods/' + filename;
const officialHost = 'amber.ayuki-ayr1k.com';
const sha1 = '81cf0e668f991f83ac8820c386fbd6c9c3602246';
const sha256 = '38b48dd6231341c9f964ce6e42c57ec866c6cc8f72bec938390a59bafb3922df';
const digest = (algorithm, bytes) => createHash(algorithm).update(bytes).digest('hex');
const matched = row => row.relative === relative && row.enabled === true;
let phase = 'hosted runner guard';

async function assertFile(path) {
  const bytes = await readFile(path);
  verifyBytes(bytes);
}

function verifyBytes(bytes) {
  assert.equal(bytes.length, 75804);
  assert.equal(digest('sha1', bytes), sha1);
  assert.equal(digest('sha256', bytes), sha256);
}

// Use the author's public release solely to exercise the independent local picker.
async function authorImportSeed(destination) {
  const release = 'https://github.com/squeek502/AppleSkin/releases/download/v3.0.9/' + filename;
  const options = {redirect:'manual',credentials:'omit',signal:AbortSignal.timeout(12000)};
  let response = await fetch(release,options);
  if (response.status===302) {
    const url = new URL(response.headers.get('location'));
    assert.equal(url.origin,'https://release-assets.githubusercontent.com');
    assert.equal(url.username + url.password + url.hash,'');
    await response.body?.cancel();
    response = await fetch(url,options);
  }
  assert.equal(response.status,200);
  const chunks = [];
  let length = 0;
  for await (const bytes of response.body) {
    length += bytes.byteLength;
    assert.ok(length<=75804);
    chunks.push(bytes);
  }
  const bytes = Buffer.concat(chunks);
  verifyBytes(bytes);
  await writeFile(destination,bytes);
  console.log('AUTHOR_IMPORT_SEED_VERIFIED ' + sha256);
}

async function install(temp, product) {
  const target = join(temp, product, 'program');
  await mkdir(target, {recursive:true});
  const installer = join(process.cwd(), 'releases', '1.8.0', product + '-1.8.0-Setup-x64.exe');
  const sidecar = JSON.parse(await readFile(installer + '.provenance.json', 'utf8'));
  assert.equal(sidecar.commit, process.env.AMBER_TASK_HEAD);
  assert.equal(sidecar.product, product);
  assert.equal(sidecar.channel, 'local');
  await run('pwsh', ['-NoProfile','-Command', [
    "$p = Start-Process -FilePath $env:AMBER_QA_INSTALLER -ArgumentList ('/S /currentuser /D=' + $env:AMBER_QA_TARGET) -Wait -PassThru -WindowStyle Hidden;",
    'exit $p.ExitCode'
  ].join(' ')], {env:{...allowedEnvironment(), AMBER_QA_INSTALLER:installer, AMBER_QA_TARGET:target}, windowsHide:true, timeout:90000});
  const app = join(target, 'resources', 'app');
  assert.deepEqual(JSON.parse(await readFile(join(app,'desktop','build-provenance.json'),'utf8')), sidecar);
  await assert.rejects(access(join(app,'desktop','curseforge-build-key.json')), {code:'ENOENT'});
  return join(target, product + '.exe');
}

async function useProfile(temp, product, executablePath, label, test, fixtureEnvironment = {}, reopenId) {
  const profile = join(temp, product, label);
  const library = join(profile, 'library');
  const id = reopenId ?? randomUUID(), directory = join(library, 'instances', id);
  if (!reopenId) {
    await mkdir(join(directory,'mods'), {recursive:true});
    await mkdir(join(profile,'local'));
    const metadata = JSON.stringify({id:'1.21.1',javaVersion:{majorVersion:21}});
    await writeFile(join(directory,'version.json'), metadata);
    await writeFile(join(directory,'instance.json'), JSON.stringify({schema:1,id,game:'1.21.1',loader:'neoforge',
      name:'QA 1.21.1 NeoForge',status:'installed',icon:'grass',metadataSha1:digest('sha1',metadata),
      createdAt:new Date().toISOString()}));
    await writeFile(join(profile,'storage.json'), JSON.stringify({schema:1,path:library,onboarded:true}));
  }
  const env = {...allowedEnvironment(),AMBER_SMOKE_ROOT:profile,LOCALAPPDATA:join(profile,'local'),...fixtureEnvironment};
  const offlineFixture = Boolean(fixtureEnvironment.AMBER_QA_DIRECT_DATA);
  const hostRules = offlineFixture?'MAP * ~NOTFOUND, EXCLUDE localhost':'MAP *.ayuki-ayr1k.com ~NOTFOUND, MAP ayuki-ayr1k.com ~NOTFOUND';
  phase = product + ' ' + label + ' packaged launch';
  const app = await _electron.launch({executablePath, env, chromiumSandbox:true, timeout:30000,
    args:['--qa-ui','--host-resolver-rules='+hostRules]});
  const child = app.process();
  let leaked = false;
  if (offlineFixture) for (const stream of [child.stdout,child.stderr]) {
    let tail = '';
    stream?.on('data',chunk => {
      const value = tail + chunk.toString('utf8');
      leaked ||= /AMBER_QA_FAKE_[a-f0-9-]{36}/i.test(value);
      tail = value.slice(-60);
    });
  }
  let completed = false;
  try {
    phase = product + ' ' + label + ' main window';
    // The first BrowserWindow is a loading overlay that closes on startup.
    let page;
    for (let i=0; i<150 && !page; i++) {
      page = app.windows().find(window => window.url().startsWith('amber://app/'));
      if (!page) await wait(100);
    }
    assert.ok(page, 'The launcher content window did not open');
    page.setDefaultTimeout(16000);
    await page.waitForFunction(() => !!window.amberDesktop?.contentSearch);
    phase = product + ' ' + label + ' language and edition';
    await page.evaluate(async () => {
      const api = window.amberDesktop;
      await api.saveSettings({...await api.settings(), language:'en-US'});
    });
    await page.reload();
    assert.equal(await page.locator('.desktop-app').getAttribute('data-edition'),product.toLowerCase());
    phase = product + ' ' + label + ' content entry point';
    await page.locator('.primary-nav').getByRole('button',{name:/^(Downloads|Content download)$/}).click();
    await test({app,page,id,directory});
    completed = true;
  } finally {
    await Promise.race([app.close().catch(() => {}),wait(5000,undefined,{ref:false})]);
    if (child.exitCode === null && child.signalCode === null) child.kill();
    if (leaked) {
      console.error(product + ' QA_CREDENTIAL_LOG_SCAN_FAILED');
      if (completed) assert.fail('QA credential leaked into launcher output');
    }
  }
}

async function waitForCommit(page, id, directory, kind, matcher, sample) {
  for (let i=0; i<100; i++) {
    const {job,rows} = await page.evaluate(async ({id,kind}) => {
      const api = window.amberDesktop;
      const [status,rows] = await Promise.all([api.status(id),api.contentList(id)]);
      return {job:status.jobs.filter(row => row.kind===kind && row.instanceId===id).at(-1),rows};
    },{id,kind});
    if (job?.state==='done') {
      const manifest = JSON.parse(await readFile(join(directory,'content.json'),'utf8'));
      assert.match(manifest.updateId,/^[a-f\d-]{36}$/i);
      const transaction = JSON.parse(await readFile(join(directory,'content-updates',manifest.updateId,'record.json'),'utf8'));
      assert.equal(transaction.state,'done');
      assert.equal(transaction.id,manifest.updateId);
      assert.ok(transaction.next.some(matcher));
      assert.ok(manifest.files.some(matcher));
      await assert.rejects(lstat(join(directory,'content-update.json')),{code:'ENOENT'});
      assert.ok(rows.some(row => matcher(row) && row.managed && !row.missing));
      const file = join(directory,'mods',sample?.filename ?? filename);
      if (sample) {
        const content = await readFile(file);
        assert.equal(content.length,sample.bytes);
        assert.equal(digest('sha1',content),sample.sha1);
      } else {
        await assertFile(file);
      }
      console.log('CONTENT_COMMIT_VERIFIED ' + JSON.stringify({kind,updateId:transaction.id,bytes:(await lstat(file)).size,filename:sample?.filename ?? filename}));
      return file;
    }
    if (job && job.state!=='running') throw Error('The content task terminated without committing');
    await wait(300);
  }
  throw Error('The content transaction did not commit before deadline');
}

async function online({page,id,directory}, product, sample) {
  const {title,versionTitle} = sample;
  phase = product + ' enter approved sample query';
  await page.locator('.store-search input').fill(title);
  phase = product + ' MCIM provider selection';
  const provider = page.getByRole('combobox',{name:/^Content platform/});
  await provider.press('ArrowDown');
  await provider.press('End');
  await provider.press('Enter');
  assert.equal((await provider.innerText()).trim(),'CurseForge (MCIM)');
  console.log(product + '/1.8.0 MCIM_SELECTED');
  phase = product + ' live catalogue';
  const hit = page.locator('.store-results article').filter({has:page.getByRole('heading',{name:title,exact:true})});
  const status = await page.waitForFunction(expectedTitle => {
    const detail = document.querySelector('.content-store > .problem-notice pre')?.textContent ?? '';
    if (detail) {
      const http = /MCIM catalogue HTTP ([0-9]{3})/.exec(detail)?.[1];
      if (http) return 'HTTP ' + http;
      if (detail.includes('freshness')) return 'freshness unverified';
      if (detail.includes('is unavailable')) return 'unavailable';
      return 'request failed';
    }
    const source = [...document.querySelectorAll('.content-store .browse-list .muted')]
      .some(element => element.textContent.includes('Metadata source') && element.textContent.includes('mod.mcimirror.top'));
    const rows = [...document.querySelectorAll('.content-store .store-results article h3')];
    if (source) return rows.some(row => row.textContent.trim()===expectedTitle) ? 'hit' : 'sample missing';
    return null;
  },title);
  const outcome = await status.jsonValue();
  if (outcome!=='hit') throw Error('Live catalogue ' + outcome);
  await page.getByText(/Metadata source.*mod\.mcimirror\.top/).waitFor();
  await page.getByRole('button',{name:'Search on CurseForge ↗',exact:true}).waitFor();
  console.log(product + '/1.8.0 MCIM_SEARCH_OK ' + sample.projectId);
  phase = product + ' NeoForge version selection';
  await hit.locator('button.secondary').click();
  await page.locator('.project-detail').getByRole('heading',{name:title,exact:false}).waitFor();
  const picker = page.locator('.project-detail .native-section .select-trigger');
  if (!(await picker.innerText()).includes(versionTitle)) {
    await picker.click();
    await page.locator('.project-detail .select-popup:popover-open [role=option]').filter({hasText:versionTitle}).click();
  }
  assert.ok((await picker.innerText()).includes(versionTitle));
  phase = product + ' authorized CDN installation';
  await page.getByRole('button',{name:'Install selected content and dependencies',exact:true}).click();
  const file = await waitForCommit(page,id,directory,'content',
    row => row.enabled === true && row.relative === 'mods/' + sample.filename &&
      row.projectId===sample.projectId && row.versionId===sample.versionId,sample);
  console.log(product + '/1.8.0 MCIM_CDN_INSTALLED ' + JSON.stringify({
    projectId:sample.projectId,versionId:sample.versionId,bytes:sample.bytes,sha1:sample.sha1,
    sha256:digest('sha256',await readFile(file)),
  }));
  return file;
}

async function localImport({app,page,id,directory}, source, product) {
  phase = product + ' native local import';
  await page.getByRole('button',{name:/^Installed content/}).click();
  const panel = page.locator('.mod-import');
  await panel.locator('.mod-import-settings summary').click();
  await panel.locator('.import-source-option input').uncheck();
  phase = product + ' native dialog owner';
  const owner = await app.evaluate(({BrowserWindow}) => {
    const win = BrowserWindow.getAllWindows().find(window => window.webContents.getURL().startsWith('amber://app/'));
    return {handle:win.getNativeWindowHandle().readUInt32LE(),processId:process.pid};
  });
  phase = product + ' native local file picker';
  await panel.locator('button.secondary').first().click();
  try {
    const {stdout} = await run('powershell.exe',['-NoProfile','-STA','-File',join(process.cwd(),'scripts','qa-native-file-picker180.ps1'),
      '-OwnerHandle',String(owner.handle),'-OwnerProcessId',String(owner.processId),'-Selection',source],
      {windowsHide:true,timeout:23000});
    console.log(product + ' ' + stdout.trim().split(/\r?\n/).filter(line=>line.startsWith('NATIVE_PICKER_')).join(' | '));
  } catch (error) {
    const markers = String(error.stdout ?? '').split(/\r?\n/).filter(line=>/^NATIVE_PICKER_[A-Z_]+(?: [a-zA-Z ]+)?$/.test(line));
    console.log(product + ' ' + (markers.join(' | ') || 'NATIVE_PICKER_HELPER_NO_RESULT'));
    throw error;
  }
  phase = product + ' native selection in import preview';
  await panel.getByText(filename,{exact:false}).first().waitFor();
  phase = product + ' commit native import';
  await panel.getByRole('button',{name:'Confirm import',exact:true}).click();
  await waitForCommit(page,id,directory,'content-import',matched);
  await page.locator('.content-installed-row').filter({hasText:filename}).getByRole('switch',{checked:true}).waitFor();
  console.log(product + '/1.8.0 NATIVE_LOCAL_IMPORT_OK ' + sha256);
}

async function scanDefaultInstallation(executablePath) {
  const desktop = join(dirname(executablePath),'resources','app','desktop');
  const app = dirname(desktop);
  for (const name of ['curseforge-approved-backend.json','curseforge-public-client.json','qa-curseforge-direct-fixture180.mjs']) {
    await assert.rejects(access(join(desktop,name)),{code:'ENOENT'});
  }
  for (const name of ['curseforge-direct180.mjs','curseforge-public-client180.mjs','curseforge-public-client-approvals180.mjs']) {
    assert.ok((await readFile(join(desktop,name))).equals(await readFile(join(process.cwd(),'desktop',name))));
  }
  assert.match(await readFile(join(desktop,'curseforge-public-client-mode180.mjs'),'utf8'),
    /^export const publicCurseForgeClientApprovalId = null;\s*$/);
  for (const entry of await readdir(app,{recursive:true,withFileTypes:true})) {
    if (!entry.isFile()) continue;
    const bytes = await readFile(join(entry.parentPath,entry.name));
    assert.ok(!bytes.includes('AMBER_QA_FAKE_') && !bytes.includes('fake-direct-transport-test-only') &&
      !bytes.includes('synthetic-public-client-QA-credential-only'),'QA credential found in pristine installer payload');
  }
  return desktop;
}

async function openDirectFixture(page,sample) {
  await page.locator('.store-search input').fill(sample.title);
  await page.getByRole('combobox',{name:/^Content platform/}).click();
  await page.getByRole('option',{name:'CurseForge',exact:true}).click();
  const hit = page.locator('.store-results article').filter({has:page.getByRole('heading',{name:sample.title,exact:true})});
  await hit.locator('button.secondary').click();
  await page.locator('.project-detail').getByRole('heading',{name:sample.title,exact:false}).waitFor();
  const picker = page.locator('.project-detail .native-section .select-trigger');
  if (!(await picker.innerText()).includes(sample.versionTitle)) {
    await picker.click();
    await page.locator('.project-detail .select-popup:popover-open [role=option]').filter({hasText:sample.versionTitle}).click();
  }
  assert.ok((await picker.innerText()).includes(sample.versionTitle));
  await page.getByRole('button',{name:'Install selected content and dependencies',exact:true}).click();
}

async function assertDirectFixtureBoundary(app, product, scenario) {
  const evidence = await app.evaluate(() => globalThis.amberDirectFixtureEvidence());
  const found = route => evidence.requests.some(([host,path])=>host==='api.curseforge.com' && path===route);
  const cdnRequests = evidence.requests.filter(([host])=>host!=='api.curseforge.com');
  const {invalidRequests,amberRequests,unapprovedRedirectRequests,unauthorizedCredentialRequests,verifiedReceiptReads} = evidence;
  const searchVerified = found('/v1/mods/search');
  const fileVerified = found('/v1/mods/123/files/456');
  console.log(product + ' DIRECT_FIXTURE_BOUNDARY ' + scenario + ' ' + JSON.stringify({
    invalidRequests,amberRequests,unapprovedRedirectRequests,unauthorizedCredentialRequests,verifiedReceiptReads,
    searchVerified,fileVerified,edgeRequests:cdnRequests.filter(([host])=>host==='edge.forgecdn.net').length,
    handoffRequests:cdnRequests.filter(([host])=>host==='mediafilez.forgecdn.net').length
  }));
  assert.equal(invalidRequests,0);
  assert.equal(amberRequests,0);
  assert.equal(unapprovedRedirectRequests,0);
  assert.equal(unauthorizedCredentialRequests,0);
  assert.ok(verifiedReceiptReads>0,'Installed credential loader did not use the in-memory receipt');
  assert.ok(searchVerified && fileVerified);
  return cdnRequests;
}

async function directSetupFixture() {
  const temp = await mkdtemp(join(await realpath(process.env.RUNNER_TEMP),'cf-'));
  const payload = Buffer.from(createRequire(import.meta.url)('../desktop/vendor/fflate.cjs').zipSync({
    'META-INF/neoforge.mods.toml': Buffer.from('modLoader="javafml"\nloaderVersion="[1,)"\nlicense="CC0-1.0"\n[[mods]]\nmodId="amber_qa_direct_fixture"\nversion="1.0"\n')
  }));
  const sample = {title:'AMBER Hosted Direct Fixture',versionTitle:'Fixture 1.0 for NeoForge',
    projectId:'cf-123',versionId:'cf-123-456',filename:'hosted-direct-fixture.jar',
    bytes:payload.length,sha1:digest('sha1',payload)};
  const selected = row => row.enabled===true && row.relative==='mods/'+sample.filename &&
    row.projectId===sample.projectId && row.versionId===sample.versionId;
  const fixtureName = 'qa-curseforge-direct-fixture180.mjs';
  const path = '/files/100/456/'+sample.filename;
  let negativeFailures = 0;
  for (const product of ['AMBER','AmberE']) {
    const fixtureEnvironment = denyRedirect => ({
      AMBER_QA_DIRECT_DATA:JSON.stringify({product,sample,base64:payload.toString('base64'),denyRedirect})
    });
    phase = product + ' silent NSIS Setup and provenance';
    const executable = await install(temp,product);
    phase = product + ' pristine payload scan';
    const desktop = await scanDefaultInstallation(executable);
    console.log(product + ' CLEAN_NSIS_INSTALL_AND_NO_FAKE_CREDENTIAL_OK ' + process.env.AMBER_TASK_HEAD);
    // These overrides live in the installed QA copy under RUNNER_TEMP. There is no
    // credential file. The real application loader reads only a process-local receipt.
    const bootstrap = join(desktop,'bootstrap148.mjs');
    const pristine = await readFile(bootstrap);
    await copyFile(join(process.cwd(),'scripts',fixtureName),join(desktop,fixtureName));
    await writeFile(bootstrap,Buffer.concat([Buffer.from("import './" + fixtureName + "';\n"),pristine]));
    await writeFile(join(desktop,'curseforge-public-client-mode180.mjs'),
      "export const publicCurseForgeClientApprovalId = 'hosted-offline-qa';\n");
    await writeFile(join(desktop,'curseforge-public-client-approvals180.mjs'),
      'export const curseForgePublicClientApprovals = globalThis.amberDirectFixtureApprovals;\n');

    let committedId;
    await useProfile(temp,product,executable,'allow',async ({app,page,id,directory}) => {
      phase = product + ' search, select compatible file and install in the content UI';
      await openDirectFixture(page,sample);
      phase = product + ' verify official transport, installation transaction and SHA-1';
      const installedPath = await waitForCommit(page,id,directory,'content',selected,sample);
      assert.deepEqual(await assertDirectFixtureBoundary(app,product,'install'),[['edge.forgecdn.net',path],['mediafilez.forgecdn.net',path]]);
      for (const name of ['content.json','content-task.json']) {
        const report = await readFile(join(directory,name),'utf8');
        assert.ok(!/AMBER_QA_FAKE_[a-f0-9-]{36}/i.test(report),'QA credential leaked into a task report');
      }
      committedId = id;
      console.log(product + ' OFFLINE_BUNDLED_DIRECT_UI_COMMIT_OK ' + JSON.stringify({
        project:sample.projectId,file:sample.versionId,bytes:sample.bytes,sha1:sample.sha1,
        sha256:digest('sha256',await readFile(installedPath)),serviceRequests:0
      }));
    },fixtureEnvironment(false));

    await useProfile(temp,product,executable,'allow',async ({page,id,directory}) => {
      phase = product + ' installed content after restarting the launcher';
      await page.locator('.store-tabs').getByRole('button',{name:/Installed content|已安装内容/i}).click();
      await page.getByText(sample.title,{exact:true}).first().waitFor();
      const rows = await page.evaluate(id=>window.amberDesktop.contentList(id),id);
      assert.ok(rows.some(row=>selected(row)&&row.managed&&!row.missing));
      assert.equal(digest('sha1',await readFile(join(directory,'mods',sample.filename))),sample.sha1);
      console.log(product + ' OFFLINE_BUNDLED_DIRECT_RESTART_PERSISTENCE_OK');
    },fixtureEnvironment(false),committedId);

    try {
      await useProfile(temp,product,executable,'deny',async ({app,page,id,directory}) => {
        phase = product + ' unapproved CDN redirect from the content UI';
        await openDirectFixture(page,sample);
        await page.waitForFunction(async id=>{
          const status=await window.amberDesktop.status(id);
          return status.jobs.some(job=>job.kind==='content'&&job.instanceId===id&&job.state==='failed');
        },id);
        const job = await page.evaluate(async id=>(await window.amberDesktop.status(id)).jobs
          .find(job=>job.kind==='content'&&job.instanceId===id&&job.state==='failed'),id);
        const codes = ['ENAMETOOLONG','EACCES','ENOENT','EPERM','EBUSY','EXDEV'];
        const category = codes.find(code=>job.error?.includes(code)) ||
          (/HTTP 403/.test(job.error) ? 'download-403' : 'other');
        console.log(product + ' DIRECT_FIXTURE_FAILED_TASK ' + JSON.stringify({
          category,total:job.total,completed:job.completed,transferred:job.transferred
        }));
        phase = product + ' verify refused redirect transport and credential scope';
        const requests = await assertDirectFixtureBoundary(app,product,'denied');
        assert.deepEqual(requests,[['edge.forgecdn.net',path]]);
        phase = product + ' verify refused redirect left no installed file or manifest entry';
        await assert.rejects(access(join(directory,'mods',sample.filename)),{code:'ENOENT'});
        assert.equal((await page.evaluate(id=>window.amberDesktop.contentList(id),id)).some(selected),false);
        console.log(product + ' OFFLINE_BUNDLED_DIRECT_UNAPPROVED_REDIRECT_BLOCKED');
      },fixtureEnvironment(true));
    } catch (error) {
      reportFailure(error);
      negativeFailures++;
    }

    await assert.rejects(access(join(desktop,'curseforge-public-client.json')),{code:'ENOENT'});
  }
  phase = 'both editions completed their offline credential-boundary checks';
  assert.equal(negativeFailures,0);
}

async function main() {
  assert.equal(process.env.GITHUB_ACTIONS,'true');
  assert.equal(process.env.AMBER_TEST_RUNNER,'github-hosted');
  assert.equal(process.platform,'win32');
  assert.match(process.env.AMBER_TASK_HEAD ?? '',/^[a-f\d]{40}$/);
  if (process.argv.includes('--direct-fixture')) return directSetupFixture();
  const recentOnly = process.argv.includes('--recent-sample');
  const temp = await mkdtemp(join(await realpath(process.env.RUNNER_TEMP),'amber-mcim-install-'));
  const hosts = join(process.env.SystemRoot,'System32','drivers','etc','hosts');
  const originalHosts = await readFile(hosts);
  try {
    phase = 'isolate AMBER service on disposable runner';
    const aliases = officialHost + ' ayuki-ayr1k.com';
    await writeFile(hosts,Buffer.concat([originalHosts,Buffer.from('\r\n127.0.0.1 ' + aliases + '\r\n::1 ' + aliases + '\r\n')]));
    await run('ipconfig.exe',['/flushdns'],{windowsHide:true});
    assert.equal((await lookup(officialHost,{family:4})).address,'127.0.0.1');
    assert.equal((await lookup(officialHost,{family:6})).address,'::1');
    console.log('AMBER_SERVICE_BLOCKED ' + officialHost);
    const products = ['AMBER','AmberE'];
    const installed = new Map();
    for (const product of products) {
      phase = product + ' silent NSIS install and provenance';
      installed.set(product,await install(temp,product));
      console.log(product + ' CLEAN_NSIS_INSTALL_OK ' + process.env.AMBER_TASK_HEAD);
    }
    let sample;
    if (recentOnly) {
      phase = 'bounded recent MCIM sample';
      try {
        sample = await qualifyRecentSample();
      } catch (error) {
        console.log('MCIM_RECENT_PROBE_STOPPED ' + (error?.cause?.code ?? error.name));
      }
    }
    let onlineFailed = false;
    if (sample) {
      try {
        for (const product of products) {
          await useProfile(temp,product,installed.get(product),'download',context => online(context,product,sample));
        }
      } catch (error) {
        reportFailure(error);
        onlineFailed = true;
      }
    }
    const source = join(temp,filename);
    let nativeImportFailed = false;
    phase = 'public author release for native import only';
    try {
      await authorImportSeed(source);
      for (const product of products) {
        try {
          await useProfile(temp,product,installed.get(product),'import',context => localImport(context,source,product));
        } catch (error) {
          reportFailure(error);
          nativeImportFailed = true;
        }
      }
    } catch (error) {
      reportFailure(error);
      nativeImportFailed = true;
    }
    if (onlineFailed) {
      phase = 'recent sample installation incomplete';
      throw Error('Recent sample installation was incomplete');
    }
    if (nativeImportFailed) {
      phase = 'native import incomplete';
      throw Error('Native import was incomplete');
    }
  } finally {
    await writeFile(hosts,originalHosts);
    await run('ipconfig.exe',['/flushdns'],{windowsHide:true});
    // All program and library files are left in RUNNER_TEMP for runner teardown.
  }
}

function reportFailure(error) {
  const notice = /^Live catalogue (?:HTTP \d{3}|freshness unverified|unavailable|request failed|sample missing)$/
    .test(error.message) ? ' (' + error.message + ')' : '';
  const kind = error?.name === 'TimeoutError' ? 'timeout' : error?.name === 'AssertionError' ? 'assertion' : 'execution';
  const code = typeof error?.code === 'number' ? ' exit=' + error.code :
    /^(?:ENOENT|EACCES|EPERM|ENAMETOOLONG|ERR_INVALID_ARG_TYPE|ERR_ASSERTION)$/.test(error?.code ?? '') ? ' code=' + error.code : '';
  console.error('CurseForge Windows acceptance stopped at ' + phase + notice + ' [' + kind + code + '].');
}

try {
  await main();
} catch (error) {
  reportFailure(error);
  process.exitCode = 1;
} finally {
  if (process.argv.includes('--direct-fixture')) {
    // The hosted Playwright driver may hold open pipes after Electron exits.
    await Promise.all([process.stdout,process.stderr].map(stream=>new Promise(resolve=>stream.write('',resolve))));
    process.exit(process.exitCode || 0);
  }
}

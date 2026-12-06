// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {execFile, spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import {createHash, randomUUID} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {access, appendFile, copyFile, lstat, mkdir, mkdtemp, readFile, readdir, realpath, writeFile} from 'node:fs/promises';
import {dirname, join, resolve} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {promisify} from 'node:util';
import {_electron} from 'playwright-core';
import {qualifyRecentSample} from './qa-mcim-recent180.mjs';
import {assertReviewedDirectRelease} from './curseforge-public-release180.mjs';

const run = promisify(execFile);
const linux = process.platform === 'linux';
const platform = linux ? 'Linux' : 'Windows';
const version = JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8')).version;
const allowedEnvironment = () => Object.fromEntries(
  ['SYSTEMROOT','WINDIR','SYSTEMDRIVE','COMSPEC','TEMP','TMP','PATH','PATHEXT','APPDATA','LOCALAPPDATA','USERPROFILE','HOMEDRIVE','HOMEPATH',
   'PROGRAMDATA','ALLUSERSPROFILE','PROGRAMFILES','PROGRAMFILES(X86)','PSMODULEPATH','PROCESSOR_ARCHITECTURE',
   'HOME','DISPLAY','XAUTHORITY','XDG_RUNTIME_DIR','DBUS_SESSION_BUS_ADDRESS','XDG_CURRENT_DESKTOP']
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

async function install(temp, product, channel = 'local') {
  const target = linux ? join('/opt',product.toLowerCase()) : join(temp,product,'program');
  const suffix = linux ? '-linux-x64.deb' : '-Setup-x64.exe';
  const installer = join(process.cwd(),'releases',version,product+'-'+version+suffix);
  const sidecar = JSON.parse(await readFile(installer + '.provenance.json', 'utf8'));
  assert.equal(sidecar.commit, process.env.AMBER_TASK_HEAD);
  assert.equal(sidecar.product, product);
  assert.equal(sidecar.channel, channel);
  if (channel==='public') assert.equal(sidecar.curseForgePublicClientApproval,process.env.AMBER_CURSEFORGE_PUBLIC_CLIENT_APPROVAL_ID);
  if (!linux) {
    await mkdir(target,{recursive:true});
    await run('pwsh', ['-NoProfile','-Command', [
      "$p = Start-Process -FilePath $env:AMBER_QA_INSTALLER -ArgumentList ('/S /currentuser /D=' + $env:AMBER_QA_TARGET) -Wait -PassThru -WindowStyle Hidden;",
      'exit $p.ExitCode'
    ].join(' ')], {env:{...allowedEnvironment(), AMBER_QA_INSTALLER:installer, AMBER_QA_TARGET:target}, windowsHide:true, timeout:90000});
  }
  const app = join(target, 'resources', 'app');
  assert.deepEqual(JSON.parse(await readFile(join(app,'desktop','build-provenance.json'),'utf8')), sidecar);
  await assert.rejects(access(join(app,'desktop','curseforge-build-key.json')), {code:'ENOENT'});
  return join(target,linux?'electron':product+'.exe');
}

async function useProfile(temp, product, executablePath, label, test, fixtureEnvironment = {}, reopenId, appData) {
  const isolated = join(temp, product, label);
  const profile = appData ? join(appData,product) : isolated;
  const library = join(isolated,'library');
  const id = reopenId ?? randomUUID(), directory = join(library, 'instances', id);
  if (!reopenId) {
    // Normal startup uses the disposable Windows runner's real, unused product directory.
    if (appData) await mkdir(profile);
    await mkdir(join(directory,'mods'), {recursive:true});
    await mkdir(join(isolated,'local'));
    const metadata = JSON.stringify({id:'1.21.1',javaVersion:{majorVersion:21}});
    await writeFile(join(directory,'version.json'), metadata);
    await writeFile(join(directory,'instance.json'), JSON.stringify({schema:1,id,game:'1.21.1',loader:'neoforge',
      name:'QA 1.21.1 NeoForge',status:'installed',icon:'grass',metadataSha1:digest('sha1',metadata),
      createdAt:new Date().toISOString()}));
    await writeFile(join(profile,'storage.json'), JSON.stringify({schema:1,path:library,onboarded:true}));
  }
  const env = {...allowedEnvironment(),LOCALAPPDATA:join(isolated,'local'),...fixtureEnvironment};
  if (linux) env.XDG_CONFIG_HOME = appData;
  if (!appData) env.AMBER_SMOKE_ROOT = profile;
  const offlineFixture = Boolean(fixtureEnvironment.AMBER_QA_DIRECT_DATA);
  const hostRules = offlineFixture ? 'MAP * ~NOTFOUND, EXCLUDE localhost' :
    'MAP *.ayuki-ayr1k.com ~NOTFOUND, MAP ayuki-ayr1k.com ~NOTFOUND, MAP ayr1k.github.io ~NOTFOUND';
  const args = ['--no-proxy-server','--host-resolver-rules='+hostRules];
  if (offlineFixture) args.push('--amber-qa-direct-fixture');
  if (!appData) args.push('--qa-ui');
  phase = product + ' ' + label + ' packaged launch';
  const app = await _electron.launch({executablePath,env,args,chromiumSandbox:true,timeout:30000});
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
    if (appData) {
      const actual = await app.evaluate(({app})=>app.getPath('userData'));
      assert.equal(resolve(actual).toLowerCase(),resolve(profile).toLowerCase());
    }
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
  console.log(product + '/'+version+' MCIM_SELECTED');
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
  console.log(product + '/'+version+' MCIM_SEARCH_OK ' + sample.projectId);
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
  console.log(product + '/'+version+' MCIM_CDN_INSTALLED ' + JSON.stringify({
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
  console.log(product + '/'+version+' NATIVE_LOCAL_IMPORT_OK ' + sha256);
}

async function scanDefaultInstallation(executablePath) {
  const desktop = join(dirname(executablePath),'resources','app','desktop');
  const app = dirname(desktop);
  for (const name of ['curseforge-approved-backend.json','curseforge-public-client.json','qa-curseforge-direct-fixture180.mjs']) {
    await assert.rejects(access(join(desktop,name)),{code:'ENOENT'});
  }
  for (const name of ['curseforge-direct180.mjs','curseforge-public-client180.mjs','curseforge-public-client-approvals180.mjs','curseforge-public-client-binding180.mjs']) {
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

async function installDirectFromContent(page,sample,product) {
  phase = product + " enter direct catalog search text";
  await page.locator('.store-search input').fill(sample.title);
  phase = product + " open content-platform picker";
  await page.getByRole('combobox',{name:/^Content platform/}).click();
  phase = product + " select official CurseForge provider";
  await page.getByRole('option',{name:'CurseForge',exact:true}).click();
  const hit = page.locator('.store-results article').filter({has:page.getByRole('heading',{name:sample.title,exact:true})});
  phase = product + " open compatible file list from search result";
  await hit.locator('button.secondary').click();
  phase = product + " wait for selected project details";
  await page.locator('.project-detail').getByRole('heading',{name:sample.title,exact:false}).waitFor();
  phase = product + " read selected compatible file version";
  const picker = page.locator('.project-detail .native-section .select-trigger');
  if (!(await picker.innerText()).includes(sample.versionTitle)) {
    phase = product + " choose the qualified file version";
    await picker.click();
    await page.locator('.project-detail .select-popup:popover-open [role=option]').filter({hasText:sample.versionTitle}).click();
  }
  assert.ok((await picker.innerText()).includes(sample.versionTitle));
  phase = product + " start installation from the displayed plan";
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

async function verifyDirectInstall(temp,appData,product,executable,sample,fixtureEnvironment = {}) {
  const selected = row => row.enabled===true && row.relative==='mods/'+sample.filename &&
    row.projectId===sample.projectId && row.versionId===sample.versionId;
  const offline = Boolean(fixtureEnvironment.AMBER_QA_DIRECT_DATA);
  const marker = offline ? 'OFFLINE_BUNDLED_DIRECT' : 'LIVE_BUNDLED_DIRECT';
  const path = '/files/100/456/'+sample.filename;
  let committedId;

  async function verifyBytes(file) {
    const data = await readFile(file);
    assert.equal(data.length,sample.bytes);
    assert.equal(digest('sha1',data),sample.sha1);
    assert.equal(digest('sha256',data),sample.sha256);
  }

  await useProfile(temp,product,executable,'direct',async ({app,page,id,directory}) => {
    phase = product + ' search, select compatible file and install in the content UI';
    await installDirectFromContent(page,sample,product);
    phase = product + ' verify transaction and installed bytes';
    const installedPath = await waitForCommit(page,id,directory,'content',selected,sample);
    await verifyBytes(installedPath);
    if (offline) {
      assert.deepEqual(await assertDirectFixtureBoundary(app,product,'install'),
        [['edge.forgecdn.net',path],['mediafilez.forgecdn.net',path]]);
      for (const name of ['content.json','content-task.json']) {
        const report = await readFile(join(directory,name),'utf8');
        assert.ok(!/AMBER_QA_FAKE_[a-f0-9-]{36}/i.test(report),'QA credential leaked into a task report');
      }
    }
    committedId = id;
    console.log(product + ' ' + marker + '_UI_COMMIT_OK ' + JSON.stringify({
      project:sample.projectId,file:sample.versionId,bytes:sample.bytes,sha1:sample.sha1,sha256:sample.sha256
    }));
    if (offline) {
      phase = product + ' installed file transport rejects the unknown redirect';
      assert.equal(await app.evaluate(() => globalThis.amberDirectFixtureRejectRedirect()),true);
      assert.deepEqual(await assertDirectFixtureBoundary(app,product,'denied'),
        [['edge.forgecdn.net',path],['mediafilez.forgecdn.net',path],['edge.forgecdn.net',path]]);
      console.log(product + ' OFFLINE_BUNDLED_DIRECT_UNAPPROVED_REDIRECT_BLOCKED');
    }
  },fixtureEnvironment,undefined,appData);

  async function readCommittedContent(directory) {
    const manifest = JSON.parse(await readFile(join(directory,'content.json'),'utf8'));
    assert.match(manifest.updateId,/^[a-f\d-]{36}$/i);
    const files = manifest.files.filter(selected);
    assert.equal(files.length,1,'Expected one committed entry with the chosen identity and enabled state');
    await assert.rejects(lstat(join(directory,'content-update.json')),{code:'ENOENT'});
    await verifyBytes(join(directory,'mods',sample.filename));
    return {updateId:manifest.updateId,title:files[0].title};
  }

  phase = product + ' verify committed manifest and bytes after shutdown';
  const before = await readCommittedContent(join(temp,product,'direct','library','instances',committedId));
  console.log(product + ' ' + marker + '_SHUTDOWN_COMMIT_OK');

  await useProfile(temp,product,executable,'direct',async ({page,id,directory}) => {
    phase = product + ' verify committed manifest and bytes after restart';
    const reopened = await readCommittedContent(directory);
    assert.deepEqual(reopened,before);
    console.log(product + ' ' + marker + '_RESTART_DISK_OK');

    phase = product + ' verify managed enabled file through content IPC after restart';
    const handle = await page.waitForFunction(async id=>({rows:await window.amberDesktop.contentList(id)}),id);
    const {rows} = await handle.jsonValue();
    const installed = rows.filter(row=>selected(row)&&row.managed&&!row.missing);
    assert.equal(installed.length,1,'Expected one managed, present, enabled file with the chosen identity');
    assert.equal(installed[0].title,reopened.title);
    console.log(product + ' ' + marker + '_RESTART_IPC_OK titleMatchesSearch=' + (installed[0].title===sample.title));

    phase = product + ' verify selected instance and open its installed tab after restart';
    const store = page.locator('.content-store');
    const context = store.locator(':scope > .content-context p').filter({hasText:'QA 1.21.1 NeoForge · Minecraft 1.21.1 · neoforge'});
    await context.waitFor({state:'visible'});
    const tab = store.locator(':scope > .store-tabs').getByRole('button',{name:/Installed content|\u5df2\u5b89\u88c5\u5185\u5bb9/i});
    await tab.click();
    assert.equal(await tab.getAttribute('aria-pressed'),'true');

    phase = product + ' verify visible installed file and its checked switch after restart';
    // Search results and the canonical project record can use different display titles.
    const relative = RegExp.escape('mods/'+sample.filename);
    const detail = page.locator('.content-description > small').filter({hasText:new RegExp('(?:^|·\\s*)'+relative+'$')});
    const row = store.locator('.installed-split .content-installed-row').filter({has:detail});
    await row.waitFor({state:'visible'});
    assert.equal(await row.count(),1);
    await row.getByRole('switch',{checked:true}).waitFor({state:'visible'});
    assert.equal(await row.locator('.installed-title').innerText(),installed[0].title);
    if (offline) {
      assert.equal(installed[0].title,sample.projectTitle);
      assert.equal(await page.getByText(sample.title,{exact:true}).count(),0,
        'The fixture must reproduce the old search-title locator missing the installed row');
      console.log(product + ' ' + marker + '_RESTART_SEARCH_TITLE_MISMATCH_REPRODUCED');
    }
    console.log(product + ' ' + marker + '_RESTART_PERSISTENCE_OK');
  },fixtureEnvironment,committedId,appData);
}

async function prepareDirectFixture(desktop,product,sample,payload) {
  const fixtureName = 'qa-curseforge-direct-fixture180.mjs';
  const bootstrap = join(desktop,'bootstrap148.mjs');
  const pristine = await readFile(bootstrap);
  await copyFile(join(process.cwd(),'scripts',fixtureName),join(desktop,fixtureName));
  await writeFile(bootstrap,Buffer.concat([Buffer.from("import './" + fixtureName + "';\n"),pristine]));
  await writeFile(join(desktop,'curseforge-public-client-mode180.mjs'),
    "export const publicCurseForgeClientApprovalId = 'hosted-offline-qa';\n");
  await writeFile(join(desktop,'curseforge-public-client-approvals180.mjs'),
    'export const curseForgePublicClientApprovals = globalThis.amberDirectFixtureApprovals;\n');
  await writeFile(join(desktop,'curseforge-public-client-binding180.mjs'),
    'export const publicCurseForgeClientBinding = globalThis.amberDirectFixtureBinding;\n');
  return {AMBER_QA_DIRECT_DATA:JSON.stringify({product,sample,base64:payload.toString('base64')})};
}

async function withAmberServiceBlocked(test) {
  const domains = [officialHost,'ayuki-ayr1k.com','ayr1k.github.io'];
  const confirmBlock = async () => {
    for (const domain of domains) {
      assert.equal((await lookup(domain,{family:4})).address,'127.0.0.1');
      assert.equal((await lookup(domain,{family:6})).address,'::1');
    }
  };
  if (linux) {
    phase = 'verify AMBER service DNS isolation on Linux';
    for (const domain of domains) {
      const addresses = await lookup(domain,{all:true});
      assert.ok(addresses.some(row=>row.family===4&&row.address==='127.0.0.1'));
      assert.ok(addresses.every(row=>row.address==='127.0.0.1'||row.address==='::1'));
    }
    return test();
  }
  const hosts = join(process.env.SystemRoot,'System32','drivers','etc','hosts');
  const original = await readFile(hosts);
  const aliases = domains.join(' ');
  const flush = () => run('ipconfig.exe',['/flushdns'],{env:allowedEnvironment(),windowsHide:true,timeout:10000});
  let completed = false;
  try {
    phase = 'block only AMBER service domains for native DNS';
    await writeFile(hosts,Buffer.concat([original,Buffer.from('\r\n127.0.0.1 ' + aliases + '\r\n::1 ' + aliases + '\r\n')]));
    await flush();
    await confirmBlock();
    await test();
    completed = true;
  } finally {
    try {
      await writeFile(hosts,original);
      await flush();
    } catch (error) {
      if (completed) throw error;
      console.error('AMBER DNS cleanup failed on the disposable runner.');
    }
  }
}

async function runDirectEdition(live,product) {
  const mode = live ? '--protected-direct' : '--direct-fixture';
  const child = spawn(process.execPath,[process.argv[1],mode,'--direct-edition='+product],
    {stdio:'inherit',windowsHide:true});
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    child.kill();
  },150000);
  try {
    const passed = await new Promise(resolve => {
      child.once('error',()=>resolve(false));
      child.once('exit',code=>resolve(code===0));
    });
    if (timedOut) console.error(product + ' DIRECT_'+platform.toUpperCase()+'_ACCEPTANCE_EDITION_TIMEOUT');
    return passed && !timedOut;
  } finally {
    clearTimeout(timer);
  }
}

async function directSetup(live) {
  for (const key of ['AMBER_CURSEFORGE_API_KEY','AMBER_CURSEFORGE_PUBLIC_CLIENT_CREDENTIAL',
    'AMBER_CURSEFORGE_PUBLIC_CLIENT_BINDING','AMBER_CURSEFORGE_APPROVED_API_BASE','AMBER_CURSEFORGE_PROVIDER_APPROVAL_ID']) {
    assert.ok(!Object.hasOwn(process.env,key),'The installed-app acceptance must receive no credential or relay override');
  }
  if (live) {
    phase = 'verify reviewed source and authorization before installed-app acceptance';
    const git = async (...args) => (await run('git',args,{env:allowedEnvironment(),windowsHide:true,timeout:10000})).stdout.trim();
    const sha = assertReviewedDirectRelease(process.env,await git('rev-parse','HEAD'),Boolean(await git('status','--porcelain')));
    const productSha = process.env.AMBER_RECOVER_DRAFT === 'true'
      ? '77aaea1eb5d1ccb9f5d44f12c5931c5b18a70fc6'
      : sha;
    assert.equal(productSha,process.env.AMBER_TASK_HEAD);
  }
  const edition = process.argv.find(arg=>arg.startsWith('--direct-edition='))?.split('=')[1];
  if (edition) {
    phase = edition + ' prepare the native acceptance profile';
    assert.ok(['AMBER','AmberE'].includes(edition),'Unknown direct acceptance edition');
    return verifyDirectEdition(live,edition);
  }

  const results = {};
  await withAmberServiceBlocked(async () => {
    for (const product of ['AMBER','AmberE']) {
      results[product] = (await runDirectEdition(live,product)) ? 'pass' : 'fail';
    }
    console.log('DIRECT_'+platform.toUpperCase()+'_ACCEPTANCE_RESULTS ' + JSON.stringify(results));
  });
  if (Object.values(results).some(result=>result!=='pass')) {
    process.exitCode = 1;
    return;
  }
  if (live) {
    await appendFile(process.env.GITHUB_STEP_SUMMARY,
      'AMBER and AmberE native '+platform+' packages: AppleSkin 248787 / 7854442, NeoForge 1.21.1, ' +
      '75804 bytes, SHA-1 ' + sha1 + ', SHA-256 ' + sha256 +
      '. Verified install and enabled after restart with AMBER service domains blocked.\n');
  }
}

async function verifyDirectEdition(live,product) {
  const temp = await mkdtemp(join(await realpath(process.env.RUNNER_TEMP),'cf-'));
  let appData;
  if (linux) {
    appData = join(temp,'config');
    await mkdir(appData);
  } else {
    const {stdout} = await run('pwsh',['-NoProfile','-Command',"[Environment]::GetFolderPath('ApplicationData')"],
      {env:allowedEnvironment(),windowsHide:true,timeout:10000});
    appData = await realpath(stdout.trim());
  }
  const payload = live ? undefined : Buffer.from(createRequire(import.meta.url)('../desktop/vendor/fflate.cjs').zipSync({
    'META-INF/neoforge.mods.toml': Buffer.from('modLoader="javafml"\nloaderVersion="[1,)"\nlicense="CC0-1.0"\n[[mods]]\nmodId="amber_qa_direct_fixture"\nversion="1.0"\n')
  }));
  const sample = live ? {title:'AppleSkin',versionTitle:filename,filename,projectId:'cf-248787',versionId:'cf-248787-7854442',
    bytes:75804,sha1,sha256} : {title:'AMBER Hosted Direct Fixture',projectTitle:'AMBER Hosted Direct Fixture (project listing)',versionTitle:'Fixture 1.0 for NeoForge',
    projectId:'cf-123',versionId:'cf-123-456',filename:'hosted-direct-fixture.jar',
    bytes:payload.length,sha1:digest('sha1',payload),sha256:digest('sha256',payload)};

  phase = product + ' installed '+platform+' package and provenance';
  const executable = await install(temp,product,live?'public':'local');
  phase = product + ' verify direct-only packaged inputs';
  let fixtureEnvironment;
  if (live) {
    const desktop = join(dirname(executable),'resources','app','desktop');
    await assert.rejects(access(join(desktop,'curseforge-approved-backend.json')),{code:'ENOENT'});
    await assert.rejects(access(join(desktop,'qa-curseforge-direct-fixture180.mjs')),{code:'ENOENT'});
    assert.ok((await lstat(join(desktop,'curseforge-public-client.json'))).isFile());
  } else {
    const desktop = await scanDefaultInstallation(executable);
    console.log(product + ' CLEAN_NSIS_INSTALL_AND_NO_FAKE_CREDENTIAL_OK ' + process.env.AMBER_TASK_HEAD);
    fixtureEnvironment = await prepareDirectFixture(desktop,product,sample,payload);
  }
  await verifyDirectInstall(temp,appData,product,executable,sample,fixtureEnvironment);
}

async function main() {
  assert.equal(process.env.GITHUB_ACTIONS,'true');
  assert.equal(process.env.AMBER_TEST_RUNNER,'github-hosted');
  assert.ok(process.platform==='win32'||(linux&&process.argv.includes('--protected-direct')));
  assert.match(process.env.AMBER_TASK_HEAD ?? '',/^[a-f\d]{40}$/);
  if (process.argv.includes('--protected-direct')) return directSetup(true);
  if (process.argv.includes('--direct-fixture')) {
    assert.equal(process.env.GITHUB_EVENT_NAME,'pull_request');
    return directSetup(false);
  }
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
    .test(error?.message) ? ' (' + error.message + ')' : '';
  const kind = error?.name === 'TimeoutError' ? 'timeout' : error?.name === 'AssertionError' ? 'assertion' : 'execution';
  const code = typeof error?.code === 'number' ? ' exit=' + error.code :
    /^(?:ENOENT|EACCES|EPERM|ENAMETOOLONG|ENOTFOUND|EAI_AGAIN|EAI_ADDRFAMILY|ERR_INVALID_ARG_TYPE|ERR_ASSERTION)$/.test(error?.code ?? '') ? ' code=' + error.code : '';
  console.error('CurseForge '+platform+' acceptance stopped at ' + phase + notice + ' [' + kind + code + '].');
}

try {
  await main();
} catch (error) {
  reportFailure(error);
  process.exitCode = 1;
} finally {
  if (process.argv.includes('--direct-fixture') || process.argv.includes('--protected-direct')) {
    // The hosted Playwright driver may hold open pipes after Electron exits.
    await Promise.all([process.stdout,process.stderr].map(stream=>new Promise(resolve=>stream.write('',resolve))));
    process.exit(process.exitCode || 0);
  }
}

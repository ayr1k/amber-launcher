// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {createHash, randomUUID} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {access, lstat, mkdir, mkdtemp, readFile, realpath, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {setTimeout as wait} from 'node:timers/promises';
import {promisify} from 'node:util';
import {_electron} from 'playwright-core';

const run = promisify(execFile);
const projectId = 'cf-248787';
const versionId = 'cf-248787-7854442';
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
  ].join(' ')], {env:{...process.env, AMBER_QA_INSTALLER:installer, AMBER_QA_TARGET:target}, windowsHide:true, timeout:90000});
  const app = join(target, 'resources', 'app');
  assert.deepEqual(JSON.parse(await readFile(join(app,'desktop','build-provenance.json'),'utf8')), sidecar);
  await assert.rejects(access(join(app,'desktop','curseforge-build-key.json')), {code:'ENOENT'});
  return join(target, product + '.exe');
}

async function useProfile(temp, product, executablePath, label, test) {
  const profile = join(temp, product, label);
  const library = join(profile, 'library');
  const id = randomUUID(), directory = join(library, 'instances', id);
  await mkdir(join(directory,'mods'), {recursive:true});
  await mkdir(join(profile,'local'));
  const metadata = JSON.stringify({id:'1.21.1',javaVersion:{majorVersion:21}});
  await writeFile(join(directory,'version.json'), metadata);
  await writeFile(join(directory,'instance.json'), JSON.stringify({schema:1,id,game:'1.21.1',loader:'neoforge',
    name:'AppleSkin 1.21.1 NeoForge',status:'installed',icon:'grass',metadataSha1:digest('sha1',metadata),
    createdAt:new Date().toISOString()}));
  await writeFile(join(profile,'storage.json'), JSON.stringify({schema:1,path:library,onboarded:true}));
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    /^(?:SYSTEMROOT|WINDIR|SYSTEMDRIVE|COMSPEC|TEMP|TMP|PATH|PATHEXT|APPDATA|PROGRAMFILES(?:\(X86\))?)$/i.test(name)));
  Object.assign(env,{AMBER_SMOKE_ROOT:profile,LOCALAPPDATA:join(profile,'local')});
  phase = product + ' ' + label + ' packaged launch';
  const app = await _electron.launch({executablePath, env, chromiumSandbox:true, timeout:30000,
    args:['--qa-ui','--host-resolver-rules=MAP *.ayuki-ayr1k.com ~NOTFOUND, MAP ayuki-ayr1k.com ~NOTFOUND']});
  const child = app.process();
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
    return await test({page,id,directory,pid:child.pid});
  } finally {
    await Promise.race([app.close().catch(() => {}),wait(5000)]);
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
}

async function waitForCommit(page, id, directory, kind, matcher) {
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
      const file = join(directory,'mods',filename);
      await assertFile(file);
      return file;
    }
    if (job && job.state!=='running') throw Error('The content task terminated without committing');
    await wait(300);
  }
  throw Error('The content transaction did not commit before deadline');
}

async function online({page,id,directory}, product) {
  phase = product + ' enter AppleSkin query';
  await page.locator('.store-search input').fill('AppleSkin');
  phase = product + ' MCIM provider selection';
  const provider = page.getByRole('combobox',{name:/^Content platform/});
  await provider.press('ArrowDown');
  await provider.press('End');
  await provider.press('Enter');
  assert.equal((await provider.innerText()).trim(),'CurseForge (MCIM)');
  console.log(product + '/1.8.0 MCIM_SELECTED');
  phase = product + ' live catalogue';
  const hit = page.locator('.store-results article').filter({has:page.getByRole('heading',{name:'AppleSkin',exact:true})});
  const status = await page.waitForFunction(() => {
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
    if (source) return rows.some(row => row.textContent.trim()==='AppleSkin') ? 'hit' : 'AppleSkin missing';
    return null;
  });
  const outcome = await status.jsonValue();
  if (outcome!=='hit') throw Error('Live catalogue ' + outcome);
  await page.getByText(/Metadata source.*mod\.mcimirror\.top/).waitFor();
  await page.getByRole('button',{name:'Search on CurseForge ↗',exact:true}).waitFor();
  console.log(product + '/1.8.0 MCIM_SEARCH_OK ' + projectId);
  phase = product + ' NeoForge version selection';
  await hit.locator('button.secondary').click();
  await page.locator('.project-detail').getByRole('heading',{name:/^AppleSkin/}).waitFor();
  const picker = page.locator('.project-detail .native-section .select-trigger');
  if (!(await picker.innerText()).includes('3.0.9')) {
    await picker.click();
    await page.locator('.project-detail .select-popup:popover-open [role=option]').filter({hasText:'3.0.9'}).click();
  }
  assert.match(await picker.innerText(),/3\.0\.9/);
  phase = product + ' authorized CDN installation';
  await page.getByRole('button',{name:'Install selected content and dependencies',exact:true}).click();
  const file = await waitForCommit(page,id,directory,'content',
    row => matched(row) && row.projectId===projectId && row.versionId===versionId);
  console.log(product + '/1.8.0 MCIM_CDN_INSTALLED ' + JSON.stringify({projectId,versionId,bytes:75804,sha1,sha256}));
  return file;
}

async function localImport({page,id,directory,pid}, source, product) {
  phase = product + ' native local import';
  await page.getByRole('button',{name:/^Installed content/}).click();
  const panel = page.locator('.mod-import');
  await panel.locator('.mod-import-settings summary').click();
  await panel.locator('.import-source-option input').uncheck();
  await panel.locator('button.secondary').first().click();
  const picker = [
    '$ErrorActionPreference = "Stop"',
    'Add-Type -AssemblyName UIAutomationClient',
    'Add-Type -AssemblyName UIAutomationTypes',
    '$automation = [Windows.Automation.AutomationElement]',
    '$scope = [Windows.Automation.TreeScope]',
    '$condition = New-Object Windows.Automation.PropertyCondition -ArgumentList $automation::ProcessIdProperty, ([int]$env:AMBER_QA_PICKER_PID)',
    '$class = New-Object Windows.Automation.PropertyCondition -ArgumentList $automation::ClassNameProperty, "#32770"',
    '$dialogCondition = New-Object Windows.Automation.AndCondition -ArgumentList $condition,$class',
    'for($i=0; $i -lt 60 -and !$dialog; $i++) { $dialog = $automation::RootElement.FindFirst($scope::Children,$dialogCondition); if(!$dialog) { Start-Sleep -Milliseconds 150 } }',
    'if(!$dialog) { throw "Native file dialog did not open" }',
    '$id = New-Object Windows.Automation.PropertyCondition -ArgumentList $automation::AutomationIdProperty,"1148"',
    '$filename = $dialog.FindFirst($scope::Descendants,$id)',
    'if(!$filename) { throw "Native file name selector missing" }',
    '$editCondition = New-Object Windows.Automation.PropertyCondition -ArgumentList $automation::ControlTypeProperty,([Windows.Automation.ControlType]::Edit)',
    '$edit = if($filename.Current.ControlType -eq [Windows.Automation.ControlType]::Edit) { $filename } else { $filename.FindFirst($scope::Descendants,$editCondition) }',
    'if(!$edit) { throw "Native file name editor missing" }',
    '$edit.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).SetValue($env:AMBER_QA_PICKER_FILE)',
    '$ok = New-Object Windows.Automation.PropertyCondition -ArgumentList $automation::AutomationIdProperty,"1"',
    '$confirm = $dialog.FindFirst($scope::Descendants,$ok)',
    'if(!$confirm) { throw "Native Open button missing" }',
    '$confirm.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()',
  ].join('\n');
  await run('powershell.exe',['-NoProfile','-EncodedCommand',Buffer.from(picker,'utf16le').toString('base64')],
    {env:{...process.env,AMBER_QA_PICKER_PID:String(pid),AMBER_QA_PICKER_FILE:source},windowsHide:true,timeout:16000});
  await panel.getByText(filename,{exact:false}).first().waitFor();
  await panel.getByRole('button',{name:'Confirm import',exact:true}).click();
  await waitForCommit(page,id,directory,'content-import',matched);
  await page.locator('.content-installed-row').filter({hasText:filename}).getByRole('switch',{checked:true}).waitFor();
  console.log(product + '/1.8.0 NATIVE_LOCAL_IMPORT_OK ' + sha256);
}

async function main() {
  assert.equal(process.env.GITHUB_ACTIONS,'true');
  assert.equal(process.env.AMBER_TEST_RUNNER,'github-hosted');
  assert.equal(process.platform,'win32');
  assert.match(process.env.AMBER_TASK_HEAD ?? '',/^[a-f\d]{40}$/);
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
    for (const product of products) {
      await useProfile(temp,product,installed.get(product),'download',context => online(context,product));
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
  const notice = /^Live catalogue (?:HTTP \d{3}|freshness unverified|unavailable|request failed|AppleSkin missing)$/
    .test(error.message) ? ' (' + error.message + ')' : '';
  const kind = error?.name === 'TimeoutError' ? 'timeout' : error?.name === 'AssertionError' ? 'assertion' : 'execution';
  console.error('MCIM Windows acceptance stopped at ' + phase + notice + ' [' + kind + '].');
}

try {
  await main();
} catch (error) {
  reportFailure(error);
  process.exitCode = 1;
}

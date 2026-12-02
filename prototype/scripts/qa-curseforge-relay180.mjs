// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {cp, lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {zipSync} from 'fflate';
import {_electron} from 'playwright-core';
import {curseForgeBackendOrigin, curseForgeBackendPrefix} from '../desktop/curseforge-approved180.mjs';
import {startCurseForgeStagingRelay} from '../worker/curseforge-staging-relay180.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const projectId = 248787, fileId = 7854442;
const nativeProjectId = `cf-${projectId}`;
const versionId = `cf-${projectId}-${fileId}`;
const projectRoute = 'mods/' + projectId;
const fileRoute = projectRoute + '/files/' + fileId;
const fixtureKey = 'offline-curseforge-test-key';
const fixtureBytes = zipSync({'fabric.mod.json': Buffer.from(JSON.stringify({schemaVersion: 1, id: 'appleskin', version: '1.0.0'}))},
  {mtime: new Date('2026-01-01T00:00:00Z')});
const live = process.argv.includes('--live');
const sha1 = bytes => createHash('sha1').update(bytes).digest('hex');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let phase = 'prepare';

function fixtureFetch(input, options) {
  const url = new URL(input);
  const project = {id: projectId, gameId: 432, classId: 6, slug: 'appleskin', name: 'AppleSkin',
    summary: 'Offline AppleSkin fixture', allowModDistribution: true, isAvailable: true};
  const edge = 'https://edge.forgecdn.net/files/7854/442/appleskin-fixture.jar';
  const handoff = 'https://mediafilez.forgecdn.net' + new URL(edge).pathname;
  const file = {id: fileId, modId: projectId, gameId: 432, isAvailable: true, fileName: 'appleskin-fixture.jar',
    displayName: 'AppleSkin fixture', releaseType: 1, gameVersions: ['1.21.1', 'Fabric'], fileLength: fixtureBytes.length,
    hashes: [{algo: 1, value: sha1(fixtureBytes)}]};
  assert.equal(new Headers(options.headers).get('x-api-key'), url.href === handoff ? null : fixtureKey);
  if (url.href === handoff) return new Response(fixtureBytes);
  if (url.href === edge) return Response.redirect(handoff, 302);
  assert.equal(url.origin, 'https://api.curseforge.com');
  const route = url.pathname.slice(4);
  if (route === 'categories') return Response.json({data: []});
  if (route === 'mods/search') return Response.json({data: [project], pagination: {totalCount: 1}});
  if (route === projectRoute) return Response.json({data: project});
  if (route === fileRoute + '/download-url') return Response.json({data: edge});
  const row = {...file, downloadUrl: edge};
  if (route === projectRoute + '/files') return Response.json({data: [row], pagination: {totalCount: 1}});
  if (route === fileRoute) return Response.json({data: row});
  throw Error('Unexpected fixture route');
}

// Run before the application's main module captures fetch. This bridge lives
// only inside a disposable preview copy and cannot resolve any external origin.
const bridge = `
const {app, session} = require('electron');
app.whenReady().then(() => {
 session.defaultSession.webRequest.onBeforeRequest({urls: ['http://*/*', 'https://*/*']}, (_details, respond) => {
  respond({cancel: true});
 });
});
const nativeFetch = globalThis.fetch.bind(globalThis);
const prefix = ${JSON.stringify(curseForgeBackendOrigin + curseForgeBackendPrefix)};
const relay = process.env.AMBER_QA_RELAY_ORIGIN;
const proof = process.env.AMBER_QA_RELAY_PROOF;
delete process.env.AMBER_QA_RELAY_PROOF;
globalThis.fetch = async (input, options) => {
 const url = String(input);
 if (!url.startsWith(prefix)) throw Error('Network outside local CurseForge preview');
 const headers = new Headers(options?.headers);
 for (const name of ['authorization', 'x-api-key', 'cookie']) {
  if (headers.has(name)) throw Error('The client must not send a service credential');
 }
 headers.set('x-amber-preview-session', proof);
 return nativeFetch(relay + url.slice(${curseForgeBackendOrigin.length}), {
  ...options, headers, redirect: 'error', credentials: 'omit', cache: 'no-store',
 });
};
`;

async function runEdition({temp, executablePath, relay, game, loader, file, expected}, product, edition) {
  const profile = join(temp, product), library = join(profile, 'library');
  const instance = '725008e3-1d6f-42ab-85df-f54401aad379';
  const directory = join(library, 'instances', instance), appDir = join(profile, 'application');
  const source = join(root, 'releases', '1.8.0', 'stages', product);
  await mkdir(join(directory, 'mods'), {recursive: true});
  const versionMetadata = JSON.stringify({id: game, javaVersion: {majorVersion: 21}});
  await writeFile(join(directory, 'version.json'), versionMetadata);
  await writeFile(join(profile, 'storage.json'), JSON.stringify({schema: 1, path: library, onboarded: true}));
  await writeFile(join(directory, 'instance.json'), JSON.stringify({schema: 1, id: instance, name: 'CurseForge Preview',
    status: 'installed', game, loader, icon: 'grass', metadataSha1: sha1(versionMetadata), createdAt: new Date().toISOString()}));
  await mkdir(appDir);
  for (const entry of ['desktop', 'dist', 'package.json']) await cp(join(source, entry), join(appDir, entry), {recursive: true});
  const bootstrap = join(appDir, 'desktop', 'bootstrap148.mjs');
  await writeFile(join(appDir, 'desktop', 'qa-curseforge-bridge.cjs'), bridge);
  await writeFile(bootstrap, "import './qa-curseforge-bridge.cjs';\n" + await readFile(bootstrap, 'utf8'));

  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    /^(?:SYSTEMROOT|WINDIR|SYSTEMDRIVE|COMSPEC|TEMP|TMP|PATH|PATHEXT|APPDATA|PROGRAMFILES(?:\(X86\))?)$/i.test(name)));
  await mkdir(join(profile, 'local'));
  Object.assign(env, {AMBER_SMOKE_ROOT: profile, LOCALAPPDATA: join(profile, 'local'),
    AMBER_CURSEFORGE_APPROVED_API_BASE: curseForgeBackendOrigin + curseForgeBackendPrefix,
    AMBER_CURSEFORGE_PROVIDER_APPROVAL_ID: 'isolated-preview-only', AMBER_QA_RELAY_ORIGIN: relay.origin,
    AMBER_QA_RELAY_PROOF: relay.headers['x-amber-preview-session']});
  phase = product + ' application startup';
  const app = await _electron.launch({executablePath,
    args: [appDir, '--qa-ui'], env, chromiumSandbox: true, timeout: 20000});
  const child = app.process();
  let failed = false;
  try {
    let page;
    for (let i = 0; i < 150 && !page; i++) {
      page = app.windows().find(window => window.url().startsWith('amber://app/'));
      if (!page) await pause(100);
    }
    assert.ok(page, 'The preview app did not open its main window');
    page.setDefaultTimeout(15000);
    await page.waitForFunction(() => !!window.amberDesktop?.contentSearch);
    await page.evaluate(async () => {
      const api = window.amberDesktop;
      await api.saveSettings({...await api.settings(), language: 'en-US'});
    });
    await page.reload();
    assert.equal(await page.locator('.desktop-app').getAttribute('data-edition'), edition);
    phase = product + ' open content';
    await page.locator('.primary-nav').getByRole('button', {name: /^(Downloads|Content download)$/}).click();
    phase = product + ' choose content source';
    await page.getByRole('combobox', {name: 'Content platform / 内容平台'}).click();
    await page.getByRole('option', {name: 'CurseForge', exact: true}).click();
    phase = product + ' search';
    await page.locator('.store-search input').fill('AppleSkin');
    const hit = page.locator('.store-results article').filter({
      has: page.getByRole('heading', {name: 'AppleSkin', exact: true}),
    });
    try {
      await hit.locator('.button.secondary').click();
    } catch (error) {
      if (!live) {
        const notices = await page.locator('.content-store [role=alert]').allTextContents().catch(() => []);
        console.error('Offline content notices: ' + notices.join(' ').slice(0, 320));
      }
      throw error;
    }
    phase = product + ' details and version';
    await page.locator('.project-detail').getByRole('heading', {name: /^AppleSkin/}).waitFor();
    const picker = page.locator('.project-detail .native-section .select-trigger');
    const selectedVersion = file.displayName + ' · ';
    if (!(await picker.innerText()).trim().startsWith(selectedVersion)) {
      await picker.click();
      const option = page.locator('.project-detail .select-popup:popover-open [role=option]').filter({hasText: selectedVersion});
      await option.dispatchEvent('click');
      assert.ok((await picker.innerText()).trim().startsWith(selectedVersion));
    }
    phase = product + ' download and install';
    await page.getByRole('button', {name: 'Install selected content and dependencies', exact: true}).click();
    const relative = 'mods/' + file.fileName;
    const isExpected = row => row.projectId === nativeProjectId && row.versionId === versionId &&
      row.relative === relative && row.enabled === true;
    for (let i = 0; i < 90; i++) {
      const task = await readFile(join(directory, 'content-task.json'), 'utf8')
        .then(JSON.parse).catch(error => { if (error.code !== 'ENOENT') throw error; });
      if (task) {
        assert.equal(task.kind, 'content');
        assert.equal(task.versionId, versionId);
        if (task.state !== 'running' && task.state !== 'done') {
          throw Error('The selected content install task finished with state ' + task.state);
        }
      }
      if (task?.state === 'done') {
        assert.ok(task.completed.includes('content') && task.finishedAt);
        const {job, installed} = await page.evaluate(async id => {
          const api = window.amberDesktop;
          const [status, rows] = await Promise.all([api.status(id), api.contentList(id)]);
          return {job: status.jobs.find(row => row.kind === 'content' && row.instanceId === id), installed: rows};
        }, instance);
        assert.equal(job?.state, 'done');
        const manifest = JSON.parse(await readFile(join(directory, 'content.json'), 'utf8'));
        assert.match(manifest.updateId, /^[0-9a-f-]{36}$/);
        assert.ok(manifest.files.some(isExpected), 'The committed manifest is missing the selected version');
        const record = JSON.parse(await readFile(join(directory, 'content-updates', manifest.updateId, 'record.json'), 'utf8'));
        assert.equal(record.id, manifest.updateId);
        assert.equal(record.operation, 'install');
        assert.equal(record.state, 'done');
        assert.ok(record.next.some(isExpected), 'The managed install receipt is missing the selected version');
        await assert.rejects(lstat(join(directory, 'content-update.json')), {code: 'ENOENT'});
        assert.ok(installed.some(row => isExpected(row) && row.managed === true && !row.missing),
          'The installed content list is missing the enabled selected version');
        const bytes = await readFile(join(directory, 'mods', file.fileName));
        assert.equal(bytes.length, file.fileLength);
        assert.equal(sha1(bytes), expected);
        console.log(product + (live ? ' LIVE' : ' OFFLINE') + ' CURSEFORGE_PREVIEW_INSTALL_OK ' + versionId);
        return;
      }
      await pause(1000);
    }
    throw Error('The content install task did not commit');
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    try {
      const shutdown = async () => {
        await app.evaluate(({app}) => { setImmediate(() => app.exit(0)); return true; }).catch(() => {});
        await app.close().catch(() => {});
      };
      await Promise.race([shutdown(), pause(5000)]);
      if (child.exitCode === null && child.signalCode === null) child.kill();
    } catch (error) {
      if (!failed) throw error;
      console.error('The disposable Electron process could not be shut down cleanly.');
    }
  }
}

async function main() {
  assert.equal(process.platform, 'win32');
  const apiKey = live ? process.env.STAGING_KEY : fixtureKey;
  delete process.env.STAGING_KEY;
  if (live && (process.env.AMBER_CURSEFORGE_PREVIEW_AUTHORIZED !== 'yes' || !apiKey?.trim())) {
    throw Error('Missing approved staging boundary or service credential');
  }
  const temp = await mkdtemp(join(await realpath(tmpdir()), 'amber-cf-preview-'));
  let relay;
  let failed = false;
  try {
    relay = await startCurseForgeStagingRelay({apiKey, fetcher: live ? fetch : fixtureFetch});
    const response = await fetch(relay.origin + curseForgeBackendPrefix + fileRoute, {headers: relay.headers});
    assert.equal(response.status, 200);
    const {data: file} = await response.json();
    const expected = file.hashes.find(row => row.algo === 1)?.value.toLowerCase();
    const game = file.gameVersions.find(value => /^\d+(?:\.\d+){1,2}$/.test(value));
    const loader = file.gameVersions.map(value => value.toLowerCase()).find(value => ['fabric', 'forge', 'neoforge', 'quilt'].includes(value));
    assert.equal(file.id, fileId);
    assert.ok(game && loader && /^[a-f0-9]{40}$/.test(expected) && /^[\w.-]+\.jar$/i.test(file.fileName));
    const runtime = join(temp, 'electron');
    await cp(join(root, 'node_modules/electron/dist'), runtime, {recursive: true});
    const context = {temp, executablePath: join(runtime, 'electron.exe'), relay, game, loader, file, expected};
    await runEdition(context, 'AMBER', 'amber');
    await runEdition(context, 'AmberE', 'ambere');
  } catch (error) {
    failed = true;
    throw error;
  } finally {
    try {
      await relay?.close();
    } catch (error) {
      if (!failed) throw error;
      console.error('The disposable CurseForge relay could not be closed cleanly.');
    } finally {
      try {
        await rm(temp, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
      } catch {
        console.error('The disposable CurseForge preview could not be cleaned up.');
      }
    }
  }
}

try {
  await main();
} catch (error) {
  // Real staging output never includes upstream URLs, headers, errors or metadata.
  console.error(live ? 'CurseForge staged Windows acceptance failed at ' + phase + '.' : phase + ': ' + error.stack);
  process.exitCode = 1;
}

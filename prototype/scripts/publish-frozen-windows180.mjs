// SPDX-License-Identifier: MPL-2.0
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {setTimeout as pause} from 'node:timers/promises';
import {fileURLToPath} from 'node:url';
import {assertDirectReleaseProtection} from './curseforge-public-release180.mjs';

const origin = 'https://api.github.com';
const repository = 'ayr1k/amber-launcher';
const workflow = '.github/workflows/publish-frozen-windows180.yml';
export const frozen = JSON.parse(readFileSync(new URL('./windows-frozen-release180.json', import.meta.url), 'utf8'));
const commitId = /^[a-f0-9]{40}$/;
const scope = target => '/repos/' + target.repo;
const byId = target => scope(target) + '/releases/' + target.id;

export function assertPublishContext(env, checkout, dirty) {
  const sha = env.EXPECTED_WORKFLOW_SHA;
  if (!commitId.test(sha ?? '') || env.GITHUB_SHA !== sha || env.GITHUB_WORKFLOW_SHA !== sha ||
      checkout !== sha || dirty || env.GITHUB_ACTIONS !== 'true' || env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
      env.GITHUB_REPOSITORY !== repository || env.GITHUB_REF !== 'refs/heads/main' || env.GITHUB_REF_TYPE !== 'branch' ||
      env.GITHUB_WORKFLOW_REF !== repository + '/' + workflow + '@refs/heads/main') {
    throw Error('Publication requires the exact reviewed main workflow checkout.');
  }
  return sha;
}

export function githubReleaseTransport(token, fetcher = fetch, delay = pause) {
  return async function request(path, {privateRead = false, body, missing = false, propagate = false} = {}) {
    if (!/^\/repos\/ayr1k\/(?:amber-launcher|AmberE)\/(?:releases|git)\/[a-zA-Z0-9./-]+$/.test(path) ||
        path.split('/').includes('..') || (body && !frozen.targets.some(target => path === byId(target)))) {
      throw Error('Unexpected GitHub release endpoint.');
    }
    const authenticated = privateRead || body !== undefined;
    if (authenticated && !/^[A-Za-z0-9_]{20,512}$/.test(token ?? '')) {
      throw Error('The protected Release writer credential is unavailable.');
    }
    const headers = {Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
    if (authenticated) headers.Authorization = 'Bearer ' + token;
    if (body) headers['Content-Type'] = 'application/json';
    const attempts = propagate && !authenticated ? 6 : 1;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      let response;
      try {
        response = await fetcher(origin + path, {
          method: body ? 'PATCH' : 'GET',
          headers,
          body: body ? JSON.stringify(body) : undefined,
          redirect:'error', credentials:'omit', cache:'no-store',
          signal:AbortSignal.timeout(12000),
        });
      } catch {
        if (body) throw Error('Publish response could not be verified. Recheck both exact Release IDs before resuming.');
        throw Error('GitHub release preflight request failed.');
      }
      if (response.status === 200) {
        try { return await response.json(); }
        catch { throw Error('GitHub release metadata is unreadable. Recheck both Release IDs before resuming.'); }
      }
      if (response.status === 404 && attempt < attempts) {
        await delay(attempt * 1000);
        continue;
      }
      if (response.status === 404 && missing) return null;
      throw Error('GitHub rejected the release operation (HTTP ' + response.status + '). Recheck both exact Release IDs before resuming.');
    }
    throw Error('Public Release metadata is not visible yet.');
  };
}

function checkRelease(row, target, mustBePublic = false) {
  const published = row?.draft === false && typeof row.published_at === 'string' && Number.isFinite(Date.parse(row.published_at));
  const draft = row?.draft === true && row.published_at === null;
  if (row?.id !== target.id || row.tag_name !== frozen.tag || row.target_commitish !== target.sha ||
      row.url !== origin + byId(target) || row.prerelease !== false || (!draft && !published) ||
      (mustBePublic && !published) || !Array.isArray(row.assets) || row.assets.length !== target.assets.length) {
    throw Error('Unexpected pinned Release identity or inventory for ' + target.product + '.');
  }
  const assets = new Map(row.assets.map(asset => [asset?.name, asset]));
  for (const expected of target.assets) {
    const actual = assets.get(expected.name);
    if (actual?.id !== expected.id || actual.state !== 'uploaded' || actual.size !== expected.size ||
        actual.digest !== expected.digest || (published && actual.browser_download_url !==
        'https://github.com/' + target.repo + '/releases/download/' + frozen.tag + '/' + expected.name)) {
      throw Error('Frozen asset mismatch for ' + target.product + ' ' + expected.name + '.');
    }
  }
  return published;
}

async function checkLatest(request, target) {
  const latest = await request(scope(target) + '/releases/latest');
  if (latest?.id !== target.oldLatest || latest.tag_name !== frozen.legacyTag ||
      latest.draft !== false || latest.prerelease !== false) {
    throw Error('Unexpected all-platform Latest Release for ' + target.product + '. No automatic correction was attempted.');
  }
}

async function checkTag(request, target, required, propagate = false) {
  const git = scope(target) + '/git';
  const ref = await request(git + '/ref/tags/' + frozen.tag, {missing:!required, propagate});
  if (!ref) return;
  let object = ref.object;
  if (object?.type === 'tag' && commitId.test(object.sha ?? '')) {
    object = (await request(git + '/tags/' + object.sha)).object;
  }
  if (ref.ref !== 'refs/tags/' + frozen.tag || object?.type !== 'commit' || object.sha !== target.sha) {
    throw Error('Conflicting Windows tag for ' + target.product + '.');
  }
}

export async function verifyAnonymousReleaseState(request, target, published, propagate = false) {
  const row = await request(scope(target) + '/releases/tags/' + frozen.tag, {missing:!published, propagate});
  if (row) checkRelease(row, target, true);
  if (published === false && row) throw Error('Unexpected public release for ' + target.product + '.');
  await checkTag(request, target, published === true, propagate);
  await checkLatest(request, target);
}

export async function publishFrozenPair(request, verifyProtection = async () => {}) {
  // Reject any conflict in either repository before the first mutation.
  for (const target of frozen.targets) {
    const row = await request(byId(target), {privateRead:true});
    await verifyAnonymousReleaseState(request, target, checkRelease(row, target));
  }
  for (const target of frozen.targets) {
    const row = await request(byId(target), {privateRead:true});
    const published = checkRelease(row, target);
    await verifyAnonymousReleaseState(request, target, published);
    if (!published) {
      await verifyProtection();
      checkRelease(await request(byId(target), {body:{
        tag_name:frozen.tag, target_commitish:target.sha, draft:false, prerelease:false, make_latest:'false',
      }}), target, true);
      await verifyAnonymousReleaseState(request, target, true, true);
    }
  }
  // Final verification is anonymous across both repositories, including Latest.
  for (const target of frozen.targets) await verifyAnonymousReleaseState(request, target, true, true);
}

if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? '')) {
  try {
    const git = (...args) => execFileSync('git', args, {encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
    const sha = assertPublishContext(process.env, git('rev-parse','HEAD'), Boolean(git('status','--porcelain')));
    const checkProtection = () => assertDirectReleaseProtection(sha);
    await checkProtection();
    if (process.argv[2] === 'preflight') {
      const request = githubReleaseTransport(undefined);
      for (const target of frozen.targets) await verifyAnonymousReleaseState(request, target, undefined);
      console.log('FROZEN_WINDOWS_PUBLIC_PREFLIGHT_OK');
    } else if (process.argv[2] === 'publish') {
      await publishFrozenPair(githubReleaseTransport(process.env.AMBER_RELEASE_DRAFT_TOKEN), checkProtection);
      console.log('FROZEN_WINDOWS_PAIR_PUBLIC latest=v1.7.12 verified-assets=8');
    } else {
      throw Error('Expected the fixed preflight or publish entry point.');
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

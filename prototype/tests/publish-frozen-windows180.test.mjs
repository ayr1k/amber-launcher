// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  assertPublishContext, frozen, githubReleaseTransport, publishFrozenPair, verifyAnonymousReleaseState,
} from '../scripts/publish-frozen-windows180.mjs';

const testToken = 'fixture_release_token_not_real';
const {targets} = frozen;

function fixture({promote = false, breakRepo, badRepo, badTag, delayVisibility = false, rejectRedirect = false} = {}) {
  const writes = [];
  const sleeps = [];
  const delayed = new Set();
  const releases = new Map(targets.map(target => [target.repo, {
    id:target.id, url:'https://api.github.com/repos/' + target.repo + '/releases/' + target.id,
    tag_name:frozen.tag, target_commitish:target.sha, draft:true, published_at:null, prerelease:false,
    assets:target.assets.map(asset => ({
      ...asset, state:'uploaded',
      browser_download_url:'https://github.com/' + target.repo + '/releases/download/' + frozen.tag + '/' + asset.name,
    })),
  }]));
  if (badRepo) releases.get(badRepo).assets[0].digest = 'sha256:' + '1'.repeat(64);
  const good = object => Response.json(object);
  const miss = () => new Response(null, {status:404});
  const request = githubReleaseTransport(testToken, async (raw, options) => {
    const url = new URL(raw);
    assert.equal(url.origin, 'https://api.github.com');
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
    const [,api,owner,name,category,...rest] = url.pathname.split('/');
    assert.equal(api, 'repos');
    const repo = owner + '/' + name;
    const target = targets.find(x => x.repo === repo);
    assert.ok(target);
    const release = releases.get(repo);
    if (rejectRedirect) return new Response(null, {status:302,headers:{Location:'https://example.com/'}});
    if (category === 'releases' && rest.join('/') === String(target.id)) {
      assert.equal(options.headers.Authorization, 'Bearer ' + testToken);
      if (options.method === 'GET') return good(release);
      assert.equal(options.method, 'PATCH');
      assert.deepEqual(JSON.parse(options.body), {
        tag_name:frozen.tag, target_commitish:target.sha, draft:false, prerelease:false, make_latest:'false',
      });
      assert.equal(release.draft, true, 'already-public release must not be written again');
      writes.push(repo);
      if (breakRepo === repo) return new Response(null, {status:503});
      release.draft = false;
      release.published_at = '2026-12-05T03:00:00Z';
      return good(release);
    }
    assert.equal(options.headers.Authorization, undefined, 'anonymous requests must not carry the Release writer token');
    assert.equal(options.method, 'GET');
    if (category === 'releases' && rest.join('/') === 'latest') {
      return good(promote && !release.draft ? release : {
        id:target.oldLatest, tag_name:frozen.legacyTag, draft:false, prerelease:false,
      });
    }
    if (category === 'releases' && rest.join('/') === 'tags/' + frozen.tag) {
      if (release.draft) return miss();
      if (delayVisibility && !delayed.has(repo)) {
        delayed.add(repo);
        return miss();
      }
      return good(release);
    }
    assert.equal(category, 'git');
    assert.equal(rest.join('/'), 'ref/tags/' + frozen.tag);
    if (release.draft && target.repo !== badTag) return miss();
    return good({ref:'refs/tags/' + frozen.tag, object:{
      type:'commit', sha:target.repo === badTag ? 'f'.repeat(40) : target.sha,
    }});
  }, async ms => { sleeps.push(ms); });
  return {request,writes,sleeps,releases};
}

test('dispatch is bound to main, the reviewed SHA and this exact workflow', () => {
  const sha = 'a'.repeat(40);
  const environment = {
    EXPECTED_WORKFLOW_SHA:sha,GITHUB_SHA:sha,GITHUB_WORKFLOW_SHA:sha,GITHUB_ACTIONS:'true',
    GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REPOSITORY:'ayr1k/amber-launcher',
    GITHUB_REF:'refs/heads/main',GITHUB_REF_TYPE:'branch',
    GITHUB_WORKFLOW_REF:'ayr1k/amber-launcher/.github/workflows/publish-frozen-windows180.yml@refs/heads/main',
  };
  assert.equal(assertPublishContext(environment,sha,false),sha);
  assert.throws(()=>assertPublishContext({...environment,GITHUB_EVENT_NAME:'pull_request'},sha,false));
  assert.throws(()=>assertPublishContext({...environment,GITHUB_WORKFLOW_REF:'evil'},sha,false));
  assert.throws(()=>assertPublishContext(environment,'b'.repeat(40),false));
  assert.throws(()=>assertPublishContext(environment,sha,true));
});

test('anonymous preflight does not read drafts or write anything', async () => {
  const {request,writes} = fixture();
  await Promise.all(targets.map(target=>verifyAnonymousReleaseState(request,target,undefined)));
  assert.deepEqual(writes,[]);
});

test('both authenticated writes preserve Latest and tolerate delayed public metadata', async () => {
  const {request,writes,sleeps} = fixture({delayVisibility:true});
  let reviewChecks = 0;
  await publishFrozenPair(request,async()=>{reviewChecks++;});
  assert.deepEqual(writes,targets.map(x=>x.repo));
  assert.deepEqual(sleeps,[1000,1000]);
  assert.equal(reviewChecks,2);
  await publishFrozenPair(request);
  assert.equal(writes.length,2);
});

test('a conflict in the second draft or tag stops before any write', async () => {
  for (const input of [{badRepo:targets[1].repo},{badTag:targets[1].repo}]) {
    const {request,writes} = fixture(input);
    await assert.rejects(()=>publishFrozenPair(request),/Frozen asset mismatch|Conflicting Windows tag/);
    assert.deepEqual(writes,[]);
  }
});

test('the second release can resume without rewriting the already-published first release', async () => {
  const broken = fixture({breakRepo:targets[1].repo});
  await assert.rejects(()=>publishFrozenPair(broken.request),/HTTP 503/);
  assert.deepEqual(broken.writes,targets.map(x=>x.repo));
  const resumed = fixture();
  Object.assign(resumed.releases.get(targets[0].repo),broken.releases.get(targets[0].repo));
  await publishFrozenPair(resumed.request);
  assert.deepEqual(resumed.writes,[targets[1].repo]);
});

test('unexpected Latest is detected without relabeling or publishing the second draft', async () => {
  const {request,writes} = fixture({promote:true});
  await assert.rejects(()=>publishFrozenPair(request),/Unexpected all-platform Latest/);
  assert.deepEqual(writes,[targets[0].repo]);
});

test('the publisher rejects missing authentication and never follows a redirect', async () => {
  const fail = githubReleaseTransport(undefined,async()=>{throw Error('unexpected network');});
  await assert.rejects(()=>publishFrozenPair(fail),/protected Release writer credential/);
  const {request,writes} = fixture({rejectRedirect:true});
  await assert.rejects(()=>publishFrozenPair(request),/HTTP 302/);
  assert.deepEqual(writes,[]);
  const leaked = githubReleaseTransport(testToken,async()=>{throw Error(testToken);});
  await assert.rejects(()=>publishFrozenPair(leaked),error=>!error.message.includes(testToken));
});

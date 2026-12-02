// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import test from 'node:test';

const workflow = readFileSync(new URL('../../.github/workflows/curseforge-staging-smoke.yml', import.meta.url), 'utf8');
const nodeBlock = workflow.match(/node --input-type=module <<'NODE'\r?\n([\s\S]+?)\r?\n {10}NODE(?:\r?\n|$)/)?.[1];
assert.ok(nodeBlock, 'the workflow contains the upstream Node smoke');
const smoke = nodeBlock.replace(/^ {10}/gm, '');

const mock = `
  import {createHash as fixtureHash} from 'node:crypto';
  const scenario = process.env.FIXTURE_SCENARIO;
  const fileBytes = 'fixture file';
  const fileHash = fixtureHash('sha1').update(fileBytes).digest('hex');
  const project = {
    id: 123, gameId: 432, slug: 'fixture-mod', isAvailable: true,
    allowModDistribution: scenario !== 'denied',
  };
  const file = {
    id: 456, modId: 123, gameId: 432, isAvailable: true,
    fileLength: fileBytes.length, hashes: [{algo: 1, value: fileHash}],
  };
  const fileEndpoint = '/v1/mods/123/files/456';
  const downloadUrl = new URL('https://edge.forgecdn.net/files/1234/56/fixture.jar');
  if (scenario === 'other-host') downloadUrl.hostname = 'mediafilez.forgecdn.net';
  if (scenario === 'with-query') downloadUrl.search = '?source=fixture';
  let cdnAttempts = 0;
  process.on('exit', () => console.log('CDN attempts: ' + cdnAttempts));

  // Every request is intercepted. The CDN fixture only serves bytes after authentication.
  globalThis.fetch = async (target, options) => {
    const url = new URL(target);
    if (url.origin === 'https://api.curseforge.com') {
      if (url.pathname === '/v1/mods/search') return Response.json({data: [project]});
      if (url.pathname === '/v1/mods/123') return Response.json({data: project});
      if (url.pathname === fileEndpoint) return Response.json({data: file});
      if (url.pathname === fileEndpoint + '/download-url') return Response.json({data: downloadUrl.href});
    }

    cdnAttempts += 1;
    if (url.href !== downloadUrl.href || options.headers['x-api-key'] !== 'test-key' ||
        options.redirect !== 'error' || options.cache !== 'no-store') {
      return new Response(null, {status: 401});
    }
    return new Response(fileBytes);
  };
`;

for (const [scenario, attempts, succeed] of [
  ['authenticated', 1, true],
  ['denied', 0, false],
  ['other-host', 0, false],
  ['with-query', 0, false],
]) {
  test('CurseForge upstream download: ' + scenario, () => {
    const result = spawnSync(process.execPath, ['--input-type=module'], {
      input: mock + '\n' + smoke,
      encoding: 'utf8',
      timeout: 10_000,
      env: {
        FIXTURE_SCENARIO: scenario,
        STAGING_KEY: 'test-key',
        PROJECT_SLUG: 'fixture-mod',
        PROJECT_ID: '123',
        FILE_ID: '456',
      },
    });
    assert.ifError(result.error);
    assert.equal(result.status, succeed ? 0 : 1, result.stderr);
    assert.match(result.stdout, new RegExp('^CDN attempts: ' + attempts + '$', 'm'));
    assert.doesNotMatch(result.stdout + result.stderr, /test-key/);
  });
}

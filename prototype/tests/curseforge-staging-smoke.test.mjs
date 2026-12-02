// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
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
  if (scenario === 'with-query') downloadUrl.search = '?source=private-fixture';
  if (scenario === 'wrong-path') downloadUrl.pathname = '/private-fixture.jar';
  const signedQuery = '?ticket=private-fixture-';
  let cdnAttempts = 0;
  let cdnSignal;
  process.on('exit', () => console.log('CDN attempts: ' + cdnAttempts));

  // Every request is intercepted. The CDN fixture only serves bytes after authentication.
  globalThis.fetch = async (target, options) => {
    const url = new URL(target);
    if (url.origin === 'https://api.curseforge.com') {
      if (url.pathname === '/v1/mods/search') return Response.json({data: [project]});
      if (url.pathname === '/v1/mods/123') return Response.json({data: project});
      if (url.pathname === fileEndpoint) return Response.json({data: file});
      if (url.pathname === fileEndpoint + '/download-url') {
        if (scenario === 'lookup-http') return new Response('private-fixture', {status: 403});
        if (scenario === 'lookup-redirect') return Response.redirect(downloadUrl, 302);
        if (scenario === 'bad-json') return new Response('private-fixture');
        if (scenario === 'no-address') return Response.json({data: null});
        if (scenario === 'malformed-address') return Response.json({data: 'private-fixture'});
        return Response.json({data: downloadUrl.href});
      }
    }

    cdnAttempts += 1;
    cdnSignal ??= options.signal;
    const expected = new URL(downloadUrl);
    if (cdnAttempts > 1) expected.search = signedQuery + (cdnAttempts - 1);
    if (url.href !== expected.href || options.headers['x-api-key'] !== 'test-key' ||
        options.redirect !== 'manual' || options.cache !== 'no-store' ||
        options.credentials !== 'omit' || options.signal !== cdnSignal) {
      return new Response('private-fixture', {status: 400});
    }
    if (scenario === 'same-file-redirect' && cdnAttempts === 1) {
      return new Response(null, {status: 302, headers: {Location: signedQuery + '1'}});
    }
    if (['two-redirects', 'redirect-limit'].includes(scenario) &&
        (cdnAttempts < 3 || scenario === 'redirect-limit')) {
      return Response.redirect(new URL(signedQuery + cdnAttempts, downloadUrl), 302);
    }
    if (scenario === 'cdn-http') return new Response('private-fixture', {status: 401});
    if (scenario === 'cdn-redirect') return Response.redirect('https://private-fixture.invalid' + url.pathname, 302);
    if (scenario === 'cdn-redirect-other-cdn') return Response.redirect('https://mediafilez.forgecdn.net' + url.pathname, 302);
    if (scenario === 'cdn-redirect-lookalike') {
      return Response.redirect('https://edge.forgecdn.net.private-fixture.invalid' + url.pathname + '?ticket=private-fixture', 302);
    }
    if (scenario === 'cdn-redirect-web') {
      return new Response(null, {status: 302, headers: {Location: '//www.curseforge.com/private-fixture?ticket=private-fixture'}});
    }
    if (scenario === 'cdn-redirect-port') return Response.redirect('https://edge.forgecdn.net:444' + url.pathname, 302);
    if (scenario === 'cdn-redirect-http') return Response.redirect('http://edge.forgecdn.net' + url.pathname, 302);
    if (scenario === 'cdn-redirect-path') return Response.redirect(new URL('/files/1234/57/private-fixture.jar', url), 302);
    if (scenario === 'cdn-redirect-credential') {
      return new Response(null, {status: 302, headers: {Location: '?%61pi-key=private-fixture'}});
    }
    if (scenario === 'cdn-redirect-auth-query') {
      return new Response(null, {status: 302, headers: {Location: '?Authorization=private-fixture'}});
    }
    if (scenario === 'cdn-redirect-userinfo') {
      return new Response(null, {status: 302, headers: {Location: 'https://private-fixture@edge.forgecdn.net' + url.pathname}});
    }
    if (scenario === 'cdn-redirect-fragment') return Response.redirect(new URL('#private-fixture', url), 302);
    if (scenario === 'cdn-redirect-missing') return new Response('private-fixture', {status: 302});
    if (scenario === 'cdn-redirect-invalid') {
      return new Response(null, {status: 302, headers: {Location: 'https://[private-fixture'}});
    }
    if (scenario === 'cdn-redirect-loop') return Response.redirect(url, 302);
    if (scenario === 'cdn-timeout') throw new DOMException('private-fixture', 'TimeoutError');
    if (scenario === 'cdn-tls') throw new TypeError('private-fixture', {cause: {code: 'CERT_HAS_EXPIRED'}});
    if (scenario === 'cdn-network') throw new TypeError('private-fixture', {cause: {code: 'ECONNRESET'}});
    if (scenario === 'bad-hash') return new Response('wrong bytes!');
    return new Response(fileBytes);
  };
`;

for (const [scenario, attempts, failure] of [
  ['authenticated', 1, null],
  ['denied', 0, 'author distribution: author permission not explicit'],
  ['lookup-http', 0, 'download-url API: HTTP 403'],
  ['lookup-redirect', 0, 'download-url API: HTTP 302 (redirect refused)'],
  ['bad-json', 0, 'download-url API: invalid JSON'],
  ['no-address', 0, 'download URL validation: missing download address'],
  ['malformed-address', 0, 'download URL validation: invalid absolute URL'],
  ['other-host', 0, 'download URL validation: unapproved origin'],
  ['with-query', 0, 'download URL validation: query or fragment present'],
  ['wrong-path', 0, 'download URL validation: unsupported file path'],
  ['cdn-http', 1, 'CDN HTTP response: HTTP 401'],
  ['same-file-redirect', 2, null],
  ['two-redirects', 3, null],
  ['redirect-limit', 3, 'CDN HTTP response: redirect limit exceeded'],
  ['cdn-redirect', 1, 'CDN HTTP response: HTTP 302 (cross-origin redirect refused); target=other same-file-path=yes form=absolute https=yes query=absent'],
  ['cdn-redirect-other-cdn', 1, 'CDN HTTP response: HTTP 302 (cross-origin redirect refused); target=legacy-cdn-candidate same-file-path=yes form=absolute https=yes query=absent'],
  ['cdn-redirect-lookalike', 1, 'CDN HTTP response: HTTP 302 (cross-origin redirect refused); target=other same-file-path=yes form=absolute https=yes query=present'],
  ['cdn-redirect-web', 1, 'CDN HTTP response: HTTP 302 (cross-origin redirect refused); target=official-website same-file-path=no form=network-relative https=yes query=present'],
  ['cdn-redirect-port', 1, 'CDN HTTP response: HTTP 302 (cross-origin redirect refused); target=documented-edge same-file-path=yes form=absolute https=yes query=absent'],
  ['cdn-redirect-http', 1, 'CDN HTTP response: HTTP 302 (non-HTTPS redirect refused); target=documented-edge same-file-path=yes form=absolute https=no query=absent'],
  ['cdn-redirect-path', 1, 'CDN HTTP response: HTTP 302 (different file path refused); target=documented-edge same-file-path=no form=absolute https=yes query=absent'],
  ['cdn-redirect-credential', 1, 'CDN HTTP response: HTTP 302 (credential or fragment in redirect refused); target=documented-edge same-file-path=yes form=query-relative https=yes query=present'],
  ['cdn-redirect-auth-query', 1, 'CDN HTTP response: HTTP 302 (credential or fragment in redirect refused); target=documented-edge same-file-path=yes form=query-relative https=yes query=present'],
  ['cdn-redirect-userinfo', 1, 'CDN HTTP response: HTTP 302 (credential or fragment in redirect refused); target=documented-edge same-file-path=yes form=absolute https=yes query=absent'],
  ['cdn-redirect-fragment', 1, 'CDN HTTP response: HTTP 302 (credential or fragment in redirect refused); target=documented-edge same-file-path=yes form=absolute https=yes query=absent'],
  ['cdn-redirect-missing', 1, 'CDN HTTP response: HTTP 302 (missing redirect target); form=missing'],
  ['cdn-redirect-invalid', 1, 'CDN HTTP response: HTTP 302 (invalid redirect target); form=absolute target=invalid'],
  ['cdn-redirect-loop', 1, 'CDN HTTP response: redirect loop'],
  ['cdn-timeout', 1, 'CDN HTTP response: timeout'],
  ['cdn-tls', 1, 'CDN HTTP response: tls'],
  ['cdn-network', 1, 'CDN HTTP response: network'],
  ['bad-hash', 1, 'download checksum: length or SHA-1 mismatch'],
]) {
  test('CurseForge upstream download: ' + scenario, () => {
    const result = spawnSync(process.execPath, ['--input-type=module'], {
      cwd: root,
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
    assert.equal(result.status, failure ? 1 : 0, result.stderr);
    assert.equal(result.stderr.trim(), failure ? 'CurseForge staging smoke failed at ' + failure + '.' : '');
    assert.match(result.stdout, new RegExp('^CDN attempts: ' + attempts + '$', 'm'));
    assert.doesNotMatch(result.stdout + result.stderr, /test-key|private-fixture|edge\.forgecdn\.net|mediafilez\.forgecdn\.net|www\.curseforge\.com|\/files\/|fixture\.jar/);
  });
}

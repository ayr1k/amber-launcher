// SPDX-License-Identifier: MPL-2.0
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp, rm} from 'node:fs/promises';
import {request} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {createProductionRelay} from '../worker/curseforge-production180.mjs';

const prefix = '/api/curseforge/v1/';
const host = 'relay.example.net';
const categories = prefix + 'categories?gameId=432';
const first = '192.0.2.4', second = '2001:db8::2', third = '192.0.2.6';
const fixtureKey = 'fixture-only-server-key';

function settings() {
  return {
    enabled: true,
    publicBase: 'https://' + host + prefix,
    authorization: {
      mode: 'approved-direct-peer-ip', reference: 'fixture',
      audiences: [{id: 'first', region: 'test', sourceAddresses: [first]},
        {id: 'second', region: 'test', sourceAddresses: [second]},
        {id: 'third', region: 'test', sourceAddresses: [third]}],
    },
    limits: {perMinute: 2, perAudience: 1},
  };
}

async function listen(t, config, dependencies, tcp = false) {
  const directory = await mkdtemp(join(tmpdir(), 'amber-cf-prod-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const socketPath = process.platform === 'win32'
    ? '\\\\.\\pipe\\amber-cf-' + randomUUID()
    : join(directory, 'relay.sock');
  const server = await createProductionRelay(config, {readKey: async () => fixtureKey, ...dependencies});
  server.listen(tcp ? {host: '127.0.0.1', port: 0} : socketPath);
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  return (path = categories, {headers = {}, method = 'GET'} = {}) => new Promise((resolve, reject) => {
    const endpoint = tcp ? {host: '127.0.0.1', port: server.address().port} : {socketPath};
    const outgoing = request({...endpoint, path, method, headers: {Host: host, ...headers}}, incoming => {
      const chunks = [];
      incoming.on('data', chunk => chunks.push(chunk));
      incoming.on('end', () => resolve({
        status: incoming.statusCode, headers: incoming.headers, body: Buffer.concat(chunks),
      }));
      incoming.on('error', reject);
    });
    outgoing.setTimeout(3000, () => outgoing.destroy(Error('Fixture request timed out')));
    outgoing.on('error', reject);
    outgoing.end();
  });
}

function peer(value) {
  return {'X-Amber-Ingress-Peer': value};
}

function noUpstream() {
  assert.fail('An upstream request was not expected');
}

test('disabled IPC service returns 503 without requesting a key or upstream', async t => {
  let credentialReads = 0;
  const query = await listen(t, {enabled: false}, {
    readKey: async () => { credentialReads++; return fixtureKey; }, fetcher: noUpstream,
  });
  assert.equal((await query()).status, 503);
  assert.equal(credentialReads, 0);
});

test('enabled service fails before credential access without an explicit policy and limits', async () => {
  let credentialReads = 0;
  for (const config of [
    {...settings(), authorization: null}, {...settings(), limits: null},
    {...settings(), publicBase: 'https://relay.invalid' + prefix},
    {...settings(), authorization: {...settings().authorization, mode: 'forwarded-header'}},
  ]) {
    await assert.rejects(createProductionRelay(config, {
      readKey: async () => { credentialReads++; return fixtureKey; }, fetcher: noUpstream,
    }));
  }
  assert.equal(credentialReads, 0);
  await assert.rejects(createProductionRelay(settings(), {readKey: async () => ''}),
    /Invalid production systemd credential/);
});

test('TCP, unmatched peer addresses and forwarded identity claims cannot reach upstream', async t => {
  let fetches = 0;
  const dependencies = {fetcher: async () => { fetches++; return Response.json({data: []}); }};
  const tcp = await listen(t, settings(), dependencies, true);
  const ipc = await listen(t, settings(), dependencies);
  const spoofed = {'X-Forwarded-For': first, 'X-Region': 'test', 'X-User-Id': 'first'};
  assert.equal((await tcp(categories, {headers: {...spoofed, ...peer(first)}})).status, 403);
  assert.equal((await ipc(categories, {headers: spoofed})).status, 403);
  assert.equal((await ipc(categories, {headers: {...spoofed, ...peer('192.0.2.254')}})).status, 403);
  assert.equal((await ipc(categories, {headers: peer([first, second])})).status, 403);
  assert.equal(fetches, 0);
});

test('only supported HTTPS routes get through and quotas apply across audiences', async t => {
  let calls = 0;
  const query = await listen(t, settings(), {
    clock: () => 0,
    fetcher: async (input, options) => {
      calls++;
      assert.equal(input, 'https://api.curseforge.com/v1/categories?gameId=432');
      assert.equal(options.headers['x-api-key'], fixtureKey);
      const headers = new Headers(options.headers);
      for (const name of ['authorization', 'cookie', 'x-amber-ingress-peer', 'x-forwarded-for']) {
        assert.equal(headers.has(name), false);
      }
      return Response.json({data: []});
    },
  });
  assert.equal((await query(categories, {headers: {...peer(first), Host: 'other.example.net'}})).status, 404);
  assert.equal((await query(categories, {headers: peer(first), method: 'POST'})).status, 405);
  assert.equal((await query(prefix + 'mods/123/files/456/download-url', {headers: peer(first)})).status, 404);
  assert.equal((await query(prefix + 'mods/../categories?gameId=432', {headers: peer(first)})).status, 404);
  assert.equal(calls, 0);
  const allowed = await query(categories, {headers: {...peer(first), Authorization: 'fixture-inbound', Cookie: 'fixture=1'}});
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers['cache-control'], 'no-store');
  assert.equal((await query(categories, {headers: peer(first)})).status, 429);
  assert.equal((await query(categories, {headers: peer(second)})).status, 200);
  assert.equal((await query(categories, {headers: peer(third)})).status, 429);
  assert.equal(calls, 2);
});

test('file delivery uses the existing author check and CDN adapter behind the IPC route', async t => {
  const config = settings();
  config.limits = {perMinute: 12, perAudience: 6};
  const fileURL = 'https://edge.forgecdn.net/files/123/456/probe.jar';
  const bytes = Buffer.from('fixture transport bytes');
  const file = {id: 456, modId: 123, gameId: 432, isAvailable: true, downloadUrl: fileURL,
    fileLength: bytes.length, hashes: [{algo: 1, value: createHash('sha1').update(bytes).digest('hex')}]};
  const upstream = 'https://api.curseforge.com/v1/mods/123';
  let distributed = false, transfers = 0;
  const query = await listen(t, config, {
    clock: () => 0,
    fetcher: async (input, options) => {
      if (input === upstream) return Response.json({data: {id: 123, gameId: 432, allowModDistribution: distributed}});
      if (input === upstream + '/files/456') return Response.json({data: file});
      if (input === upstream + '/files/456/download-url') return Response.json({data: fileURL});
      assert.equal(String(input), fileURL);
      transfers++;
      return new Response(bytes);
    },
  });
  const route = prefix + 'mods/123/files/456/content';
  assert.equal((await query(route, {headers: peer(first)})).status, 403);
  assert.equal(transfers, 0);
  distributed = true;
  const accepted = await query(route, {headers: peer(first)});
  assert.equal(accepted.status, 200);
  assert.equal(accepted.headers['cache-control'], 'no-store');
  assert.deepEqual(accepted.body, bytes);
  assert.equal(transfers, 1);
});

// SPDX-License-Identifier: MPL-2.0
import {once} from 'node:events';
import {chmod, readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {BlockList, isIP} from 'node:net';
import {isAbsolute, join} from 'node:path';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {pathToFileURL} from 'node:url';
import {curseForgeBackendPrefix} from '../desktop/curseforge-approved180.mjs';
import {createCurseForgeBackend, createCurseForgeCdnAdapter} from './curseforge180.mjs';

const runtimeDirectory = '/run/amber-curseforge';
const socketPath = join(runtimeDirectory, 'relay.sock');
const credentialName = 'amber-curseforge-production';
const peerHeader = 'x-amber-ingress-peer';
const noStore = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'};
const policyName = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const family = address => isIP(address) === 6 ? 'ipv6' : 'ipv4';
const boundedQuota = (value, maximum) => Number.isSafeInteger(value) && value > 0 && value <= maximum;

function policy(settings) {
  if (!settings || typeof settings.enabled !== 'boolean') throw Error('Missing relay enable setting');
  if (!settings.enabled) return null;
  const base = new URL(settings.publicBase);
  if (base.protocol !== 'https:' || base.href !== base.origin + curseForgeBackendPrefix ||
      base.href !== settings.publicBase || base.port || !base.hostname.includes('.') ||
      isIP(base.hostname) || base.hostname.endsWith('.') || base.hostname.endsWith('.invalid')) {
    throw Error('Expected an exact approved HTTPS service base');
  }
  const authorization = settings.authorization;
  if (authorization?.mode !== 'approved-direct-peer-ip' || typeof authorization.reference !== 'string' ||
      !policyName.test(authorization.reference) ||
      !Array.isArray(authorization.audiences) || !authorization.audiences.length) {
    throw Error('Approved production audience and region policy required');
  }
  const limits = settings.limits;
  if (!boundedQuota(limits?.perMinute, 60) || !boundedQuota(limits?.perAudience, Math.min(limits.perMinute, 12))) {
    throw Error('Approved service and audience limits required');
  }
  const ids = new Set(), registered = new BlockList();
  const audiences = authorization.audiences.map(({id, region, sourceAddresses}) => {
    if (typeof id !== 'string' || !policyName.test(id) || ids.has(id) ||
        typeof region !== 'string' || !policyName.test(region) ||
        !Array.isArray(sourceAddresses) || !sourceAddresses.length) {
      throw Error('Invalid production audience policy');
    }
    ids.add(id);
    const addresses = new BlockList();
    for (const address of sourceAddresses) {
      if (typeof address !== 'string' || !isIP(address) || registered.check(address, family(address))) {
        throw Error('Invalid or overlapping production peer address');
      }
      registered.addAddress(address, family(address));
      addresses.addAddress(address, family(address));
    }
    return {id, region, addresses};
  });
  return {base, limits, authorizeRequest(peer) {
    if (typeof peer !== 'string' || !isIP(peer)) return null;
    const matches = audiences.filter(entry => entry.addresses.check(peer, family(peer)));
    if (matches.length !== 1) return null;
    return {id: matches[0].id, region: matches[0].region};
  }};
}

async function readServiceKey(directory) {
  if (!directory || !isAbsolute(directory)) throw Error('Production systemd credential unavailable');
  return readFile(join(directory, credentialName), 'utf8');
}

export async function createProductionRelay(settings, {
  readKey = () => readServiceKey(process.env.CREDENTIALS_DIRECTORY), fetcher = fetch, clock = Date.now,
} = {}) {
  const configuration = policy(settings);
  let handle;
  if (configuration) {
    const apiKey = (await readKey()).trim();
    if (!/^[!-~]{1,512}$/.test(apiKey)) throw Error('Invalid production systemd credential');
    const {base, limits, authorizeRequest} = configuration;
    handle = createCurseForgeBackend({
      requestOrigin: base.origin,
      apiKey, fetcher, clock, authorizeRequest, isEnabled: () => true,
      requestsPerMinute: limits.perMinute, requestsPerIdentity: limits.perAudience,
      openDownload: createCurseForgeCdnAdapter({apiKey, fetcher}),
    });
  }
  return createServer({headersTimeout: 10000, requestTimeout: 15000, maxHeaderSize: 8192}, async (req, res) => {
    const finish = status => res.writeHead(status, noStore).end();
    if (req.socket.remoteAddress !== undefined) return finish(403);
    if (!handle) return finish(503);
    if (req.method !== 'GET') return finish(405);
    const {base} = configuration;
    if (req.headers.host !== base.host || typeof req.url !== 'string' ||
        !req.url.startsWith(curseForgeBackendPrefix) || req.url.length > 2400 || /[^\x21-\x7e]|[\\#]/.test(req.url)) {
      return finish(404);
    }
    const target = new URL(req.url, base);
    if (target.origin !== base.origin || target.pathname !== req.url.split('?', 1)[0]) return finish(404);
    const [peer, extra] = req.headersDistinct[peerHeader] ?? [];
    if (extra !== undefined || !peer || !isIP(peer)) return finish(403);
    const abort = new AbortController();
    res.once('close', () => abort.abort());
    try {
      const headers = req.headers.range === undefined ? {} : {Range: req.headers.range};
      const response = await handle(new Request(target, {headers, signal: abort.signal}), peer);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) await pipeline(Readable.fromWeb(response.body), res);
      else res.end();
    } catch {
      if (res.headersSent) res.destroy();
      else finish(502);
    }
  });
}

async function main(args, env) {
  const check = args[0] === '--check-config';
  if (args.length !== (check ? 2 : 1)) throw Error('Expected a config path');
  const settings = JSON.parse(await readFile(args.at(-1), 'utf8'));
  if (check) {
    console.log(policy(settings) ? 'CURSEFORGE_RELAY_CONFIG_VALID' : 'CURSEFORGE_RELAY_DISABLED');
    return;
  }
  if (process.platform !== 'linux' || env.RUNTIME_DIRECTORY !== runtimeDirectory) {
    throw Error('systemd runtime directory required');
  }
  const server = await createProductionRelay(settings);
  server.listen(socketPath);
  await once(server, 'listening');
  try {
    await chmod(socketPath, 0o660);
  } catch (error) {
    server.close();
    throw error;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv.slice(2), process.env).catch(() => {
    console.error('CURSEFORGE_RELAY_START_REFUSED');
    process.exitCode = 1;
  });
}

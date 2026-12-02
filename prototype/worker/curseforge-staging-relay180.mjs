// SPDX-License-Identifier: MPL-2.0
import {randomBytes, timingSafeEqual} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {curseForgeBackendOrigin, curseForgeBackendPrefix, curseForgeBackendRoute} from '../desktop/curseforge-approved180.mjs';
import {createCurseForgeBackend, createCurseForgeCdnAdapter} from './curseforge180.mjs';

const loopback = '127.0.0.1';
const projectId = '248787';
const fileId = '7854442';
const previewHeader = 'x-amber-preview-session';
const noStore = {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'};

function inPreviewScope(url) {
  const path = url.pathname.slice(curseForgeBackendPrefix.length - 1);
  const route = curseForgeBackendRoute(path, url.searchParams);
  if (!route) return false;
  if (path === '/categories') return true;
  if (path === '/mods/search') return /^(?:appleskin)?$/i.test(url.searchParams.get('searchFilter') ?? '');
  return route.projectId === projectId && (!route.fileId || route.fileId === fileId);
}

// A single reviewed staging process owns the key and its authenticated network
// adapter. The preview client can use only this loopback session and one mod.
export async function startCurseForgeStagingRelay({apiKey, fetcher = fetch} = {}) {
  const proof = randomBytes(32).toString('hex');
  const proofBytes = Buffer.from(proof);
  const audience = Object.freeze({id: 'amber-staging-loopback'});
  const handle = createCurseForgeBackend({
    apiKey, fetcher, isEnabled: () => true, requestsPerIdentity: 36,
    authorizeRequest: context => context === audience ? audience : null,
    openDownload: createCurseForgeCdnAdapter({apiKey, fetcher}),
  });
  let origin;
  const server = createServer(async (req, res) => {
    const finish = status => res.writeHead(status, noStore).end();
    if (req.method !== 'GET') return finish(405);
    const supplied = req.headers[previewHeader];
    if (req.socket.remoteAddress !== loopback || req.headers.host !== new URL(origin).host ||
        typeof supplied !== 'string' || !/^[a-f0-9]{64}$/.test(supplied) ||
        !timingSafeEqual(Buffer.from(supplied), proofBytes)) return finish(403);
    if (!req.url?.startsWith(curseForgeBackendPrefix) || /[\\\s]/.test(req.url)) return finish(404);
    const target = new URL(req.url, curseForgeBackendOrigin);
    if (target.origin !== curseForgeBackendOrigin || target.hash || !target.pathname.startsWith(curseForgeBackendPrefix) ||
        !inPreviewScope(target)) return finish(404);
    if (target.pathname === curseForgeBackendPrefix + 'mods/search' && !target.searchParams.get('searchFilter')) {
      return res.writeHead(200, {...noStore, 'Content-Type': 'application/json'})
        .end(JSON.stringify({data: [], pagination: {totalCount: 0}}));
    }
    const cancel = new AbortController();
    res.once('close', () => cancel.abort());
    try {
      const headers = {};
      if (req.headers.range !== undefined) headers.Range = req.headers.range;
      const response = await handle(new Request(target, {headers, signal: cancel.signal}), audience);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) await pipeline(Readable.fromWeb(response.body), res);
      else res.end();
    } catch {
      if (res.headersSent) res.destroy();
      else finish(502);
    }
  });
  server.listen(0, loopback);
  await once(server, 'listening');
  origin = `http://${loopback}:${server.address().port}`;
  return {
    origin,
    headers: Object.freeze({[previewHeader]: proof}),
    async close() {
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    },
  };
}

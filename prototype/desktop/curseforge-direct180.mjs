// SPDX-License-Identifier: MPL-2.0
import {curseForgeBackendRoute, curseForgeUpstream} from './curseforge-approved180.mjs';
import {openCurseForgeCdn} from './curseforge-cdn180.mjs';
import {curseHeaders141} from './curseforge-key141.mjs';
import {retryAfter} from './network.mjs';

const edge = 'https://edge.forgecdn.net';
const exactFileAddress = /^\/mods\/([1-9]\d{0,9})\/files\/([1-9]\d{0,9})\/download-url$/;

function allowedMetadataRoute(url) {
  if (!url.pathname.startsWith('/v1/') || url.search.length > 2048) return false;
  const path = url.pathname.slice(3);
  const ids = exactFileAddress.exec(path);
  if (ids) return !url.href.includes('?') && ids.slice(1).every(id => Number(id) <= 2147483647);
  return curseForgeBackendRoute(path, url.searchParams)?.transfer === false;
}

function requestFailed(status, host, retryAfterMs) {
  return Object.assign(Error('CurseForge direct request failed.'), {code:'CURSEFORGE_DIRECT_REQUEST', status, host, retryAfterMs});
}

export async function fetchDirectCurseForge(url, {fetcher, signal, userAgent, onHop, headers, file = false}) {
  if (url.username || url.password || url.href.includes('#') ||
      (file ? url.origin !== edge || url.href.includes('?') :
        url.origin !== curseForgeUpstream || !allowedMetadataRoute(url))) throw requestFailed(403, url.hostname);

  const auth = await curseHeaders141(url, {authorizedEdgeFile: file});
  const range = file ? new Headers(headers).get('range') : null;
  const start = range ? Number(range.slice(6, -1)) : 0;
  if (range && (!/^bytes=[1-9]\d*-$/.test(range) || !Number.isSafeInteger(start))) throw requestFailed(403, url.hostname);

  let host = url.hostname;
  const send = async (target, options) => {
    host = target.hostname;
    onHop?.(target.href);
    try {
      return await fetcher(target.href, options);
    } catch {
      signal?.throwIfAborted();
      // A transport exception can contain request headers or raw URLs.
      throw requestFailed(undefined, host);
    }
  };

  let response;
  if (url.origin === edge) {
    try {
      response = await openCurseForgeCdn(url.href, {apiKey:auth['x-api-key'], userAgent, signal, start,
        fetcher:send, allowSameOriginQuery:false, acceptEncoding:'identity'});
    } catch (error) {
      signal?.throwIfAborted();
      if (error.code === 'CURSEFORGE_DIRECT_REQUEST') throw error;
      throw requestFailed(403, host);
    }
  } else {
    response = await send(url, {method:'GET', redirect:'manual', credentials:'omit', referrerPolicy:'no-referrer',
      cache:'no-store', signal, headers:{'User-Agent':userAgent, 'Cache-Control':'no-store',
        Accept:'application/json', ...auth}});
  }
  if (response.status === 200 || file && response.status === 206) return {response, host};
  await response.body?.cancel().catch(() => {});
  const status = response.status >= 300 && response.status < 400 ? 403 : response.status;
  throw requestFailed(status, host, retryAfter(response.headers.get('retry-after')));
}

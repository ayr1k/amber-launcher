// SPDX-License-Identifier: MPL-2.0
// https://blog.curseforge.com/introducing-api-key-authentication-for-curseforge-file-downloads/
const officialOrigin = 'https://edge.forgecdn.net';
const handoffOrigin = 'https://mediafilez.forgecdn.net';
const redirectStatuses = new Set([301, 302, 303, 307, 308]);
const maxRedirects = 2;

export class CurseForgeCdnError extends Error {}

export function officialCurseForgeCdnURL(value) {
  if (typeof value !== 'string' || !value) throw new CurseForgeCdnError('missing download address');
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new CurseForgeCdnError('invalid absolute URL');
  }
  if (url.protocol !== 'https:') throw new CurseForgeCdnError('non-HTTPS scheme');
  if (url.origin !== officialOrigin) throw new CurseForgeCdnError('unapproved origin');
  if (url.username || url.password) throw new CurseForgeCdnError('embedded credentials');
  if (url.href.includes('?') || url.href.includes('#')) throw new CurseForgeCdnError('query or fragment present');
  if (!/^\/files\/[0-9]+\/[0-9]+\/[^/]+$/.test(url.pathname)) {
    throw new CurseForgeCdnError('unsupported file path');
  }
  return url;
}

function redirectTarget(response, current, original, firstResponse, allowSameOriginQuery) {
  const location = response.headers.get('location');
  const fail = (reason, classification) => new CurseForgeCdnError(
    'HTTP ' + response.status + ' (' + reason + '); ' + classification
  );
  if (!location?.trim()) throw fail('missing redirect target', 'form=missing');
  const form = location.startsWith('//') ? 'network-relative' :
    location.startsWith('/') ? 'root-relative' :
    location.startsWith('?') ? 'query-relative' :
    /^[a-z][a-z0-9+.-]*:/i.test(location) ? 'absolute' : 'path-relative';
  let target;
  try {
    if (/[\\\s]/.test(location)) throw new Error();
    target = new URL(location, current);
  } catch {
    throw fail('invalid redirect target', 'form=' + form + ' target=invalid');
  }
  // Compare the raw Location as well as its parsed origin. The exact form
  // observed in staging has the original file path and no authority modifiers.
  if (firstResponse && response.status === 302 && target.origin === handoffOrigin &&
      location === handoffOrigin + original.pathname) return target;
  // Emit only fixed labels for all rejected addresses.
  const hostClass = target.hostname === 'edge.forgecdn.net' ? 'documented-edge' :
    target.hostname === 'mediafilez.forgecdn.net' ? 'legacy-cdn-candidate' :
    target.hostname === 'www.curseforge.com' ? 'official-website' : 'other';
  const samePath = target.pathname === original.pathname;
  const https = target.protocol === 'https:';
  const classification = 'target=' + hostClass + ' same-file-path=' + (samePath ? 'yes' : 'no') +
    ' form=' + form + ' https=' + (https ? 'yes' : 'no') +
    ' query=' + (target.href.split('#', 1)[0].includes('?') ? 'present' : 'absent');
  if (!https) throw fail('non-HTTPS redirect refused', classification);
  if (target.origin !== original.origin) throw fail('cross-origin redirect refused', classification);
  if (!samePath) throw fail('different file path refused', classification);
  if (target.username || target.password || target.href.includes('#') ||
      (!allowSameOriginQuery && target.href.includes('?')) ||
      [...target.searchParams.keys()].some(name => /^(?:(?:x[-_])?api[-_]?key|authorization|cookie)$/i.test(name))) {
    throw fail('credential or fragment in redirect refused', classification);
  }
  return target;
}

export async function openCurseForgeCdn(value, {apiKey, userAgent, signal, start = 0, fetcher = fetch, allowSameOriginQuery = true, acceptEncoding}) {
  const original = officialCurseForgeCdnURL(value);
  if (typeof apiKey !== 'string' || !apiKey.trim()) throw new CurseForgeCdnError('missing edge authentication');
  const headers = {Accept: 'application/octet-stream', 'User-Agent': userAgent, 'Cache-Control': 'no-store'};
  if (acceptEncoding) headers['Accept-Encoding'] = acceptEncoding;
  if (start > 0) headers.Range = 'bytes=' + start + '-';
  const options = {method: 'GET', redirect: 'manual', credentials: 'omit', referrerPolicy: 'no-referrer',
    cache: 'no-store', signal};
  const edgeHeaders = {...headers, 'x-api-key': apiKey};
  const visited = new Set([original.href]);
  let current = original;
  for (let redirects = 0; ; redirects += 1) {
    const response = await fetcher(current, {...options, headers: edgeHeaders});
    if (!redirectStatuses.has(response.status)) return response;
    void response.body?.cancel().catch(() => {});
    if (redirects === maxRedirects) throw new CurseForgeCdnError('redirect limit exceeded');
    const target = redirectTarget(response, current, original, redirects === 0, allowSameOriginQuery);
    if (target.origin === handoffOrigin) {
      // Follow this actual Location once with explicitly credential-free headers.
      const handoff = await fetcher(target, {...options, headers});
      if (handoff.status >= 300 && handoff.status < 400) {
        void handoff.body?.cancel().catch(() => {});
        throw new CurseForgeCdnError('HTTP ' + handoff.status + ' (CDN handoff redirect refused)');
      }
      return handoff;
    }
    if (visited.has(target.href)) throw new CurseForgeCdnError('redirect loop');
    visited.add(target.href);
    current = target;
  }
}

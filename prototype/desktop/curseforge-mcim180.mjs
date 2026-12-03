// SPDX-License-Identifier: MPL-2.0
import {curseForgeBackendRoute} from './curseforge-approved180.mjs';
import {cacheFreshnessProblem,readContentJson} from './content-sources176.mjs';
import {PRODUCT_NAME} from './edition.mjs';
import {VERSION} from './product.mjs';

export const mcimProvider180 = 'curseforge-mcim';
export const mcimCdnApproval180 = Symbol('MCIM official CDN approval');
const cdnEdge = 'https://edge.forgecdn.net';
const cdnMedia = 'https://mediafilez.forgecdn.net';
const userAgent = PRODUCT_NAME+'/'+VERSION;
const base = 'https://mod.mcimirror.top/curseforge/v1/';
// The operator asks launchers to register their name and UA before integration.
// Registration: mcmod-info-mirror/mcim-rust-api#12, comment 7390864452.
const registeredProducts = Object.freeze(['AMBER', 'AmberE']);

function unavailable(text, code = 'CURSEFORGE_MCIM_UNAVAILABLE') {
  return Object.assign(Error(text), {code});
}

function withoutDownloadAddresses(value) {
  if (Array.isArray(value)) return value.map(withoutDownloadAddresses);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'downloadUrl')
    .map(([key, item]) => [key, withoutDownloadAddresses(item)]));
}

function officialFileURL(value) {
  const input = typeof value === 'string' && /^https:\/\/(?:edge|mediafilez)\.forgecdn\.net\/files\/(?:[0-9]+\/){2}[^/?#\\]+$/.test(value);
  if (!input) return null;
  const url = new URL(value);
  return /^\/files\/(?:\d+\/){2}[^/]+$/.test(url.pathname) ? url : null;
}

export function mcimFileAddress180(url, filename) {
  try {
    const checked = officialFileURL(url);
    if (!checked || /[\\/]/.test(filename) || decodeURIComponent(checked.pathname.split('/').at(-1)) !== filename) {
      throw Error('Invalid official file address');
    }
    return checked.href;
  } catch {
    throw unavailable('MCIM did not provide an approved CurseForge CDN file. Open the official file page.');
  }
}

export async function fetchMcimCdn180(url, {fetcher, signal, offset}) {
  const original = officialFileURL(url);
  if (!original) throw unavailable('Invalid official CurseForge CDN file. Open the official file page.');
  const fetchFile = target => fetcher(target.href, {
    signal, redirect:'manual', credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer',
    headers:{'User-Agent':userAgent,'Accept-Encoding':'identity',...(offset?{Range:'bytes='+offset+'-'}:{})}
  });
  let response = await fetchFile(original);
  if ([301,302,303,307,308].includes(response.status)) {
    const location = response.headers.get('location');
    await response.body?.cancel();
    const target = location && officialFileURL(location);
    if (!target || original.origin !== cdnEdge || target.origin !== cdnMedia || target.pathname !== original.pathname) {
      throw Object.assign(unavailable('Unverified CurseForge CDN redirect. Open the official file page.'),{status:response.status});
    }
    response = await fetchFile(target);
  }
  if (response.status !== 200 && !(offset && response.status === 206)) {
    await response.body?.cancel();
    throw Object.assign(unavailable('CurseForge CDN HTTP '+response.status+'. Open the official file page.'),{status:response.status});
  }
  return response;
}

export class CurseForgeMcim180 {
  constructor(core, {registered = registeredProducts, now = Date.now} = {}) {
    Object.assign(this, {core, registered, now});
  }

  async json(platform, path, {signal, validate = () => true, status, exactFile = false} = {}) {
    if (platform !== 'curseforge' || typeof path !== 'string' || !path || path.startsWith('/') ||
        /[\\#]/.test(path) || path.length > 2048) {
      throw unavailable('Unsupported MCIM catalogue route.');
    }
    const url = new URL(base + path);
    const relative = '/' + url.pathname.slice(new URL(base).pathname.length);
    const route = curseForgeBackendRoute(relative,url.searchParams);
    if (!url.href.startsWith(base) || route?.transfer !== false) {
      throw unavailable('Unsupported MCIM catalogue route.');
    }
    if (!this.registered.includes(PRODUCT_NAME)) {
      throw unavailable('MCIM launcher registration is not verified. Open the official CurseForge website.',
        'CURSEFORGE_MCIM_NOT_REGISTERED');
    }
    // The fixed mirror receives no key, cookies, authorization, or redirect follow.
    // Use the ordinary launcher fetcher so the user's network controls still apply.
    const deadline = AbortSignal.timeout(6500);
    const active = signal ? AbortSignal.any([signal, deadline]) : deadline;
    try {
      const response = await (this.core.fetcher || fetch)(url.href, {method:'GET', redirect:'manual',
        credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer', signal:active,
        headers:{Accept:'application/json','User-Agent':userAgent}});
      if (response.status !== 200) {
        void response.body?.cancel().catch(() => {});
        throw unavailable('MCIM catalogue HTTP ' + response.status + '. Open the official CurseForge website.');
      }
      const returned = await readContentJson(response);
      const browseOnly = relative === '/mods/search';
      const freshness = response.headers.has('checked_at') ? 'checked_at' : 'sync_at';
      // MCIM caches search responses without a source timestamp. Only project
      // and file records with verified freshness can authorize installation.
      if (!browseOnly && cacheFreshnessProblem(returned,response.headers,this.now(),freshness)) {
        throw unavailable('MCIM catalogue freshness could not be verified. Open the official CurseForge website.');
      }
      if (!validate(returned)) throw unavailable('Invalid MCIM catalogue response.');
      if (route.projectId && relative.endsWith('/files') &&
          (!Array.isArray(returned.data) || returned.data.some(file => String(file?.modId) !== route.projectId))) {
        throw unavailable('MCIM returned files for a different project.');
      }
      status?.({host:url.hostname, failures:[], ...(browseOnly?{browseOnly:true}:{})});
      if (exactFile && route.fileId) {
        const file = returned.data;
        if (String(file.modId) !== route.projectId || String(file.id) !== route.fileId || file.isAvailable !== true ||
            (file.fileStatus !== undefined && ![4,10].includes(file.fileStatus)) ||
            !Number.isSafeInteger(file.fileLength) || file.fileLength <= 0 || file.fileLength > 600_000_000 ||
            !Array.isArray(file.dependencies) ||
            file.dependencies.some(dep => !Number.isSafeInteger(dep?.modId) || dep.modId <= 0 || dep.modId > 2147483647 ||
              ![1,2,3,4,5,6].includes(dep.relationType))) {
          throw unavailable('Unable to verify an available CurseForge file and its dependencies. Open the official file page.');
        }
        return returned;
      }
      return withoutDownloadAddresses(returned);
    } catch (error) {
      signal?.throwIfAborted();
      if (error.code === 'CURSEFORGE_MCIM_UNAVAILABLE') throw error;
      throw unavailable('MCIM catalogue is unavailable. Open the official CurseForge website.');
    }
  }
}

const projectFolders = Object.freeze({mod:'mc-mods',modpack:'modpacks',resourcepack:'texture-packs',shader:'shaders'});

export function curseForgeOfficialPage180(target = {}) {
  const {query, projectId, slug, type, versionId} = target;
  if (typeof query === 'string' && projectId === undefined) {
    const page = new URL('https://www.curseforge.com/minecraft/search');
    if (query.trim()) page.searchParams.set('search', query.trim().slice(0, 200));
    return page.href;
  }
  const id = /^cf-([1-9]\d{0,9})$/.exec(projectId || '')?.[1];
  if (!id || !Object.hasOwn(projectFolders,type) || !/^[a-z0-9][a-z0-9_-]{0,99}$/.test(slug || '')) {
    throw unavailable('Invalid CurseForge project identity.');
  }
  const version = /^cf-([1-9]\d{0,9})-([1-9]\d{0,9})$/.exec(versionId || '');
  if (versionId && (!version || version[1] !== id)) throw unavailable('CurseForge file does not belong to the project.');
  return 'https://www.curseforge.com/minecraft/' + projectFolders[type] + '/' + slug +
    (version ? '/files/' + version[2] : '');
}

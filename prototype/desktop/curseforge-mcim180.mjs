// SPDX-License-Identifier: MPL-2.0
import {curseForgeBackendRoute} from './curseforge-approved180.mjs';
import {readContentJson} from './content-sources176.mjs';
import {PRODUCT_NAME} from './edition.mjs';
import {VERSION} from './product.mjs';

export const mcimProvider180 = 'curseforge-mcim';
const base = 'https://mod.mcimirror.top/curseforge/v1/';
// The operator asks launchers to register their name and UA before integration.
// Populate this in reviewed source only after the public registration is verified.
const registeredProducts = Object.freeze([]);
const maxAge = 15 * 60_000;

function unavailable(text, code = 'CURSEFORGE_MCIM_UNAVAILABLE') {
  return Object.assign(Error(text), {code});
}

function withoutDownloadAddresses(value) {
  if (Array.isArray(value)) return value.map(withoutDownloadAddresses);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'downloadUrl')
    .map(([key, item]) => [key, withoutDownloadAddresses(item)]));
}

export class CurseForgeMcim180 {
  constructor(core, {registered = registeredProducts, now = Date.now} = {}) {
    Object.assign(this, {core, registered, now});
  }

  async json(platform, path, {signal, validate = () => true, status} = {}) {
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
        headers:{Accept:'application/json','User-Agent':PRODUCT_NAME+'/'+VERSION}});
      if (response.status !== 200) {
        void response.body?.cancel().catch(() => {});
        throw unavailable('MCIM catalogue HTTP ' + response.status + '. Open the official CurseForge website.');
      }
      const now = this.now();
      const dates = (response.headers.get('checked_at') || response.headers.get('sync_at') || '')
        .split(',').map(value => Date.parse(value.trim()));
      if (dates.some(date => !Number.isFinite(date) || date > now + 60_000 || now - date > maxAge)) {
        void response.body?.cancel().catch(() => {});
        throw unavailable('MCIM catalogue freshness could not be verified. Open the official CurseForge website.');
      }
      const returned = await readContentJson(response);
      if (!validate(returned)) throw unavailable('Invalid MCIM catalogue response.');
      if (route.projectId && relative.endsWith('/files') &&
          (!Array.isArray(returned.data) || returned.data.some(file => String(file?.modId) !== route.projectId))) {
        throw unavailable('MCIM returned files for a different project.');
      }
      status?.({host:url.hostname, failures:[]});
      // A cached allowModDistribution flag is advisory. Until both the route and
      // the file are independently approved, it never creates an install URL.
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

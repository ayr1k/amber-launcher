// SPDX-License-Identifier: MPL-2.0

import {readFileSync} from 'node:fs';
import {publicCurseForgeClientApprovalId} from './curseforge-public-client-mode180.mjs';

const upstream = 'https://api.curseforge.com';
// Reserved fixture pin for code review. A deployable pin requires separate review.
const maintainerBase = 'https://amber-relay.invalid/api/curseforge/v1/';
const idPattern = '[1-9]\\d{0,9}';
const metadataPath = new RegExp(`^/(categories|mods/search|mods/(${idPattern})(?:/files(?:/(${idPattern}))?)?)$`);
const transferPath = new RegExp(`^/mods/(${idPattern})/files/(${idPattern})/content$`);
const versionId = new RegExp(`^cf-(${idPattern})-(${idPattern})$`);
const validId = value => value !== undefined && Number(value) <= 2147483647;
const searchQueries = new Set(['gameId','classId','categoryId','gameVersion','searchFilter','index','pageSize','sortField','sortOrder','modLoaderType','modLoaderTypes']);
const fileQueries = new Set(['gameVersion','index','pageSize','modLoaderType']);
const categoryQueries = new Set(['gameId']);
const noQueries = new Set();

export const curseForgeBackendOrigin = new URL(maintainerBase).origin;
export const curseForgeBackendPrefix = new URL(maintainerBase).pathname;
export const curseForgeUpstream = upstream;

export function curseForgeBackendRoute(path, searchParams) {
  const transfer = transferPath.exec(path);
  if (transfer && validId(transfer[1]) && validId(transfer[2]) && !searchParams.size) {
    return {projectId: transfer[1], fileId: transfer[2], transfer: true};
  }
  const metadata = metadataPath.exec(path);
  if (!metadata || [metadata[2],metadata[3]].some(value=>value!==undefined&&!validId(value))) return null;
  const keys = path==='/categories' ? categoryQueries : path==='/mods/search' ? searchQueries : path.endsWith('/files') ? fileQueries : noQueries;
  if (keys.has('gameId') && searchParams.get('gameId')!=='432') return null;
  for (const [key,value] of searchParams) {
    if (!keys.has(key) || searchParams.getAll(key).length!==1 || value.length>200) return null;
    if (['classId','categoryId','index','pageSize','sortField','modLoaderType'].includes(key) &&
        (!/^\d{1,10}$/.test(value)||Number(value)>2147483647)) return null;
    if (key==='pageSize' && !(Number(value)>0 && Number(value)<=50)) return null;
    if (key==='index' && Number(value)>9980) return null;
    if (key==='sortOrder' && !['asc','desc'].includes(value)) return null;
    if (key==='modLoaderTypes' && !/^\[\d+(,\d+)*\]$/.test(value)) return null;
  }
  return {projectId: metadata[2],fileId: metadata[3],transfer:false};
}

// Enable only when the provider authorizes this maintainer-owned route in writing.
// The approval record is operational evidence; this switch is not a grant.
export function approvedCurseForgeBackend(env = process.env) {
  if (publicCurseForgeClientApprovalId !== null) return null;
  let value = env.AMBER_CURSEFORGE_APPROVED_API_BASE;
  let approval = env.AMBER_CURSEFORGE_PROVIDER_APPROVAL_ID;
  if (!value && env === process.env) {
    try {
      const config = JSON.parse(readFileSync(new URL('./curseforge-approved-backend.json',import.meta.url),'utf8'));
      value = config.apiBase;
      approval = config.approvalId;
      if (!value) throw Error('Missing backend base');
    } catch(error) {
      if (error.code !== 'ENOENT') throw Object.assign(Error('Invalid CurseForge backend configuration'), {code:'CURSEFORGE_CONFIG'});
    }
  }
  if (!value) return null;
  if (value !== maintainerBase || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(approval || '')) {
    throw Object.assign(Error('CurseForge backend configuration has not been approved'), {code:'CURSEFORGE_CONFIG'});
  }
  return value;
}

export function approvedCurseForgePublicBuildBackend(env = process.env) {
  const backend = approvedCurseForgeBackend({...env});
  if (!backend || new URL(backend).hostname.endsWith('.invalid') || env.AMBER_CURSEFORGE_API_KEY) {
    throw Object.assign(Error('Public packaging needs a deployable approved CurseForge backend and no client credential'), {code:'CURSEFORGE_CONFIG'});
  }
  return backend;
}

export function approvedCurseForgeMetadataURL(input, env = process.env) {
  const url = new URL(input);
  if (url.origin !== upstream) return null;
  const base = approvedCurseForgeBackend(env);
  if (!base) return null;
  if (url.username || url.password || url.hash || url.search.length > 2048 ||
      !url.pathname.startsWith('/v1/') || curseForgeBackendRoute(url.pathname.slice(3),url.searchParams)?.transfer !== false) {
    throw Object.assign(Error('Unsupported CurseForge metadata route'), {code:'CURSEFORGE_CONFIG'});
  }
  return base + url.pathname.slice('/v1/'.length) + url.search;
}

export function approvedCurseForgeTransferURL(identity, env = process.env) {
  const base = approvedCurseForgeBackend(env);
  if (!base) return null;
  const pair = versionId.exec(identity);
  if (!pair || !validId(pair[1]) || !validId(pair[2])) {
    throw Object.assign(Error('Invalid CurseForge file identity'), {code:'CURSEFORGE_DISTRIBUTION',status:403});
  }
  return base + `mods/${pair[1]}/files/${pair[2]}/content`;
}

// SPDX-License-Identifier: MPL-2.0
import {cacheFreshnessProblem, readContentJson} from '../desktop/content-sources176.mjs';
import {mcimFileAddress180} from '../desktop/curseforge-mcim180.mjs';

const origin = 'https://mod.mcimirror.top/curseforge/v1/';
const halfDay = 12 * 60 * 60 * 1000;
const scope = 'gameId=432&classId=6&gameVersion=1.21.1&modLoaderType=6&sortField=3&sortOrder=desc&pageSize=12';
const items = value => Array.isArray(value) ? value : [];
const allowProject = project => project?.allowModDistribution === true && project.isAvailable === true && project.classId === 6;
const compatible = file => items(file?.gameVersions).includes('1.21.1') &&
  items(file?.gameVersions).some(version => /^neoforge$/i.test(version));
const safeFile = file => typeof file?.fileName === 'string' && /^[\w.+ ()-]+\.jar$/i.test(file.fileName);
const recent = file => {
  const age = Date.now() - Date.parse(file?.fileDate);
  return age >= 0 && age <= halfDay;
};
const validId = id => Number.isSafeInteger(id) && id > 0;

function time(value) {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(value) ? value : null;
}

export async function qualifyRecentSample() {
  const tested = new Set();
  let requestCount = 0;

  async function get(route, path) {
    if (requestCount++ >= 6) throw Error('Recent sample request budget exhausted');
    const response = await fetch(origin + path, {
      redirect:'manual', credentials:'omit', cache:'no-store', signal:AbortSignal.timeout(8500),
      headers:{'User-Agent':'AMBER/1.8.0', Accept:'application/json'},
    });
    if (response.status !== 200) {
      await response.body?.cancel();
      console.log('MCIM_RECENT ' + JSON.stringify({route,status:response.status}));
      if ([401,403,429].includes(response.status)) throw Error('Recent sample service declined the probe');
      return null;
    }
    const body = await readContentJson(response);
    return {data:body.data, freshness:cacheFreshnessProblem(body,response.headers,Date.now(),
      response.headers.has('checked_at') ? 'checked_at' : 'sync_at') ?? 'verified'};
  }

  for (const [label,query] of [['named recent sample','&searchFilter=Real%20Time%20Capsule'],['recent uploads','']]) {
    const catalogue = await get(label, 'mods/search?' + scope + query);
    const available = items(catalogue?.data);
    const candidates = available.filter(mod => allowProject(mod) && validId(mod.id) && mod.id !== 248787)
      .map(mod => ({mod,file:items(mod.latestFiles).find(file => file.modId === mod.id && validId(file.id) &&
        file.isAvailable === true && safeFile(file) && recent(file) && compatible(file))}))
      .filter(({file}) => file);
    console.log('MCIM_RECENT ' + JSON.stringify({route:label, rows:available.length,
      candidateCount:candidates.length, candidates:candidates.slice(0,4).map(({mod,file}) =>
        ({projectId:mod.id,fileId:file.id,uploaded:time(file.fileDate)}))}));
    for (const {mod,file:listed} of candidates) {
      if (tested.size >= 2) break;
      if (tested.has(mod.id)) continue;
      tested.add(mod.id);
      const project = await get('project ' + mod.id, 'mods/' + mod.id);
      const exact = await get('file ' + listed.id, 'mods/' + mod.id + '/files/' + listed.id);
      const file = exact?.data;
      console.log('MCIM_RECENT ' + JSON.stringify({projectId:mod.id,fileId:listed.id,
        authorAllows:project?.data?.allowModDistribution === true,
        projectFreshness:project?.freshness, projectCheckedAt:time(project?.data?.checked_at),
        projectSyncAt:time(project?.data?.sync_at), fileFreshness:exact?.freshness,
        fileSyncAt:time(file?.sync_at), fileCheckedAt:time(file?.checked_at),
        uploaded:time(file?.fileDate), compatible:compatible(file)}));
      const sha1 = items(file?.hashes).find(hash => hash.algo === 1)?.value?.toLowerCase();
      if (project?.freshness !== 'verified' || !allowProject(project.data) || project.data.id !== mod.id ||
          exact?.freshness !== 'verified' || file?.id !== listed.id || file.modId !== mod.id ||
          file.isAvailable !== true || !compatible(file) || !recent(file) || !safeFile(file) ||
          ![4,10].includes(file.fileStatus) || !/^[a-f\d]{40}$/.test(sha1 ?? '') ||
          !Number.isSafeInteger(file.fileLength) || file.fileLength <= 0 || file.fileLength > 600_000_000 ||
          !Array.isArray(file.dependencies) || file.dependencies.some(dep => dep?.relationType !== 2) ||
          typeof file.displayName !== 'string' || !file.displayName || file.displayName.length > 150 ||
          typeof project.data.name !== 'string' || !project.data.name || project.data.name.length > 100) continue;
      try {
        mcimFileAddress180(file.downloadUrl,file.fileName);
      } catch {
        console.log('MCIM_RECENT_FILE_ADDRESS_UNVERIFIED ' + listed.id);
        continue;
      }
      console.log('MCIM_RECENT_QUALIFIED ' + JSON.stringify({projectId:mod.id,fileId:file.id}));
      return {projectId:'cf-' + mod.id, versionId:'cf-' + mod.id + '-' + file.id,
        title:project.data.name, versionTitle:file.displayName, filename:file.fileName, bytes:file.fileLength, sha1};
    }
  }
  console.log('MCIM_RECENT_NO_QUALIFYING_SAMPLE ' + JSON.stringify({requestCount, testedProjects:tested.size}));
  return null;
}

// SPDX-License-Identifier: MPL-2.0
// Loaded only by the hosted acceptance harness inside its disposable installation.
import {createHash, randomUUID} from 'node:crypto';
import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
const api = 'https://api.curseforge.com';
const edge = 'https://edge.forgecdn.net';
const handoff = 'https://mediafilez.forgecdn.net';
const projectPath = '/v1/mods/123';
const filePath = projectPath + '/files/456';
const payloadPath = '/files/100/456/hosted-direct-fixture.jar';
const {product, sample, base64} = JSON.parse(process.env.AMBER_QA_DIRECT_DATA ?? '{}');
const {version} = JSON.parse(fs.readFileSync(new URL('../package.json',import.meta.url),'utf8'));
const userAgent = (product === 'AMBER' ? 'ayr1k/amber-launcher' : 'ayr1k/AmberE') + '/' + version + ' ';
const unapproved = 'https://unapproved-host.invalid';
if (!process.argv.includes('--amber-qa-direct-fixture') || !['AMBER','AmberE'].includes(product) ||
    Object.hasOwn(process.env,'AMBER_CURSEFORGE_API_KEY') ||
    Object.hasOwn(process.env,'AMBER_CURSEFORGE_PUBLIC_CLIENT_CREDENTIAL') ||
    Object.hasOwn(process.env,'AMBER_CURSEFORGE_PUBLIC_CLIENT_BINDING')) {
  throw new Error('Hosted fixture requires an isolated credential-free process environment');
}

// No credential is supplied through process.env or written into the installation.
const key = 'AMBER_QA_FAKE_' + randomUUID();
const approvalId = 'hosted-offline-qa';
const receiptUrl = new URL('./curseforge-public-client.json',import.meta.url).href;
const originalRead = fs.readFileSync;
let verifiedReceiptReads = 0;
globalThis.amberDirectFixtureApprovals = Object.freeze({
  [approvalId]: Object.freeze({
    scope:'amber-and-ambere-windows-public-api-and-edge',
    evidenceSource:'maintainer-attestation',
    attestedBy:'offline-ci',
    attestedOn:'2026-12-04',
    issuerReference:null
  })
});
globalThis.amberDirectFixtureBinding = approvalId + ':' + createHash('sha256').update(key).digest('hex');
fs.readFileSync = function(path,...options) {
  if (path instanceof URL && path.href === receiptUrl) {
    verifiedReceiptReads++;
    return JSON.stringify({schema:1,approvalId,credential:key});
  }
  return originalRead.call(this,path,...options);
};
syncBuiltinESMExports();


const project = {id:123, name:sample.title, summary:'Isolated Windows QA fixture', slug:'hosted-direct-fixture',
  isAvailable:true, allowModDistribution:true, gameId:432, classId:6, authors:[{name:'AMBER QA'}]};
const file = {id:456, modId:123, gameId:432, fileName:sample.filename, displayName:sample.versionTitle,
  downloadUrl:edge+payloadPath, isAvailable:true, fileLength:sample.bytes, hashes:[{algo:1,value:sample.sha1}],
  gameVersions:['1.21.1','NeoForge'], releaseType:1, dependencies:[]};
const bytes = Buffer.from(base64,'base64');
const requests = [];
let invalidRequests = 0;
let amberRequests = 0;
let unapprovedRedirectRequests = 0;
let unauthorizedCredentialRequests = 0;
let denyRedirect = false;

globalThis.amberDirectFixtureEvidence = () => ({
  requests:[...requests], invalidRequests, amberRequests, verifiedReceiptReads,
  unapprovedRedirectRequests, unauthorizedCredentialRequests
});
globalThis.amberDirectFixtureRejectRedirect = async () => {
  const {officialFetch} = await import('./download.mjs');
  const address = edge + payloadPath;
  denyRedirect = true;
  try {
    const response = await officialFetch(address,{
      fetcher:globalThis.fetch, publicFile:true, authorizedEdgeURL:address
    });
    await response.body?.cancel().catch(() => {});
    return false;
  } catch (error) {
    return error.code==='CURSEFORGE_DIRECT_REQUEST' && error.status===403 && error.host==='edge.forgecdn.net';
  } finally {
    denyRedirect = false;
  }
};
globalThis.fetch = async (input, options) => {
  const url = new URL(String(input));
  const headers = new Headers(options?.headers);
  if (![api,edge,handoff].includes(url.origin)) {
    if (url.origin === unapproved) unapprovedRedirectRequests++;
    if (headers.has('x-api-key') || headers.has('authorization') || headers.has('cookie') || url.href.includes(key)) unauthorizedCredentialRequests++;
    if (url.hostname === 'ayuki-ayr1k.com' || url.hostname.endsWith('.ayuki-ayr1k.com') ||
        url.pathname.startsWith('/api/curseforge/')) amberRequests++;
    throw new Error('Host blocked by the offline QA fixture');
  }
  if (options?.method!=='GET' || options.redirect!=='manual' || options.credentials!=='omit' ||
      options.referrerPolicy!=='no-referrer' || options.cache!=='no-store' ||
      headers.get('x-api-key')!==(url.origin===handoff?null:key) ||
      headers.has('cookie') || headers.has('authorization') ||
      !headers.get('user-agent')?.startsWith(userAgent) || url.href.includes(key)) {
    invalidRequests++;
    throw new Error('Unexpected official transport request in QA');
  }

  requests.push([url.hostname,url.pathname]);
  if (url.origin===api) {
    if (url.pathname==='/v1/categories') return Response.json({data:[]});
    if (url.pathname==='/v1/mods/search') {
      const matches = url.searchParams.get('searchFilter')===sample.title;
      return Response.json({data:matches?[project]:[],pagination:{totalCount:matches?1:0}});
    }
    if (url.pathname===projectPath) return Response.json({data:{...project,name:sample.projectTitle}});
    if (url.pathname===projectPath+'/files') return Response.json({data:[file],pagination:{totalCount:1}});
    if (url.pathname===filePath) return Response.json({data:file});
  }
  if (url.pathname===payloadPath) {
    if (url.origin===edge) return new Response(null,{status:302,headers:{location:(denyRedirect?unapproved:handoff)+payloadPath}});
    if (url.origin===handoff) return new Response(bytes);
  }
  invalidRequests++;
  throw new Error('Unexpected official path in QA');
};

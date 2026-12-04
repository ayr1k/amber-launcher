import {createHash} from 'node:crypto';
import {check,validPath} from './plugin-kit/package.mjs';

export const bundledCataloguePermission = 'content.catalogue';
export const bundledContent = Symbol('Bundled plugin content');
const namespace = /^(plugin-[a-f0-9]{40})(?:-([a-z0-9][a-z0-9-]{0,31}))?$/;
export const bundledContentId = value => typeof value === 'string' && namespace.test(value);
const localId = /^[a-z0-9][a-z0-9-]{0,31}$/;
const gameId = /^[a-zA-Z0-9][a-zA-Z0-9._+-]{0,39}$/;
const sha256 = /^[a-f0-9]{64}$/;
const types = {mod:/\.jar$/i,resourcepack:/\.zip$/i,shader:/\.zip$/i};
const loaders = new Set(['fabric','quilt','forge','neoforge','liteloader']);
const limit = 512 * 1024;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function boundedText(value,max) {
  check(typeof value==='string' && value.trim() && value.length<=max && !/[\p{C}]/u.test(value),'Invalid catalogue text');
  return value;
}

function payload(r, file) {
  const embedded = Object.hasOwn(r.pkg.files,file.asset) ? r.pkg.files[file.asset] : null;
  check(typeof embedded==='string' && embedded.length<=limit*2,'Missing bundled file');
  const text = Buffer.from(embedded,'base64').toString('utf8');
  const bytes = Buffer.from(text,'base64');
  check(bytes.length===file.size && bytes.toString('base64')===text && hash(bytes)===file.hash,'Bundled file integrity mismatch');
  // The launcher accepts a bounded JAR or ZIP, and leaves extraction to its normal consumers.
  check(bytes.length>4 && bytes.readUInt32LE(0)===0x04034b50,'Bundled file must be a ZIP or JAR');
  return bytes;
}

export function publishBundledCatalogue(r, value) {
  const extension = r.pkg.manifest.extensions.find(e=>e.id===value?.extension&&e.point==='content');
  const incoming = value?.projects;
  check(r.grants.includes(bundledCataloguePermission) && extension && Array.isArray(incoming) && incoming.length<=16,'Invalid bundled catalogue');
  let total=0;
  const projects=new Map(),ids=new Set();
  for(const project of incoming){
    check(typeof project?.id==='string' && localId.test(project.id) && !ids.has(project.id) && Object.hasOwn(types,project.type) &&
      Array.isArray(project.versions) && project.versions.length>0 && project.versions.length<=8,'Invalid catalogue project');
    ids.add(project.id);
    const id='plugin-'+hash(JSON.stringify([r.id,extension.id,project.id])).slice(0,40);
    const detail={id,title:boundedText(project.title,96),description:boundedText(project.description,500),
      project_type:project.type,type:project.type,bundled:true};
    const versions=new Map();
    for(const version of project.versions){
      const key=id+'-'+version?.id;
      check(++total<=48 && typeof version?.id==='string' && localId.test(version.id) && !versions.has(key) &&
        Array.isArray(version.gameVersions) && version.gameVersions.length>0 && version.gameVersions.length<=24 &&
        version.gameVersions.every(game=>typeof game==='string'&&gameId.test(game)) &&
        Array.isArray(version.loaders) && version.loaders.length<=loaders.size &&
        version.loaders.every(loader=>loaders.has(loader)) && (project.type!=='mod'||version.loaders.length>0),'Invalid catalogue version');
      const raw=version.file;
      check(raw && typeof raw.name==='string' && /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{1,119}$/.test(raw.name) &&
        types[project.type].test(raw.name) && validPath(raw.asset) && raw.asset.endsWith('.txt') &&
        Number.isSafeInteger(raw.size) && raw.size>0 && raw.size<=limit && sha256.test(raw.sha256||''),'Invalid bundled file declaration');
      const file={filename:raw.name,asset:raw.asset,size:raw.size,hash:raw.sha256};
      payload(r,file);
      versions.set(key,{id:key,project_id:id,version_number:boundedText(version.label,96),version_type:'release',
        date_published:'1970-01-01T00:00:00.000Z',game_versions:[...version.gameVersions],loaders:[...version.loaders],
        dependencies:[],file});
    }
    projects.set(id,{detail,versions});
  }
  r.sources.set(extension.id,{extension,projects,entries:[...projects.values()].map(row=>row.detail)});
  return null;
}

export function lookupBundledCatalogue(runs, operation, id) {
  const match = typeof id==='string' && namespace.exec(id);
  check(match && (operation==='version'?!!match[2]:['project','versions'].includes(operation)&&!match[2]),
    'Invalid bundled catalogue ID for this operation');
  const projectId = match[1];
  for(const run of runs.values()){
    if(!run.grants.includes(bundledCataloguePermission))continue;
    for(const [extensionId,source] of run.sources){
      const found=source.projects?.get(projectId);
      if(!found)continue;
      if(operation==='project')return found.detail;
      if(operation==='versions')return [...found.versions.values()].map(({file,...row})=>row);
      const current=found.versions.get(id);
      check(operation==='version' && current,'Catalogue version is no longer available');
      const {file,...row}=current;
      const authorize=()=>{
        check(runs.get(run.id)===run && run.grants.includes(bundledCataloguePermission) &&
          run.sources.get(extensionId)===source,'Catalogue was changed or permission was revoked');
      };
      const read=()=>{
        authorize();
        return payload(run,file);
      };
      Object.defineProperty(read,'authorize',{value:authorize});
      return {...row,files:[{filename:file.filename,primary:true,size:file.size,url:'amber-plugin:'+file.hash,
        hashes:{sha256:file.hash},[bundledContent]:read}]};
    }
  }
  throw Error('This plugin catalogue is no longer available.');
}

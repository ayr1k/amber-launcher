// SDK 1.1 fields are validated identically by the offline packager and the launcher.
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
const localized=(v,max)=>plain(v)&&text(v['zh-CN'],max)&&text(v['en-US'],max);
export function validSetting(f,v){
 switch(f.type){
  case 'boolean':return typeof v==='boolean';
  case 'number':return Number.isFinite(v)&&v>=f.min&&v<=f.max;
  case 'text':return typeof v==='string'&&v.length<=f.maxLength;
  case 'select':return f.options.some(o=>o.value===v);
  case 'instance':return typeof v==='string'&&v.length<=128;
  default:return false;
 }
}
export function validateFields(m){
 const fields=m.settings??[];
 if(!Array.isArray(fields)||fields.length>24)throw Error('Invalid settings declaration');
 const keys=new Set();
 for(const f of fields){
  if(!plain(f)||typeof f.key!=='string'||!/^([a-z][a-z0-9-]{0,47})$/.test(f.key)||Object.hasOwn(Object.prototype,f.key)||keys.has(f.key)||!localized(f.label,80)||f.description!==undefined&&!localized(f.description,320))throw Error('Invalid settings declaration');
  keys.add(f.key);
  if(f.type==='instance'&&(f.default!==''||!m.permissions.includes('instances.read')))throw Error('Instance setting requires instances.read');
  if(f.type==='number'&&(!Number.isFinite(f.min)||!Number.isFinite(f.max)||f.min>f.max))throw Error('Invalid setting bounds');
  if(f.type==='text'&&(!Number.isInteger(f.maxLength)||f.maxLength<1||f.maxLength>1024))throw Error('Invalid setting bounds');
  if(f.type==='select'&&(!Array.isArray(f.options)||!f.options.length||f.options.length>32||f.options.some(o=>!plain(o)||!text(o.value,64)||!localized(o.label,80))||new Set(f.options.map(o=>o.value)).size!==f.options.length))throw Error('Invalid setting options');
  if(!validSetting(f,f.default))throw Error('Invalid setting default');
 }
}
export function readSettings(m,stored,grants){
 return Object.fromEntries((m.settings||[]).map(f=>[f.key,f.type==='instance'&&!grants.includes('instances.read')?'':Object.hasOwn(stored,f.key)&&validSetting(f,stored[f.key])?stored[f.key]:f.default]));
}

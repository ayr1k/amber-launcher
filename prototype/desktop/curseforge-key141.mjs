// SPDX-License-Identifier: MPL-2.0
// Direct API credentials are limited to an authorized private runtime.
export async function curseKey141(){return process.env.AMBER_CURSEFORGE_API_KEY||'';}
export async function curseHeaders141(url,{authorizedEdgeFile=false}={}){
 const target=new URL(url);
 if(target.origin!=='https://api.curseforge.com'&&!(authorizedEdgeFile&&target.origin==='https://edge.forgecdn.net'&&/^\/files\/\d+\/\d+\/[^/]+$/.test(target.pathname)))return {};
 const key=await curseKey141();
 if(typeof key!=='string'||!key.trim())throw Object.assign(Error('CurseForge access is not configured for this build. / 此构建未配置 CurseForge 访问。'),{code:'CURSEFORGE_CONFIG'});
 return {'x-api-key':key};
}

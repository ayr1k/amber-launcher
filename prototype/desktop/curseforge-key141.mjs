// SPDX-License-Identifier: MPL-2.0
import {publicCurseForgeClientApprovalId} from './curseforge-public-client-mode180.mjs';
import {bundledCurseForgePublicClientKey} from './curseforge-public-client180.mjs';

export async function curseKey141(){
 return publicCurseForgeClientApprovalId===null ? process.env.AMBER_CURSEFORGE_API_KEY||'' : bundledCurseForgePublicClientKey();
}
export async function curseHeaders141(url,{authorizedEdgeFile=false}={}){
 const target=new URL(url);
 if(target.origin!=='https://api.curseforge.com'&&!(authorizedEdgeFile&&target.origin==='https://edge.forgecdn.net'&&/^\/files\/\d+\/\d+\/[^/]+$/.test(target.pathname)))return {};
 const key=await curseKey141();
 if(typeof key!=='string'||!key.trim())throw Object.assign(Error('CurseForge access is not configured for this build. / 此构建未配置 CurseForge 访问。'),{code:'CURSEFORGE_CONFIG'});
 return {'x-api-key':key};
}

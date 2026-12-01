// Resolve map/command symbols from the game's own verified client mappings.
import {createHash} from 'node:crypto';
import {join} from 'node:path';
import {mkdir} from 'node:fs/promises';
import {atomic,optional} from './plugin-store.mjs';
const owners={
 Minecraft:{getInstance:'singleton',level:'world',player:'player',getConnection:'connection'},
 Entity:{blockPosition:'position'},Vec3i:{getX:'x',getY:'y',getZ:'z'},
 ClientLevel:{hasChunk:'loaded'},Level:{getHeight:'height',getBlockState:'state',dimension:'dimension'},
 LevelReader:{hasChunk:'loaded',getHeight:'height'},BlockGetter:{getBlockState:'state'},
 'BlockBehaviour$BlockStateBase':{getMapColor:'color'},MapColor:{col:'rgb'},
 ResourceKey:{identifier:'location',location:'location'},ClientPacketListener:{sendCommand:'command',sendChatCommand:'command'},
 BlockableEventLoop:{execute:'schedule'}
};
export function linkSymbols(mapping){
 const symbols=Object.create(null);let members;
 function append(key,value){if(!symbols[key])symbols[key]=new Set();symbols[key].add(value);}
 for(const line of mapping.split(/\r?\n/)){
  const entry=/^([\w.$]+) -> ([\w.$]+):$/.exec(line);
  if(entry){const name=entry[1].split('.').at(-1);members=Object.hasOwn(owners,name)?owners[name]:null;
   if(entry[1]==='net.minecraft.client.Minecraft')append('client',entry[2]);
   if(name==='Heightmap$Types')append('heightType',entry[2]);continue;}
  if(!members)continue;
  const m=/^\s+(?:\d+:\d+:)?[\w.$\[\]]+ ([\w$]+)(?:\([^)]*\))?(?::\d+:\d+)? -> ([\w$]+)$/.exec(line);
  if(m&&Object.hasOwn(members,m[1]))append(members[m[1]],m[2]);
 }
 return Object.fromEntries(Object.entries(symbols).map(([key,values])=>[key,[...values].join(',')]));
}
export async function officialLinkSymbols(root,descriptor){
 if(!descriptor)return {};
 const {url,sha1,size}=descriptor;
 if(!/^[a-f0-9]{40}$/.test(sha1)||!Number.isSafeInteger(size)||size<=0||size>32*1024*1024)return {};
 const u=new URL(url);
 if(u.protocol!=='https:'||u.username||u.password||u.port||!['piston-data.mojang.com','launcher.mojang.com'].includes(u.hostname)||u.pathname!='/v1/objects/'+sha1+'/client.txt')return {};
 await mkdir(root,{recursive:true});const path=join(root,sha1+'.json'),saved=await optional(path,null);if(saved)return saved;
 const response=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('Client mappings unavailable');const chunks=[];let bytes=0;
 for await(const chunk of response.body){bytes+=chunk.length;if(bytes>size)throw Error('Invalid client mappings size');chunks.push(chunk);}
 const data=Buffer.concat(chunks);if(bytes!==size||createHash('sha1').update(data).digest('hex')!==sha1)throw Error('Client mappings failed verification');
 const symbols=linkSymbols(data.toString('utf8'));await atomic(path,symbols);return symbols;
}

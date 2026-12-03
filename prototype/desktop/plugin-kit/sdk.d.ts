/** AMBER / AmberE community SDK v1. Classic JS entry; bundle TS before packing. */
type InstanceInfo = {id:string; name:string; game:string; status:string};
type TaskInfo = {id:string; instanceId?:string; state:string; completed?:number; total?:number; kind?:string};
type SessionEvent = {instanceId:string; sessionId:string; at:string};
type Command = {id:string; instanceId:string|null; locale:string};
type Json = null|boolean|number|string|Json[]|{[key:string]:Json};
type Tag = 'main'|'section'|'article'|'div'|'nav'|'header'|'footer'|'h1'|'h2'|'h3'|'p'|'span'|'strong'|'em'|'small'|'label'|'button'|'input'|'ul'|'ol'|'li'|'table'|'thead'|'tbody'|'tr'|'td'|'th'|'progress'|'pre'|'code'|'img'|'details'|'summary'|'br';
type ChartNode = {tag:'chart';kind:'line'|'bar';title:string;points:{label:string;value:number|null}[]};
type TableNode = {tag:'dataTable';columns:string[];rows:(string|number)[][];pageSize?:number};
type ElementNode = ChartNode|TableNode|{tag:Tag; text?:string; children?:(ElementNode|string|number)[]; style?:Record<string,string>; action?:string; value?:number|string; max?:number; placeholder?:string; asset?:string; alt?:string};
interface AmberBase {
 readonly version:1|2;
 readonly minorVersion:0|1;
 settings:{get():Promise<Record<string,string|number|boolean>>};
 playtime(query?:{from?:string;to?:string;group?:'date'|'instance'|'account'}):Promise<{group:string;timezone:string;recording:boolean;rows:{label:string;observedMs:number|null;coverage:'unknown'|'partial'|'complete'}[]}>;
 on(event:'settings.changed',fn:(settings:Record<string,string|number|boolean>)=>void|Promise<void>):()=>void;
 on(event:'mod.installed',fn:(change:{instanceId:string;title:string;version:string;at:string})=>void|Promise<void>):()=>void;
 assetText(path:string):Promise<string>;
 on(event:'permissions',fn:(grants:string[])=>void|Promise<void>):()=>void;
 has(permission:string):boolean;
 on(event:'activate',fn:()=>void|Promise<void>):()=>void;
 on(event:'action',fn:(value:{id:string;value:string|null})=>void|Promise<void>):()=>void;
 on(event:'game.start'|'game.stop',fn:(value:SessionEvent)=>void|Promise<void>):()=>void;
 commands:{register(id:string,fn:(command:Command)=>void|Promise<void>):void};
 libraries():Promise<{id:string;name:string;kind:'managed'}[]>;
 instances():Promise<InstanceInfo[]>;
 tasks():Promise<TaskInfo[]>;
 launch(instanceId:string):Promise<null>;
 notify(message:string):Promise<null>;
 storage:{get():Promise<Json>;set(value:Json):Promise<null>};
 files:{readText():Promise<string>;saveText(contents:string):Promise<null>};
 https(url:string):Promise<string>;
 render(root:ElementNode):Promise<null>;
 log(message:string):Promise<null>;
}

interface AmberV2 {
 assets:{read(offset:number,length:number):Promise<string>};
 background:{start(title:string):Promise<string>;update(id:string,percent:number):Promise<null>;finish(id:string):Promise<null>;wait(id:string,ms:number):Promise<null>};
 plugins:{send(target:string,body:Json):Promise<null>};
 content:{
  publish(extension:string,entries:{projectId:string;title:string}[]):Promise<null>;
  publishCatalogue(extension:string,projects:BundledCatalogueProject[]):Promise<null>;
 };
 on(event:'tasks.cancelled',fn:(value:{id:string})=>void|Promise<void>):()=>void;
 on(event:'plugins.message',fn:(value:{from:string;body:Json})=>void|Promise<void>):()=>void;
}
declare const amber:AmberBase & ({readonly version:1;readonly minorVersion:1}|({readonly version:2;readonly minorVersion:0}&AmberV2));

interface BundledCatalogueProject {
 id:string;
 title:string;
 description:string;
 type:'mod'|'resourcepack'|'shader';
 versions:{
  id:string;
  label:string;
  gameVersions:string[];
  loaders:('fabric'|'quilt'|'forge'|'neoforge'|'liteloader')[];
  file:{name:string;asset:string;size:number;sha256:string};
 }[];
}

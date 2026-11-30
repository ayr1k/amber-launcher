/** AMBER / AmberE community SDK v1. Classic JS entry; bundle TS before packing. */
type InstanceInfo = {id:string; name:string; game:string; status:string};
type TaskInfo = {id:string; instanceId?:string; state:string; completed?:number; total?:number; kind?:string};
type SessionEvent = {instanceId:string; sessionId:string; at:string};
type Command = {id:string; instanceId:string|null; locale:string};
type Json = null|boolean|number|string|Json[]|{[key:string]:Json};
type Tag = 'main'|'section'|'article'|'div'|'nav'|'header'|'footer'|'h1'|'h2'|'h3'|'p'|'span'|'strong'|'em'|'small'|'label'|'button'|'input'|'ul'|'ol'|'li'|'table'|'thead'|'tbody'|'tr'|'td'|'th'|'progress'|'pre'|'code'|'img'|'details'|'summary'|'br';
type ElementNode = {tag:Tag; text?:string; children?:(ElementNode|string|number)[]; style?:Record<string,string>; action?:string; value?:number|string; max?:number; placeholder?:string; asset?:string; alt?:string};
declare const amber:{
 readonly version:1;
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
};

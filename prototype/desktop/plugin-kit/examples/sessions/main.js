let state={enabled:true,rows:[]},mode='journal',message='',open=false;
let queue=Promise.resolve(),zh=false;
const label=(chinese,english)=>zh?chinese:english;
function serial(fn){queue=queue.then(fn).catch(async e=>{message=e.message;if(open)await draw();else await amber.log(message);});return queue;}
async function draw(){
 const children=[{tag:'h1',text:mode==='options'?label('记录设置','Journal settings'):label('实例会话记录','Sessions')}];
 if(mode==='options')children.push({tag:'button',action:'toggle',text:state.enabled?label('暂停记录','Pause recording'):label('继续记录','Resume recording')});
 else children.push({tag:'button',action:'export',text:label('导出文本','Export text')},{tag:'ul',children:state.rows.slice(-60).reverse().map(r=>({tag:'li',text:r.at+' · '+r.type+' · '+r.instanceId}))});
 children.push({tag:'p',text:message});return amber.render({tag:'main',children});
}
amber.on('activate',()=>serial(async()=>{state=await amber.storage.get()||state;}));
for(const type of ['game.start','game.stop'])amber.on(type,e=>serial(async()=>{
 if(!state.enabled)return;state.rows.push({type,...e});state.rows=state.rows.slice(-100);await amber.storage.set(state);if(open)await draw();
}));
for(const id of ['journal','options'])amber.commands.register(id,cmd=>serial(async()=>{zh=cmd.locale==='zh-CN';message='';mode=id;open=true;await draw();}));
amber.on('action',e=>serial(async()=>{
 if(e.id==='export'){await amber.files.saveText(state.rows.map(r=>[r.at,r.type,r.instanceId,r.sessionId].join('\t')).join('\n'));message=label('已导出','Exported');}
 if(e.id==='toggle'){state.enabled=!state.enabled;await amber.storage.set(state);}
 await draw();
}));

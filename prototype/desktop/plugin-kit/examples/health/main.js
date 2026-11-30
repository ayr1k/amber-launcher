let focus=null,query='',zh=false;
const cell=text=>({tag:'td',text:String(text)});
async function draw(){
 try{
  const [instances,tasks]=await Promise.all([amber.instances(),amber.tasks()]);
  const rows=instances.filter(i=>(!focus||focus===i.id)&&i.name.toLowerCase().includes(query.toLowerCase())).map(i=>{
   const jobs=tasks.filter(t=>t.instanceId===i.id);
   const failed=jobs.filter(t=>t.state==='failed').length;
   const pending=jobs.filter(t=>t.state==='running').length;
   const score=Math.max(0,(i.status==='installed'?100:60)-Math.min(3,failed)*15-pending*5);
   return {tag:'tr',children:[cell(i.name),cell(i.game),cell(pending),cell(failed),{tag:'td',children:[{tag:'progress',max:100,value:score},' '+score]}]};
  });
  await amber.render({tag:'main',children:[{tag:'h1',text:zh?'实例健康面板':'Instance health'},
   {tag:'label',children:[zh?'搜索 ':'Search ',{tag:'input',action:'filter',value:query}]},
   {tag:'button',action:'refresh',text:zh?'刷新':'Refresh'},
   {tag:'table',children:[{tag:'tr',children:(zh?['实例','Minecraft','运行中','失败','评分']:['Instance','Minecraft','Running','Failed','Score']).map(text=>({tag:'th',text}))},...rows]},
   {tag:'p',text:zh?`匹配实例：${rows.length} · 近期任务：${tasks.length}`:`Matching instances: ${rows.length} · Recent tasks: ${tasks.length}`}]});
 }catch(e){await amber.render({tag:'p',text:String(e.message)});}
}
for(const id of ['dashboard','inspect'])amber.commands.register(id,async cmd=>{zh=cmd.locale==='zh-CN';focus=cmd.instanceId;await draw();});
amber.on('action',async e=>{if(e.id==='filter')query=e.value;await draw();});

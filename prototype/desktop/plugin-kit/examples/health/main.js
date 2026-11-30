let focus=null,query='';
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
  await amber.render({tag:'main',children:[{tag:'h1',text:'实例健康 / Instance health'},
   {tag:'label',children:['Search / 搜索 ',{tag:'input',action:'filter',value:query}]},
   {tag:'button',action:'refresh',text:'Refresh / 刷新'},
   {tag:'table',children:[{tag:'tr',children:['Instance','Minecraft','Running','Failed','Score'].map(text=>({tag:'th',text}))},...rows]},
   {tag:'p',text:rows.length+' matching instances · '+tasks.length+' recent tasks'}]});
 }catch(e){await amber.render({tag:'p',text:String(e.message)});}
}
for(const id of ['dashboard','inspect'])amber.commands.register(id,async cmd=>{focus=cmd.instanceId;await draw();});
amber.on('action',async e=>{if(e.id==='filter')query=e.value;await draw();});

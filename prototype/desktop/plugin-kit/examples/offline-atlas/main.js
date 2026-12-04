const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const pageBytes=3072,pageCount=Math.floor(64*1024*1024/pageBytes),sectionCount=64;
let page=0,zh=false,index=[],active=null;
function color(text){return [...text].reduce((v,c)=>v*64+alphabet.indexOf(c),0).toString(16).padStart(6,'0');}
async function show(){
 const bits=await amber.assets.read(page*pageBytes,pageBytes);
 const colors=[];
 for(let i=0;i<128;i+=4){
  const hex='#'+color(bits.slice(i,i+4));
  colors.push({tag:'span',style:{color:hex},text:'■ '+hex+' '});
 }
 const tools=[{tag:'button',action:'next',text:zh?'下一页':'Next page'}];
 if(amber.has('tasks.create')&&!active)tools.push({tag:'button',action:'index',text:zh?'建立分区索引':'Index atlas sections'});
 if(index.length){
  tools.push({tag:'p',text:(zh?'已索引分区：':'Indexed sections: ')+index.length});
  for(const entry of index.slice(0,8))tools.push({tag:'button',action:'page:'+entry.page,text:'#'+entry.color});
 }
 await amber.render({tag:'main',children:[{tag:'h1',text:zh?'离线色彩图集':'Offline colour atlas'},
  {tag:'p',text:String(page+1)},...colors,...tools]});
}
async function buildIndex(){
 if(active||!amber.has('tasks.create'))return;
 const job={id:null,cancelled:false};
 active=job;
 try{
  job.id=await amber.background.start(zh?'图集分区索引':'Atlas section index');
  const sections=[];
  for(let i=0;i<sectionCount&&!job.cancelled;i++){
   const first=Math.floor(i*pageCount/sectionCount);
   const sample=await amber.assets.read(first*pageBytes,3);
   if(job.cancelled)return;
   sections.push({page:first,color:color(sample)});
   if(i%2===1){
    await amber.background.update(job.id,Math.floor((i+1)*100/sectionCount));
    await amber.background.wait(job.id,220);
   }
  }
  if(!job.cancelled){await amber.background.finish(job.id);index=sections;}
 }catch(error){
  if(!job.cancelled&&error.message!=='CANCELLED'){
   if(job.id)await amber.background.finish(job.id).catch(()=>{});
   throw error;
  }
 }finally{active=null;}
 await show();
}
amber.commands.register('atlas',async cmd=>{zh=cmd.locale==='zh-CN';await show();});
amber.on('tasks.cancelled',e=>{if(active?.id===e.id)active.cancelled=true;});
amber.on('action',async e=>{
 if(e.id==='index')await buildIndex();
 else if(e.id==='next'){page=(page+1)%pageCount;await show();}
 else if(e.id.startsWith('page:')){
  const selected=Number(e.id.slice(5));
  if(index.some(row=>row.page===selected)){page=selected;await show();}
 }
});

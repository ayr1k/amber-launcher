let lang='en-US',open=false,revision=0;
const tr=(zh,en)=>lang==='zh-CN'?zh:en;
async function draw(){
 const rev=++revision;if(!open)return;
 if(!(amber.minorVersion>=1))return amber.render({tag:'p',text:tr('需要 SDK 1.1。','SDK 1.1 is required.')});
 if(!amber.has('playtime.read'))return amber.render({tag:'p',text:tr('游玩记录权限已关闭。','Playtime access is turned off.')});
 try{
  const cfg=await amber.settings.get(),data=await amber.playtime({group:cfg.group});
  if(revision!==rev||!amber.has('playtime.read'))return;
  const rows=data.rows,points=rows.map(r=>({label:r.label,value:r.observedMs===null?null:Math.round(r.observedMs/6000)/10}));
  await amber.render({tag:'main',children:[{tag:'h1',text:tr('游玩统计','Play statistics')},{tag:'p',text:tr('时区：','Time zone: ')+data.timezone},{tag:'chart',kind:cfg.group==='date'?'line':'bar',title:tr('已记录时长（分钟）','Observed playtime (minutes)'),points},{tag:'dataTable',columns:[tr('分组','Group'),tr('分钟','Minutes'),tr('覆盖情况','Coverage')],pageSize:cfg.pagesize,rows:rows.map((r,i)=>[r.label,points[i].value??'—',({complete:tr('完整','Complete'),partial:tr('部分','Partial'),unknown:tr('未知','Unknown')})[r.coverage]])}]});
 }catch(e){if(revision===rev)await amber.render({tag:'p',text:e.message});}
}
amber.commands.register('open',c=>{open=true;lang=c.locale;return draw();});
amber.on('permissions',draw);amber.on('settings.changed',draw);

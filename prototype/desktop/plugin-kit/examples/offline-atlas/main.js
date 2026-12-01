let page=0,zh=false;
async function show(){
 const bits=await amber.assets.read(page*3072,3072);
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
 const colors=[];
 for(let i=0;i<128;i+=4){
  const rgb=[...bits.slice(i,i+4)].reduce((v,c)=>v*64+alphabet.indexOf(c),0);
  const hex='#'+rgb.toString(16).padStart(6,'0');
  colors.push({tag:'span',style:{color:hex},text:'■ '+hex+' '});
 }
 await amber.render({tag:'main',children:[{tag:'h1',text:zh?'离线色彩图集':'Offline colour atlas'},{tag:'p',text:String(page+1)},...colors,{tag:'button',action:'next',text:zh?'下一页':'Next page'}]});
}
amber.commands.register('atlas',async cmd=>{zh=cmd.locale==='zh-CN';await show();});
amber.on('action',async e=>{if(e.id==='next'){page=(page+1)%21845;await show();}});

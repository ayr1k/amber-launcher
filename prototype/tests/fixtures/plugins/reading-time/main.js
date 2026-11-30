// Independent SDK consumer. Counts words and estimates reading time locally.
async function page(message){
 await amber.render({tag:'main',children:[{tag:'h1',text:'Reading time'},{tag:'p',text:message},{tag:'button',action:'pick',text:'Choose text'}]});
}
amber.commands.register('read',()=>page('Choose a text file to estimate reading time.'));
amber.on('action',async e=>{
 if(e.id!=='pick')return;
 try{
  const words=(await amber.files.readText()).trim().split(/\s+/).filter(Boolean).length;
  await page(words+' words · '+Math.ceil(words/200)+' min');
 }catch(error){await page(error.message);}
});

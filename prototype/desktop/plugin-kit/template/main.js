let count=0;
function draw(){return amber.render({tag:'main',children:[{tag:'h1',text:'My tool'},{tag:'button',action:'count',text:'Count · '+count}]});}
amber.commands.register('open',draw);
amber.on('action',async e=>{if(e.id==='count'){count++;await draw();}});

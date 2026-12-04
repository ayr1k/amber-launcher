async function publish(){
 if(amber.has('content.catalogue')){
  await amber.content.publishCatalogue('resources',JSON.parse(await amber.assetText('catalog.json')));
 }
}
amber.on('activate',publish);
amber.on('permissions',publish);

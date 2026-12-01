async function publish(){if(amber.has('content.provide'))await amber.content.publish('performance',JSON.parse(await amber.assetText('catalog.json')));}
amber.on('activate',publish);
amber.on('permissions',publish);

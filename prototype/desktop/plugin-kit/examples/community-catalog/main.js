async function publish(){if(amber.has('content.provide'))await amber.content.publish('performance',[{projectId:'AANobbMI',title:'Sodium'},{projectId:'YL57xq9U',title:'Iris Shaders'}]);}
amber.on('activate',publish);
amber.on('permissions',publish);

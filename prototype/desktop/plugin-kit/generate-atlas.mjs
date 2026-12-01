import {open} from 'node:fs/promises';
import {join} from 'node:path';
const out=await open(join(process.argv[2],'bulk.bin'),'wx');
try{const tile=Buffer.alloc(65536);for(let i=0;i<1024;i++){for(let j=0;j<tile.length;j++)tile[j]=(i*17+j*31+(j>>8))&255;await out.writeFile(tile);}}finally{await out.close();}

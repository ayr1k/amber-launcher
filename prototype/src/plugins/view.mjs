// SPDX-License-Identifier: MPL-2.0
const tags=new Set('main section article div nav header footer h1 h2 h3 p span strong em small label button input ul ol li table thead tbody tr td th progress pre code img details summary br'.split(' '));
const styles=new Set('display gridTemplateColumns gap padding margin alignItems justifyContent flexDirection flexWrap alignSelf backgroundColor color fontSize fontWeight textAlign border borderRadius width maxWidth height overflow'.split(' '));
import {renderWidget} from './widgets1712.mjs';
export function renderTree(tree,assets,emit,locale){
 let count=0;
 function build(node,depth){
  if(++count>800||depth>24)throw Error('UI budget exceeded');
  if(typeof node==='string'||typeof node==='number')return document.createTextNode(String(node));
  if(node?.tag==='chart'||node?.tag==='dataTable'){
   const cells=node.tag==='chart'?(node.points?.length||0)+10:Math.min(node.rows?.length||0,Math.min(50,Math.max(1,Number.isInteger(node.pageSize)?node.pageSize:10)))*(1+(node.columns?.length||0))+20;
   count+=cells;if(count>800)throw Error('UI budget exceeded');return renderWidget(node,locale);
  }
  if(!node||!tags.has(node.tag))throw Error('Unsupported element');
  const el=document.createElement(node.tag);
  if(node.text!==undefined)el.textContent=String(node.text);
  for(const [key,val] of Object.entries(node.style||{})){
   if(styles.has(key)&&typeof val==='string'&&val.length<120&&!/[();\\@]/.test(val))el.style[key]=val;
  }
  if(node.tag==='img'){
   const path=node.asset;
   if(typeof path!=='string'||!/\.(png|jpg|webp)$/.test(path)||!Object.hasOwn(assets,path))throw Error('Unknown image');
   el.src='data:image/'+(path.endsWith('.jpg')?'jpeg':path.split('.').pop())+';base64,'+assets[path];
   el.alt=String(node.alt||'');
  }
  if(node.tag==='input'){el.value=String(node.value||'');el.placeholder=String(node.placeholder||'');el.maxLength=1024;}
  if(node.tag==='progress'){el.max=Number(node.max)||100;el.value=Number(node.value)||0;}
  if(node.action){
   const event=node.tag==='input'?'change':'click';
   el.addEventListener(event,()=>emit({type:'action',value:{id:node.action,value:node.tag==='input'?el.value:null}}));
  }
  for(const child of node.children||[])el.append(build(child,depth+1));
  return el;
 }
 const root=build(tree,0);document.body.replaceChildren(root);
}

// All widget data stays within the isolated plugin window.
export function renderWidget(node,locale){
 const zh=locale==='zh-CN',array=(v,max)=>Array.isArray(v)&&v.length<=max;
 if(node.tag==='chart'){
  if(!['line','bar'].includes(node.kind)||!array(node.points,366)||!node.points.every(p=>p&&typeof p.label==='string'&&(p.value===null||Number.isFinite(p.value)&&p.value>=0)))throw Error('Invalid chart');
  const ns='http://www.w3.org/2000/svg',figure=document.createElement('figure'),caption=document.createElement('figcaption');caption.textContent=String(node.title||'');figure.append(caption);
  const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 480 150');svg.style.width='100%';svg.setAttribute('role','img');svg.setAttribute('aria-label',caption.textContent);
  const max=Math.max(1,...node.points.map(p=>p.value??0)),step=460/Math.max(1,node.points.length);
  function shape(tag,attrs){const element=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))element.setAttribute(k,String(v));svg.append(element);}
  shape('line',{x1:8,y1:135,x2:472,y2:135,stroke:'#75857b'});
  const path=[];let gap=true;
  node.points.forEach((p,i)=>{if(p.value===null){gap=true;return;}const x=10+step*(i+.5),y=135-(p.value/max)*120;
   if(node.kind==='bar')path.push('M'+(x-step*.35)+' 135 V'+y+' h'+step*.7+' V135 Z');
   else path.push((gap?'M':'L')+x+' '+y+' l0.01 0');gap=false;
  });
  shape('path',{d:path.join(' '),fill:node.kind==='bar'?'#326849':'none',stroke:'#326849','stroke-width':2,'stroke-linecap':'round'});
  figure.append(svg);const detail=document.createElement('details'),summary=document.createElement('summary');summary.textContent=zh?'查看图表数据':'View chart data';detail.append(summary);for(const p of node.points){const li=document.createElement('p');li.textContent=p.label+' · '+(p.value??(zh?'缺少记录':'Missing records'));detail.append(li);}figure.append(detail);return figure;
 }
 if(!array(node.columns,8)||!node.columns.length||!node.columns.every(c=>typeof c==='string')||!array(node.rows,500)||!node.rows.every(r=>array(r,8)&&r.length===node.columns.length&&r.every(v=>typeof v==='string'||Number.isFinite(v))))throw Error('Invalid table');
 const box=document.createElement('section'),search=document.createElement('input'),table=document.createElement('table'),prev=document.createElement('button'),next=document.createElement('button'),status=document.createElement('span');
 let page=0;const size=Math.min(50,Math.max(1,Number.isInteger(node.pageSize)?node.pageSize:10));
 search.type='search';search.placeholder=zh?'筛选表格':'Filter table';search.setAttribute('aria-label',search.placeholder);prev.textContent=zh?'上一页':'Previous';next.textContent=zh?'下一页':'Next';status.setAttribute('aria-live','polite');
 function draw(){const q=search.value.trim().toLowerCase(),rows=node.rows.filter(r=>r.some(v=>String(v).toLowerCase().includes(q))),pages=Math.max(1,Math.ceil(rows.length/size));page=Math.max(0,Math.min(pages-1,page));table.replaceChildren();
  const add=(cells,tag)=>{const tr=document.createElement('tr');for(const v of cells){const c=document.createElement(tag);c.textContent=v;tr.append(c);}table.append(tr);};
  add(node.columns,'th');rows.slice(page*size,page*size+size).forEach(r=>add(r,'td'));status.textContent=(page+1)+' / '+pages;prev.disabled=page===0;next.disabled=page+1>=pages;}
 search.oninput=()=>{page=0;draw();};prev.onclick=()=>{page--;draw();};next.onclick=()=>{page++;draw();};box.append(search,table,prev,status,next);draw();return box;
}

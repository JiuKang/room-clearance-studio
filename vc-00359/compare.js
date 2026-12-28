/* Two independent renderings of the same room, with a standalone SVG print. */
(function(root){
'use strict';
const $=id=>document.getElementById(id), doc=$('comparison');
const cm=v=>String(+v.toFixed(2)),same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
function changes(a,b){
 const lines=[];
 if(a.width!==b.width||a.height!==b.height)lines.push(`房间　${a.width} × ${a.height} → ${b.width} × ${b.height} cm`);
 for(const [key,name] of [['entry','入户门'],['exit','阳台门']]){
   const u=a.doors[key],v=b.doors[key];
   if(u.y!==v.y||u.width!==v.width)lines.push(`${name}　净宽 ${u.width} → ${v.width} cm，门中心距上墙 ${u.y} → ${v.y} cm`);
 }
 if(!same(a.columns,b.columns)){
   const info=p=>p.columns.map(r=>`中心 (${r.x}, ${r.y})，${r.w} × ${r.d} cm`).join('、')||'无';
   lines.push('固定柱　'+info(a)+' → '+info(b));
 }
 const ref=new Map(a.items.map(it=>[it.id,it]));
 for(const next of b.items){
   const old=ref.get(next.id);ref.delete(next.id);
   const name=next.id+' '+next.name;
   if(!old||old.style!==next.style||old.name!==next.name){
     lines.push((old?'替换为':'新增')+' '+name+'　'+next.w+' × '+next.d+' cm');continue;
   }
   const details=[];
   if(old.angle!==next.angle)details.push('角度 '+old.angle+'° → '+next.angle+'°');
   if(old.w!==next.w)details.push('宽 '+cm(old.w)+' → '+cm(next.w)+' cm');
   if(old.d!==next.d)details.push('深 '+cm(old.d)+' → '+cm(next.d)+' cm');
   if(Math.hypot(next.x-old.x,next.y-old.y)>1e-7)details.push(`中心 (${cm(old.x)}, ${cm(old.y)}) → (${cm(next.x)}, ${cm(next.y)}) cm`);
   if(details.length)lines.push(name+'　'+details.join('，'));
 }
 for(const old of ref.values())lines.push('移除 '+old.id+' '+old.name);
 if(a.threshold!==b.threshold)lines.push('通道要求　'+a.threshold+' → '+b.threshold+' cm');
 return lines;
}
function illustration(original){
 const p=structuredClone(original),a=p.items[0];
 if(p.id==='rotate')Object.assign(a,{angle:90,y:60});
 if(p.id==='depth')Object.assign(a,{d:90,y:45});
 if(p.id==='door')Object.assign(a,{x:60,y:150});
 if(p.id==='turn')Object.assign(a,{x:348,y:281});
 return p;
}
function planGraphic(p,r,index){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 Blueprint.render(svg,p,r,{selected:null,grid:false,route:true,compact:false});
 // The two documents share a DOM. All texture, filter and paint references get unique IDs.
 const suffix='-compare'+index;
 svg.querySelectorAll('[id]').forEach(el=>el.id+=suffix);
 svg.querySelectorAll('*').forEach(el=>{
   for(const attr of Array.from(el.attributes)){
     if(attr.value.includes('url(#'))el.setAttribute(attr.name,attr.value.replace(/url\(#([^)]*)\)/g,'url(#$1'+suffix+')'));
   }
   for(const a of ['tabindex','data-unit','aria-pressed','role'])el.removeAttribute(a);
 });
 svg.setAttribute('role','img');svg.setAttribute('aria-label',p.name+' '+r.state+' '+cm(r.width)+'厘米');
 return svg;
}
function subject(name,p,r,i){
 const part=document.createElement('section');
 part.className='paperCard'+(r.pass?'':' blocked');
 part.innerHTML=`<div class="cardTitle"><strong>${name}</strong><span>${r.state}</span></div><div class="cardData"><b>${cm(r.width)} cm</b><span>要求 ${p.threshold} cm</span></div>`;
 part.append(planGraphic(p,r,i));return part;
}
function exportSheet(title,parts,delta,lines,download){
 const W=1440,H=669+lines.length*30,ns='http://www.w3.org/2000/svg';
 const sheet=document.createElementNS(ns,'svg');
 sheet.setAttribute('viewBox',`0 0 ${W} ${H}`);sheet.setAttribute('width',W);sheet.setAttribute('height',H);
 sheet.setAttribute('font-family','PingFang SC, Microsoft YaHei, sans-serif');
 function label(x,y,value,size,weight=500,fill='#233931'){
   const t=document.createElementNS(ns,'text');
   for(const [k,v] of Object.entries({x,y,'font-size':size,'font-weight':weight,fill}))t.setAttribute(k,v);
   t.textContent=value;sheet.append(t);
 }
 sheet.innerHTML=`<rect width="100%" height="100%" fill="#eff4f1"/><rect width="1440" height="9" fill="#146b55"/>`;
 label(42,58,'栖尺    /    '+title+'    ·    摆放对比',25,650);
 label(1110,58,'全程净宽变化    '+delta,21,600,'#11614e');
 for(const [i,part] of parts.entries()){
   const x=34+695*i;
   sheet.insertAdjacentHTML('beforeend',`<rect x="${x}" y="87" width="675" height="474" rx="14" fill="white" stroke="#d4ded9"/>`);
   const plan=part.querySelector('svg').cloneNode(true);
   for(const [k,v] of Object.entries({x:x+14,y:151,width:647,height:391}))plan.setAttribute(k,v);
   sheet.append(plan);
   label(x+25,128,part.querySelector('strong').textContent,20,600);
   label(x+235,128,part.querySelector('b').textContent+'   /   '+part.querySelector('.cardData span').textContent+'   ·   '+part.querySelector('.cardTitle span').textContent,19,600,part.classList.contains('blocked')?'#a63c25':'#096951');
 }
 lines.forEach((v,i)=>label(45,604+i*30,v,17));
 label(45,H-28,'按矩形占地与通行圆直径计算。平面净宽不含转身、门扇与净高影响，现场需复尺。',15,400,'#4f655d');
 download('栖尺-摆放对比.svg',new XMLSerializer().serializeToString(sheet),'image/svg+xml');
}
function open(cur,original,assess,download,apply,recommendation=null){
 const choice=$('refPlan'), saved=cur.saved, current=cur.plan;
 const someChange=!same(current,original);
 const useSaved=saved&&!same(saved,current);
 choice.value=useSaved?'saved':'original';
 $('refLabel').hidden=!!recommendation||!saved||same(saved,original)||same(saved,current);
 function update(){
   const ref=recommendation?current:(choice.value==='saved'&&saved?saved:original);
   const example=!recommendation&&ref===original&&!someChange;
   const next=recommendation?recommendation.plan:example?illustration(original):current;
   const a=assess(ref),b=assess(next);
   const delta=b.width-a.width;
   const label=(delta>1e-6?'+':delta< -1e-6?'−':'')+cm(Math.abs(delta))+' cm';
   const parts=[subject(recommendation?'当前摆法':ref===saved?'已保存方案':'原始图纸',ref,a,0),subject(recommendation?'建议摆法':example?'试摆预览':'当前摆法',next,b,1)];
   $('compareTitle').textContent=recommendation?'找到一种可通行的摆法':'方案对比';
   $('compareSummary').textContent=recommendation?recommendation.action+'，保留原尺寸。仅核对落位，请另核搬运空间。':ref.name+(example?'　·　预览不会更改图纸':'　·　按相同比例对照');
   const width=Math.max(ref.width,next.width),height=Math.max(ref.height,next.height);
   for(const part of parts)part.querySelector('svg').setAttribute('viewBox',`-58 -49 ${width+116} ${height+102}`);
   $('pair').replaceChildren(...parts);
   const diff=changes(ref,next);
   if(!diff.length)diff.push('两张图的家具与通行要求相同。');
   $('diffWidth').textContent=label;$('diffWidth').className=delta< -1e-6?'decrease':'';
   $('differences').replaceChildren(...diff.map(t=>{const line=document.createElement('p');line.textContent=t;return line}));
   $('adoptPlan').textContent=recommendation?'应用建议':example?'应用试摆':'返回编辑';
   $('adoptPlan').onclick=()=>{doc.close();if(example||recommendation)apply(next)};
   $('compareExport').onclick=()=>exportSheet(ref.name,parts,label,diff,download);
 }
 choice.onchange=update;update();doc.showModal();
}
$('compareClose').onclick=()=>doc.close();
doc.addEventListener('click',e=>{if(e.target===doc)doc.close()});
root.PlanCompare={open};
})(globalThis);

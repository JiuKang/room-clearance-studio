/* Arc-length playback of a validated centre line. No interpolated shortcuts. */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const G=node?require('./geometry.js'):root.PlanGeo;
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
const round=n=>Number(n.toFixed(2));
function trace(p,report){
 if(!report.pass || report.path.length<2)throw new Error('这张图暂时没有符合要求的路线。');
 let length=0,min=Infinity,hit;
 const sections=[];
 for(let i=1;i<report.path.length;i++){
  const a=report.path[i-1],b=report.path[i],d=Math.hypot(b.x-a.x,b.y-a.y);
  if(d<1e-8)continue;
  const room=G.segmentClearance(p,a,b)*2;
  if(room+1e-6<p.threshold)throw new Error('路线的整段净距需要复核。');
  const part={a,b,d,start:length,end:length+d};
  if(room<min-1e-8){min=room;hit=part}
  sections.push(part);length+=d;
 }
 if(!hit)throw new Error('路线长度不足。');
 // Minimum clearance over a growing prefix is non-increasing. Locate the
 // first limiting cross section on the tightest segment, including tangency.
 let lo=0,hi=1;
 for(let i=0;i<44;i++){
   const t=(lo+hi)/2;
   if(2*G.segmentClearance(p,hit.a,mix(hit.a,hit.b,t))<=min+1e-9)hi=t;
   else lo=t;
 }
 let tight=hit.start+hi*hit.d;
 function sample(s){
   s=Math.min(length,Math.max(0,s));
   const seg=sections.find(v=>v.end>=s)||sections.at(-1);
   const q=mix(seg.a,seg.b,(s-seg.start)/seg.d);
   const diameter=2*G.segmentClearance(p,q,q);
   return {...q,diameter,distance:s,heading:Math.atan2(seg.b.y-seg.a.y,seg.b.x-seg.a.x)*180/Math.PI};
 }
 // Several positions may tie, particularly a tangent entry and the gap between
 // two cabinets. Prefer the point that explains the ruler on the floor plan.
 if(report.pinch){
  const m=mix(...report.pinch,.5);let best=Infinity;
  for(const seg of sections){
   const t=Math.max(0,Math.min(1,((m.x-seg.a.x)*(seg.b.x-seg.a.x)+(m.y-seg.a.y)*(seg.b.y-seg.a.y))/(seg.d*seg.d)));
   const q=sample(seg.start+t*seg.d),dist=Math.hypot(q.x-m.x,q.y-m.y);
   if(Math.abs(q.diameter-min)<1e-6 && dist<best){best=dist;tight=q.distance}
  }
 }
 return {sample,length,min,tight,sections};
}
if(node){module.exports={trace};return}
const $=id=>document.getElementById(id);
let stop=null;
function open(plan,report){
 if(!report.pass)return;
 if(stop)stop();
 const line=trace(plan,report),p=plan,modal=$('walkDialog'),drawing=$('walkDrawing');
 let pos=0,frame=0,startAt=0,last=0;
 const range=$('walkProgress'),toggle=$('walkToggle'),radius=p.threshold/2;
 Blueprint.render(drawing,p,{...report,pinch:null},{selected:null,grid:false,route:true,compact:innerWidth<650});
 // A separate namespace prevents the editor's filters from leaking into this view.
 for(const el of drawing.querySelectorAll('*')){
  if(el.id)el.id='walk-'+el.id;
  for(const a of [...el.attributes])if(a.value.includes('url(#'))el.setAttribute(a.name,a.value.replaceAll('url(#','url(#walk-'));
  for(const a of ['tabindex','data-unit','role','aria-pressed'])el.removeAttribute(a);
 }
 const path=report.path.map(v=>v.x+','+v.y).join(' ');
 drawing.insertAdjacentHTML('beforeend',`<g pointer-events="none">
   <polyline stroke="#09564d" fill="none" stroke-width="2.8" points="${path}" pathLength="1000" id="walkTrail"/>
   <circle id="walkMarker" fill="#087e682d" r="${radius}" stroke="#08604c" stroke-width="1.8"/>
   <g id="walker"><circle r="12" fill="#085e4b" stroke="#fff" stroke-width="1.5"/><path d="M7 0 -5 -6 -2 0 -5 6Z" fill="#fff"/></g>
   </g>`);
 $('walkTitle').textContent=plan.name.split(' · ')[0]+'通道试走';
 $('walkTarget').textContent=p.threshold+' cm';
 $('walkMinimum').textContent=round(line.min)+' cm';
 $('walkLength').textContent=(line.length/100).toFixed(2)+' m';
 const samples=Array.from({length:161},(_,i)=>line.sample(line.length*i/160).diameter);
 const hi=Math.max(...samples,p.threshold+20)+4,low=p.threshold-8;
 const norm=v=>64-58*(v-low)/(hi-low);
 const points=samples.map((v,i)=>[i*5,+norm(v).toFixed(2)].join(',')).join(' ');
 $('walkChart').innerHTML=`<polygon points="0,70 ${points} 800,70" fill="#d5ece1"/><polyline points="${points}" stroke="#20745d" stroke-width="2.2" fill="none" vector-effect="non-scaling-stroke"/><path d="M0 ${norm(p.threshold)}H800" stroke="#b66936" stroke-width="1.3" stroke-dasharray="6 4" vector-effect="non-scaling-stroke"/><path id="walkSeek" stroke="#123e38" stroke-width="1.5" vector-effect="non-scaling-stroke"/>`;
 function paint(s){
   pos=Math.max(0,Math.min(line.length,s));
   const q=line.sample(pos),percent=pos/line.length;
   $('walkMarker').setAttribute('cx',q.x);$('walkMarker').setAttribute('cy',q.y);
   $('walker').setAttribute('transform',`translate(${q.x} ${q.y}) rotate(${q.heading})`);
   $('walkTrail').setAttribute('stroke-dasharray',`${percent*1000} 1001`);
   $('walkCoords').textContent=`(${round(q.x)}, ${round(q.y)}) cm`;
   $('walkDiameter').textContent=round(q.diameter)+' cm';
   $('walkSeek').setAttribute('d',`M${percent*800} 0V70`);
   $('walkNow').textContent=(pos/100).toFixed(2)+' m';
   range.value=Math.round(percent*1000);
   range.setAttribute('aria-valuetext',`已行进 ${round(pos)} 厘米，原地可容直径 ${round(q.diameter)} 厘米`);
   if(!frame)toggle.textContent=pos>=line.length?'重新试走':pos>0?'继续':'开始试走';
 }
 function pause(){
   if(frame)cancelAnimationFrame(frame);frame=0;
   toggle.textContent=pos>=line.length?'重新试走':pos>0?'继续':'开始试走';
 }
 function tick(now){
   if(!modal.open)return;
   paint(startAt+(now-last)*.08);
   if(pos>=line.length){pause();return}
   frame=requestAnimationFrame(tick);
 }
 toggle.onclick=()=>{
  if(frame){pause();return}
  if(pos>=line.length)paint(0);
  startAt=pos;last=performance.now();toggle.textContent='暂停';
  frame=requestAnimationFrame(tick);
 };
 range.oninput=()=>{pause();paint(line.length*Number(range.value)/1000)};
 $('walkTight').onclick=()=>{pause();paint(line.tight)};
 $('walkClose').onclick=()=>modal.close();
 const hide=()=>{if(document.hidden)pause()};
 document.addEventListener('visibilitychange',hide);
 stop=()=>{pause();document.removeEventListener('visibilitychange',hide);stop=null};
 modal.onclose=stop;
 paint(0);modal.showModal();
}
root.WalkThrough={open,trace};
})(globalThis);

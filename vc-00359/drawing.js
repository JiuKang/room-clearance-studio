/* Original plan renderer. Drawing coordinates and measurements use centimetres. */
(function(root) {
'use strict';
const line=(x,y,X,Y,stroke='#50665e',width=1,more='')=>`<path d="M${x} ${y}L${X} ${Y}" stroke="${stroke}" stroke-width="${width}" fill="none" ${more}/>`;
const box=(x,y,w,h,fill,stroke='none',r=0,weight=1)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" rx="${r}" stroke-width="${weight}"/>`;
const dot=(x,y,r,fill,stroke='none',sw=1)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const text=(x,y,s,size=10,fill='#475e56',weight=500)=>`<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" font-weight="${weight}" text-anchor="middle" dominant-baseline="central">${s}</text>`;
const defs=`<defs>
<pattern id="wood" width="71" height="13" patternUnits="userSpaceOnUse"><rect width="71" height="13" fill="#dab185"/><path d="M0 2 Q17 0 35 3T71 2 M0 5 Q21 2 40 6T71 5 M0 9 Q16 8 37 10T71 9 M3 12H53" fill="none" stroke="#b68557" stroke-width=".6" opacity=".55"/><path d="M9 7H38M27 1H60" stroke="#f3d1a9" stroke-width=".65"/></pattern>
<pattern id="floor" width="146" height="72" patternUnits="userSpaceOnUse"><rect width="146" height="72" fill="#fdfbf6"/><path d="M0 12H146M0 36H146M0 60H146" stroke="#f8f4eb" stroke-width="23"/><path d="M0 0H146M0 24H146M0 48H146M48 0V24M115 24V48M12 48V72" stroke="#e8e1d4" stroke-width=".65"/><path d="M9 6H40M17 9H37M60 17H133M44 32H103M53 35H90M24 64H81M33 61H72" stroke="#f1eadf" stroke-width=".6"/></pattern>
<pattern id="gridlines" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M10 0H0V10" fill="none" stroke="#538074" stroke-width=".65"/></pattern>
<pattern id="fabric" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 0L3 3 M3 0L0 3" stroke="#836347" stroke-width=".3" opacity=".32"/></pattern>
<pattern id="concrete" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="5" height="5" fill="#cbd2d0"/><path d="M0 0V5" stroke="#7f8f8b" stroke-width="1.7"/></pattern>
<linearGradient id="linen" x2="0" y2="1"><stop stop-color="#f3e7d2"/><stop offset="1" stop-color="#d7c3a7"/></linearGradient>
<linearGradient id="sage" x2=".15" y2="1"><stop stop-color="#b2c4a2"/><stop offset="1" stop-color="#8da282"/></linearGradient>
<filter id="lift" x="-40%" y="-50%" width="185%" height="210%"><feDropShadow dx="1.5" dy="3.5" stdDeviation="3.4" flood-color="#393526" flood-opacity=".18"/></filter>
<filter id="house" x="-18%" y="-18%" width="140%" height="148%"><feDropShadow dx="2" dy="6" stdDeviation="6" flood-color="#21392c" flood-opacity=".13"/></filter>
</defs>`;
function sprig(x,y,s){
 let v=dot(1,2,11,'#75695142')+dot(0,0,10,'#fff7e8','#bda47f')+dot(0,0,8,'#7a5537');
 for(let i=0;i<19;i++)v+=`<g transform="rotate(${i*137.5}) scale(${1.15-i*.037})"><path d="M0 0Q-10 -11 1 -20 Q10 -7 0 0" fill="${['#477956','#739358','#8fad62','#3c6847','#638d53'][i%5]}" stroke="#426a42" stroke-width=".4"/><path d="M0 0L1 -16" stroke="#d9e4a0" stroke-width=".45"/></g>`;
 return `<g transform="translate(${x} ${y}) scale(${s})">${v}</g>`;
}
function cushion(x,y,w,h,angle,colour,edge){
 return `<g transform="translate(${x} ${y}) rotate(${angle})">`+box(-w/2+1,-h/2+2,w,h,'#4c351d42','none',5)+box(-w/2,-h/2,w,h,colour,edge,5,.8)+box(-w/2+2,-h/2+2,w-4,h-4,'url(#fabric)',edge,4,.4)+`<path d="M${-w/2+2} ${-h/2+2}l5 4M${w/2-2} ${h/2-2}l-5 -4" stroke="${edge}" fill="none" stroke-width=".7"/></g>`
}
function art(style){
 let s='';
 if(style==='oak'){
   s=box(0,0,120,60,'#9e6f48','#815a39',2)+box(1,1,118,54,'url(#wood)','#b78657',1)
    +box(4,4,112,48,'none','#e7c39a',1,.9);
   for(let k=0;k<3;k++)s+=box(1+k*40,55,38,4,'#c7976a','#8c603a',.7,.6)+box(14+k*40,55,12,2,'#725536','none',1);
   s+=`<g transform="translate(82 12) rotate(11)">`+box(2,2,20,28,'#a58464')+box(0,0,20,28,'#44645d')+box(2,-2,18,26,'#fffbe8','#aa9870',.6,.6)+box(5,2,12,10,'#a9bbb0')+line(5,16,14,16,'#697265',1)+line(5,19,10,19,'#697265',.6)+'</g>'+sprig(24,25,.96);
   return [s,120,60];
 }
 if(style==='bench'){
   s=box(0,0,180,100,'url(#wood)','#976e48',4)+box(4,3,172,92,'#c7a886','#967b5e',5);
   for(let i=0;i<3;i++){
     const a=6+56*i;
     s+=box(a,5,55.6,78,'url(#linen)','#ae9378',5)+box(a+2,7,51.6,73,'url(#fabric)','#d1bfa4',4,.85);
     s+=box(a+1,83,54,12,'#bd9064','#9f744e',1.5,.6)+box(a+20,86,15,2,'#825d3c','none',1);
   }
   s+=cushion(32,55,37,36,14,'#c1835b','#96613d')+cushion(51,61,31,28,-11,'#f5e9ce','#bca47f')+cushion(147,53,35,34,-13,'#7d978d','#516f60');
   return [s,180,100];
 }
 if(style==='seat'){
   s=box(0,0,92,96,'#788f70','#60795a',13)+box(2,2,88,92,'url(#sage)','#60795a',11)+box(13,5,66,69,'#b3c5a9','#799372',9)+box(16,8,60,62,'url(#fabric)','#d1dec2',7);
   for(const x of [2,77])s+=box(x,4,13,78,'url(#sage)','#758b6d',6);
   s+=box(5,74,82,19,'url(#sage)','#678365',8)+cushion(56,60,34,27,-14,'#f5e3bf','#ab9873');
   return [s,92,96];
 }
 s=box(0,0,76,74,'url(#wood)','#90633f',13,1.2)+box(3,3,70,68,'none','#f0d5ab',11);
 s+=sprig(48,23,.82)+dot(25,48,10,'#88694688')+dot(24,46,9,'#f8f3dc','#a98a65',.7)+dot(28,46,3,'#fffbe7','#c2b59b',.6)+dot(23,46,6,'#fffbea','#cfbea1',.6)+dot(23,46,4.5,'#6f4328');
 return [s,76,74];
}
function furniture(r){
 const [v,w,d]=art(r.style);
 return `<g transform="translate(${-r.w/2} ${-r.d/2}) scale(${r.w/w} ${r.d/d})">${v}</g>`;
}
function preview(r){
 const [v,w,d]=art(r.style);
 // Local thumbnails intentionally use flat fills to remain independent of SVG IDs.
 return `<svg viewBox="-3 -3 ${w+6} ${d+6}" aria-hidden="true">${v.replaceAll('url(#wood)','#dbb487').replaceAll('url(#sage)','#a1b899').replaceAll('url(#linen)','#e2d2b7').replaceAll('url(#fabric)','none')}</svg>`;
}
function dim(x,y,X,Y,value,f){
 const w=Math.hypot(X-x,Y-y),ang=X===x?-90:0,ink='#647972';
 return `<g transform="translate(${(x+X)/2} ${(y+Y)/2}) rotate(${ang})">`+
  line(-w/2,-6,-w/2,7,ink,.8)+line(w/2,-6,w/2,7,ink,.8)+line(-w/2,0,-f*2.55,0,ink,.8)+line(f*2.55,0,w/2,0,ink,.8)+
  line(-w/2-3,3,-w/2+3,-3,ink,1.4)+line(w/2-3,3,w/2+3,-3,ink,1.4)+text(0,0,value,f,ink,600)+'</g>';
}
function render(svg,p,report,opts){
 const {width:W,height:H,doors:{entry,exit}}=p;
 const f=opts.compact?15:10.5, good=report.pass, ink=good?'#096952':'#b03b21', red='#b03b21',muted='#526c61';
 const top=d=>d.y-d.width/2,bot=d=>d.y+d.width/2;
 svg.setAttribute('viewBox',`-58 -49 ${W+116} ${H+102}`);
 const walls='#344943';
 let s=defs+`<g font-family="-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif" pointer-events="none">`;
 s+=`<g filter="url(#house)">`+box(-9,-9,W+18,H+18,'#fffcf7','none',1)+'</g>'+box(0,0,W,H,'url(#floor)');
 if(opts.grid)s+=box(0,0,W,H,'url(#gridlines)');
 for(const [x,d,flip] of [[0,entry,1],[W,exit,-1]]){
   const y=top(d),b=bot(d);
   s+=box(flip===1?-9:W,0,9,y,walls)+box(flip===1?-9:W,b,9,H-b,walls);
   s+=line(x,y,x,b,'#7b8b80',1,'stroke-dasharray="4 3"');
   if(flip===1){
     // Recessed sliding leaves keep the doorway dimension unambiguous.
     s+=box(-8,y,6,d.width,'#eef3ee','#9aaea3',0,.65);
     for(const k of [y,b-12])s+=box(-8,k,6,12,'#8ea297','#586e63',.6,.6);
     s+=line(-5,y+12,-5,b-12,'#9baea2',.7);
   }else{
     s+=box(W+1,y,3,d.width*.54,'#ebf5f4','#778d86',.4,.8)+box(W+5,b-d.width*.54,3,d.width*.54,'#ebf5f4','#778d86',.4,.8);
   }
   const blocked=report.blocked.includes(flip===1?'entry':'exit');
   const c=blocked?red:muted;
   const lx=flip===1?-31:W+32;
   s+=text(lx,d.y-8,flip===1?'入户门':'阳台',f,c,650)+`<g transform="translate(${lx} ${d.y+11})"><path d="M-10 0H10m-5 -5 5 5-5 5" stroke="${c}" stroke-width="1.7" fill="none"/></g>`;
   if(blocked)s+=line(x,y,x,b,red,4);
 }
 s+=box(-9,-9,W+18,9,walls)+box(-9,H,W+18,9,walls);
 s+=dim(0,-30,W,-30,(W/100).toFixed(2)+' m',f);
 // A right-hand dimension string sits outside the door label.
 s+=box(W+48,0,.75,H,'#758b84')+line(W+43,0,W+53,0,muted)+line(W+43,H,W+53,H,muted);
 s+=`<g transform="translate(${W+48} ${H*(exit.y < H*.45 ? .8 : .19)}) rotate(-90)">`+box(-f*2.35,-f*.8,f*4.7,f*1.6,'#f2f6f5')+text(0,0,(H/100).toFixed(2)+' m',f,muted,600)+'</g>';
 for(const c of p.columns)s+=box(c.x-c.w/2,c.y-c.d/2,c.w,c.d,'url(#concrete)','#4e655c',1,1.3);
 if(opts.route&&good){
   const coords=report.path.map(q=>q.x+','+q.y).join(' ');
   s+=`<polyline points="${coords}" stroke="#78d2b2" stroke-opacity=".31" stroke-width="${p.threshold}" stroke-linejoin="round" fill="none"/><polyline points="${coords}" stroke="#258165" stroke-width="1.7" stroke-linejoin="round" stroke-dasharray="6 5" fill="none"/>`;
   for(const q of [report.path[0],report.path.at(-1)])s+=dot(q.x,q.y,5,'white','#137059',2)+dot(q.x,q.y,2,'#137059');
   for(let i=1;i<report.path.length;i++){
     const a=report.path[i-1],b=report.path[i],l=Math.hypot(a.x-b.x,a.y-b.y);
     if(l>75)for(let q of (l>350?[.23,.77]:[.5]))s+=`<path transform="translate(${a.x+(b.x-a.x)*q} ${a.y+(b.y-a.y)*q}) rotate(${Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI})" d="M-5 -5L2 0 -5 5" fill="none" stroke="#127457" stroke-linecap="round" stroke-width="2.5"/>`;
   }
 }
 s+='</g>';
 const hit=new Set(report.conflicts.flatMap(x=>[x.a,x.b]));
 for(const r of p.items){
   const active=r.id===opts.selected, c=hit.has(r.id)?red:'#127064';
   s+=`<g data-unit="${r.id}" role="button" tabindex="0" aria-label="${r.id} ${r.name}，宽${r.w}厘米，深${r.d}厘米" aria-pressed="${active}" transform="translate(${r.x} ${r.y}) rotate(${r.angle})"><g pointer-events="none" filter="url(#lift)">${furniture(r)}</g>`;
   if(active||hit.has(r.id)){
     s+=box(-r.w/2-2,-r.d/2-2,r.w+4,r.d+4,hit.has(r.id)?'#e24a333d':'none',c,2,2);
     for(const x of [-r.w/2-2,r.w/2+2])for(const y of [-r.d/2-2,r.d/2+2])s+=dot(x,y,3.2,'white',c,1.6);
   }
   const radius=Math.min(f*1.02,Math.min(r.w,r.d)*.4);
   s+=`<g transform="rotate(${-r.angle})" pointer-events="none">`+dot(0,0,radius,active?c:'#fffefa',active?'white':'#9e9887',1)+text(0,.5,r.id,Math.min(f*1.07,radius*1.12),active?'white':'#394941',650)+'</g>';
   s+=`<rect class="hit" x="${-r.w/2}" y="${-r.d/2}" width="${r.w}" height="${r.d}" opacity=".95" fill="transparent"/></g>`;
 }
 s+=`<g font-family="-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif" pointer-events="none">`;
 if(opts.route&&report.pinch){
   const [a,b]=report.pinch,mx=(a.x+b.x)/2,my=(a.y+b.y)/2;
   const precise=Math.abs(report.width-Math.round(report.width))>1e-7;
   const label=precise?report.width.toFixed(2)+' cm':(report.width/100).toFixed(2)+' m',k=f*1.16,half=(precise?3.04:2.25)*k;
   s+=line(a.x,a.y,b.x,b.y,'white',3.8)+line(a.x,a.y,b.x,b.y,ink,1.7);
   for(const q of [a,b])s+=dot(q.x,q.y,3.2,ink,'white',1.2);
   const cx=Math.min(W-half,Math.max(half,mx)), cy=Math.max(k,Math.min(H-k,my));
   s+=box(cx-half,cy-k*1.02,half*2,k*2.04,ink,'white',k*.5,1.2)+text(cx,cy+.2,label,k,'#fff',650);
 }
 const sy=H+25;
 s+=line(0,sy,100,sy,muted,1.2)+box(0,sy-4,50,4,muted)+box(50,sy-4,50,4,'#fff',muted,0,.9);
 for(const [x,t] of [[0,'0'],[50,'0.5'],[100,'1 m']])s+=text(x,sy+f,t,f*.89,muted);
 s+=text(W-49,sy+3,'净面积  '+((W*H-p.columns.reduce((n,r)=>n+r.w*r.d,0))/1e4).toFixed(2)+' m²',f*.95,muted);
 s+='</g>';
 svg.innerHTML=s;
}
root.Blueprint={render,preview};
})(globalThis);

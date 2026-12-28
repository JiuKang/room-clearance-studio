/* Orthographic cutaway. All horizontal coordinates are in the original plan's cm.
   Heights and finishes are illustrative only. The caller owns the clearance result. */
(function (root) {
'use strict';
const ns = new WeakMap();
let next = 0;
const n = x => Math.round(x * 1000) / 1000;
const pt = p => n(p[0]) + ',' + n(p[1]);
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const g = (body, attrs = '') => '<g '+attrs+'>'+body+'</g>';
const line = (a,b,color,sw=1,attrs='') => `<path d="M${pt(a)}L${pt(b)}" fill="none" stroke="${color}" stroke-width="${sw}" ${attrs}/>`;
const poly = (arr,fill,stroke='none',sw=.65) => `<polygon points="${arr.map(pt).join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const rect = (x,y,w,h,fill,rx=0,stroke='none',sw=.7) => `<rect x="${n(x)}" y="${n(y)}" width="${n(Math.max(0,w))}" height="${n(Math.max(0,h))}" rx="${n(rx)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const oval = (x,y,w,h,fill,stroke='none',sw=.6) => `<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(w)}" ry="${n(h)}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
const label = (x,y,s,size,ink,weight=650) => `<text x="${n(x)}" y="${n(y)}" font-size="${size}" text-anchor="middle" dominant-baseline="central" font-weight="${weight}" fill="${ink}">${esc(s)}</text>`;
const move = (x,y) => `transform="translate(${n(x)} ${n(y)})"`;
const mat = (a,b,p) => `transform="matrix(${pt(a)} ${pt(b)} ${pt(p)})"`;
const palette = {
 oak:['#e7bd8b','#c59465','#ad754b','#895b39'], board:['#f2ce9f','#d9a46f','#bf8351','#95683f'],
 foot:['#b9885e','#9c6948','#744832','#6d482e'], wall:['#587267','#e1e5da','#c9d2ca','#8b9b91'],
 base:['#f8f5eb','#d5c9b6','#bcaf99','#a3937b'], pillar:['#91a198','#c4d0c8','#a6b5ac','#788e82'],
 fabric:['#f4e7cf','#d7c4a7','#c8b394','#b29b7a'], green:['#b7c9a9','#91aa85','#798f70','#637c5e']
};
function definitions(id) {
 const gradient = (name,a,b,vertical=false) => `<linearGradient id="${id+name}" x2="${vertical?0:1}" y2="${vertical?1:.55}"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
 return `<defs>
 <pattern id="${id}floor" width="154" height="69" patternUnits="userSpaceOnUse">
  <rect width="154" height="69" fill="#f7efdf"/><path d="M0 34.5H154" stroke="#f3e9d8" stroke-width="22"/>
  <path d="M0 0H154M0 23H154M0 46H154M14 0V23M108 23V46M58 46V69" stroke="#daced0" stroke-width=".8" fill="none"/>
  <path d="M0 1H154M0 24H154M0 47H154" stroke="#fffdf6" stroke-width=".9"/>
  <path d="M26 6q17 -2 36 0t40 0M6 17H70M116 9h30M22 37q16 -3 32 -1t38 0M121 32l29 -1M69 62q14 -2 28 0t28 0M16 55h28" fill="none" stroke="#e4d6c1" stroke-width=".64"/>
 </pattern>
 <pattern id="${id}wood" width="74" height="18" patternUnits="userSpaceOnUse">
  <path d="M-1 4 Q11 1 24 4 T51 4T76 4M0 9Q15 11 36 8T74 9M12 15Q32 12 61 15" fill="none" stroke="#98623b" opacity=".34" stroke-width=".65"/>
  <path d="M5 6H33M45 12H72M6 17H26" stroke="#fff3c9" stroke-width=".72" opacity=".62"/>
 </pattern>
 <pattern id="${id}weave" width="3.2" height="3.2" patternUnits="userSpaceOnUse"><path d="M0 0L3.2 3.2M0 3.2L3.2 0" stroke="#755c3b" stroke-width=".36" opacity=".20"/></pattern>
 <pattern id="${id}concrete" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M1 0V6" stroke="#4a655b" stroke-width="1.4" opacity=".55"/></pattern>
 ${gradient('linen','#fff5e0','#dbc8ab')}${gradient('sage','#c1d4b7','#94ae8d')}${gradient('oak','#edc69a','#daa574')}
 ${gradient('pot','#fff9e7','#be9f77')}${gradient('shade','#40553e44','#40553e00',true)}
 <filter id="${id}blur" x="-75%" y="-80%" width="250%" height="260%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="4"/></filter>
 <filter id="${id}shadow" x="-25%" y="-40%" width="160%" height="190%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="9"/></filter>
 </defs>`;
}

// The three projected unit axes have unit length and meet at 120 degrees.
function camera(turn) {
 const [c,s]=[[1,0],[0,1],[-1,0],[0,-1]][((turn%4)+4)%4];
 const k=Math.sqrt(3)/2;
 const project=(x,y,z=0)=>[k*((c-s)*x-(s+c)*y),.5*((c+s)*x+(c-s)*y)-z];
 function frame(x=0,y=0,angle=0) {
  const t=angle*Math.PI/180, a=Math.cos(t), b=Math.sin(t);
  const o=project(x,y), u=project(a,b), v=project(-b,a);
  const at=(i,j,z=0)=>[o[0]+u[0]*i+v[0]*j,o[1]+u[1]*i+v[1]*j-z];
  const plane=(z,body)=>g(body,mat(u,v,at(0,0,z)));
  return {u,v,at,plane};
 }
 return {project,frame};
}

// Compare the footprints on an actual shared sightline, even for non-cardinal
// angles. Only intersecting screen-x intervals constrain the painter's order.
function backToFront(objs) {
 const edges=objs.map(()=>[]), counts=objs.map(()=>0);
 function depth(o,x) {
  const ys=[];
  o.corners.forEach(([a,b],i)=>{
   const [c,d]=o.corners[(i+1)%4];
   if((a<x)===(c<x))return;
   ys.push(b+(d-b)*(x-a)/(c-a));
  });
  return ys.length ? (Math.min(...ys)+Math.max(...ys))/2 : o.at[1];
 }
 for(let a=0;a<objs.length;a++)for(let b=0;b<a;b++){
  const l=Math.max(objs[a].left,objs[b].left),r=Math.min(objs[a].right,objs[b].right);
  if(l>=r-1e-6) continue;
  const x=(l+r)/2;
  const [i,j]=depth(objs[a],x)<depth(objs[b],x)?[a,b]:[b,a];
  edges[i].push(j); counts[j]++;
 }
 const out=[];
 while(out.length<objs.length) {
  let i=-1;
  for(let j=0;j<counts.length;j++)if(counts[j]>=0&&(i<0||counts[j]<counts[i]||(counts[j]===counts[i]&&objs[j].at[1]<objs[i].at[1])))i=j;
  out.push(objs[i]); counts[i]=-1;
  for(const j of edges[i])if(counts[j]>0)counts[j]--;
 }
 return out;
}

function render(svg,plan,report,{turn=0,route=true,compact=false,selected=null}={}) {
 if(!ns.has(svg))ns.set(svg,'axon'+(++next)+'-');
 const id=ns.get(svg),ref=k=>'url(#'+id+k+')';
 const {project,frame}=camera(turn), floor=frame(), W=plan.width,H=plan.height;
 const ink=report.pass?'#086651':'#ac3f26', f=compact?23:13, unitR=compact?19:11.4;
 const blocked=new Set(report.blocked||[]),invalid=new Set((report.conflicts||[]).flatMap(a=>[a.a,a.b]));
 // Cuboid sides have their own vertical planes, so drawers, skirting and handles
 // turn with the model. Top faces always use the unmodified plan rectangle.
 function prism(F,x,y,w,d,z,h,colors,finish='',sides=null) {
  const {u,v,at,plane}=F, top=z+h, c=colors;
  let out='';
  for(const axis of [0,1]) {
   const normal=axis?v:u, sign=normal[1]>0?1:-1;
   if(Math.abs(normal[1])<1e-7)continue;
   const right=axis?u:v, len=axis?w:d;
   const p=axis?at(x,y+(sign>0?d:0),top):at(x+(sign>0?w:0),y,top);
   const face=rect(0,0,len,h,c[normal[0]*sign<0?1:2],0,c[3],.55);
   out+=g(face+(sides?sides(len,h,axis,sign):''),mat(right,[0,1],p));
  }
  return out+plane(top,rect(x,y,w,d,c[0],0,c[3],.7)+finish);
 }
 // Rounded upholstery uses a swept arc silhouette between its top and bottom.
 function padded(F,x,y,w,d,z,h,r,pal,topFill,finish='') {
  r=Math.min(r,w/2,d/2);
  const rim=[];
  for(let i=0;i<4;i++){
   const cx=x+(i===0||i===3?w-r:r),cy=y+(i<2?d-r:r);
   for(let k=0;k<=5;k++){
    const t=(i+k/5)*Math.PI/2;
    rim.push([cx+r*Math.cos(t),cy+r*Math.sin(t)]);
   }
  }
  const low=rim.map(([a,b])=>F.at(a,b,z));
  let out=poly(low,pal[2],pal[3]);
  for(let i=0;i<low.length;i++){
   const j=(i+1)%low.length,A=low[i],B=low[j];
   if(A[0]<=B[0]+.00001)continue;
   const T=[A[0],A[1]-h],U=[B[0],B[1]-h],side=A[1]<B[1]?pal[2]:pal[1];
   out+=poly([A,B,U,T],side,side,.35)+line(A,B,pal[3],.65);
  }
  return out+F.plane(z+h,rect(x,y,w,d,topFill,r,pal[3],.8)+finish);
 }
 function cushion(x,y,w,d,angle,top,shade,edge) {
  const shape='M-17 -15 Q-12 -12 -8 -14 Q0 -16 9 -14 Q14 -13 17 -15 Q14 -9 16 -4 Q18 2 15 9 L17 15 Q12 13 6 14 Q-2 16 -9 14 Q-13 13 -17 15 Q-14 10 -16 6 Q-18 -1 -15 -9Z';
  return g(`<path d="${shape}" fill="#49351e42" transform="translate(1 5)"/><path d="${shape}" fill="${shade}" stroke="${edge}" transform="translate(0 2)"/><path d="${shape}" fill="${top}" stroke="${edge}" stroke-width=".9"/><path d="${shape}" fill="${ref('weave')}"/><path d="M-13 -10 Q-5 -13 9 -11M-13 -8Q-16 1 -12 8" fill="none" stroke="#fffaf0" stroke-width="1.25" opacity=".65"/><path d="M-16 -14L-9 -7M16 -14L11 -9M-16 14L-9 9M16 14L10 7" stroke="${edge}" opacity=".6" stroke-width=".8"/>`, `transform="translate(${x} ${y}) rotate(${angle}) scale(${w/34} ${d/30})"`);
 }
 function plant(p,scale) {
  let a=oval(2,1,14,6,'#67472636')+`<path d="M-10 -13L-8 -1 Q0 6 8 -1L10 -13Z" fill="${ref('pot')}" stroke="#98785a" stroke-width=".7"/>`+oval(0,-13,10,5.7,'#fff8e8','#a78663')+oval(0,-13,8.1,4.1,'#6d4e34');
  for(let i=0;i<15;i++) {
   const t=i*2.4, x=Math.cos(t)*(18-i*.68),y=-21+Math.sin(t)*8-i*.72;
   const c=['#537551','#819c53','#366349','#a4b973','#67874f'][i%5];
   a+=`<path d="M0 -12Q${n(x*.12)} ${n(y)} ${n(x)} ${n(y)} Q${n(x*.81)} ${n(y+10)} 0 -12" fill="${c}" stroke="#3f6848" stroke-width=".5"/><path d="M0 -12Q${n(x*.3)} ${n(y+4)} ${n(x*.8)} ${n(y+1)}" fill="none" stroke="#e4eaba" opacity=".54" stroke-width=".5"/>`;
  }
  return g(a,`transform="translate(${pt(p)}) scale(${scale})"`);
 }
 function books(x,y,k) {
  const v=rect(-13,-14,27,34,'#62412840',1)+rect(-13,-16,26,32,'#995838',1)+rect(-12,-17,24,31,'#fff6df',1,'#93724f')+
   rect(-13,-19,26,31,'#ae7453',1)+g(rect(-10,-14,22,26,'#47675b',1)+rect(-9,-16,20,25,'#f9efce',1)+rect(-11,-18,22,25,'#53796c',1)+rect(-8,-15,16,8,'#e3e8d5')+line([-6,-11],[6,-11],'#678270')+line([-6,-3],[5,-3],'#d8e3cd'), 'transform="rotate(13)"');
  return g(v,`transform="translate(${x} ${y}) scale(${k}) rotate(-8)"`);
 }
 function cabinet(len,h,axis) {
  if(!axis)return rect(2,2,len-4,h-4,'none',.5,'#86563688',.8);
  const num=Math.max(1,Math.round(len/42)),dx=(len-2)/num;
  let a='';
  for(let j=0;j<num;j++){
   const x=1+dx*j;
   a+=rect(x,1,dx-1,h-2,j%2?'#d5a574':'#deb380',.4,'#916140',.88);
   if(h>18)a+=rect(x+2.3,3,dx-5.5,h-6,'none',.5,'#b78455',.75)+line([x+3,4],[x+dx-4,4],'#edcd9f',.85);
   const y=Math.min(8,h*.36);
   a+=rect(x+dx*.30,y,dx*.36,2.8,'#704f32',1.3)+line([x+dx*.32,y+.6],[x+dx*.64,y+.6],'#e4c488',.85);
  }
  return a;
 }
 function furniture(r,F) {
  const {w,d,style}=r, x=-w/2,y=-d/2, k=Math.min(w/76,d/62,1);
  const inset=Math.min(4,w*.07,d*.07);
  const top=(a,b,width,depth)=>rect(a,b,width,depth,ref('wood'));
  let v='',high;
  if(style==='column'){
   high=113;
   v=prism(F,x,y,w,d,0,high,palette.pillar,rect(x,y,w,d,ref('concrete')),(len,h)=>rect(0,h-7,len,7,'#788e8180')+line([1,0],[1,h-8],'#ebf4eb',.85));
  }else if(style==='seat'){
   high=39;
   const a=Math.min(14,w*.15),b=Math.min(21,d*.22),rr=Math.min(8,w*.08,d*.08);
   v=padded(F,x+2,y+2,w-4,d-4,0,9,rr,palette.foot,'#986d45')+padded(F,x,y,w,d,8,21,rr,palette.green,ref('sage'));
   const parts=[[x,y,a,d-b+1,19],[x+w-a,y,a,d-b+1,19],[x,y+d-b,w,b,27],[x+a,y+1,w-2*a,d-b-1,10]];
   parts.sort((p,q)=>F.at(p[0]+p[2]/2,p[1]+p[3]/2)[1]-F.at(q[0]+q[2]/2,q[1]+q[3]/2)[1]);
   for(const [a0,b0,l,m,t] of parts)v+=padded(F,a0,b0,l,m,29,t,rr,palette.green,ref('sage'),rect(a0+1,b0+1,l-2,m-2,ref('weave'),rr)+rect(a0+2,b0+2,l-4,m-4,'none',rr,'#d5e2c7',.9));
   v+=F.plane(49,cushion(w*.08,d*.1,w*.36,d*.30,-12,'#f2dfbd','#dfc9a3','#ad8961'));
  }else if(style==='table') {
   high=w>=95?70:47;
   const side=Math.min(6,w*.12,d*.12),insetLeg=side*1.55,
    legs=[-1,1].flatMap(a=>[-1,1].map(b=>[a*(w/2-insetLeg),b*(d/2-insetLeg)]));
   legs.sort((a,b)=>F.at(...a)[1]-F.at(...b)[1]);
   for(const [i,j] of legs)v+=prism(F,i-side/2,j-side/2,side,side,0,high-5,palette.foot);
   v+=prism(F,x+insetLeg,y+insetLeg,w-2*insetLeg,d-2*insetLeg,high-12,7,palette.oak);
   v+=padded(F,x,y,w,d,high-5,5,Math.min(11,w*.13,d*.13),palette.board,ref('oak'),rect(x,y,w,d,ref('wood'),10)+rect(x+2,y+2,w-4,d-4,'none',9,'#f7dcb2',.85));
   v+=F.plane(high+.2,g(oval(1,2,11,11,'#79552f55')+oval(0,0,10,10,'#fffae7','#a4896a')+oval(6,0,4,2.5,'none','#fffbe8',2)+oval(-1,0,6.5,6.5,'#fff8e4','#b5936e')+oval(-1,0,4.7,4.7,'#744825'),`transform="translate(${-w*.23} ${d*.23}) scale(${k})"`));
   v+=plant(F.at(w*.23,-d*.21,high),k*.95);
  }else {
   const bench=style==='bench';
   high=bench?42:72;
   const base=bench?26:67, t=bench?4:5;
   v=prism(F,x+inset,y+inset,w-inset*2,d-inset*2,0,6,palette.foot);
   const frontSign=r.style==='oak'&&r.name.includes('南侧')?-1:1;
   v+=prism(F,x+.6,y+.6,w-1.2,d-1.2,6,base-6,palette.oak,'',(len,h,axis,sign)=>
    cabinet(len,h,axis&&sign===frontSign));
   v+=prism(F,x,y,w,d,base,t,palette.board,top(x,y,w,d));
   if(bench) {
    const num=Math.max(1,Math.round(w/60)),dx=(w-4)/num,sd=d*.84;
    for(let k=0;k<num;k++){
     const i=F.u[1]>0?k:num-1-k, left=x+2+i*dx;
     v+=padded(F,left,y+2,dx-.8,sd,30,12,4,palette.fabric,ref('linen'),rect(left+1,y+3,dx-2.8,sd-2,ref('weave'),4)+rect(left+2,y+4,dx-4.8,sd-4,'none',3,'#c6b295',.65));
    }
    const m=Math.min(w/170,d/85);
    v+=F.plane(47,cushion(-.325*w,.015*d,37*m,36*m,12,'#cd855c','#ac6743','#9b5b3d')+cushion(-.215*w,.105*d,30*m,29*m,-10,'#fff1d5','#e9cd9e','#b59869')+cushion(.30*w,.04*d,36*m,33*m,-16,'#85a397','#5e8278','#507467'));
   }else{
    v+=F.plane(high+.25,books(w*.265,0,k*.95));
    v+=plant(F.at(-w*.26,d*.025,high),k);
   }
  }
  return {body:v,high};
 }
 const outline=(F,w,d,z)=>[F.at(-w/2,-d/2,z),F.at(w/2,-d/2,z),F.at(w/2,d/2,z),F.at(-w/2,d/2,z)];
 const objects=backToFront([...plan.columns,...plan.items].map(r=>{
  const F=frame(r.x,r.y,r.angle),corners=outline(F,r.w,r.d,0),x=corners.map(c=>c[0]);
  return {r,F,corners,left:Math.min(...x),right:Math.max(...x),at:F.at(0,0)};
 }));
 const T=11,baseZ=13,points=[project(-T,-T),project(W+T,-T),project(W+T,H+T),project(-T,H+T)];
 const scene=[definitions(id)], rear=[],front=[],tags=[];
 scene.push(g(poly(points.map(([x,y])=>[x+2,y+baseZ+7]),'#1d372d3b'),`filter="${ref('shadow')}"`));
 scene.push(prism(floor,-T,-T,W+2*T,H+2*T,-baseZ,baseZ,palette.base));
 scene.push(floor.plane(0,rect(0,0,W,H,ref('floor'))));
 const wall=(x,y,w,d,back)=>{
  if(w<=0||d<=0)return;
  const h=back?74:9;
  const target=back?rear:front;
  target.push(prism(floor,x,y,w,d,0,h,palette.wall,rect(x+1.5,y+1.5,w-3,d-3,'none',0,'#8a9b90',.62),
   (len,height)=>back?rect(0,height-8,len,8,'#a8b1a6')+rect(0,height-7,len,5,'#f4f2e8')+line([0,2],[len,2],'#f7faf0',1.5):''));
  points.push(...[[x,y],[x+w,y],[x,y+d],[x+w,y+d]].map(p=>project(...p,h)));
 };
 wall(-T,-T,W+2*T,T,floor.v[1]>0);wall(-T,H,W+2*T,T,floor.v[1]<0);
 for(const [key,x,sgn,name] of [['entry',0,-1,'入户门'],['exit',W,1,'阳台']]){
  const door=plan.doors[key], l=door.y-door.width/2,r=l+door.width, xx=sgn<0?-T:W,back=floor.u[1]*sgn<0;
  wall(xx,0,T,l,back);wall(xx,r,T,H-r,back);
  const track=blocked.has(key)?'#b65439':'#768f83',q=blocked.has(key)?'#f8ded2':'#e1ebe5';
  scene.push(floor.plane(.1,rect(xx,l,T,door.width,q,0,track)+line([xx+3,l],[xx+3,r],track,.85)+line([xx+8,l],[xx+8,r],track,.85)));
  for(const y of [l,r-3]) (back?rear:front).push(prism(floor,xx,y,T,3,0,back?75:10,palette.oak));
  const foot=project(x,door.y), dd=(back?103:57)+(compact?16:0);
  const p=[foot[0]+Math.sign(floor.u[0])*sgn*dd/2,foot[1]+Math.sign(floor.u[1])*sgn*dd*Math.sqrt(3)/2];
  const size=compact?22:13,color=blocked.has(key)?ink:'#375f52';
  tags.push(g(label(0,-size*.62,name,size,color)+g(`<path d="M-12 0H12M6 -5L12 0 6 5" fill="none" stroke="${color}" stroke-width="2"/>`, `transform="translate(0 ${size*.65}) rotate(${Math.atan2(floor.u[1],floor.u[0])*180/Math.PI})"`),move(...p)));
  points.push([p[0]-size*1.7,p[1]-size*1.32],[p[0]+size*1.7,p[1]+size*1.32]);
 }
 const shadows=[];
 for(const {r,F} of objects)shadows.push(F.plane(0,rect(-r.w/2+2,-r.d/2+3,r.w+3,r.d+4,'#503c2870',4)));
 scene.push(g(shadows.join(''),`filter="${ref('blur')}"`),...rear);
 if(route&&report.pass&&report.path?.length) {
  const coords=report.path.map(a=>pt([a.x,a.y])).join(' ');
  let trail=`<polyline points="${coords}" fill="none" stroke="#58bc9a" stroke-width="${plan.threshold}" stroke-opacity=".26" stroke-linejoin="round" stroke-linecap="butt"/><polyline points="${coords}" fill="none" stroke="#25846b" stroke-width="2.1" stroke-dasharray="6 5"/>`;
  for(let i=1;i<report.path.length;i++){
   const a=report.path[i-1],b=report.path[i],dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy);
   if(len<55)continue;
   for(const t of len>290?[.2,.8]:[.5])trail+=`<path d="M-6 -6L2 0 -6 6" fill="none" stroke="#126754" stroke-width="3" transform="translate(${a.x+dx*t} ${a.y+dy*t}) rotate(${Math.atan2(dy,dx)*180/Math.PI})"/>`;
  }
  for(const p of [report.path[0],report.path.at(-1)])trail+=oval(p.x,p.y,6,6,'#fffdfa','#1b755c',2)+oval(p.x,p.y,2.4,2.4,'#177158');
  scene.push(floor.plane(0,trail));
 }
 const ids=[];
 for(const {F,r,corners} of objects){
  const {body,high}=furniture(r,F), top=outline(F,r.w,r.d,high);
  points.push(...top.map(([x,y])=>[x,y-((r.style==='oak'||r.style==='table')?30:8)]));
  if(r.style==='column'){scene.push(body);continue;}
  const active=selected===r.id,stroke=invalid.has(r.id)?'#b84828':'#0a7660';
  let highlight='';
  if(active||invalid.has(r.id)){
   const sorted=corners.concat(top).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
   function half(list) {
    const chain=[];
    for(const p of list){
     while(chain.length>=2){
      const a=chain.at(-2),b=chain.at(-1);
      if((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>.00001)break;
      chain.pop();
     }
     chain.push(p);
    }
    chain.pop();return chain;
   }
   const hull=[...half(sorted),...half(sorted.reverse())];
   highlight=poly(hull,'#57b59512','#fffefa',4)+poly(hull,'none',stroke,2.4);
  }
  const desc=esc(r.id+' '+r.name+'，宽'+r.w+'厘米，深'+r.d+'厘米');
  scene.push(g('<title>'+desc+'</title>'+body+highlight,`data-axon-unit="${esc(r.id)}" role="button" tabindex="0" aria-label="${desc}" aria-pressed="${active}" style="cursor:pointer"`));
  ids.push({p:F.at(0,0,high+1),r,active,stroke});
 }
 scene.push(...front);
 const reserved=[];
 if(route&&report.pinch) {
  // Raise the dimension above the two limiting edges. Fine witness lines land
  // on the exact measured plan points, away from the text and soft furnishings.
  const ends=report.pinch.map(q=>project(q.x,q.y,1));
  let rise=0;
  for(const {r} of objects){
   const t=(r.angle||0)*Math.PI/180, c=Math.cos(t),s=Math.sin(t);
   if(report.pinch.some(q=>Math.abs((q.x-r.x)*c+(q.y-r.y)*s)<=r.w/2+.02 &&
                            Math.abs((q.y-r.y)*c-(q.x-r.x)*s)<=r.d/2+.02)){
    const z={seat:39,table:r.w>=95?70:47,bench:42,oak:72,column:74}[r.style]||50;
    rise=Math.max(rise,Math.min(74,z+3));
   }
  }
  const [a,b]=ends.map(([x,y])=>[x,y-rise]);
  const mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];
  const precise=Math.abs(report.width-Math.round(report.width))>1e-7;
  const val=precise?report.width.toFixed(2)+' cm':(report.width/100).toFixed(2)+' m',h=f*1.88,w=f*(precise?6.1:4.75);
  let ruler='';
  if(rise) for(const [q,k] of [[a,0],[b,1]])ruler+=line(q,ends[k],'#fffdf9cc',2.4)+line(q,ends[k],ink,1,'stroke-dasharray="3 3" opacity=".80"');
  ruler+=line(a,b,'#fffdf9',5)+line(a,b,ink,2.35);
  for(const p of [a,b])ruler+=oval(...p,3.4,3.4,ink,'#ffffff',1.3);
  ruler+=g(rect(-w/2,-h/2,w,h,ink,h*.3,'#fffef8',1.4)+label(0,.45,val,f,'#ffffff',700),move(...mid));
  tags.push(ruler);
  reserved.push([mid[0],mid[1],w/2,h/2]);
  points.push([mid[0]-w/2,mid[1]-h/2],[mid[0]+w/2,mid[1]+h/2]);
 }
 for(const {p,r,active,stroke} of ids.reverse()){
  const rr=unitR;
  let q=p;
  for(let i=0;i<64;i++){
   if(reserved.every(([x,y,w,h])=>Math.abs(q[0]-x)>w+rr+2||Math.abs(q[1]-y)>h+rr+2))break;
   const ang=(i%8)*Math.PI/4-Math.PI/2, dist=rr*2.25*(1+Math.floor(i/8));
   q=[p[0]+Math.cos(ang)*dist,p[1]+Math.sin(ang)*dist];
  }
  if(q!==p)tags.push(line(p,q,'#fcf9f0',3)+line(p,q,'#395a4b',1));
  reserved.push([q[0],q[1],rr,rr]);
  points.push([q[0]-rr,q[1]-rr],[q[0]+rr,q[1]+rr]);
  tags.push(g(oval(0,1.5,rr+1,rr+1,'#3a322c30')+oval(0,0,rr,rr,active?stroke:'#fffdf6',active?'#ffffff':'#8a8f7d',1.25)+label(0,.45,r.id,f,active?'white':'#324d44',700),move(...q)));
 }
 scene.push(g(tags.join(''),'pointer-events="none"'));
 const left=Math.min(...points.map(v=>v[0]))-15,top=Math.min(...points.map(v=>v[1]))-13,
       right=Math.max(...points.map(v=>v[0]))+15,bottom=Math.max(...points.map(v=>v[1]))+34;
 svg.setAttribute('viewBox',[left,top,right-left,bottom-top].map(n).join(' '));
 svg.innerHTML=g(scene.join(''),`font-family="-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif" stroke-linejoin="round" stroke-linecap="round"`);
}
root.Axon=Object.freeze({render});
})(globalThis);

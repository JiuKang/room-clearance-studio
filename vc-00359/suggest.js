/* One-piece alternatives. The user explicitly chooses whether to apply one.
   A recommendation concerns the final footprint, not the furniture's transport path. */
(function(root) {
'use strict';
const G=typeof module==='object'?require('./geometry.js'):root.PlanGeo;
function quarter(r,angle,p) {
 const q={...r,angle:(r.angle+angle+360)%360},a=G.bounds(r),b=G.bounds(q);
 if(Math.abs(a.top)<1e-6)q.y-=b.top;
 else if(Math.abs(a.bottom-p.height)<1e-6)q.y+=p.height-b.bottom;
 if(Math.abs(a.left)<1e-6)q.x-=b.left;
 else if(Math.abs(a.right-p.width)<1e-6)q.x+=p.width-b.right;
 return q;
}
// The active bottleneck has to change before the maximum opening can increase.
function* candidates(p,initial) {
 const wants=initial.between||[];
 const targets=p.items.filter(r=>wants.includes(r.id));
 const replace=t=>({...p,items:p.items.map(r=>r.id===t.id?t:r)});
 for(const distance of [1,2,3,4,5,6,7,8,9,10,15,20,25,30,40,50,60,75,90,100,120,140,160,180,200,220,240,260,280,300,340,380,420,460,500,540,580,600]){
   if(distance===15){
     for(const r of targets){
       if(Math.abs(r.w-r.d)<1e-6)continue;
       for(const angle of [-90,90])yield {plan:replace(quarter(r,angle,p)),action:r.name+(angle>0?'顺时针':'逆时针')+'转 90°'};
     }
   }
   for(const r of targets)for(const [dx,dy,dir] of [[1,0,'右'],[-1,0,'左'],[0,1,'下'],[0,-1,'上']]){
     const t={...r,x:r.x+dx*distance,y:r.y+dy*distance};
     yield {plan:replace(t),action:r.name+'向'+dir+'移 '+distance+' cm'};
   }
 }
}
async function suggest(p,current=()=>true) {
 const initial=G.analyze(p);
 if(initial.pass||initial.conflicts.length)return null;
 let at=performance.now();
 for(const c of candidates(p,initial)){
   if(!current())return null;
   if(performance.now()-at>12){
     await new Promise(resolve=>setTimeout(resolve,0));at=performance.now();
     if(!current())return null;
   }
   if(G.conflicts(c.plan).length)continue;
   const result=G.analyze(c.plan);
   if(result.pass&&result.width+1e-7>=p.threshold&&result.path.length>1){
     return {...c,result};
   }
 }
 return null;
}
if(typeof module==='object')module.exports={suggest};
else root.PlanSuggest={suggest};
})(globalThis);

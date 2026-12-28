'use strict';
(() => {
const $ = id=>document.getElementById(id);
const clone = v=>structuredClone(v);
const data = JSON.parse($('plans-data').textContent).plans;
const G=window.PlanGeo, svg=$('drawing'), editor=$('editor'), dialog=$('dialog');
const strokes={
  room:'M3 3h13M3 3v18h18v-7M8 13h3v3H8zM12 13l1-4 7-7 3 3-7 7z',
  sheet:'M6 2h8l5 5v15H5V2zM14 2v6h5M9 12h6M9 16h4',
  play:'M8 5l11 7-11 7z',
  folder:'M3 19V5h7l2 3h9v11H3z M9 14h6m-3-3v6',minus:'M5 12h14',
  compare:'M3 5h7v14H3zM14 5h7v14h-7zM6 9h1m10 6h1',
  cube:'M12 2l10 5.5v10L12 23 2 17.5v-10zM2 7.5 12 13l10-5.5M12 13v10',
  plan:'M3 3h18v18H3zM11 3v8H3m12 10v-6h6',ruler:'m3 16 13-13 5 5L8 21zM7 12l3 3m1-7 2 2m1-5 3 3', 
  help:'M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20 M9 9a3 3 0 1 1 4 2.8q-1 .5-1 2.2 M12 17h.01',
  save:'M5 3h11l5 5v12q0 1-1 1H4q-1 0-1-1V5q0-2 2-2 M7 3v7h9V3 M7 21v-7h10v7',
  export:'M12 3v12m-5-5 5 5 5-5 M4 15v5h16v-5',
  layers:'M2 7 12 2l10 5-10 5z M2 12l10 5 10-5M2 17l10 5 10-5',
  undo:'M8 4 3 9l5 5M4 9h11a6 6 0 0 1 0 12h-4',
  redo:'M16 4l5 5-5 5M20 9H9a6 6 0 0 0 0 12h4',
  reset:'M3 4v6h6M3.5 10a9 9 0 1 1 1 7',
  rotate:'M21 4v6h-6m5.5 0a9 9 0 1 0-1 7',
  down:'m5 9 7 7 7-7',right:'M4 12h16m-6-6 6 6-6 6',left:'M20 12H4m6-6-6 6 6 6',
  close:'M5 5 19 19M5 19 19 5',plus:'M12 4v16M4 12h16',
  grid:'M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18',
  route:'M5 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6M8 8h9a2 2 0 0 1 0 4H7a2 2 0 0 0 0 4h9',
  hand:'M7 13V5a1.6 1.6 0 0 1 3.2 0v6-8a1.6 1.6 0 0 1 3.2 0v8-6a1.6 1.6 0 0 1 3.2 0v7-4a1.6 1.6 0 0 1 3.2 0v7q0 7-7 7-4 0-6-3l-4-6q-1-3 2-2z',
  ok:'M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20M7 12l3 3 6-6',
  bad:'M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20M12 7v6m0 3.7h.01',
  trash:'M3 6h18M9 6V3h6v3M5 6l1.5 15h11L19 6M10 10v7m4-7v7',
};
const icon=k=>`<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${strokes[k]}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)));
const m=n=>(n/100).toFixed(2);
const cm=n=>String(+n.toFixed(4));
const fmt=n=>String(+n.toFixed(2));
const gap=n=>n>1e-7&&n<.005?'不足 0.01':fmt(n);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const buffers=data.map(plan=>({plan:clone(plan),undo:[],redo:[],saved:null}));
let cur=buffers[0],selected=null,drag=null,route=true,grid=false,snap=true,timer;
let sliderBase=null;
const find=(id=selected,p=cur.plan)=>p.items.find(r=>r.id===id);
let isAxon=false,turn=0,zoom=1,panX=0,panY=0,pan=null;
let measured=null;
const axon=$('axon'),comparison=$('comparison');
const board=()=>isAxon?axon:svg;
const focusBoard=()=>board().focus({preventScroll:true});
document.addEventListener('pointerdown',()=>document.body.classList.add('usingPointer'),true);
document.addEventListener('keydown',()=>document.body.classList.remove('usingPointer'),true);
function toast(s,bad=false){
 const t=$('toast');t.hidden=false;t.textContent=s;t.className=bad?'error':'';
 clearTimeout(timer);timer=setTimeout(()=>t.hidden=true,3000);
}
function modal(title,content){
 $('dialogTitle').textContent=title;$('dialogBody').innerHTML=content;dialog.showModal();
}
$('close').onclick=()=>dialog.close();
dialog.addEventListener('click',ev=>{if(ev.target===dialog)dialog.close()});
dialog.addEventListener('close',()=>{if(!selected)focusBoard()});
function conflict(p,hit){
 const name=id=>p.items.concat(p.columns).find(r=>r.id===id)?.name||'墙体';
 return [hit.a,hit.b].includes('wall')?'家具越出墙面，已恢复原位置':name(hit.a)+'与'+name(hit.b)+'重叠，已恢复原位置';
}
function assess(p){
 const r=G.analyze(p);
 const b=r.blocked;
 let state=r.pass?'可通行':r.conflicts.length?'位置冲突':b.includes('entry')&&b.includes('exit')?'两端受阻':b.includes('entry')?'入口受阻':b.includes('exit')?'阳台受阻':'室内受阻';
 const delta=r.width-p.threshold;
 const detail=r.pass?(Math.abs(delta)<1e-7?'净宽刚好达标，未留额外余量。':'入口至阳台连通，最窄处余量 '+gap(delta)+' cm。'):
   r.conflicts.length?'位置无效，松开后回到原处。':b.includes('entry')&&b.includes('exit')?'两个门洞均受阻，请移开门口的家具。':b.includes('entry')?'入户门被挡，请将家具移出门洞。':b.includes('exit')?'阳台门被挡，请移开门边的家具。':'最窄处还差 '+gap(-delta)+' cm，可试着旋转或减小进深。';
 return {...r,state,detail};
}
function draw(p=cur.plan){
 const r=assess(p);
 const options={selected,route,grid,turn,compact:window.innerWidth<630};
 if(isAxon) Axon.render(axon,p,r,options);
 else Blueprint.render(svg,p,r,options);
 refreshView(p,r);
 $('verdict').innerHTML=icon(r.pass?'ok':'bad')+r.state;
 document.querySelector('.report').classList.toggle('bad',!r.pass);
 const delta=r.width-p.threshold;
 const fractional=Math.abs(r.width-Math.round(r.width))>1e-7;
 const size=n=>fractional?fmt(n):m(n);
 const unit=fractional?'<small> cm</small>':'<small> m</small>';
 const abs=Math.abs(delta);
 document.querySelector('.measure').classList.toggle('fine',fractional);
 $('clearance').innerHTML=(r.conflicts.length?'—':size(r.width))+unit;
 $('margin').innerHTML=(r.conflicts.length?'—':(delta< -1e-7?'−':delta>1e-7?'+':'')+(abs>1e-7&&abs<.005?'&lt;0.01':size(abs)))+unit;
 $('reason').textContent=r.detail;
 $('plusCm').disabled=p.threshold>=150;$('minusCm').disabled=p.threshold<=60;
 $('threshold').value=p.threshold;$('thresholdText').textContent=p.threshold+' cm';
 $('threshold').setAttribute('aria-valuetext',p.threshold+' 厘米');
 $('walkRoute').disabled=!r.pass||!!drag;
 $('studio').classList.toggle('tall',p.height>p.width);
 $('size').textContent=(RoomKit.isCustom(p,data[buffers.indexOf(cur)])?'自定义 · ':'')+m(p.width)+' × '+m(p.height)+' m';
 $('hint').textContent=selected?(window.innerWidth<=900?'拖动摆放，下方可修改尺寸和角度':'拖动摆放　·　方向键微调　·　R 旋转 90°'):!equal(p,data[buffers.indexOf(cur)])?(equal(p,cur.saved)?'已保存本页方案，可继续试摆或导出。':'可撤销最近一次调整，或继续试摆。'):p.hint;
 if(isAxon)$('hint').textContent='高度仅作示意，切回平面可拖动家具。';
 else if(zoom>1)$('hint').textContent='拖动空白处平移，点百分比恢复全图。';
 $('undo').disabled=cur.undo.length===0;$('redo').disabled=cur.redo.length===0;
 $('reset').disabled=equal(cur.plan,data[buffers.indexOf(cur)]);
 $('savedBar').hidden=!cur.saved;
 $('restore').disabled=!cur.saved||equal(cur.plan,cur.saved);
 $('edited').textContent=cur.saved?(equal(cur.plan,cur.saved)?'本页已保存':'修改未保存'):(cur.undo.length?'修改未保存':'');
 return r;
}
function listEntry(r){
 return `<div class="row"><button data-pick="${r.id}"><span class="preview">${Blueprint.preview(r)}</span><span><strong>${r.id}　${r.name}</strong><span class="sub">${r.w} × ${r.d} cm　${r.angle}°</span></span></button><button data-spin="${r.id}" aria-label="旋转${r.name} 90°" title="旋转 90°">${icon('rotate')}</button></div>`;
}
function panel(keep=true){
 const active=keep&&editor.contains(document.activeElement)?document.activeElement.id:'';
 const r=find();
 if(!r){
   selected=null;
   editor.innerHTML=`<div class="line"><h2>家具清单 <span class="sub">（${cur.plan.items.length}）</span></h2><button id="add" class="outlined">${icon('plus')}添加家具</button></div>`+
      cur.plan.items.map(listEntry).join('')+`<p class="mini">点选家具可改尺寸、位置和角度。<br>图中仅校核平面占地，现场还需复尺。</p>`;
 }else{
   const labels=[['w','本体宽'],['d','进深'],['x','中心 X'],['y','中心 Y']];
   editor.innerHTML=`<div class="line editHead"><button id="deselect" aria-label="返回家具清单" title="返回家具清单">${icon('left')}</button><h2>${r.id}　${r.name}</h2><button id="remove" aria-label="删除${r.name}">${icon('trash')}删除</button></div>
    <div class="roll"><button id="ccw" class="outlined" aria-label="逆时针 15 度">${icon('reset')}15°</button><button id="cw" class="outlined" aria-label="顺时针 15 度">${icon('rotate')}15°</button><button id="rotation" class="outlined">${icon('rotate')}旋转 90°</button></div>
    <form id="coords"><div class="fields">${labels.map(([k,label])=>`<label>${label} (cm)<input autocomplete="off" required id="${k}" type="number" inputmode="decimal" step="any" min="${['w','d'].includes(k)?20:0}" max="${['w','d'].includes(k)?600:Math.max(cur.plan.width,cur.plan.height)}" value="${cm(r[k])}"></label>`).join('')}</div>
    <button id="apply" class="outlined" type="submit" disabled>应用尺寸与位置</button></form>
    <p id="fieldError" role="alert"></p>
    <div id="meter"><label for="distanceTarget">${icon('ruler')} 测到</label><select id="distanceTarget" aria-label="选择测距目标"></select><output id="distanceValue" for="distanceTarget"></output></div><p class="mini">当前角度 ${r.angle}°　·　左上角为坐标原点<br>尺寸范围 20–600 cm。改尺寸时保留贴墙关系。</p>`;
   initMeter(r);
   $('coords').oninput=()=>{$('apply').disabled=false;$('fieldError').textContent=''};
   $('coords').onsubmit=e=>{
     e.preventDefault();const p=clone(cur.plan),t=find(r.id,p);
     const values=Object.fromEntries(labels.map(([k])=>[k,Number($(k).value)]));
     for(const k in values)if(values[k]!==Number(cm(r[k])))t[k]=values[k];
     anchor(r,t,p,t.x===r.x,t.y===r.y);
     commit(p,r.id);
   };
 }
 if(active)$(active)?.focus({preventScroll:true});
}
function sync(){draw();panel()}
function history(old){
 if(cur.undo.length===100)cur.undo.shift();
 cur.undo.push(old);cur.redo.length=0;
}
function commit(p,id=selected){
 const h=G.conflicts(p)[0];
 if(h){
   const reason=conflict(p,h);toast(reason,true);sync();
   if($('fieldError'))$('fieldError').textContent=reason;
   return false;
 }
 $('toast').hidden=true;
 if(!equal(p,cur.plan)){history(cur.plan);cur.plan=p}
 selected=id;sync();return true;
}
function travel(from,to){
 if(!cur[from].length)return;
 cur[to].push(cur.plan);cur.plan=cur[from].pop();
 if(!find())selected=null;
 $('toast').hidden=true;sync();
}
function anchor(old,t,p,anchorX=true,anchorY=true){
 const a=G.bounds(old),b=G.bounds(t),eps=1e-6;
 if(anchorX){
   if(Math.abs(a.left)<eps)t.x-=b.left;
   else if(Math.abs(a.right-p.width)<eps)t.x+=p.width-b.right;
 }
 if(anchorY){
   if(Math.abs(a.top)<eps)t.y-=b.top;
   else if(Math.abs(a.bottom-p.height)<eps)t.y+=p.height-b.bottom;
 }
}
function rotate(by,id=selected){
 const p=clone(cur.plan),t=find(id,p);
 if(!t)return;
 t.angle=(t.angle+by+360)%360;
 anchor(find(id),t,p);commit(p,id);
}
function pick(id){
 if(selected!==id)measured=null;
 selected=id;sync();focusBoard();
}
const catalog={table:['小桌',75,60],oak:['矮柜',100,45],seat:['单人椅',82,86],bench:['换鞋凳',105,42]};
function add(kind){
 const p=clone(cur.plan);
 const id=Array.from('ABCDEFGHIJKLMNOQRSTUVWXYZ').find(k=>!p.items.concat(p.columns).some(r=>r.id===k));
 if(!id){toast('已用完图纸编号，请先移除闲置家具。',true);return}
 const [name,w,d]=catalog[kind];
 const t={id,name,w,d,angle:0,style:kind,x:0,y:0};
 p.items.push(t);
 for(let y=t.d/2;y<=p.height-t.d/2;y+=5)for(let x=t.w/2;x<=p.width-t.w/2;x+=5){
    t.x=x;t.y=y;
    if(!G.conflicts(p).length){commit(p,id);focusBoard();return}
 }
 toast('图中可用空间不足，请先调整其他家具。',true);
}
editor.addEventListener('click',e=>{
 const btn=e.target.closest('button');
 if(!btn)return;
 if(btn.dataset.pick)return pick(btn.dataset.pick);
 if(btn.dataset.spin){rotate(90,btn.dataset.spin);focusBoard();return}
 if(btn.id==='deselect')pick(null);
 if(btn.id==='rotation')rotate(90);
 if(btn.id==='ccw')rotate(-15);
 if(btn.id==='cw')rotate(15);
 if(btn.id==='remove'){const p=clone(cur.plan);p.items=p.items.filter(r=>r.id!==selected);commit(p,null);focusBoard()}
 if(btn.id==='add'){
   modal('添加家具',`<p>添加后可以按实测尺寸调整。</p>`+Object.entries(catalog).map(([k,[name,w,d]])=>[k,name,w+' × '+d+' cm']).map(([style,n,v])=>`<button class="choice" data-new="${style}"><span class="preview">${Blueprint.preview({style})}</span><span><strong>${n}</strong><span class="sub">${v}</span></span>${icon('plus')}</button>`).join(''));
   dialog.querySelectorAll('[data-new]').forEach(b=>b.onclick=()=>{dialog.close();add(b.dataset.new)});
 }
});
function point(e){
 return new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse());
}
svg.addEventListener('pointerdown',e=>{
 if(e.button!==0||drag||!e.isPrimary)return;
 const id=e.target.closest('[data-unit]')?.dataset.unit;
 if(!id){
   if(zoom>1){startPan(e);return}
   pick(null);return
 }
 e.preventDefault();
 const start=point(e);
 drag={id,start,p:null,ptr:e.pointerId,cx:e.clientX,cy:e.clientY};
 svg.setPointerCapture(e.pointerId);pick(id);
});
function moving(e){
 if(!drag||e.pointerId!==drag.ptr)return;
 if(!drag.p&&Math.hypot(e.clientX-drag.cx,e.clientY-drag.cy)<3)return;
 const p=clone(cur.plan),q=point(e),t=find(drag.id,p);
 t.x=Math.round(t.x+q.x-drag.start.x);t.y=Math.round(t.y+q.y-drag.start.y);
 if(snap){
   const b=G.bounds(t);
   if(Math.abs(b.left)<=6)t.x-=b.left;else if(Math.abs(p.width-b.right)<=6)t.x+=p.width-b.right;
   if(Math.abs(b.top)<=6)t.y-=b.top;else if(Math.abs(p.height-b.bottom)<=6)t.y+=p.height-b.bottom;
 }
 drag.p=p;draw(p);
 if($('x')){$('x').value=cm(t.x);$('y').value=cm(t.y)}
}
svg.addEventListener('pointermove',moving);
function release(e,cancel=false){
 if(!drag||e.pointerId!==drag.ptr)return;
 if(!cancel)moving(e);
 const p=drag.p;drag=null;
 if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);
 if(p&&!cancel)commit(p);else sync();
}
svg.addEventListener('pointerup',e=>release(e));
svg.addEventListener('pointercancel',e=>release(e,true));
svg.addEventListener('lostpointercapture',e=>release(e,true));
document.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]')||pan||drag||e.target.closest('input,select,textarea'))return;
 const key=e.key.toLowerCase(),id=e.target.closest('[data-unit]')?.dataset.unit||e.target.closest('[data-axon-unit]')?.dataset.axonUnit;
 if((e.metaKey||e.ctrlKey)&&key==='z'){e.preventDefault();$(e.shiftKey?'redo':'undo').click();return}
 if(e.altKey||e.ctrlKey||e.metaKey)return;
 if(id&&['enter',' '].includes(key)){e.preventDefault();pick(id);return}
 if(key==='escape'){pick(null);return}
 if(!selected||e.target.closest('button')&&!['rotation','cw','ccw'].includes(e.target.id))return;
 if(key==='r'){e.preventDefault();rotate(90);return}
 const dirs={arrowup:[0,-1],arrowdown:[0,1],arrowleft:[-1,0],arrowright:[1,0]};
 if(!Object.hasOwn(dirs,key))return;
 e.preventDefault();
 const [dx,dy]=dirs[key],p=clone(cur.plan),t=find(selected,p),step=e.shiftKey?10:1;
 t.x+=dx*step;t.y+=dy*step;commit(p);
});
$('scenes').innerHTML=data.map(p=>`<option value="${p.id}">${p.name}</option>`).join('');
$('scenes').onchange=e=>{
 cur=buffers[e.target.selectedIndex];selected=null;measured=null;turn=0;fit();sliderBase=null;$('toast').hidden=true;sync();
};
$('undo').onclick=()=>travel('undo','redo');
$('redo').onclick=()=>travel('redo','undo');
$('reset').onclick=()=>{fit();commit(clone(data[buffers.indexOf(cur)]),null)};
for(const [id,delta] of [['minusCm',-1],['plusCm',1]])$(id).onclick=()=>{
 if(pending())return;
 const value=cur.plan.threshold+delta;
 if(value>=60&&value<=150)commit({...cur.plan,threshold:value});
};
$('threshold').oninput=e=>{
 if(!sliderBase)sliderBase=cur.plan;
 cur.plan={...cur.plan,threshold:+e.target.value};draw();
};
$('threshold').onchange=()=>{
 if(sliderBase&&!equal(sliderBase,cur.plan))history(sliderBase);
 sliderBase=null;draw();
};
$('grid').onclick=()=>{$('grid').setAttribute('aria-pressed',grid=!grid);draw()};
$('route').onclick=()=>{$('route').setAttribute('aria-pressed',route=!route);draw()};
$('snap').onclick=()=>{$('snap').setAttribute('aria-checked',snap=!snap)};
function download(name,content,mime){
 const url=URL.createObjectURL(new Blob([content],{type:mime}));
 const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
}
function exportJSON(){
 const p=cur.saved;if(!p)return;
 const r=assess(p);
 download('栖尺-'+p.id+'.json',JSON.stringify({...(RoomKit.isCustom(p,data[buffers.indexOf(cur)])?{schema:'qichi.room/1'}:{}),unit:'cm',plan:p,analysis:{clearance:r.width,pass:r.pass,blocked:r.blocked,path:r.path}},null,2),'application/json');
}
$('export').onclick=()=>{
 const p=cur.plan,r=assess(p);
 if(isAxon){exportAxon(p,r);return}
 const el=svg.cloneNode(false);el.removeAttribute('hidden');el.removeAttribute('style');
 Blueprint.render(el,p,r,{selected:null,grid,route:true,compact:false});
 const sw=p.width+116,sh=p.height+155;
 el.setAttribute('viewBox',`-58 -76 ${sw} ${sh}`);el.setAttribute('width',sw*2);el.setAttribute('height',sh*2);
 el.setAttribute('aria-label','栖尺 家具试摆 '+p.name);
 el.insertAdjacentHTML('afterbegin',`<rect x="-58" y="-76" width="${sw}" height="${sh}" fill="#f2f6f5"/>`);
 const label=p.name+'　'+r.state+'　净宽 '+fmt(r.width)+' cm　要求 '+p.threshold+' cm';
 el.insertAdjacentHTML('beforeend',`<g fill="#173d32" font-family="sans-serif" font-size="13"><text x="0" y="-57" font-weight="bold">栖尺　${label}</text><text x="0" y="${p.height+63}" font-size="10">平面摆放模拟 · 以现场测量为准</text></g>`);
 download('栖尺-'+p.id+'.svg',new XMLSerializer().serializeToString(el),'image/svg+xml');
};
$('save').onclick=()=>{
 if($('apply')&&!$('apply').disabled){toast('请先应用已填写的尺寸与位置。',true);return}
 cur.saved=clone(cur.plan);selected=null;sync();
 const p=cur.saved,r=assess(p);
 modal('方案已保存',`<p>${p.name}　·　${p.items.length} 件家具</p><div class="line"><strong>${r.state}</strong>净宽 ${fmt(r.width)} cm　要求 ${p.threshold} cm</div>`+
 p.items.map(t=>`<div class="line"><span>${t.id}　${t.name}</span><span>${t.w} × ${t.d} cm　${t.angle}°</span></div>`).join('')+
 `<p>本页为每张图保留最近一次保存。刷新或关闭前，请导出 JSON 留档。</p><div class="actions"><button id="saveJSON" class="outlined">导出 JSON</button><button id="back" class="primary">返回编辑</button></div>`);
 $('back').onclick=()=>dialog.close();$('saveJSON').onclick=exportJSON;
};
$('restore').onclick=()=>{if(cur.saved){commit(clone(cur.saved),null);toast('已恢复保存时的布局与通行要求。')}};
$('json').onclick=exportJSON;
$('help').onclick=()=>{
 modal('家具试摆指南',`<p><strong>先选图纸</strong><br>从左上角切换四个示例，每张图独立保留编辑进度。平面图标注均为室内净尺寸。</p>
 <p><strong>按实测改户型</strong><br>在图纸名称旁点「改户型」，填写内框、左右门洞和可选固定柱，预览后应用。右墙或下墙的贴墙件随墙移动，其余家具保留原中心。勾选空房可重新摆放。重置恢复示例原图，撤销可回到改动前。</p>
 <p><strong>试走与带看单</strong><br>路线可通行时，点「通道试走」播放通行圆，也可拖动进度查看沿途直径。用「带看单」打印当前图纸或下载离线核对单。要继续编辑，请另存方案 JSON。</p>
 <p><strong>移动与旋转</strong><br>拖动家具，或从清单选中后修改参数。松开时距墙 6 cm 内可自动贴墙。旋转与改尺寸会保留原贴墙关系。</p>
 <p><kbd>方向键</kbd> 移 1 cm，按住 <kbd>Shift</kbd> 移 10 cm。<kbd>R</kbd> 顺时针转 90°，<kbd>Esc</kbd> 取消选择。键盘可按 Tab 聚焦家具，再按回车选中。</p>
 <p><strong>怎么看图</strong><br>色带表示按要求宽度验证过的路线，圆点标出最窄位置。受阻时直接标出瓶颈，关闭“通道”可只看摆放。尺寸按矩形外框计算。</p>
 <p><strong>查看与量距</strong><br>点「立体」查看四个方向的轴测图。点下方加号放大，拖空白处平移，点百分比复原。选中一件家具，使用「测到」选择另一件、柱或边线。蓝色量尺只显示两者最短间隙，门洞也算在房间边线上。</p>
 <p><strong>受阻时试算</strong><br>保持尺寸与要求，试移或转动瓶颈处的一件家具。只列出通过碰撞和通道复算的候选。搜索覆盖有限的直线平移和 90° 转向，未找到时还可手动尝试其他摆法。</p>
 <p><strong>比较与接续</strong><br>「对比摆法」可比较当前方案和已保存或原始图纸。原图未改时会先演示一种变化。导出对比图即可并排查看。点文件夹可重新载入本工具导出的 JSON，确认后可撤销。</p>
 <p>本工具只模拟平面净宽，门扇转动、搬运转身、净高及现场规范需单独确认。</p>`);
};
// The viewport changes the camera only. Pointer coordinates always use the live CTM.
const steps=[1,1.25,1.5,2,2.5,3];
function fit(){zoom=1;panX=0;panY=0}
function applyCamera(){
 const surface=board();
 const rig=surface.parentElement;
 const xmax=rig.clientWidth*(zoom-1)/2,ymax=rig.clientHeight*(zoom-1)/2;
 panX=Math.max(-xmax,Math.min(xmax,panX));panY=Math.max(-ymax,Math.min(ymax,panY));
 surface.style.transform=`translate(${panX}px,${panY}px) scale(${zoom})`;
 $('zoomValue').textContent=Math.round(zoom*100)+'%';
 $('zoomIn').disabled=zoom>=steps.at(-1);$('zoomOut').disabled=zoom===1;
 $('paper').classList.toggle('magnified',zoom>1);
}
function changeZoom(n){
 if(drag||pan)return;
 const next=steps[Math.min(steps.length-1,Math.max(0,steps.indexOf(zoom)+n))];
 panX*=next/zoom;panY*=next/zoom;zoom=next;
 draw();$('announcer').textContent='图纸缩放 '+Math.round(zoom*100)+'%';
}
$('zoomIn').onclick=()=>changeZoom(1);
$('zoomOut').onclick=()=>changeZoom(-1);
$('fitPlan').onclick=()=>{fit();draw()};
function startPan(e){
 if(e.button!==0||!e.isPrimary||drag||pan)return;
 pan={id:e.pointerId,x:e.clientX-panX,y:e.clientY-panY};
 board().setPointerCapture(e.pointerId);e.preventDefault();
}
for(const el of [svg,axon]){
 el.addEventListener('pointermove',e=>{
   if(!pan||pan.id!==e.pointerId)return;
   panX=e.clientX-pan.x;panY=e.clientY-pan.y;applyCamera();
 });
 for(const kind of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(kind,e=>{
   if(e.pointerId===pan?.id)pan=null;
 });
}
axon.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||e.button!==0||pan)return;
 const unit=e.target.closest('[data-axon-unit]');
 if(!unit&&zoom>1){startPan(e);return}
 e.preventDefault();pick(unit?.dataset.axonUnit||null);
});
function setView(ax){
 if(drag||pan||isAxon===ax)return;
 isAxon=ax;fit();

 svg.toggleAttribute('hidden',ax);axon.toggleAttribute('hidden',!ax);
 $('viewPlan').setAttribute('aria-pressed',!ax);$('viewAxon').setAttribute('aria-pressed',ax);
 $('turnView').hidden=!ax;$('grid').hidden=ax;$('snap').hidden=ax;
 $('studio').classList.toggle('spatial',ax);
 draw();
}
$('viewPlan').onclick=()=>setView(false);
$('viewAxon').onclick=()=>setView(true);
$('turnView').onclick=()=>{turn=(turn+1)%4;fit();draw()};
function exportAxon(p,r){
 const el=axon.cloneNode(false);el.removeAttribute('style');el.removeAttribute('hidden');
 Axon.render(el,p,r,{selected:null,route:true,turn,compact:false});
 const v=el.viewBox.baseVal,ratio=1800/v.width;
 el.setAttribute('width','1800');el.setAttribute('height',Math.round(v.height*ratio));
 el.setAttribute('aria-label','栖尺 立体示意图 · 高度仅作示意');
 download('栖尺-'+p.id+'-立体示意.svg',new XMLSerializer().serializeToString(el),'image/svg+xml');
}
function refreshView(p,r){
 applyCamera();
 const obj=id=>p.items.concat(p.columns).find(q=>q.id===id);
 const title=id=>obj(id)?id+' '+obj(id).name:id;
 $('findFit').hidden=!!drag||r.pass||!!r.conflicts.length;
 $('pinchNames').textContent=r.between?'瓶颈位置　'+r.between.map(title).join(' 与 '):'请先处理家具位置冲突';
 if(selected&&find(selected,p)&&$('distanceTarget'))updateMeter(p,r);
}
function initMeter(r){
 const t=$('distanceTarget');
 const others=cur.plan.items.concat(cur.plan.columns).filter(e=>e.id!==r.id);
 const options=others.map(e=>[e.id,e.id+' '+e.name]).concat([['top','上边线'],['right','右边线'],['bottom','下边线'],['left','左边线']]);
 for(const [k,label] of options)t.add(new Option(label,k));
 const valid=measured?.from===r.id&&options.some(o=>o[0]===measured.to);
 const target=valid?measured.to:options[0][0];
 measured={from:r.id,to:target};t.value=target;
 t.onchange=()=>{measured={from:r.id,to:t.value};draw()};
 updateMeter(cur.plan,G.analyze(cur.plan));
}
function updateMeter(p,r){
 const target=$('distanceTarget')?.value;
 svg.querySelector('#tape')?.remove();
 if(!target||target===selected||!find(selected,p))return;
 const delta=PlanMeasure.between(p,selected,target);
 const output=$('distanceValue');
 if(!delta||r.conflicts.length){output.textContent='—';return}
 output.textContent=fmt(delta.distance)+' cm';
 if(isAxon)return;
 const {a,b,distance}=delta,x=(a.x+b.x)/2,y=(a.y+b.y)/2;
 const f=innerWidth<630?16:10;
 const ink='#164e98', mark=(x,y)=>`<circle cx="${x}" cy="${y}" r="3" fill="#fff" stroke="${ink}" stroke-width="1.7"/>`;
 const label=distance<1e-7?'贴合':fmt(distance)+' cm', w=Math.max(f*3.25,(label.length*.63+1)*f);
 const lx=Math.max(w/2+2,Math.min(p.width-w/2-2,x+(Math.abs(a.y-b.y)>Math.abs(a.x-b.x)?w*.5+f:0)));
 const ly=Math.max(-f*.5,Math.min(p.height+f*.5,y-(Math.abs(a.y-b.y)>Math.abs(a.x-b.x)?0:f*1.8)));
 // Avoid duplicating the green throat label when both readings concern the same gap.
 const pinch=r.pinch||[];
 const same=route&&pinch.length===2&&Math.hypot(x-(pinch[0].x+pinch[1].x)/2,y-(pinch[0].y+pinch[1].y)/2)<f*3&&Math.abs(r.width-distance)<1e-6;
 if(same)return;
 const d=`M${a.x} ${a.y}L${b.x} ${b.y}`;
 svg.insertAdjacentHTML('beforeend',`<g id="tape" pointer-events="none" aria-hidden="true"><path d="${d}" stroke="#fff" stroke-width="3.5"/><path d="${d}" stroke="${ink}" stroke-width="1.6" stroke-dasharray="4 2"/>${mark(a.x,a.y)}${mark(b.x,b.y)}<path d="M${x} ${y}L${lx} ${ly}" stroke="${ink}" stroke-width=".9"/><rect x="${lx-w/2}" y="${ly-f*.82}" rx="4" width="${w}" height="${f*1.64}" fill="#f9fcff" stroke="${ink}"/><text x="${lx}" y="${ly}" fill="${ink}" font-weight="650" font-size="${f}" text-anchor="middle" dominant-baseline="central">${label}</text></g>`);
}
function pending(){
 if($('apply')&&!$('apply').disabled){toast('请先应用已填写的尺寸与位置。',true);return true}
 return false;
}
$('openPlan').onclick=()=>{if(!pending())$('importFile').click()};
$('importFile').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';
 if(!file)return;
 try{
   if(file.size>65536)throw new Error('方案文件须小于等于 64 KB');
   const p=PlanMeasure.parse(await file.text(),data);
   const index=data.findIndex(v=>v.id===p.id);
   const r=assess(p);
   modal('导入方案',`<p>${p.name}　·　${p.items.length} 件家具</p><div class="line"><strong>${r.state}</strong>净宽 ${fmt(r.width)} cm　要求 ${p.threshold} cm</div><p>已根据家具重新计算。确认后将切换到这张图并替换图上的摆法。可撤销，已保存的快照会保留。</p><div class="actions"><button class="outlined" id="cancelImport">取消</button><button class="primary" id="acceptImport">确认导入</button></div>`);
   $('cancelImport').onclick=()=>dialog.close();
   $('acceptImport').onclick=()=>{
      dialog.close();cur=buffers[index];$('scenes').selectedIndex=index;fit();turn=0;measured=null;sliderBase=null;
      if(commit(p,null))toast('已载入方案，通行结果已重新计算。');
   };
 }catch(err){toast('导入失败。'+(err instanceof SyntaxError?'请选用导出的 JSON 文件。':err.message),true)}
};

// Scenario geometry is previewed on a fresh copy. Only form submission enters history.
function editedRoom(){
 const n=id=>$(id).valueAsNumber;
 return RoomKit.change(cur.plan,{
  width:n('roomWidth'),height:n('roomHeight'),entryY:n('entryY'),entryWidth:n('entryWidth'),
  exitY:n('exitY'),exitWidth:n('exitWidth'),hasColumn:$('hasColumn').checked,empty:$('emptyRoom').checked,
  ...($('hasColumn').checked?{cx:n('cx'),cy:n('cy'),cw:n('cw'),cd:n('cd')}:{})
 });
}
function previewRoom(){
 $('postFields').hidden=!$('hasColumn').checked;
 try{
  const p=editedRoom(),r=assess(p),prev=$('roomPreview');
  Blueprint.render(prev,p,r,{selected:null,route:true,grid:false,compact:true});
  for(const el of prev.querySelectorAll('*')){
   if(el.id)el.id='room-'+el.id;
   for(const a of [...el.attributes])if(a.value.includes('url(#'))el.setAttribute(a.name,a.value.replaceAll('url(#','url(#room-'));
   for(const a of ['tabindex','data-unit','role','aria-pressed'])el.removeAttribute(a);
  }
  $('previewStatus').textContent=r.state+'　'+fmt(r.width)+' cm';
  $('previewStatus').className=r.pass?'':'limited';
  $('previewDetails').textContent=p.width+' × '+p.height+' cm　·　'+p.items.length+' 件家具　·　'+p.columns.length+' 根固定柱';
  $('roomError').textContent='';$('previewTitle').textContent='图纸预览';
  return p;
 }catch(error){
  $('roomError').textContent=error.message;
  $('previewTitle').textContent='上一次有效预览';$('previewStatus').textContent='请核对参数';
  $('previewStatus').className='limited';return null;
 }
}
$('editRoom').onclick=()=>{
 if(pending()||drag||pan)return;
 const p=cur.plan,d=p.doors,col=p.columns[0]||{x:40,y:40,w:40,d:40};
 const values={roomWidth:p.width,roomHeight:p.height,entryY:d.entry.y,entryWidth:d.entry.width,
   exitY:d.exit.y,exitWidth:d.exit.width,cx:col.x,cy:col.y,cw:col.w,cd:col.d};
 for(const [key,value] of Object.entries(values))$(key).value=value;
 $('hasColumn').checked=!!p.columns.length;$('emptyRoom').checked=false;
 previewRoom();$('roomDialog').showModal();$('roomDialog').scrollTop=0;
};
$('roomForm').oninput=previewRoom;
$('roomForm').onsubmit=e=>{
 e.preventDefault();const p=previewRoom();if(!p)return;
 $('roomDialog').close();fit();turn=0;measured=null;sliderBase=null;
 if(commit(p,null))toast('户型已应用，可撤销这次调整。');
};
$('roomCancel').onclick=$('roomClose').onclick=()=>$('roomDialog').close();
$('takeSheet').onclick=()=>{
 if(pending()||drag||pan)return;
 const plan=clone(cur.plan);
 if(RoomKit.isCustom(plan,data[buffers.indexOf(cur)]))plan.name=plan.name.split(' · ')[0]+' · 自定义户型';
 Takeaway.open(plan,assess(plan),download);
};
$('walkRoute').onclick=()=>{
 if(pending()||drag||pan)return;
 const p=clone(cur.plan),r=assess(p);
 if(r.pass)WalkThrough.open(p,r);
};

$('findFit').onclick=async()=>{
 if(pending()||drag||pan)return;
 const p=cur.plan,button=$('findFit');
 const ready=()=>p===cur.plan&&!drag&&!pan&&!document.querySelector('dialog[open]');
 button.disabled=true;button.textContent='正在复核路线…';
 try{
   const found=await PlanSuggest.suggest(p,ready);
   if(!ready())return;
   if(!found){
     toast('试过瓶颈处单件家具的轴向平移和转向，未找到合适方案。可试换浅柜。');return;
   }
   PlanCompare.open(cur,data[buffers.indexOf(cur)],assess,download,next=>{fit();measured=null;commit(clone(next),null)},found);
 }finally{button.disabled=false;button.textContent='试算可通行的摆法'}
};
$('compare').onclick=()=>{
 if(pending())return;
 PlanCompare.open(cur,data[buffers.indexOf(cur)],assess,download,p=>{fit();measured=null;commit(clone(p),null)});
};
window.addEventListener('resize',()=>{if(!drag)draw()});

sync();
})();

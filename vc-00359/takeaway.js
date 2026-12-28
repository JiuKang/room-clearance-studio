/* 带看交付单。图、数值和清单来自同一份快照。打印与下载不调用编辑器的保存逻辑。 */
(function(root){
'use strict';
const esc = value => String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const fmt = (v,d=2)=>String(+Number(v).toFixed(d));
const text = s=>String(s??'').replace(/[<>"&']/g,'');
const timestamp = () => new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).replaceAll('/','.');
let next=0;
// The same page can already contain a plan, two comparison drawings and an axon.
function picture(plan,r,axon){
 const el=document.createElementNS('http://www.w3.org/2000/svg','svg');
 const clone=structuredClone(plan);
 for(const a of [...clone.items,...clone.columns]){a.name=text(a.name);a.id=text(a.id)}
 const opts={compact:true,turn:0,grid:false,route:true,selected:null};
 (axon?root.Axon:root.Blueprint).render(el,clone,r,opts);
 const prefix='tk'+(++next)+'-';
 // Browsers rasterize blur filters when printing. Keep the lines, fills and
 // type vector-based in the handout, and soften the flat shadow silhouettes.
 el.querySelectorAll('.hit,filter').forEach(node=>node.remove());
 for(const layer of el.querySelectorAll('[filter]')){
  if(axon)layer.setAttribute('opacity','.30');
  layer.removeAttribute('filter');
 }
 el.querySelectorAll('[id]').forEach(node=>{node.id=prefix+node.id});
 for(const node of el.querySelectorAll('*')){
  for(const attr of Array.from(node.attributes)){
   if(attr.value.includes('url(#'))node.setAttribute(attr.name,attr.value.replace(/url\(#([^)]+)\)/g,'url(#'+prefix+'$1)'));
  }
  for(const attr of ['data-unit','data-axon-unit','tabindex','aria-pressed','aria-label','role','style'])node.removeAttribute(attr);
 }
 el.setAttribute('role','img');
 el.setAttribute('aria-label',plan.name+' · '+(axon?'轴测示意':'家具摆放平面图')+' · '+r.state);
 el.setAttribute('preserveAspectRatio','xMidYMid meet');
 return el.outerHTML;
}
const sheetStyle=`
.tk-report,.tk-report *{box-sizing:border-box}
.tk-report{display:block;max-width:840px;margin:0 auto;--ink:#19372f;--slate:#50675f;--rule:#d5ded8;--tone:#07634e;--wash:#e8f5ee;font:14px/1.45 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",Arial,sans-serif;color:var(--ink);font-variant-numeric:tabular-nums}
.tk-report.tk-no{--tone:#9b3a24;--wash:#fceee7}
.tk-report .tk-page{display:block;padding:30px 38px;background:white;box-shadow:0 3px 14px #183d3017;overflow-wrap:anywhere}
.tk-report .tk-page+.tk-page{margin-top:20px}
.tk-report .tk-hd,.tk-report .tk-title,.tk-report .tk-kicker,.tk-report .tk-sub,.tk-report .tk-ft,.tk-report .tk-furniture,.tk-report .tk-brand{display:flex;align-items:center;justify-content:space-between;gap:10px}
.tk-report .tk-brand{justify-content:flex-start;color:#0b5c47;font-weight:650;font-size:15px}
.tk-report .tk-mark{font-size:19px;letter-spacing:2px;font-weight:750;border-right:1px solid #a8bfb3;padding-right:10px;line-height:1}
.tk-report .tk-hd{padding-bottom:12px;border-bottom:2px solid #155e4b}
.tk-report .tk-stamp,.tk-report .tk-sub,.tk-report .tk-note,.tk-report .tk-ft,.tk-report .tk-kicker span,.tk-report .tk-furniture span{color:var(--slate);font-size:12px;font-weight:450}
.tk-report .tk-title{padding:14px 0 11px}
.tk-report .tk-title strong{font-size:24px;line-height:1.25;font-weight:700;letter-spacing:.4px;color:var(--ink)}
.tk-report .tk-pill{flex-shrink:0;display:inline-flex;gap:7px;align-items:center;color:var(--tone);background:var(--wash);border-radius:6px;font-size:15px;font-weight:680;padding:5px 12px}
.tk-report .tk-pill:before{content:"";width:8px;height:8px;background:currentColor;border-radius:50%}
.tk-report .tk-metrics{display:grid;grid-template-columns:1.2fr 1fr 1fr;padding:10px 0 11px;background:#f2f6f3;border-radius:7px}
.tk-report .tk-cell{padding:0 20px;color:var(--slate);font-size:13px}
.tk-report .tk-cell+.tk-cell{border-left:1px solid #cbd7d0}
.tk-report .tk-value{display:block;line-height:1.18;font-size:26px;font-weight:650;white-space:nowrap;margin-top:2px;color:var(--tone)}
.tk-report .tk-value small{font-size:14px;font-weight:530}
.tk-report .tk-cell:nth-child(2) .tk-value{color:var(--ink)}
.tk-report .tk-caption{display:flex;align-items:baseline;gap:12px;padding:9px 1px 11px;font-size:13px;line-height:1.45;color:var(--ink)}
.tk-report .tk-caption b{flex:none;color:var(--tone)}
.tk-report .tk-kicker,.tk-report .tk-furniture{font-size:15px;font-weight:680}
.tk-report .tk-primary,.tk-report .tk-secondary{break-inside:avoid}
.tk-report .tk-primary{padding:10px 14px 5px;background:#f6f8f7;border:1px solid #dfe8e2;border-radius:8px}
.tk-report .tk-primary>svg,.tk-report .tk-axon>svg{display:block;width:100%;height:310px;max-width:100%;overflow:visible;pointer-events:none}
.tk-report .tk-secondary{display:grid;grid-template-columns:1.1fr 1fr;align-items:center;gap:20px;margin-top:15px}
.tk-report .tk-axon>svg{height:220px}
.tk-report .tk-axon .tk-kicker{margin-bottom:3px}
.tk-report .tk-specs{align-self:stretch;padding:12px 16px;background:#fbfaf6;border:1px solid #ebe8de;border-radius:8px;display:flex;flex-direction:column;justify-content:center}
.tk-report .tk-spec{padding:9px 0 6px;display:grid;grid-template-columns:1fr auto;gap:3px;border-bottom:1px solid #dedfd6;font-size:13px}
.tk-report .tk-spec:last-child{border-bottom:0;padding-bottom:0}
.tk-report .tk-spec small{font-size:12px;color:var(--slate);grid-column:1/-1}
.tk-report .tk-spec b{font-weight:650}
.tk-report .tk-furniture{margin:14px 0 6px}
.tk-report table{table-layout:fixed;width:100%;border-spacing:0;border-collapse:collapse;font-size:13px;line-height:1.3;background:#fff}
.tk-report th,.tk-report td{border:0;border-bottom:1px solid var(--rule);padding:6px 9px;text-align:right;vertical-align:middle;color:var(--ink)}
.tk-report thead{display:table-header-group}
.tk-report tr{break-inside:avoid}
.tk-report th{color:#39564a;background:#edf3ef;font-size:12px;font-weight:580}
.tk-report th:first-child,.tk-report td:first-child{text-align:left;width:35%}
.tk-report th:nth-child(2){width:24%}
.tk-report th:nth-child(3){width:26%}
.tk-report th:nth-child(4){width:15%}
.tk-report .tk-letter{display:inline-block;color:#0b6450;font-weight:700;min-width:22px}
.tk-report .tk-note{margin-top:7px;line-height:1.5}
.tk-report .tk-ft{border-top:1px solid #9eb3a9;padding-top:10px;margin-top:14px;align-items:flex-start;break-inside:avoid}
.tk-report .tk-ft b{margin-right:10px;color:#204c3c}
.tk-report .tk-pageNo{white-space:nowrap;letter-spacing:1px;color:#234e42;font-weight:600}
.tk-report .tk-more .tk-furniture{margin-top:5px}
.tk-report .tk-more td{padding-top:7px;padding-bottom:7px}
.tk-report .tk-wide .tk-primary>svg{height:400px}
.tk-report .tk-wide .tk-axon>svg{height:255px}
@media screen and (max-width:720px){
 .tk-report .tk-page{padding:19px 16px}
 .tk-report .tk-hd,.tk-report .tk-title,.tk-report .tk-kicker,.tk-report .tk-furniture{gap:5px}
 .tk-report .tk-title strong{font-size:20px}
 .tk-report .tk-kicker,.tk-report .tk-furniture,.tk-report .tk-brand{font-size:14px}
 .tk-report .tk-stamp,.tk-report .tk-furniture span,.tk-report .tk-kicker span{font-size:11px}
 .tk-report .tk-mark{font-size:17px;padding-right:7px}
 .tk-report .tk-brand{gap:7px}
 .tk-report .tk-pill{padding:4px 7px;font-size:13px;gap:5px}
 .tk-report .tk-stamp{display:flex;flex-direction:column;align-items:flex-end}
 .tk-report .tk-cell{padding:0 10px;font-size:12px}
 .tk-report .tk-value{font-size:clamp(16px,4.4vw,23px)}
 .tk-report .tk-value small{font-size:11px}
 .tk-report .tk-caption{gap:6px;font-size:12px}
 .tk-report .tk-caption b{white-space:nowrap}
 .tk-report .tk-primary{padding:8px 7px 4px}
 .tk-report .tk-primary>svg,.tk-report .tk-wide .tk-primary>svg{height:auto;min-height:175px;max-height:350px}
 .tk-report .tk-secondary{grid-template-columns:1fr;gap:10px}
 .tk-report .tk-axon>svg,.tk-report .tk-wide .tk-axon>svg{height:auto;max-height:300px}
 .tk-report th,.tk-report td,.tk-report .tk-more td{font-size:12px;padding:6px 3px}
 .tk-report .tk-letter{min-width:16px}
 .tk-report .tk-ft,.tk-report .tk-note{font-size:11px}
 .tk-report .tk-page+.tk-page{margin-top:10px}
}
@media screen and (max-width:420px){
 .tk-report .tk-page{padding:15px 10px}
 .tk-report .tk-cell{padding:0 6px;font-size:11px}
 .tk-report .tk-metrics{grid-template-columns:1fr .93fr 1.08fr}
 .tk-report .tk-value{letter-spacing:-.5px}
 .tk-report .tk-stamp{font-size:10px}
 .tk-report th,.tk-report td,.tk-report .tk-more td{font-size:11px}
 .tk-report .tk-caption{display:block}
 .tk-report .tk-caption b{margin-right:5px}
 .tk-report .tk-furniture{align-items:baseline}
}
@page{size:A4 portrait;margin:10mm 12mm}
@media print{
 .tk-report{max-width:100%;margin:0;color:#102c23;print-color-adjust:exact;-webkit-print-color-adjust:exact;line-height:1.35}
 .tk-report .tk-page{box-shadow:none;padding:0;margin:0}
 .tk-report .tk-page+.tk-page{break-before:page;margin-top:0}
 .tk-report .tk-hd{padding-bottom:8px}
 .tk-report .tk-title{padding:10px 0}
 .tk-report .tk-title strong{font-size:22px}
 .tk-report .tk-primary>svg{height:295px}
 .tk-report .tk-axon>svg{height:199px}
 .tk-report .tk-secondary{margin-top:11px}
 .tk-report .tk-specs{padding:9px 13px}
 .tk-report .tk-spec{padding:7px 0 5px}
 .tk-report .tk-furniture{margin-top:11px}
 .tk-report th,.tk-report td{padding:5px 8px}
 .tk-report .tk-more td{padding:6px 8px}
 .tk-report .tk-ft{margin-top:11px;padding-top:8px}
}
`;
const shellStyle=`
#takeaway{box-sizing:border-box;width:min(934px,96vw);max-width:100%;max-height:94dvh;border:0;padding:0;border-radius:16px;overflow:auto;overscroll-behavior:contain;background:#eaf0ec;box-shadow:0 18px 85px #0f271f47;color:#18372c}
#takeaway::backdrop{background:#0c201b80}
#takeaway .tk-strip{display:flex;gap:8px;align-items:center;position:sticky;top:0;z-index:5;background:white;padding:12px 18px;border-bottom:1px solid #d9e2dc}
#takeaway .tk-strip strong{font-size:16px;margin-right:auto}
#takeaway .tk-strip button{display:inline-flex;align-items:center;justify-content:center;gap:7px;background:#fff;font-size:14px;min-height:38px;color:#154234;cursor:pointer;border:1px solid #c9d7ce;border-radius:8px;padding:0 12px}
#takeaway .tk-strip button:hover{background:#e6f2eb}
#takeaway #takePrint{background:#10634e;color:#fff;border-color:#10634e}
#takeaway #takePrint:hover{background:#094535}
#takeaway #takeClose{font-size:23px;width:38px;border:0;padding:0}
#takeaway .tk-host{padding:21px 26px}
@media screen and (max-width:720px){
 #takeaway{width:100vw;max-width:100vw;margin:auto;max-height:98dvh;border-radius:10px}
 #takeaway .tk-host{padding:0}
 #takeaway .tk-strip{gap:5px;padding:9px 10px;justify-content:space-between}
 #takeaway .tk-strip button{font-size:13px;padding:0 9px;min-height:40px}
 #takeaway .tk-strip strong{display:none}
}
@media print{
 html:has(body.tk-printing),body.tk-printing{margin:0!important;padding:0!important;overflow:visible!important;height:auto!important;max-height:none!important;background:#fff!important}
 body.tk-printing> :not(.tk-report),body.tk-printing>dialog::backdrop{display:none!important}
}
`;
function specification(p){
 const door=(d,title)=>`<div class="tk-spec"><span>${title}</span><b>开口 ${fmt(d.width)} cm</b><small>沿墙距上端 ${fmt(d.y-d.width/2)} 至 ${fmt(d.y+d.width/2)} cm</small></div>`;
 const c=p.columns||[];
 const col=c.length===1?c[0]:null;
 const column=col?`<div class="tk-spec"><span>${esc(col.name)}</span><b>${fmt(col.w)} × ${fmt(col.d)} cm</b><small>中心坐标（${fmt(col.x)}，${fmt(col.y)}）cm</small></div>`:
 `<div class="tk-spec"><span>固定柱</span><b>${c.length} 根</b></div>`;
 return `<div class="tk-specs"><div class="tk-kicker">开口与柱位<span>以图纸左上角为原点</span></div>${door(p.doors.entry,'入户门 · 左墙')}${door(p.doors.exit,'阳台门 · 右墙')}${column}</div>`;
}
function table(items) {
 const rows=items.map(a=>`<tr><td><span class="tk-letter">${esc(a.id)}</span>${esc(a.name)}</td><td>${fmt(a.w)} × ${fmt(a.d)}</td><td>${fmt(a.x)}，${fmt(a.y)}</td><td>${fmt(a.angle)}°</td></tr>`).join('');
 return `<div class="tk-furniture">家具清单 · ${items.length} 件<span>尺寸与坐标单位为厘米</span></div>
 <table aria-label="家具摆放明细"><thead><tr><th scope="col">编号与名称</th><th scope="col">宽 × 深</th><th scope="col">中心 x，y</th><th scope="col">顺时针</th></tr></thead>
 <tbody>${rows||'<tr><td colspan="4">本次图纸未放置家具。</td></tr>'}</tbody></table>
 <div class="tk-note">坐标从左上角起算，向右为 x 正向，向下为 y 正向。宽、深为家具原始尺寸，角度从水平位置起算。</div>`;
}
function documentView(p,r){
 const when=timestamp(), good=r.pass, invalid=!!r.conflicts?.length;
 const name=esc(p.name),diff=r.width-p.threshold;
 const status=r.state||(good?'可通行':invalid?'位置冲突':r.blocked?.includes('entry')?'入口受阻':r.blocked?.includes('exit')?'阳台受阻':'室内受阻');
 const first=p.items.length<=5;
 const limit=(r.between||[]).map(id=>{
  const a=p.items.concat(p.columns).find(q=>q.id===id);
  return a?esc(a.id+' '+a.name):esc(id);
 }).join(' 与 ');
 const note=invalid?'存在重叠或越界，请调整后重新核对。':(limit||'请结合图纸复核门洞与过道')+(Math.abs(diff)<1e-7?'。净宽恰好达到要求，请预留安装误差。':'');
 const top=(title,statusHTML)=>`<div class="tk-hd"><div class="tk-brand"><span class="tk-mark">栖尺</span>带看交付单</div><div class="tk-stamp"><span>方案快照　</span><span>${when} 北京时间</span></div></div><div class="tk-title"><strong>${title}</strong>${statusHTML}</div>`;
 const foot=i=>`<div class="tk-ft"><div><b>现场复尺</b>请复核门套、踢脚线与家具外凸尺寸，另量门扇开启、搬运转弯和净高。图示仅核对平面净宽。</div><span class="tk-pageNo">${i} / ${first?1:2}</span></div>`;
 const cell=(heading,num)=>`<div class="tk-cell">${heading}<span class="tk-value">${num}${num==='—'?'':' <small>cm</small>'}</span></div>`;
 const mag=Math.abs(diff),small=mag>1e-7&&mag<.005;
 const delta=small?'&lt; 0.01':fmt(mag);
 const meta=first?'入户门至阳台':'家具清单见第 2 页';
 const state=`<span class="tk-pill">${esc(status)}</span>`;
 return `<div class="tk-report${good?'':' tk-no'}" role="document" aria-label="家具试摆带看交付单">
 <div class="tk-page${first?'':' tk-wide'}">${top(name,state)}
 <div class="tk-metrics">${cell('全程最大净宽',invalid?'—':fmt(r.width))}${cell('通行要求',fmt(p.threshold))}${cell(diff< -1e-7&&!invalid?'尚差':'通行余量',invalid?'—':(diff>1e-7&&!small?'+':'')+delta)}</div>
 <div class="tk-caption"><b>${invalid?'位置核对':'瓶颈位置'}</b><span>${note}</span></div>
 <div class="tk-primary"><div class="tk-kicker">摆放平面图<span>${fmt(p.width)} × ${fmt(p.height)} cm　·　${meta}</span></div>${picture(p,r,false)}</div>
 <div class="tk-secondary"><div class="tk-axon"><div class="tk-kicker">立体示意<span>高度仅供参考</span></div>${picture(p,r,true)}</div>${specification(p)}</div>
 ${first?table(p.items):''}${foot(1)}</div>
 ${first?'':`<div class="tk-page tk-more">${top(name,state)}${table(p.items)}${foot(2)}</div>`}</div>`;
}
function open(plan,report,download){
 const old=document.getElementById('takeaway');
 if(old?.open){old.focus();return old}
 old?.remove();
 const p=structuredClone(plan), r=structuredClone(report);
 const dialog=document.createElement('dialog');
 dialog.id='takeaway';dialog.setAttribute('aria-label','带看交付单预览');
 const style=document.createElement('style');
 style.textContent=sheetStyle+shellStyle;
 const markup=documentView(p,r);
 dialog.innerHTML=`<div class="tk-strip"><strong>带看交付单预览</strong><button id="takeDownload" type="button">下载 HTML</button><button id="takePrint" type="button">打印 / 存为 PDF</button><button id="takeClose" aria-label="关闭交付单" type="button" autofocus>×</button></div><div class="tk-host">${markup}</div>`;
 const host=dialog.querySelector('.tk-host'),sheet=host.firstElementChild;
 const title='栖尺 · '+p.name+' · 带看交付单';
 dialog.querySelector('#takeDownload').onclick=()=>{
  const file=`<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${esc(title)}</title><style>body{margin:0;padding:0;background:#fff}@media screen{body{padding:24px 0;background:#eaf0ec}}@media screen and (max-width:720px){body{padding:0}}${sheetStyle}</style></head><body>${markup}</body></html>`;
  download(title.replace(/[\\/:*?"<>|]/g,'-')+'.html',file,'text/html;charset=utf-8');
 };
 // A modal belongs to the browser's top layer, which clips long print jobs.
 // Move this same snapshot into normal flow for printing and then restore it.
 function before(){
  if(!dialog.open||sheet.parentNode!==host)return;
  document.body.classList.add('tk-printing');document.body.append(sheet);
 }
 function after(){
  if(sheet.parentNode===document.body)host.append(sheet);
  document.body.classList.remove('tk-printing');
 }
 root.addEventListener('beforeprint',before);
 root.addEventListener('afterprint',after);
 dialog.querySelector('#takePrint').onclick=()=>root.print();
 dialog.querySelector('#takeClose').onclick=()=>dialog.close();
 dialog.addEventListener('click',ev=>{if(ev.target===dialog)dialog.close()});
 dialog.addEventListener('close',()=>{
  after();root.removeEventListener('beforeprint',before);root.removeEventListener('afterprint',after);
  dialog.remove();style.remove();
 },{once:true});
 document.head.append(style);document.body.append(dialog);dialog.showModal();
 return dialog;
}
root.Takeaway=Object.freeze({open});
})(globalThis);

'use strict';

/*
 * 现场功能复验。仅需本机 Chrome 和可解析的 Playwright。
 * node field-check.cjs [结果目录]，不传参数时写入 replay-field。
 * 页面按 file URL 打开。实际下载的 JSON 在新载入的图纸中导入。
 * 核对单 HTML 以独立数据 URL 离线阅读。仅在内存中生成打印检查用 PDF。
 */
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {createHash} = require('node:crypto');
const {isDeepStrictEqual: equal} = require('node:util');
const {chromium} = require('playwright');
const Geo = require('./geometry.js');
const out = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, 'replay-field');
const local = pathToFileURL(path.join(__dirname, 'index.html')).href;
const read = file => fs.readFileSync(path.join(__dirname, file));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const samples = JSON.parse(read('inputs/plans.json')).plans;
const turn = samples.find(p => p.id === 'turn');
const route = Geo.analyze(turn).path;
// 餐厅示例各物体均与坐标轴平行。把门垛和墙面也写成零厚度的矩形，
// 用独立的点到闭矩形距离复算直径。对线段上的凸距离函数逐障碍三分求最小值。
function obstacles(p) {
  const {width:w,height:h}=p;
  const boxes = [[0,0,w,0],[0,h,w,h]];
  for(const [x,door] of [[0,p.doors.entry],[w,p.doors.exit]]) {
    boxes.push([x,0,x,door.y-door.width/2],[x,door.y+door.width/2,x,h]);
  }
  for(const item of [...p.items,...p.columns]) {
    if(item.angle!==0)throw Error('餐厅基准图已改为斜放物体，请更新独立解析用例。');
    const {x,y,w,d}=item;
    boxes.push([x-w/2,y-d/2,x+w/2,y+d/2]);
  }
  return boxes;
}
const boxes = obstacles(turn);
function diameterAt(p,box) {
  const [x0,y0,x1,y1]=box;
  return 2*Math.hypot(Math.max(0,x0-p.x,p.x-x1), Math.max(0,y0-p.y,p.y-y1));
}
const diameter=p=>Math.min(...boxes.map(b=>diameterAt(p,b)));
function minimum(a,b) {
  return Math.min(...boxes.map(box=>{
    const at=t=>diameterAt({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t},box);
    let l=0,h=1;
    for(let i=0;i<74;++i) {
      const u=(2*l+h)/3,v=(l+2*h)/3;
      if(at(u)<=at(v))h=v;else l=u;
    }
    return Math.min(at(0),at(1),at((l+h)/2));
  }));
}
const narrowest = Math.min(...route.slice(1).map((p,i)=>minimum(route[i],p)));
const routeLength = points=>points.slice(1).reduce((sum,b,i)=>sum+Math.hypot(b.x-points[i].x,b.y-points[i].y),0);
// 两个阻碍物的最近夹角为柱右下 (245,154) 与桌左上 (302,232)。
const turnLimit = Math.hypot(302-245,232-154);
const report = {
  time:new Date().toISOString(), engine:'Chrome headless', units:'cm',
  isolation:'file URL, fresh offline contexts, service workers blocked',
  files:{}, runs:[], issues:[]
};
fs.mkdirSync(out, {recursive:true});
for (const f of [...fs.readdirSync(__dirname).filter(f=>/\.(js|css|html)$/.test(f)), 'inputs/plans.json']) {
  report.files[f]=hash(read(f));
}
function check(ok,why) { if(!ok)throw Error(why); }
function message(e) {
  return String(e?.message ?? e).split('\n')[0].replaceAll(local,'index.html')
    .replaceAll(__dirname,'.').replaceAll(out,'results').replace(/\x1b\[[0-9;]+m/g,'').slice(0,200);
}

// 按折线弧长独立换算进度。用页面上实际圆心验证每一个停靠位置。
function pointAlong(line,t) {
  const lengths = line.slice(1).map((q,i)=>Math.hypot(q.x-line[i].x,q.y-line[i].y));
  let left = lengths.reduce((a,b)=>a+b,0)*t;
  for(let i=0;i<lengths.length;++i) {
    if(left<=lengths[i] && lengths[i]>0) {
      const a=line[i],b=line[i+1],f=left/lengths[i];
      return {x:a.x+f*(b.x-a.x),y:a.y+f*(b.y-a.y)};
    }
    left-=lengths[i];
  }
  return line.at(-1);
}

async function state(page) {
  return page.evaluate(()=>{
    const $ = id=>document.getElementById(id);
    const text = id=>$(id)?.textContent?.trim().replace(/\s+/g,' ')||'';
    const visible = id=>!!$(id)?.getClientRects().length && getComputedStyle($(id)).visibility!=='hidden';
    const dialog=document.querySelector('dialog[open]');
    const items=[...document.querySelectorAll('#drawing [data-unit]')].map(el=>[
      el.dataset.unit,...el.getAttribute('transform').match(/-?\d+(?:\.\d+)?/g).map(Number)
    ]);
    const s={
      scene:$('scenes').value,size:text('size'),viewBox:$('drawing').getAttribute('viewBox'),items,
      cm:Number((parseFloat(text('clearance'))*(text('clearance').endsWith('cm')?1:100)).toFixed(3)),
      threshold:+$('threshold').value,verdict:text('verdict'),walkEnabled:visible('walkRoute')&&!$('walkRoute').disabled,
      dialog:dialog?.id||null, online:navigator.onLine,
      overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),
      dialogOverflow:dialog?Math.max(0,dialog.scrollWidth-dialog.clientWidth):0
    };
    if(visible('roomDialog')) {
      s.fields=Object.fromEntries(['roomWidth','roomHeight','entryY','entryWidth','exitY','exitWidth','cx','cy','cw','cd']
        .map(key=>[key,+$(key).value]));
      s.column=$('hasColumn').checked;
      s.empty=$('emptyRoom').checked;
      s.error=text('roomError');
    }
    if(visible('walkDialog')) {
      const mark=$('walkMarker');
      s.walk={progress:+$('walkProgress').value,coords:text('walkCoords'),button:text('walkToggle'),
        diameter:parseFloat(text('walkDiameter')),minimum:parseFloat(text('walkMinimum')),
        displayedLengthM:parseFloat(text('walkLength')),displayedDistanceM:parseFloat(text('walkNow')),
        line:$('walkTrail').getAttribute('points').trim().split(/\s+/).map(row=>{
          const [x,y]=row.split(',').map(Number);return {x,y};
        }),
        x:+mark.getAttribute('cx'),y:+mark.getAttribute('cy'),r:+mark.getAttribute('r'),visible:visible('walkMarker')};
    }
    if(visible('takeaway')) {
      s.sheet={text:text('takeaway').slice(0,330),graphics:$('takeaway').querySelectorAll('svg[viewBox]').length};
    }
    if(visible('comparison')) {
      s.cards=[...document.querySelectorAll('#pair .paperCard')].map(card=>{
        const svg=card.querySelector('svg'),m=svg.getScreenCTM();
        return {width:parseFloat(card.querySelector('.cardData b').textContent),viewBox:svg.getAttribute('viewBox'),scale:Math.hypot(m.a,m.b)};
      });
      s.delta=text('diffWidth');
    }
    return s;
  });
}

function listen(page,r) {
  page.setDefaultTimeout(4500);
  page.on('request',req=>{if(/^https?:/i.test(req.url()))r.network.push(new URL(req.url()).hostname)});
  page.on('pageerror',e=>r.pageErrors.push(message(e)));
  page.on('console',msg=>{if(msg.type()==='error')r.consoleErrors.push(message(msg.text()))});
}
async function offlineTouch(ctx,page) {
  const cdp=await ctx.newCDPSession(page);
  const settings={offline:true,latency:0,downloadThroughput:0,uploadThroughput:0,connectionType:'none'};
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions',settings);
  await cdp.send('Network.overrideNetworkState',settings);
}

// 直接检验下载内容。独立页面既无原工程路径，也无原页面的 JavaScript 状态。
async function inspectSheet(ctx,r,bytes,touch) {
  const doc=await ctx.newPage();
  listen(doc,r);
  if(touch)await offlineTouch(ctx,doc);
  try {
    await doc.goto('data:text/html;charset=utf-8;base64,'+bytes.toString('base64'),{waitUntil:'load'});
    await doc.evaluate(()=>document.fonts.ready);
    const meta=await doc.evaluate(()=>{
      const text=document.body.innerText.replace(/\s+/g,' ').trim();
      const links=[...document.querySelectorAll('[src], [href], [xlink\\:href]')].flatMap(el=>
        [...el.attributes].filter(a=>['href','src','xlink:href'].includes(a.name)&&!/^#|^data:/i.test(a.value)));
      const css=[...document.querySelectorAll('style')].map(s=>s.textContent).join(' ');
      const externalCSS=/@import|url\(\s*["']?(?!["'#]|data:)[^)]/i.test(css);
      const graphics=[...document.querySelectorAll('svg')].map(el=>{
        const rect=el.getBoundingClientRect();
        return {box:el.getAttribute('viewBox'),width:Math.round(rect.width),height:Math.round(rect.height)};
      }).filter(g=>g.width>120&&g.height>60);
      const ids=[...document.querySelectorAll('[id]')].map(el=>el.id);
      const furnitureNames=[...document.querySelectorAll('tbody tr td:first-child')].map(el=>el.textContent.trim());
      return {title:document.title,text:text.slice(0,640),furnitureNames,links:links.length,externalCSS,graphics,
        duplicateIds:ids.length-new Set(ids).size,online:navigator.onLine,
        overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth)};
    });
    const file=(touch?'touch':'desktop')+'-sheet.png';
    const image=await doc.screenshot({path:path.join(out,file),fullPage:true,scale:'css',animations:'disabled'});
    meta.image={file,sha256:hash(image)};
    if(!touch) {
      const pdf=await doc.pdf({format:'A4',printBackground:true,preferCSSPageSize:true});
      const source=pdf.toString('latin1');
      meta.printPDF={pages:(source.match(/\/Type\s*\/Page\b/g)||[]).length,bytes:pdf.length,
        mediaBox:source.match(/\/MediaBox\s*\[([^\]]+)\]/)?.[1] || ''};
    }
    return meta;
  } finally { await doc.close(); }
}

async function run(browser,width,height,touch) {
  const kind=touch?'touch':'desktop';
  const r={viewport:[width,height],touchEmulation:touch,states:[],network:[],pageErrors:[],consoleErrors:[],downloads:[]};
  report.runs.push(r);
  const ctx=await browser.newContext({viewport:{width,height},hasTouch:touch,isMobile:touch,
    deviceScaleFactor:touch?2:1,offline:true,serviceWorkers:'block',acceptDownloads:true,locale:'zh-CN'});
  const page=await ctx.newPage();
  listen(page,r);
  if(touch)await offlineTouch(ctx,page);
  const loc=k=>page.locator('#'+k);
  const hit=k=>touch?loc(k).tap():loc(k).click();
  const idle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const load=async()=>{
    await page.goto(local,{waitUntil:'load'});
    await page.locator('#drawing [data-unit="A"]').waitFor({state:'visible'});
    await idle();
  };
  const shot=async name=>{
    if(touch)await page.waitForTimeout(350);
    const file=kind+'-'+name+'.png';
    const png=await page.screenshot({path:path.join(out,file),scale:'css',animations:'disabled'});
    return {file,sha256:hash(png)};
  };
  const step=async(code,expected,test,image)=>{
    await idle();
    const actual=await state(page);
    const item={code,expected,actual};
    r.states.push(item);
    try {
      check(!actual.online,'浏览器离线模式未生效');
      check(actual.overflow<=1&&actual.dialogOverflow<=1,'页面或窗口横向溢出');
      await test(actual);
      if(image)item.image=typeof image==='string' ? await shot(image) : image;
      item.ok=true;
    } catch(e) {
      item.ok=false; item.error=message(e);
      report.issues.push([kind,code,item.error]);
    }
    return actual;
  };
  const fields=async values=>{
    for(const [key,value] of Object.entries(values))await loc(key).fill(String(value));
  };
  const toggle=async(key,want)=>{
    if((await loc(key).isChecked())!==want)await hit(key);
  };
  const download=async key=>{
    const [d]=await Promise.all([page.waitForEvent('download'),hit(key)]);
    const chunks=[];
    for await(const chunk of await d.createReadStream())chunks.push(chunk);
    const bytes=Buffer.concat(chunks);
    const meta={name:d.suggestedFilename(),length:bytes.length,sha256:hash(bytes)};
    r.downloads.push(meta);
    return {bytes,meta};
  };
  const choose=async(id)=>{
    await loc('scenes').selectOption({value:id});await idle();
  };
  const base=s=>check(s.cm===140 && s.threshold===90 && s.items.length===4 && s.walkEnabled,'客厅基准数据改变');
  const empty=(s,cm)=>{
    check(s.items.length===0 && s.cm===cm && s.threshold===90,'空房件数、门洞或净宽不符');
    check(/6[.]00|600/.test(s.size) && /3[.]60|360/.test(s.size),'尺寸回显有误');
    check(s.walkEnabled===(cm>=90),'行走入口状态不符');
    check(cm>=90?/可通行/.test(s.verdict):/入口受阻/.test(s.verdict),'通行判定与门宽不符');
  };
  const walk=(s,t)=>{
    const p=s.walk,expected=pointAlong(route,t/1000);
    check(p?.visible && p.progress===t && !!p.coords,'进度、圆心或坐标不可见');
    check(Math.hypot(p.x-expected.x,p.y-expected.y)<=0.15,'行走点与折线弧长位置偏差超过 0.15 cm');
    check(Math.abs(p.r-45)<=0.01,'通行圆半径有误');
    const xy = p.coords.match(/-?\d+(?:\.\d+)?/g)?.map(Number);
    check(xy && Math.hypot(xy[0]-p.x,xy[1]-p.y)<0.01,'坐标回显与圆心不一致');
    check(p.line.length===route.length,'绘制路径的结点数有误');
    p.maxVertexError = Math.max(...p.line.map((q,i)=>Math.hypot(q.x-route[i].x,q.y-route[i].y)));
    check(p.maxVertexError<=1e-6,'路径结点误差超过 0.000001 cm');
    p.independentLength = routeLength(p.line);
    check(Math.abs(p.displayedLengthM-p.independentLength/100)<=0.005,'路线总长度显示错误');
    check(Math.abs(p.displayedDistanceM-t*p.independentLength/100000)<=0.005,'行程读数与位置不符');
    p.independentDiameter = diameter(expected);
    p.independentMinimum = Math.min(...p.line.slice(1).map((end,i)=>minimum(p.line[i],end)));
    check(Math.abs(p.diameter-p.independentDiameter)<=0.01,'局部可容直径有误');
    check(Math.abs(p.minimum-p.independentMinimum)<=0.01 && p.independentMinimum+1e-6>=turn.threshold,'画出的路线未保留所需净宽');
    check(Math.abs(p.independentMinimum-turnLimit)<=1e-6,'示例路线未达到斜角瓶颈可通过的直径');
    check(Math.abs(p.minimum-narrowest)<=0.01,'最窄处读数有误');
  };
  let stage='初始图纸';
  try {
    await load();
    const initial=await step('F01','初次加载客厅，净宽 140 cm',base);

    stage='带看核对单';
    await hit('takeSheet');
    await step('F02','核对单展示户型、家具和实际净宽',s=>{
      base(s);
      check(s.sheet && /客厅/.test(s.sheet.text)&&/140|1[.]40/.test(s.sheet.text),'核对单缺少客厅结果');
    });
    const sheet=await download('takeDownload');
    sheet.meta.document=await inspectSheet(ctx,r,sheet.bytes,touch);
    await step('F03','导出 HTML 离线独立载入，内容完整、无横向滚动和外部依赖',s=>{
      const info=sheet.meta.document;
      check(/\.html?$/i.test(sheet.meta.name)&&!info.online&&!info.links&&!info.externalCSS,'核对单格式或依赖错误');
      check(!info.duplicateIds&&info.graphics.length>=2&&info.overflow<=1,'核对单图纸缺失、标识重复或超宽');
      check(/客厅/.test(info.text)&&/140|1[.]40/.test(info.text),'导出未包含原始净宽');
      check(samples.find(p=>p.id==='rotate').items.every(a=>info.furnitureNames.some(t=>t.includes(a.name))),'导出未完整保留家具清单');
      if(!touch)check(info.printPDF.pages===1,'独立核对单 A4 打印超过一页');
      base(s);
    },sheet.meta.document.image);
    if(!touch) {
      // 只侦听浏览器真实打印事件，不改写 window.print，也不连接打印机。
      await page.evaluate(()=>{
        window.addEventListener('beforeprint',()=>document.documentElement.dataset.fieldPrint='seen',{once:true});
      });
      await hit('takePrint');
      r.beforeprint=await page.evaluate(()=>document.documentElement.dataset.fieldPrint==='seen');
      await step('F04','点击打印后浏览器触发 beforeprint 事件',s=>{base(s);check(r.beforeprint,'未观察到打印事件')});
    }
    await hit('takeClose');

    stage='绕柱行走';
    await choose('turn');
    const dining=await state(page);
    await hit('walkRoute');
    await step('F05','绕柱轨迹起点位于入口，通行圆直径 90 cm',s=>walk(s,0));
    await hit('walkToggle');
    await page.waitForFunction(()=>+document.getElementById('walkProgress').value>25);
    await hit('walkToggle');
    await idle();
    const stopped=Number(await loc('walkProgress').inputValue());
    await page.waitForTimeout(220);
    await step('F06','播放推进、暂停稳定且位置可见',s=>{
      check(stopped>0 && stopped<1000 && s.walk.progress===stopped && s.walk.x>0,'播放未前进或暂停后继续移动');
    });
    await loc('walkProgress').fill('500');
    const middle=await step('F07','拖到 50% 处，圆心按折线累计长度移动',s=>walk(s,500));
    await loc('walkProgress').fill('650');
    await step('F07b','进度 65% 已绕过柱角，显示该处实际余量',s=>walk(s,650),'walk');
    await hit('walkTight');
    await step('F08','跳转到路线窄处，显示当前坐标',s=>{
      check(s.walk.visible && !!s.walk.coords && s.walk.progress>=0 && s.walk.progress<=1000,'最窄位置不可见');
      check(s.walk.coords!==middle.walk.coords,'跳转后位置未变化');
      check(Math.abs(s.walk.diameter-narrowest)<=0.01,'跳转后直径与整条路径最小值有差异');
      check(Math.abs(diameter(s.walk)-narrowest)<=0.01,'定位到的圆心与最窄截面不符');
      check(Math.hypot(s.walk.x-273.5,s.walk.y-193)<=1e-6,'未定位至柱角和桌角的中点');
    });
    await loc('walkProgress').fill('1000');
    await step('F09','进度终点到达阳台，坐标随进度改变',s=>{
      walk(s,1000);check(s.walk.coords!==middle.walk.coords,'坐标未更新');
    });
    await hit('walkClose');
    await step('F10','关闭后保留餐厅原布局',s=>{
      check(!s.dialog && equal(s.items,dining.items) && s.cm===dining.cm && s.scene==='turn','行走改变布局');
    });

    stage='房间编辑与校验';
    await choose('rotate');await hit('editRoom');
    await step('F11','原图回填 540 × 300、门宽 180、结构柱',s=>{
      base(s);
      check(s.fields.roomWidth===540&&s.fields.roomHeight===300&&s.fields.entryWidth===180&&s.column,'房间原值有误');
    },'room');
    await fields({roomWidth:600});
    await hit('roomCancel');
    await step('F12','取消修改不改变图纸',s=>{base(s);check(!s.dialog&&s.viewBox===initial.viewBox,'取消仍然生效')});
    await hit('editRoom');
    const reject=async (code,values,why)=>{
      await fields(values);await hit('roomApply');
      await step(code,why,s=>{base(s);check(!!s.error && s.dialog==='roomDialog','无明确的房间错误提示')});
    };
    await reject('F13a',{roomWidth:239},'拒绝小于下限的房间宽度');
    await reject('F13',{roomWidth:960,roomHeight:240},'拒绝长宽比 4 的图纸');
    await reject('F14a',{roomWidth:600,roomHeight:360,entryWidth:59},'拒绝小于下限的门洞宽度');
    await reject('F14',{roomWidth:600,roomHeight:360,entryY:20,entryWidth:85},'拒绝越出房间的门洞');
    await reject('F15',{entryY:180,cx:590,cy:180,cw:40,cd:40},'拒绝越出右墙的柱体');
    await hit('roomCancel');

    stage='自定义空房';
    await hit('editRoom');
    await toggle('hasColumn',false);await toggle('emptyRoom',true);
    await fields({roomWidth:600,roomHeight:360,entryY:180,entryWidth:85,exitY:180,exitWidth:180});
    await hit('roomApply');
    const narrow=await step('F16','600 × 360 空房，入口 85 cm 受阻，行走禁用',s=>{empty(s,85);check(!s.dialog,'房间编辑尚未结束')});
    await hit('editRoom');
    await step('F17','再次打开保留两端门洞，原柱体已经移除',s=>{
      check(!s.column && s.fields.entryWidth===85 && s.fields.entryY===180 && s.fields.exitY===180 && s.fields.exitWidth===180,'门或柱未按要求保存');
    });
    await fields({entryWidth:120});await hit('roomApply');
    await step('F18','将入口改为 120 cm 后通行，启用行走',s=>empty(s,120));
    await hit('undo');
    await step('F19','撤销一次恢复 85 cm 入口且图纸比例不变',s=>{empty(s,85);check(s.viewBox===narrow.viewBox,'图纸比例被改变')});
    await hit('redo');
    await step('F20','重做恢复 120 cm 入口',s=>empty(s,120));

    stage='自定义快照与对照';
    await hit('save');await hit('back');
    const saved=await download('json');
    const doc=JSON.parse(saved.bytes.toString('utf8'));
    saved.meta.layout={width:doc.plan.width,height:doc.plan.height,doors:doc.plan.doors,count:doc.plan.items.length,
      columns:doc.plan.columns.length,threshold:doc.plan.threshold,cm:doc.analysis.clearance,pass:doc.analysis.pass};
    await step('F21','JSON 原始字段与计算结果符合可通行空房',s=>{
      const a=saved.meta.layout; empty(s,120);
      check(a.width===600&&a.height===360&&a.doors.entry.width===120&&a.doors.entry.y===180&&
        a.doors.exit.y===180&&a.doors.exit.width===180&&!a.count&&!a.columns&&a.threshold===90&&a.cm===120&&a.pass,'快照参数丢失');
    });
    await hit('editRoom');await fields({roomWidth:640,entryWidth:85});await hit('roomApply');
    await hit('compare');
    await step('F22','600 与 640 cm 两种宽度的图纸按同尺对照，净宽 120 与 85 cm',s=>{
      const [l,r]=s.cards;
      check(l.width===120&&r.width===85&&l.viewBox===r.viewBox&&l.scale>0&&Math.abs(l.scale-r.scale)<0.001,'对照数值或比例不一致');
    });
    await hit('compareClose');await hit('restore');
    await step('F23','恢复后重新得到 120 cm 通行结果',s=>empty(s,120));

    stage='自定义跨页面导入';
    await load();
    const [chooser]=await Promise.all([page.waitForEvent('filechooser'),hit('openPlan')]);
    await chooser.setFiles({name:'room.json',mimeType:'application/json',buffer:saved.bytes});
    await loc('acceptImport').waitFor({state:'visible'});
    await step('F24','导入确认前仍为原客厅',s=>{base(s);check(s.viewBox===initial.viewBox,'预览提前写入图纸')});
    await hit('acceptImport');
    await step('F25','重新打开并确认后恢复 600 × 360 空房',s=>{
      empty(s,120);check(s.viewBox===narrow.viewBox,'导入后图形比例异常');
    });
    await hit('editRoom');
    await step('F26','导入后重新读取 120 cm 入口与两端中心，柱体保持移除',s=>{
      check(!s.column&&s.fields.entryY===180&&s.fields.entryWidth===120&&s.fields.exitY===180&&s.fields.exitWidth===180,'导入参数不符');
    });
    await hit('roomCancel');await choose('turn');await choose('rotate');
    await step('F27','切换至餐厅后再切回，保留现场数据',s=>empty(s,120));
    stage='方形房间及纵向户型';
    await hit('editRoom');await fields({roomWidth:400,roomHeight:400});await hit('roomApply');
    await step('F28','正方形房间可应用，净宽仍由门洞限制',s=>{
      check(!s.dialog && s.viewBox==='-58 -49 516 502' && s.cm===120,'方形图纸异常');
    });
    await hit('editRoom');await fields({roomWidth:300,roomHeight:600,exitY:470});await hit('roomApply');
    await step('F29','纵向 300 × 600，错位门洞，要求 90 仍可通行',s=>{
      check(!s.dialog&&s.viewBox==='-58 -49 416 702'&&s.cm===120&&s.walkEnabled,'竖向场景参数不符');
    });
    await hit('plusCm');
    await step('F30','通道要求单步增加至 91，净宽保持',s=>{
      check(s.threshold===91&&s.cm===120,'单步增加错误');
    });
    await hit('minusCm');
    await step('F31','单步减少恢复 90 厘米',s=>check(s.threshold===90&&s.cm===120,'单步减少错误'));
    for(const [kindId,want] of [['seat','单人椅'],['bench','换鞋凳']]){
      await hit('add');
      const button=page.locator('[data-new="'+kindId+'"]');
      if(touch)await button.tap();else await button.click();
      await step('F32-'+kindId,'可添加并选中'+want,async s=>{
        check(s.items.length===1 && (await loc('editor').innerText()).includes(want),'新增家具错误');
      });
      await hit('remove');
    }

  } catch(err) {
    r.aborted={stage,error:message(err)};
    report.issues.push([kind,stage,r.aborted.error]);
  } finally {
    if(r.network.length||r.consoleErrors.length||r.pageErrors.length)report.issues.push([kind,'页面错误或外部请求']);
    await ctx.close();
  }
}

(async()=>{
  let browser;
  try {
    browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run']});
    report.chrome=browser.version();
    await run(browser,1440,900,false);
    await run(browser,390,844,true);
  }catch(e){report.issues.push(['runner',message(e)])}
  finally{if(browser)await browser.close()}
  report.passed=!report.issues.length;
  fs.writeFileSync(path.join(out,'field.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({chrome:report.chrome,records:report.runs.map(r=>r.states.length),passed:report.passed,issues:report.issues}));
  if(!report.passed)process.exitCode=1;
})();

'use strict';

/*
 * 可选的浏览器复验。输入为同目录原始文件，导入用例由页面现场导出生成。
 * node upgrade-check.cjs [结果目录]。使用本机已有的 Chrome 和 Playwright。
 */
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {createHash} = require('node:crypto');
const {isDeepStrictEqual: equal} = require('node:util');
const {chromium} = require('playwright');

const output = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, 'replay-upgrade');
const local = pathToFileURL(path.join(__dirname, 'index.html')).href;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const read = file => fs.readFileSync(path.join(__dirname, file));
const profiles = JSON.parse(read('inputs/plans.json')).plans;
const start = profiles.find(p => p.id === 'rotate');
const original = start.items.map(r => [r.id, r.x, r.y, r.angle]);
const turned = original.map(row => row[0] === 'A' ? ['A',270,60,90] : row);
const report = {
  time: new Date().toISOString(), engine: 'Chrome headless',
  isolation: 'file URL, fresh offline contexts, service workers blocked',
  units: 'cm', files: {}, runs: [], issues: []
};
for (const name of [...fs.readdirSync(__dirname).filter(f => /\.(html|css|js)$/.test(f)), 'inputs/plans.json']) {
  report.files[name] = hash(read(name));
}
fs.mkdirSync(output, {recursive:true});
function message(e) {
  return String(e?.message ?? e).split('\n')[0].replaceAll(local, 'index.html')
    .replaceAll(__dirname, '.').replaceAll(output, 'results').replace(/\x1b\[[0-9;]+m/g, '').slice(0,220);
}
function check(ok, label) { if (!ok) throw new Error(label); }
function number(text) {
  const value = String(text).replaceAll('−','-').replaceAll('－','-').replace(/\s/g,'').match(/[+-]?\d+(?:\.\d+)?/);
  return value ? Number(value[0]) : NaN;
}

// 测试只读取页面公开控件和图形，不依赖应用内部状态变量。
async function observe(page) {
  return page.evaluate(() => {
    const $ = id => document.getElementById(id);
    const text = id => $(id)?.textContent?.trim().replace(/\s+/g,' ') || '';
    const visible = id => $(id)?.getClientRects().length > 0 && getComputedStyle($(id)).visibility !== 'hidden';
    const items = [...document.querySelectorAll('#drawing [data-unit]')].map(g => [
      g.dataset.unit, ...g.getAttribute('transform').match(/-?\d+(?:\.\d+)?/g).map(Number)
    ]);
    const selected = [...document.querySelectorAll('#drawing [data-unit][aria-pressed=true]')].map(g=>g.dataset.unit);
    const activeView = visible('axon') ? 'axon' : visible('drawing') ? 'plan' : 'unknown';
    const axon = $('axon');
    const map = $('drawing');
    const matrix = map?.getScreenCTM();
    const camera = new DOMMatrixReadOnly(getComputedStyle(map).transform === 'none' ? undefined : getComputedStyle(map).transform);
    const dialog = document.querySelector('dialog[open]');
    return {
      activeView, selected, items, axonUnits: axon?.querySelectorAll('[data-axon-unit]').length || 0,
      form: visible('w') ? ['x','y','w','d'].map(id=>Number($(id).value)) : null,
      scene: $('scenes').value, clearance: Number((parseFloat(text('clearance'))*(text('clearance').endsWith('cm')?1:100)).toFixed(2)),
      threshold: Number($('threshold').value), verdict: text('verdict'),
      target: $('distanceTarget')?.value || '', distance: text('distanceValue'),
      zoom: text('zoomValue'), zoomVisible: visible('zoomValue'), mapScale: matrix ? Math.hypot(matrix.a,matrix.b) : null,
      pan:[camera.e,camera.f], comparing: visible('comparison'), delta: text('diffWidth'),
      pairedWidths:visible('comparison')?[...document.querySelectorAll('#pair .cardData b')].map(e=>parseFloat(e.textContent)):[],
      importPending: visible('acceptImport'), toast: visible('toast') ? text('toast') : null,
      pageOverflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
      dialogOverflow: dialog ? Math.max(0, dialog.scrollWidth - dialog.clientWidth) : 0,
      online: navigator.onLine
    };
  });
}

// 图片由浏览器按独立 SVG 重新解码。检查画幅、两张图的文字、重复 ID、外链与渲染结果。
async function inspectExport(page, bytes) {
  return page.evaluate(async source => {
    const doc = new DOMParser().parseFromString(source, 'image/svg+xml'), root = doc.documentElement;
    if (root.localName !== 'svg' || doc.querySelector('parsererror')) throw new Error('SVG 语法错误');
    const ids = [...root.querySelectorAll('[id]')].map(e=>e.id);
    const labels = [...root.querySelectorAll('text')].map(t=>t.textContent.trim());
    const external = [...root.querySelectorAll('*')].some(el=>[...el.attributes].some(a=>
      a.name.endsWith('href') && /^(https?:|file:)/i.test(a.value)));
    const url = URL.createObjectURL(new Blob([source], {type:'image/svg+xml'}));
    try {
      const img = new Image(); img.src = url; await img.decode();
      const cv = document.createElement('canvas'); cv.width=480; cv.height=320;
      const ctx = cv.getContext('2d');ctx.drawImage(img,0,0,480,320);
      const data = ctx.getImageData(0,0,480,320).data;
      const coverage = [0,0,0,0];
      for(let i=0; i<480*320; ++i) {
        if(data[4*i+3] > 64 && data[4*i] < 170) coverage[(i%480 >= 240 ? 1 : 0) + (i>=480*160 ? 2 : 0)]++;
      }
      return {labelText:labels.join(' | '), imageSize:[img.naturalWidth,img.naturalHeight],
        viewBox:root.getAttribute('viewBox'), darkPixelsByQuadrant:coverage,
        duplicateIds:ids.length-new Set(ids).size, external};
    } finally { URL.revokeObjectURL(url); }
  }, bytes.toString('utf8'));
}

async function run(browser, width, height, touch) {
  const kind = touch ? 'touch' : 'desktop';
  const run = {viewport:[width,height], touchEmulation:touch, states:[], downloads:[], network:[], consoleErrors:[], pageErrors:[]};
  report.runs.push(run);
  const context = await browser.newContext({viewport:{width,height}, offline:true, serviceWorkers:'block',
    hasTouch:touch, isMobile:touch, deviceScaleFactor:touch?2:1, acceptDownloads:true, locale:'zh-CN'});
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  page.on('request',req=>{ if(/^https?:/i.test(req.url())) run.network.push(new URL(req.url()).hostname); });
  page.on('console',event=>{ if(event.type()==='error')run.consoleErrors.push(message(event.text())); });
  page.on('pageerror',e=>run.pageErrors.push(message(e)));
  const cdp = touch ? await context.newCDPSession(page) : null;
  if (touch) {
    await cdp.send('Network.enable');
    const settings = {offline:true,latency:0,downloadThroughput:0,uploadThroughput:0,connectionType:'none'};
    await cdp.send('Network.emulateNetworkConditions',settings);
    await cdp.send('Network.overrideNetworkState',settings);
  }
  const loc = selector=>page.locator(selector).first();
  const hit = selector=>touch ? loc(selector).tap() : loc(selector).click();
  const idle = ()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
  const shoot = async (name, whole=true)=>{
    // 让 Chrome 的短暂触控高亮消退，界面状态由对应断言确认。
    if (touch) await page.waitForTimeout(350);
    const file = kind + '-' + name + '.png';
    const data = await page.screenshot({path:path.join(output,file),fullPage:whole,scale:'css',animations:'disabled'});
    return {file, sha256:hash(data)};
  };
  const download = async selector=>{
    const [d] = await Promise.all([page.waitForEvent('download'),hit(selector)]);
    const chunks = [];
    for await(const chunk of await d.createReadStream())chunks.push(chunk);
    const bytes = Buffer.concat(chunks);
    const meta = {name:d.suggestedFilename(),bytes:bytes.length,sha256:hash(bytes)};
    run.downloads.push(meta);
    return {meta, bytes};
  };
  const chooseFile = async (name,buffer)=>{
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'),hit('#openPlan')]);
    check(await chooser.element().getAttribute('id')==='importFile','文件选择器未关联 #importFile');
    await chooser.setFiles({name, mimeType:'application/json', buffer});
  };
  const board = (s,cm,expected)=>{
    check(s.scene==='rotate' && s.threshold===90 && s.clearance===cm, '图纸、要求或最大净宽改变');
    check(equal(s.items,expected), '家具坐标或角度不符');
    check(cm >= 90 ? /可通行/.test(s.verdict) : /受阻/.test(s.verdict), '通行状态有误');
  };
  const step = async (code, expected, test, picture, full=true)=>{
    await idle();
    const actual = await observe(page);
    const item = {code, expected, actual};
    run.states.push(item);
    try {
      check(!actual.online,'Chrome 离线状态未生效');
      check(actual.pageOverflow<=1 && actual.dialogOverflow<=1,'横向溢出');
      await test(actual);
      if(picture)item.image = await shoot(picture,full);
      item.ok = true;
    } catch(e) {
      item.ok=false; item.error=message(e);report.issues.push([kind,code,item.error]);
    }
    return actual;
  };
  const panOnFloor = async () => {
    const start = await loc('#drawing').evaluate(svg=>{
      const {x,y} = new DOMPoint(218,136).matrixTransform(svg.getScreenCTM());
      const el = document.elementFromPoint(x,y);
      return {x,y,empty:!!el?.closest('#drawing')&&!el.closest('[data-unit]')};
    });
    check(start.empty,'手势起点被遮挡');
    const move = t=>({x:start.x+24*t, y:start.y+12*t});
    if (touch) {
      const send=(type,touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
      await send('touchStart',[move(0)]);
      for(let i=1;i<=6;++i) await send('touchMove',[move(i/6)]);
      await send('touchEnd',[]);
    } else {
      await page.mouse.move(start.x,start.y);
      await page.mouse.down();
      await page.mouse.move(move(1).x,move(1).y,{steps:6});
      await page.mouse.up();
    }
  };
  const planUnit = '#drawing [data-unit="A"]';
  const axonUnit = '#axon [data-axon-unit="A"]';
  const selectA = async ()=>{
    if((await observe(page)).selected[0]!=='A') await hit(planUnit);
  };
  const load = async ()=>{
    await page.goto(local,{waitUntil:'load'});
    await loc(planUnit).waitFor({state:'visible'});
    await idle();
  };
  let stage='打开原图';
  try {
    await load();
    const initial = await step('U01','客厅原图，平面 100%，未选中',s=>{
      board(s,140,original);
      check(s.activeView==='plan' && s.zoomVisible && number(s.zoom)===100 && !s.selected.length,'初始视图或比例不符');
    });

    stage='原图试摆预览';
    await hit('#save');await hit('#back');
    const baseline=await download('#json');
    await hit('#compare');
    await step('U01a','原图可自动预览 140 → 80 cm，底图暂时不变',s=>{
      board(s,140,original);
      check(s.comparing && equal(s.pairedWidths,[140,80]) && number(s.delta)===-60, '预览图或差值不符');
    });
    await hit('#adoptPlan');
    const untouched=await download('#json');
    await step('U01b','应用试摆改变底图，保存快照逐字节不变',s=>{
      board(s,80,turned);
      check(!s.comparing && untouched.bytes.equals(baseline.bytes),'保存的原图被改写');
    });
    await hit('#undo');
    await step('U01c','撤销一次复原到 140 cm',s=>board(s,140,original));
    await load();

    stage='立体预览';
    await hit('#viewAxon');
    await loc(axonUnit).waitFor({state:'visible'});
    await hit(axonUnit);
    await step('U02','立体视图可选 A，尺寸与平面相同',s=>{
      check(s.activeView==='axon' && s.axonUnits===original.length,'立体件数或显示异常');
      check(equal(s.form,[270,30,120,60]) && s.clearance===140,'立体选中件的参数不符');
    },'axon');
    const axonBefore = hash(await loc('#axon').screenshot({animations:'disabled',scale:'css'}));
    await hit('#turnView');
    await step('U03','更换朝向只改变投影，家具参数保持',async s=>{
      const axonAfter = hash(await loc('#axon').screenshot({animations:'disabled',scale:'css'}));
      s.projectionChanged=axonAfter!==axonBefore;
      check(s.projectionChanged&&s.activeView==='axon'&&s.clearance===140,'立体投影未变或宽度改变');
    });
    const spatial = await download('#export');
    spatial.meta.render = await inspectExport(page, spatial.bytes);
    await step('U03b','立体 SVG 单独离线解码，家具有可见投影',s=>{
      const svg=spatial.meta.render;
      check(s.activeView==='axon' && !svg.external && !svg.duplicateIds && svg.imageSize.every(d=>d>0),'立体图导出异常');
      check(svg.darkPixelsByQuadrant.reduce((a,b)=>a+b)>500,'立体图内容为空');
    });
    await hit('#viewPlan');
    await step('U04','切回平面，原布局完整',s=>{board(s,140,original);check(s.activeView==='plan','未回到平面')});

    stage='尺寸标注';
    await selectA();
    for (const [target,gap] of Object.entries({B:140, top:0, right:210, bottom:240, left:210, P:139})) {
      await loc('#distanceTarget').selectOption(target);
      await step('U05-'+target, 'A 至 '+target+' 为 '+gap+' cm',s=>{
        board(s,140,original);
        check(s.target===target && number(s.distance)===gap, '测距对象或数值不符');
      },target==='P' && !touch ? 'measure' : null);
    }
    await loc('#distanceTarget').selectOption('B');
    await hit('#rotation');
    await step('U06','旋转 A 后同步测距至 B 为 80 cm',s=>{
      board(s,80,turned);
      check(s.target==='B' && number(s.distance)===80,'旋转后未更新距离');
    });

    stage='未保存方案比较';
    await hit('#compare');
    await step('U07','当前方案相对原图少 60 cm',s=>{
      board(s,80,turned);
      check(s.comparing && number(s.delta)===-60,'原图对比方向或差值有误');
    },'compare',false);
    const comparison = await download('#compareExport');
    comparison.meta.render = await inspectExport(page,comparison.bytes);
    await step('U08','两图 SVG 可解码，含两个门洞组、140 和 80 cm',s=>{
      const svg=comparison.meta.render;
      check(!svg.external && !svg.duplicateIds && svg.imageSize.every(d=>d>0),'SVG 引用或尺寸异常');
      check(Math.min(...svg.darkPixelsByQuadrant)>10,'对比图存在空白象限');
      check((svg.labelText.match(/阳台/g)||[]).length>=2 && /140|1\.40/.test(svg.labelText) && /80|0\.80/.test(svg.labelText),'对比图纸标注缺失');
      board(s,80,turned);
    });
    await hit('#compareClose');
    await step('U09','关闭对照后未改变布局',s=>{board(s,80,turned);check(!s.comparing,'对照窗仍打开')});

    stage='建议试摆';
    await hit('#findFit');
    await loc('#comparison').waitFor({state:'visible'});
    await step('U09a','预览可通行建议，80 → 140 cm，未应用前原图保持',s=>{
      board(s,80,turned);check(s.comparing && equal(s.pairedWidths,[80,140]) && number(s.delta)===60,'建议与实际图纸不符');
    },touch?null:'suggest',false);
    await hit('#adoptPlan');
    await step('U09b','应用建议，不改变尺寸或要求',s=>{
      board(s,140,original);check(!s.comparing,'建议未关闭');
    });
    await hit('#undo');
    await step('U09c','撤销建议，回到原先受阻状态',s=>board(s,80,turned));

    stage='保存后比较';
    await hit('#save');await hit('#back');
    const saved=await download('#json');
    const doc=JSON.parse(saved.bytes.toString('utf8'));
    check(doc.unit==='cm' && doc.plan.id==='rotate' && doc.plan.items[0].angle===90 && doc.analysis.clearance===80, '导出的参考方案有误');
    await hit('#reset');await hit('#compare');
    await step('U10','已保存的旋转布局为基准，重置后增加 60 cm',s=>{
      board(s,140,original);
      check(s.comparing && number(s.delta)===60,'保存对比未采用快照，或差值方向有误');
    });
    await hit('#compareClose');

    stage='图纸缩放';
    await hit('#zoomIn');
    const larger=await step('U11','放大时读数及绘图比例增大，实际尺寸保持',s=>{
      board(s,140,original);check(s.zoomVisible && number(s.zoom)>100 && s.mapScale>initial.mapScale,'放大未改变实际绘图比例');
    });
    await panOnFloor();
    await step('U11b','放大后在空白处向右 24 px、向下 12 px 平移，家具保持原位',s=>{
      board(s,140,original);
      check(Math.abs(s.pan[0]-24)<=1 && Math.abs(s.pan[1]-12)<=1,'平移读数偏差超过 1 px');
    });
    await hit('#zoomOut');
    await step('U12','缩小后比例减小，实际尺寸保持',s=>{
      board(s,140,original);check(s.zoomVisible && number(s.zoom)<number(larger.zoom)&&s.mapScale<larger.mapScale,'缩小未改变实际绘图比例');
    });
    await hit('#zoomIn');await hit('#fitPlan');
    await step('U13','适配重置为 100%，比例恢复',s=>{
      board(s,140,original);check(s.zoomVisible && equal(s.pan,[0,0]) && number(s.zoom)===100&&Math.abs(s.mapScale-initial.mapScale)<1e-5,'缩放比例未复原');
    });

    const planar = await download('#export');
    planar.meta.render = await inspectExport(page,planar.bytes);
    await step('U13b','平面 SVG 包含房间尺寸与瓶颈宽度，独立解码成功',s=>{
      const svg=planar.meta.render;
      check(!svg.external && !svg.duplicateIds && svg.imageSize.every(d=>d>0),'平面 SVG 引用或尺寸异常');
      check(svg.labelText.includes('入户门') && /5[.]40/.test(svg.labelText) && /140|1[.]40/.test(svg.labelText),'平面 SVG 未保留图纸标注');
      check(Math.min(...svg.darkPixelsByQuadrant)>10,'平面 SVG 存在空白象限');
      board(s,140,original);
    });

    stage='重新加载后导入';
    await load();
    await chooseFile('layout.json',saved.bytes);
    await loc('#acceptImport').waitFor({state:'visible'});
    await step('U14','确认前保留客厅原图，显示导入摘要',s=>{
      board(s,140,original);check(s.importPending,'未要求确认');
    },touch?'import':null,false);
    await hit('#cancelImport');
    await step('U15','取消导入保持原布局',s=>{board(s,140,original);check(!s.importPending,'取消未关闭对话框')});
    await chooseFile('layout.json',saved.bytes);
    await hit('#acceptImport');
    await step('U16','确认导入后恢复旋转与 80 cm 净宽',s=>{
      board(s,80,turned);check(!s.importPending,'导入完成仍阻塞');
    });
    await hit('#undo');
    await step('U17','撤销导入一次回到原布局',s=>board(s,140,original));

    stage='导入后重算';
    const stale=structuredClone(doc);
    Object.assign(stale.analysis,{clearance:300,pass:true,blocked:[],path:[]});
    await chooseFile('stale-analysis.json',Buffer.from(JSON.stringify(stale)));
    await hit('#acceptImport');
    await step('U17b','导入文件中旧结论为 300 cm，仍从摆位重算出 80 cm',s=>board(s,80,turned));

    stage='有限试摆的边界';
    await loc('#scenes').selectOption('depth');await hit('#findFit');
    await loc('#toast').waitFor({state:'visible'});
    await step('U17c','双柜尺寸不变时本组候选无解，保留 80 cm 原图',s=>{
      check(s.scene==='depth'&&s.clearance===80&&!s.comparing&&s.toast.includes('未找到'),'无解时用户提示或图纸异常');
    });
    await loc('#scenes').selectOption('turn');
    for(let i=0;i<7;i++)await loc('#threshold').press('ArrowRight');
    await hit('#findFit');await loc('#comparison').waitFor({state:'visible'});
    await step('U17d','要求 97 cm，试算桌子右移 1 cm，96.61 → 97.20 cm',s=>{
      check(s.scene==='turn'&&s.threshold===97&&s.clearance===96.61&&equal(s.pairedWidths,[96.61,97.2]),'绕柱建议未精确复算');
    },touch?'suggest':null,false);
    await hit('#adoptPlan');
    await step('U17e','应用右移后路线可行，门槛仍为 97 cm',s=>{
      check(s.threshold===97&&s.clearance===97.2&&s.items[0][1]===383&&s.verdict.includes('可通行'),'建议未正确落实');
    });
    stage='无效文件拒收';
    await load();
    const changed=structuredClone(doc);
    changed.plan.items[0].name='<b>样例</b>';
    await chooseFile('invalid-name.json',Buffer.from(JSON.stringify(changed)));
    await loc('#toast').waitFor({state:'visible'});
    await step('U18','带标签的名称被拒收，显示提示，原图不变',s=>{
      board(s,140,original);check(!s.importPending && /名称|家具目录/.test(s.toast),'缺少无效名称拒收提示');
    });
  } catch(e) {
    run.aborted={stage,error:message(e)};
    report.issues.push([kind,stage,run.aborted.error]);
  } finally {
    if(run.network.length || run.consoleErrors.length || run.pageErrors.length)report.issues.push([kind,'浏览器或网络错误']);
    await context.close();
  }
}

(async()=>{
  let browser;
  try {
    browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--disable-component-update','--disable-sync','--no-first-run']});
    report.chrome=browser.version();
    await run(browser,1440,900,false);
    await run(browser,390,844,true);
  }catch(e){report.issues.push(['runner',message(e)]);}
  finally{if(browser)await browser.close();}
  report.passed=!report.issues.length;
  fs.writeFileSync(path.join(output,'upgrade.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({chrome:report.chrome,records:report.runs.map(r=>r.states.length),passed:report.passed,issues:report.issues}));
  if(!report.passed)process.exitCode=1;
})();

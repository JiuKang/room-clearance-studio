'use strict';
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url'),{createHash}=require('node:crypto'),{isDeepStrictEqual:eq}=require('node:util');
// Optional browser tests only. The web page and numeric checks run without Playwright.
const {chromium}=require('playwright');
const folder=__dirname;
const local=pathToFileURL(path.join(folder,'index.html')).href;
const digest=v=>createHash('sha256').update(v).digest('hex');
// Optional replay. Keep the original evidence intact when testing again.
const out=process.argv[2]?path.resolve(process.argv[2]):path.join(__dirname,'replay');
fs.mkdirSync(out,{recursive:true});
const output=path.join(out,'browser.json');
const report={engine:'Chrome headless',isolation:'fresh file URL / offline / service workers blocked',time:new Date().toISOString(),runs:[],issues:[],files:{}};
for(const f of ['index.html','app.js','geometry.js','drawing.js','style.css','field.css','walk.js','room.js','takeaway.js','compare.js','suggest.js','measure.js','axon.js','inputs/plans.json','inputs/states.csv']){
  if(fs.existsSync(path.join(folder,f)))report.files[f]=digest(fs.readFileSync(path.join(folder,f)));
}
const plans=JSON.parse(fs.readFileSync(path.join(folder,'inputs/plans.json'))).plans;
const cleanError=e=>String(e?.message ?? e).replaceAll(local,'index.html').replaceAll(folder,'').replaceAll(/\x1b\[[0-9;]+m/g,'').split('\n')[0].slice(0,240);
function inventory(p){return p.items.map(({id,x,y,w,d,angle})=>[id,x,y,w,d,angle]);}
function ensure(ok,msg){if(!ok)throw Error(msg);}
async function ui(page){return await page.evaluate(()=>{
 const q=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)],value=id=>q('#'+id)?.value, text=id=>q('#'+id)?.textContent?.trim().replace(/\s+/g,' ')||'', visible=id=>!!q('#'+id)?.getClientRects().length;
 const group=all('#drawing [data-unit]').map(g=>{
  const m=g.getAttribute('transform').match(/-?\d+(?:\.\d+)?/g).map(Number);
  const [w,d]=g.getAttribute('aria-label')?.match(/(?:宽|深)\d+(?:\.\d+)?/g)?.map(v=>+v.slice(1))||[];
  return [g.dataset.unit, m[0],m[1],w,d,m[2]];
 });
 return {scene:q('#scenes').selectedOptions[0]?.textContent,threshold:+value('threshold'),cm:Number((parseFloat(text('clearance'))*(text('clearance').endsWith('cm')?1:100)).toFixed(2)),verdict:text('verdict'),reason:text('reason'),
  selected:all('#drawing [data-unit][aria-pressed=true]').map(g=>g.dataset.unit),items:group,form:visible('d')?['x','y','w','d'].map(k=>+value(k)):null,
  controls:Object.fromEntries(['apply','rotation','remove','undo','redo','restore','json','save','back'].map(k=>[k,visible(k)&&!q('#'+k).disabled])),
  dialog:q('#dialog')?.open?text('dialog'):null,toast:visible('toast')?text('toast'):null,overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),
  mapText:q('#drawing')?.textContent.trim().replace(/\s+/g,' ').slice(-210),online:navigator.onLine};
})}
async function svgInfo(page,source){return page.evaluate(async svg=>{
  const xml=new DOMParser().parseFromString(svg,'image/svg+xml'),root=xml.documentElement;
  if(root.localName!=='svg'||xml.querySelector('parsererror'))throw Error('导出的 SVG 语法错误');
  const link=[...root.querySelectorAll('*')].some(e=>[...e.attributes].some(a=>a.name.endsWith('href')&&/^(https?:|file:)/i.test(a.value)));
  const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}));
  try{
   const im=new Image(); im.src=url; await im.decode();
   const cvs=document.createElement('canvas');cvs.width=360;cvs.height=220;
   const ctx=cvs.getContext('2d');ctx.drawImage(im,0,0,cvs.width,cvs.height);
   const pixels=ctx.getImageData(0,0,cvs.width,cvs.height).data;
   let dark=0,positive=0;for(let j=0;j<pixels.length;j+=4){if(pixels[j+3]>10){positive++;if(pixels[j]<160)dark++;}}
   return {root:root.localName,viewBox:root.getAttribute('viewBox'),decoded:[im.naturalWidth,im.naturalHeight],darkPixels:dark,drawnPixels:positive,hasRemoteReference:link,labels:root.textContent.replace(/\s+/g,' ').trim().slice(-160)};
  }finally{URL.revokeObjectURL(url)}
},source)}
async function session(browser,width,height,touch,wide=false){
 const r={viewport:[width,height],touchEmulation:touch,states:[],network:[],consoleErrors:[],pageErrors:[],extras:[]};
 report.runs.push(r);
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:touch?2:1,isMobile:touch,hasTouch:touch,locale:'zh-CN',acceptDownloads:true,offline:true,serviceWorkers:'block'});
 const page=await context.newPage();
 page.setDefaultTimeout(2300);
 const cdp=touch?await context.newCDPSession(page):null;
 if (touch) {
   await cdp.send('Network.enable');
   await cdp.send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0,connectionType:'none'});
   await cdp.send('Network.overrideNetworkState',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0,connectionType:'none'});
 }
 const q=s=>page.locator(s).first(), id=k=>q('#'+k), drawn='#drawing [data-unit=A]';
 const act=async(s,byKey=false)=>{const el=q(s);if(byKey&&!touch)return el.press('Enter');return touch?el.tap():el.click()};
 page.on('request',request=>{let u=request.url(); if(/^https?:/.test(u))r.network.push(new URL(u).hostname)});
 page.on('pageerror',err=>r.pageErrors.push(cleanError(err)));
 page.on('console',msg=>{if(msg.type()==='error')r.consoleErrors.push(cleanError(msg.text()))});
 page.on('dialog',async d=>{r.extras.push({dialog:d.type(),message:d.message()});await d.accept()});
 const idle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
 const capture=async(code,expected,check)=>{
   await idle(); const actual=await ui(page);
   const item={code,expected,actual};
   r.states.push(item);
   try{ensure(!actual.online,'页面仍在线');ensure(!actual.overflow,'出现横向滚动');check(actual);item.ok=true}
   catch(e){item.ok=false;item.error=cleanError(e);report.issues.push([width,code,item.error]);}
   const shots=width===1440 ? ['S00','S01','S02','S05','S06','B0','S07','S08','T1','T2'] : width===390 ? ['S02','S06','S08'] : [];
   if(shots.includes(code)){
     item.image=(width===390?'touch-':'desktop-')+code+'.png';
     await page.screenshot({path:path.join(out,item.image),fullPage:true,scale:'css',animations:'disabled'});
   }
   return actual;
 };
 const geometry=(s,cm,pass)=>{
   ensure(s.cm===cm,'实测净宽 '+s.cm+' cm，预期 '+cm);
   ensure(pass?/通行|通过|畅通/.test(s.verdict)&&!/受阻|不可|无法/.test(s.verdict):/受阻|不可|无法/.test(s.verdict),'通行判定有误 '+s.verdict);
 };
 const selected=(s,only)=>{ensure(eq(s.selected,only?[only]:[]),'选择有误 '+JSON.stringify(s.selected));ensure(s.controls.remove===!!only,'删除键状态有误')};
 const inventoryEqual=(s,p)=>{ensure(eq(s.items,inventory(p)),'图形数值不匹配 '+JSON.stringify(s.items))};
 const setPlan=async name=>{const scene=plans.find(p=>p.id===name);await id('scenes').selectOption({label:scene.name});await idle()};
 const alter=async fields=>{
   for(const [key,value] of Object.entries(fields)){
      const el=id(key);if(touch)await el.tap();await el.fill(String(value));
   }
   await act('#apply',true);await idle()
 };
 const inputDrag=async(from,to)=>{
   await id('drawing').scrollIntoViewIfNeeded();await idle();
   const [start,end]=await id('drawing').evaluate((svg,pts)=>pts.map(([x,y])=>{const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM());return{x:p.x,y:p.y}}),[from,to]);
   if(touch){
     const send=(type,pts)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts});
     await send('touchStart',[start]);for(let i=1;i<=8;i++){await send('touchMove',[{x:start.x+(end.x-start.x)*i/8,y:start.y+(end.y-start.y)*i/8}]);}
     await send('touchEnd',[]);
   }else{await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:8});await page.mouse.up();}
   await idle();
 };
 const download=async button=>{
   const [d]=await Promise.all([page.waitForEvent('download',{timeout:4500}),act('#'+button,true)]);
   const bytes=[];for await (const chunk of await d.createReadStream())bytes.push(chunk);const buf=Buffer.concat(bytes);
   const item={button,name:d.suggestedFilename(),length:buf.length,sha256:digest(buf)};r.extras.push(item);
   return {text:buf.toString('utf8'),item};
 };
 const jsonPlan=async()=>{
   const {text,item}=await download('json'),doc=JSON.parse(text);
   const data=[doc,...Object.values(doc)].find(p=>p&&Array.isArray(p.items)&&p.threshold!=null);
   ensure(data,'导出数据中未找到 items 或 threshold');
   item.scene=data.id;item.items=inventory(data);item.threshold=data.threshold;
   ensure(eq(item.items,inventory(bookEdited))&&item.threshold===90,'已存布局被其他编辑覆盖');
   ensure(doc.unit==='cm' && doc.analysis.clearance===100 && doc.analysis.pass===true && doc.analysis.path.length>=2,'导出结论与输入不一致');
   item.analysis=doc.analysis;
   return data;
 };
 const original=plans.find(p=>p.id==='rotate'),book=plans.find(p=>p.id==='depth'),hall=plans.find(p=>p.id==='door');
 const rotated=structuredClone(original);Object.assign(rotated.items[0],{angle:90,y:60});
 const bookEdited=structuredClone(book);Object.assign(bookEdited.items[0],{d:90,y:45});
 const entry=structuredClone(hall);Object.assign(entry.items[0],{x:60,y:150});
 let step='打开';
 try{
   await page.goto(local,{waitUntil:'load'});
   await q(drawn).waitFor({state:'visible'});
   step='S00';
   await capture(step,'客厅未选中，90 cm 要求，净宽 140 cm',s=>{geometry(s,140,true);selected(s,null);inventoryEqual(s,original);ensure(s.threshold===90&&!s.controls.restore&&!s.controls.rotation,'初始控件');ensure(s.mapText.includes('入户门')&&s.mapText.includes('阳台'),'门洞标注')});
   step='S01';await act(drawn,true);
   await capture(step,'选中 A，回显 270,30,120,60',s=>{selected(s,'A');inventoryEqual(s,original);ensure(eq(s.form,[270,30,120,60]),'输入回显');ensure(s.controls.rotation,'旋转可用')});
   if(wide)return;
   step='S02';
   if(touch)await act('#rotation');else {await id('drawing').focus();await page.keyboard.press('r');}
   await capture(step,'A 顺时针 90°，净宽 80 cm，室内受阻',s=>{geometry(s,80,false);inventoryEqual(s,rotated);selected(s,'A');ensure(s.controls.undo,'撤销可用')});
   step='S03';await act('#undo',true);
   await capture(step,'撤销恢复原图，净宽 140 cm',s=>{geometry(s,140,true);inventoryEqual(s,original);ensure(s.controls.redo,'重做可用')});
   step='S04';await act('#redo',true);
   await capture(step,'重做恢复旋转图，净宽 80 cm',s=>{geometry(s,80,false);inventoryEqual(s,rotated)});
   step='S12';for(let i=0;i<10;i++)await id('threshold').press('ArrowLeft');
   await capture('S12a','等宽要求 80 cm 可通行',s=>{geometry(s,80,true);inventoryEqual(s,rotated);ensure(s.threshold===80,'阈值未变为 80')});
   await id('threshold').press('ArrowRight');
   await capture('S12b','提高至 81 cm 受阻',s=>{geometry(s,80,false);inventoryEqual(s,rotated);ensure(s.threshold===81,'阈值未变为 81')});
   step='S14';await act('#reset',true);await idle();
   if(await q('#dialog[open]').count())await act('#dialogBody .primary');
   await capture(step,'重置恢复客厅初始数据，未保存',s=>{geometry(s,140,true);inventoryEqual(s,original);ensure(s.threshold===90&&!s.controls.restore,'阈值或快照异常')});
   step='S05';await inputDrag([270,30],[270,250]);
   await capture(step,'A 拖入 B，显示碰撞并回滚至 140 cm',s=>{geometry(s,140,true);inventoryEqual(s,original);ensure(/碰撞|重叠|冲突|相交|撞|重合/.test(s.toast||s.reason),'缺少碰撞反馈')});
   step='S06';await setPlan('door');await act(drawn,true);await alter({x:60,y:150});
   await capture(step,'鞋柜移入门洞，保留位置并提示入口受阻',s=>{geometry(s,60,false);inventoryEqual(s,entry);ensure(/入户|入口/.test(s.reason+s.verdict),'未指明入口')});
   step='S07';await setPlan('depth');await capture('B0','调整前的书房，双柜各 110 cm，室内受阻',s=>{geometry(s,80,false);inventoryEqual(s,book)});await act(drawn,true);await alter({d:90});await act('#save',true);
   await capture(step,'保存 90 cm 柜，摘要显示 100 cm 可通行',s=>{geometry(s,100,true);inventoryEqual(s,bookEdited);ensure(s.dialog&&/1\.00|100/.test(s.dialog)&&s.controls.back,'摘要缺少数值或回退控件')});
   step='S08';await act('#back',true);
   await capture(step,'返回无旧选择，保存仍可恢复',s=>{geometry(s,100,true);inventoryEqual(s,bookEdited);selected(s,null);ensure(!s.dialog&&s.controls.json&&!s.controls.restore,'同一快照应可导出且无需重复恢复')});
   step='S09';await act(drawn,true);await alter({d:110});
   await capture(step,'未保存的新修改净宽 80 cm，下载快照保持 90 cm 深',s=>{geometry(s,80,false);inventoryEqual(s,book);ensure(s.controls.restore,'缺少恢复')});
   const before=await jsonPlan();
   step='S10';await act('#restore',true);await idle();
   if(await q('#dialog[open]').count())await act('#dialogBody .primary');
   await capture(step,'恢复已存书房，净宽 100 cm',s=>{geometry(s,100,true);inventoryEqual(s,bookEdited);ensure(s.threshold===90,'阈值未恢复')});
   step='S11';const after=await jsonPlan();ensure(eq(before,after),'恢复前后快照内容有差异');
   const {text,item}=await download('export');item.svg=await svgInfo(page,text);
   ensure(item.svg.darkPixels>100&&item.svg.drawnPixels>500&&!item.svg.hasRemoteReference&&item.svg.labels.includes('阳台'),'导出 SVG 无法复现图纸');
   await capture(step,'JSON 保持原数值，SVG 可离线解码，界面保持',s=>{geometry(s,100,true);inventoryEqual(s,bookEdited)});
   step='S13';await act('#add',true);await act('[data-new="table"]',true);
   await capture('S13a','新增一张桌，计数增一',s=>{ensure(s.items.length===bookEdited.items.length+1&&s.selected.length===1&&s.controls.remove,'新增后数量或状态异常')});
   await act('#remove',true);await idle();if(await q('#dialog[open]').count())await act('#dialogBody .primary');
   await capture('S13b','删除新增件并清空选择',s=>{inventoryEqual(s,bookEdited);geometry(s,100,true);selected(s,null)});
   step='T1';await setPlan('turn');
   await capture('T1','绕柱图实际最大宽 96.60745 cm，90 cm 可通行',s=>{geometry(s,96.61,true);inventoryEqual(s,plans.find(p=>p.id==='turn'))});
   for(let i=0;i<7;i++)await id('threshold').press('ArrowRight');
   await capture('T2','净宽 96.61 cm，要求 97 cm 时受阻，提示差额 0.39 cm',s=>{
    geometry(s,96.61,false);ensure(s.threshold===97&&s.reason.includes('0.39'),'精确读数或阈值错误');
   });
   step='drag';await setPlan('door');await act('#reset',true);await idle();inventoryEqual(await ui(page),hall);await inputDrag([120,30],[60,150]);
   await capture('drag','沿图纸拖入门洞，中心偏差 ≤ 2 cm',s=>{const a=s.items.find(x=>x[0]==='A');ensure(Math.abs(a[1]-60)<=2&&Math.abs(a[2]-150)<=2&&/入口|入户/.test(s.verdict+s.reason),'实拖结果或反馈异常')});
   if(!touch){
    step='keys';await setPlan('rotate');await act(drawn,true);await id('drawing').focus();await page.keyboard.press('ArrowRight');await page.keyboard.press('Shift+ArrowDown');
    await capture('keys','方向键移动 1 cm，Shift 组合移动 10 cm',s=>{const a=s.items[0];ensure(a[1]===271&&a[2]===40,'方向键步长不符')});
   }
 }catch(err){const issue=cleanError(err);r.aborted={step,issue,ui:await ui(page).catch(()=>null)};report.issues.push([width,step,issue]);}
 finally{if(r.network.length||r.consoleErrors.length||r.pageErrors.length)report.issues.push([width,'runtime',r.consoleErrors,r.pageErrors,r.network]);await context.close();}
}
(async()=>{
 let b;
 try{
  b=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking','--disable-component-update','--no-first-run','--disable-sync']});
  report.chrome=b.version();
  const sizes=[[1440,900,false],[390,844,true],[320,640,true,true],[360,800,true,true],[430,932,true,true],[768,1024,true,true],[901,700,false,true],[1024,768,false,true]];
  await Promise.all(sizes.map(s=>session(b,...s)));
 }catch(err){report.issues.push(['runner',cleanError(err)])}
 finally{if(b)await b.close();}
 report.passed=report.issues.length===0;
 fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n',{mode:0o600});
 console.log(JSON.stringify({chrome:report.chrome,summary:report.runs.map(r=>[r.viewport[0],r.states.length,r.aborted?.step]),issues:report.issues}));
 if(!report.passed)process.exitCode=1;
})();

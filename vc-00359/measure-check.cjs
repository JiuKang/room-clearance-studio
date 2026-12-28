'use strict';
// 在目录中运行 node measure-check.cjs。加 --json 取得坐标、预期、实测与误差。
const strict = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const M = require('./measure.js');
const G = require('./geometry.js');
const base = require('./inputs/plans.json');
const sample = id => structuredClone(base.plans.find(p => p.id === id));
const hash = name => createHash('sha256').update(readFileSync(join(__dirname, name))).digest('hex');
const EPS = 1e-6, seed = 3592026;
const result = {
  unit: 'cm', tolerance: EPS, seed,
  sha256: Object.fromEntries(['measure.js', 'geometry.js', 'inputs/plans.json'].map(f => [f, hash(f)])),
  distances: [], lists: [], arbitraryAngles: [], imports: [], failures: []
};
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const vec = (x, y) => ({ x, y });
const near = (a, b) => Number.isFinite(a) && Math.abs(a - b) <= EPS;
const rect = (id, x, y, w, d, angle = 0) => ({ id, name: id, x, y, w, d, angle });
const room = (...items) => ({ width: 540, height: 300, columns: [], items });
const exportText = (plan, analysis = {}) => JSON.stringify({ unit: 'cm', plan, analysis }, null, 2);
const errors = result.failures;

function measure(label, plan, id, target, expected, a, b) {
  const measured = M.between(plan, id, target);
  const ok = measured && measured.id === target && near(measured.distance, expected)
    && near(dist(measured.a, measured.b), expected)
    && (!a || dist(a, measured.a) <= EPS) && (!b || dist(b, measured.b) <= EPS);
  if (!ok) errors.push(label);
  result.distances.push({
    label, input: plan, id, target, expected: { distance: expected, a, b }, measured,
    error: measured ? Math.abs(measured.distance - expected) : null, ok: !!ok
  });
}
function knownCases() {
  const p = sample('rotate');
  measure('客厅两柜', p, 'A', 'B', 140, vec(270, 60), vec(270, 200));
  measure('反向量取', p, 'B', 'A', 140, vec(270, 200), vec(270, 60));
  measure('贴墙中点', p, 'A', 'top', 0, vec(270, 0), vec(270, 0));
  measure('至左侧边线', p, 'A', 'left', 210, vec(210, 30), vec(0, 30));
  measure('至右侧边线', p, 'A', 'right', 210, vec(330, 30), vec(540, 30));
  measure('至下边线', p, 'A', 'bottom', 240, vec(270, 60), vec(270, 300));
  measure('到承重柱的面间距', p, 'A', 'P', 139, vec(210, 17), vec(71, 17));
  Object.assign(p.items[0], { angle: 90, y: 60 });
  measure('90° 旋转后', p, 'A', 'B', 80, vec(270, 120), vec(270, 200));
  measure('餐厅柱角到桌角', sample('turn'), 'P', 'A', Math.hypot(57, 78), vec(245, 154), vec(302, 232));
  const door = sample('door');
  Object.assign(door.items[0], { x: 80, y: 150 });
  measure('穿过门洞的室内边线', door, 'A', 'left', 20, vec(20, 150), vec(0, 150));
  const a = rect('A', 120, 100, 100, 40);
  measure('平行边部分重叠', room(a, rect('B', 160, 190, 80, 20)), 'A', 'B', 60, vec(145, 120), vec(145, 180));
  measure('恰好贴角', room(a, rect('B', 200, 150, 60, 60)), 'A', 'B', 0, vec(170, 120), vec(170, 120));
  measure('预览交叉', room(a, rect('B', 120, 100, 20, 120)), 'A', 'B', 0);
  measure('预览包含', room(a, rect('B', 120, 100, 20, 20)), 'A', 'B', 0);
  const t = 31 * Math.PI / 180, nx = -Math.sin(t), ny = Math.cos(t);
  measure('任意角度平行投影中点', room(
    rect('A', 220, 95, 100, 40, 31), rect('B', 220 + 80 * nx, 95 + 80 * ny, 60, 20, 211)
  ), 'A', 'B', 50, vec(220 + 20 * nx, 95 + 20 * ny), vec(220 + 70 * nx, 95 + 70 * ny));
  const tilted = rect('A', 200, 150, 120, 60, 45);
  measure('斜柜到边线', room(tilted), 'A', 'top', 150 - 90 / Math.SQRT2,
    vec(200 - 30 / Math.SQRT2, 150 - 90 / Math.SQRT2), vec(200 - 30 / Math.SQRT2, 0));
  for (const plan of base.plans) {
    const before = JSON.stringify(plan);
    for (const from of [...plan.items, ...plan.columns]) {
      const rows = M.list(plan, from.id);
      const expected = [...plan.items, ...plan.columns].map(r => r.id).filter(id => id !== from.id)
        .concat('top', 'right', 'bottom', 'left');
      const ok = rows.length === expected.length && expected.every(id => rows.some(r => r.id === id))
        && rows.every((r, i) => r.name && (!i || rows[i - 1].distance <= r.distance));
      if (!ok) errors.push('排序或目标遗漏 ' + plan.id + ' ' + from.id);
      result.lists.push({ scene: plan.id, source: from.id, expected, rows, ok });
    }
    strict.equal(JSON.stringify(plan), before);
  }
  strict.equal(M.between(p, 'A', 'A'), null);
  strict.equal(M.between(p, 'A', 'Z'), null);
  strict.deepEqual(M.list(p, 'Z'), []);
}

// 独立对照：极坐标生成角点，在另一矩形的局部坐标中计算点到占地的距离。
// 两矩形中心分居左右，最大外接圆半径之和小于中心水平间隔，保证两者分离。
function randomCases() {
  let state = seed;
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const corners = r => [[1,1],[1,-1],[-1,1],[-1,-1]].map(([dx, dy]) => {
    const t = Math.atan2(dy * r.d, dx * r.w) + r.angle * Math.PI / 180;
    const radius = Math.hypot(r.w, r.d) / 2;
    return vec(r.x + radius * Math.cos(t), r.y + radius * Math.sin(t));
  });
  function local(p, r) {
    const t = r.angle * Math.PI / 180, x = p.x - r.x, y = p.y - r.y;
    return [Math.abs(x * Math.cos(t) + y * Math.sin(t)) - r.w / 2,
      Math.abs(y * Math.cos(t) - x * Math.sin(t)) - r.d / 2];
  }
  const gap = (p, r) => Math.hypot(...local(p, r).map(v => Math.max(0, v)));
  const onEdge = (p, r) => near(Math.max(...local(p, r)), 0);
  for (let i = 0; i < 256; i++) {
    const make = (id, x) => rect(id, x + 60 * rand(), 92 + 116 * rand(),
      20 + 120 * rand(), 20 + 80 * rand(), rand() * 360);
    const a = make('A', 95), b = make('B', 385);
    const expected = Math.min(...corners(a).map(v => gap(v, b)), ...corners(b).map(v => gap(v, a)));
    const forward = M.between(room(a, b), 'A', 'B'), reverse = M.between(room(a, b), 'B', 'A');
    const ok = near(expected, forward.distance) && near(expected, reverse.distance) &&
      near(dist(forward.a, forward.b), expected) && onEdge(forward.a, a) && onEdge(forward.b, b) &&
      dist(forward.a, reverse.b) < EPS && dist(forward.b, reverse.a) < EPS;
    if (!ok) errors.push('斜向对照 ' + (i + 1));
    result.arbitraryAngles.push({ a, b, expected, forward, reverse, error: Math.abs(forward.distance - expected), ok });
  }
}

function importCases() {
  const snapshot = JSON.stringify(base);
  function accept(label, p, text = exportText(p)) {
    const out = M.parse(text, base.plans);
    const ok = JSON.stringify(out) === JSON.stringify(p) && !Object.hasOwn(out, 'analysis');
    result.imports.push({ label, expected: '接收并还原', received: out, ok });
    if (!ok) errors.push(label);
    // 修改导入结果不能改变内置原图。
    out.doors.entry.y++;
    out.columns[0].x++;
    if (out.items.length) out.items[0].x++;
    strict.equal(JSON.stringify(base), snapshot);
  }
  for (const p of base.plans) accept('原图 ' + p.id, p);
  const edited = sample('rotate');
  edited.threshold = 60;
  edited.items = [{ id: 'A', name: '小桌', w: 20, d: 20, angle: 345, style: 'table', x: 80.25, y: 110.5 },
    { id: 'Z', name: '矮柜', w: 95.5, d: 45, angle: 15, style: 'oak', x: 234, y: 165 }];
  accept('删除后再用编号与新增 Z', edited);
  edited.items = [];
  edited.threshold = 150;
  accept('清空家具、阈值上限和 UTF-8 BOM', edited, '\uFEFF' + exportText(edited));
  const blocked = sample('door');
  Object.assign(blocked.items[0], { x: 60, y: 150 });
  const forged = exportText(blocked, { clearance: 999, pass: true, path: [{ x: 0, y: 0 }] });
  accept('保留合法挡门摆法，舍弃错误分析', blocked, forged);
  const real = G.analyze(M.parse(forged, base));
  strict.ok(!real.pass && real.blocked.includes('entry') && near(real.width, 60));

  function reject(label, source) {
    const data = { unit: 'cm', plan: sample('rotate') };
    if (typeof source === 'function') source(data.plan, data.plan.items[0], data);
    const text = typeof source === 'function' ? JSON.stringify(data) : source;
    let message = '';
    try { M.parse(text, base); }
    catch (e) { message = e.message; }
    const ok = /[\u4e00-\u9fff]/.test(message) && !message.includes('<b>');
    if (!ok) errors.push('预期拒绝 ' + label);
    result.imports.push({ label, expected: '拒绝', received: message || '接收', ok });
    strict.equal(JSON.stringify(base), snapshot);
  }
  reject('空白文件', ' ');
  reject('格式错误', '{');
  reject('非对象', '[]');
  reject('超过字节上限', '中'.repeat(22000));
  reject('长度单位变化', (p, a, row) => row.unit = 'mm');
  reject('额外顶层字段', (p, a, row) => row.other = 1);
  reject('陌生户型', p => p.id = 'x');
  reject('房间被改宽', p => p.width++);
  reject('户型名称被修改', p => p.name = '<b>示例</b>');
  reject('提示被修改', p => p.hint = '<b>示例</b>');
  reject('入户门移动', p => p.doors.entry.y++);
  reject('阳台门改宽', p => p.doors.exit.width--);
  reject('门洞缺失', p => delete p.doors.entry);
  reject('柱消失', p => p.columns = []);
  reject('柱体移位', p => p.columns[0].x++);
  reject('柱体更名', p => p.columns[0].name = '座椅');
  reject('家具数量超限', (p, a) => p.items = Array(26).fill(a));
  reject('编号重复', (p, a) => a.id = 'B');
  reject('占用固定柱编号', (p, a) => a.id = 'P');
  reject('编号字符非法', (p, a) => a.id = 'AA');
  reject('加入标签', (p, a) => a.name = '<b>示例</b>');
  reject('错误名称与外形组合', (p, a) => a.name = '小桌');
  reject('陌生类型', (p, a) => a.style = 'custom');
  reject('额外物件字段', (p, a) => a.label = '附带字段');
  reject('中心超出', (p, a) => a.x = -1);
  reject('中心为文本', (p, a) => a.y = '30');
  reject('尺寸过小', (p, a) => a.w = 19.99);
  reject('尺寸超限', (p, a) => a.d = 601);
  reject('非有限数值', exportText(sample('rotate')).replace('"w": 120,', '"w": 1e400,'));
  reject('角度与步进不符', (p, a) => a.angle = 17);
  reject('角度超限', (p, a) => a.angle = 360);
  reject('阈值过小', p => p.threshold = 59);
  reject('阈值超限', p => p.threshold = 151);
  reject('阈值含小数', p => p.threshold = 90.5);
  reject('旋转后越界', (p, a) => a.angle = 90);
  reject('占地重叠', (p, a) => a.y = 230);
  reject('撞柱', (p, a) => a.x = 80);
}

for (const suite of [knownCases, randomCases, importCases]) {
  try { suite(); } catch (error) { errors.push(suite.name + ' / ' + error.message); }
}
result.passed = !errors.length;
if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
else {
  for (const d of result.distances) console.log(d.ok ? '✓' : '×', d.label, '预期', d.expected.distance, '实测', d.measured?.distance, 'cm');
  console.log('目标列表', result.lists.length, '组，任意角度独立对照', result.arbitraryAngles.length,
    '组，最大误差', Math.max(...result.arbitraryAngles.map(v => v.error)), 'cm');
  console.log('导入', result.imports.length, '组，其中预期拒绝', result.imports.filter(r => r.expected === '拒绝').length, '组');
  if (errors.length) console.error(errors.join('\n'));
  console.log(result.passed ? '量尺与导入复核通过。' : '复核失败。');
}
if (!result.passed) process.exitCode = 1;

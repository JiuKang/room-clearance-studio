'use strict';

// 本脚本只读文件。node check.cjs 显示摘要，node check.cjs --json 输出全部数值记录。
// 既不使用画面像素来计算通行宽度，也不要求安装浏览器或额外的模块。
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { isDeepStrictEqual: same } = require('node:util');
const Geo = require('./geometry.js');
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
const sha = text => createHash('sha256').update(text).digest('hex');
const EPS = 1e-6; // cm
const SEED = 0x359cafe;
const count = { profiles: 0, passages: 0, pathEdges: 0, satPairs: 0, vertices: 0 };
const results = {
  schema: 1, unit: 'cm', absoluteTolerance: EPS, count,
  profiles: [], collisionTests: { seed: SEED, columns: ['a', 'b', 'expected', 'actual', 'reverse', 'maxCornerOrBoxErrorCm'], rect: ['x', 'y', 'w', 'd', 'angle'], rows: [] },
  failures: []
};
function verify(ok, msg) {
  if (!ok) throw new Error(msg);
}
function close(x, y) {
  return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= EPS;
}
function point(x, y) { return {x, y}; }
function rectangle(id, x, y, w, d, angle = 0) {
  return {id, name: id, x, y, w, d, angle};
}
function room(items = [], columns = [], threshold = 90) {
  return {
    width: 540, height: 300, threshold,
    doors: {entry: {y: 150, width: 180}, exit: {y: 150, width: 180}},
    items, columns
  };
}

// 独立复核。使用局部角点的极角、半径生成顶点，利用凸多边形裁剪求实际交面积。
function vertices(r) {
  const radius = Math.hypot(r.w, r.d) / 2;
  return [[-1,-1], [1,-1], [1,1], [-1,1]].map(([sx, sy]) => {
    const t = Math.atan2(sy * r.d, sx * r.w) + r.angle * Math.PI / 180;
    return point(r.x + radius * Math.cos(t), r.y + radius * Math.sin(t));
  });
}
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const side = (a, b, p) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const edges = poly => poly.map((v, i) => [v, poly[(i + 1) % poly.length]]);
function intersectionArea(a, b) {
  let poly = vertices(a);
  for (const [m, n] of edges(vertices(b))) {
    const out = [];
    for (const [u, v] of edges(poly)) {
      const du = side(m, n, u), dv = side(m, n, v);
      if (du >= 0) out.push(u);
      if ((du < 0) !== (dv < 0)) {
        const t = du / (du - dv);
        out.push(point(u.x + t * (v.x - u.x), u.y + t * (v.y - u.y)));
      }
    }
    poly = out;
  }
  if (poly.length < 3) return 0;
  return Math.abs(edges(poly).reduce((sum, [a, b]) => sum + side(poly[0], a, b), 0)) / 2;
}
function pointToEdge(p, a, b) {
  const x = b.x - a.x, y = b.y - a.y;
  if (x === 0 && y === 0) return distance(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x)*x + (p.y - a.y)*y) / (x*x + y*y)));
  return distance(p, point(a.x + t*x, a.y + t*y));
}
function edgeGap(a, b, c, d) {
  if (side(a,b,c) * side(a,b,d) < 0 && side(c,d,a) * side(c,d,b) < 0) return 0;
  return Math.min(pointToEdge(a,c,d), pointToEdge(b,c,d), pointToEdge(c,a,b), pointToEdge(d,a,b));
}

// 沿每一整段求最短距离，含两侧门垛、墙面、柱体和所有家具。只检查折点会漏掉穿越。
function auditPath(p, line) {
  verify(Array.isArray(line) && line.length >= 2, '缺少连通折线');
  const {width: W, height: H, doors, threshold} = p;
  const walls = [[point(0,0), point(W,0)], [point(0,H), point(W,H)]];
  for (const [x, door, end] of [[0, doors.entry, line[0]], [W, doors.exit, line.at(-1)]]) {
    verify(close(end.x, x) && 2*Math.abs(end.y - door.y) + threshold <= door.width + EPS, '端点未落在可用门洞');
    walls.push([point(x,0), point(x,door.y - door.width/2)], [point(x,door.y + door.width/2), point(x,H)]);
  }
  const obstacles = [...p.columns, ...p.items].map(r => edges(vertices(r)));
  for (const v of line) {
    verify(Number.isFinite(v.x) && Number.isFinite(v.y) && v.x >= -EPS && v.y >= -EPS && v.x <= W + EPS && v.y <= H + EPS, '路径中心越界');
    for (const poly of obstacles) verify(!poly.every(([a,b]) => side(a,b,v) >= 0), '路径中心进入障碍内');
  }
  let gap = Infinity;
  const all = walls.concat(...obstacles);
  for (let i = 1; i < line.length; ++i) {
    for (const [a,b] of all) gap = Math.min(gap, edgeGap(line[i-1], line[i], a, b));
    ++count.pathEdges;
  }
  return 2*gap;
}

function testPlan(name, p, width, blocked = [], conflicts = []) {
  const pass = !conflicts.length && width + EPS >= p.threshold;
  const record = {
    name, input: structuredClone(p),
    expected: {width, pass, blocked, conflicts}, toleranceCm: EPS
  };
  results.profiles.push(record);
  ++count.profiles;
  try {
    const actual = Geo.analyze(p);
    record.actual = actual;
    verify(same(record.input, p), '输入被改写');
    record.widthErrorCm = Math.abs(actual.width - width);
    verify(close(actual.width, width), '通道净宽不符');
    verify(actual.pass === pass, '通行结论不符');
    verify(same([...actual.blocked].sort(), [...blocked].sort()), '受阻位置不符');
    const pairs = x => x.map(pair => [...pair].sort().join('/')).sort();
    const found = actual.conflicts.map(c => [c.a, c.b]);
    verify(same(pairs(found), pairs(conflicts)), '碰撞对象不符');
    verify(same(pairs(Geo.conflicts(p).map(c => [c.a, c.b])), pairs(conflicts)), '碰撞检查与分析不一致');
    if (actual.pinch) {
      verify(actual.pinch.length === 2 && close(distance(...actual.pinch), width), '瓶颈标尺长度不符');
    }
    if (pass) {
      ++count.passages;
      record.pathWidthCm = auditPath(p, actual.path);
      verify(record.pathWidthCm + EPS >= p.threshold, '实际路径距障碍或墙面过近');
      verify(record.pathWidthCm <= width + EPS, '路径宽度超出理论上限');
    } else if (conflicts.length) {
      verify(actual.path.length === 0, '非法布局仍提供路径');
    }
    record.ok = true;
  } catch (error) {
    record.ok = false;
    results.failures.push(name + ' / ' + error.message);
  }
}

function checkDesign() {
  const brief = read('brief.md').replaceAll('\r\n','\n');
  const block = brief.match(/\x60{3}text\n([^\x60]+?)\n\x60{3}/);
  verify(block && block[1].split('\n').length === 6, '六行设计原文缺失或格式变化');
  results.designKey = sha(block[1]).slice(0, 14);
  verify(results.designKey === '96bbc645bd1c6b', '六行设计原文摘要不匹配');
}
function checkEmbedding() {
  const source = read('inputs/plans.json');
  const data = JSON.parse(source);
  const html = read('index.html');
  const embedded = html.match(/<script\b[^>]*\bid=["']plans-data["'][^>]*>([\s\S]*?)<\/script>/i);
  verify(embedded && same(data, JSON.parse(embedded[1])), '内嵌样例与 inputs/plans.json 不一致');
  results.embeddedInputMatches = true;
}
function sampleCases() {
  const source = read('inputs/plans.json');
  const data = JSON.parse(source);
  results.inputSha256 = sha(source);
  results.geometrySha256 = sha(read('geometry.js'));
  const find = id => {
    const p = data.plans.find(q => q.id === id);
    verify(p && p.width === 540 && p.height === 300 && p.threshold === 90, id + ' 基准尺寸有误');
    return structuredClone(p);
  };
  const cabinet = (p, x, y, w, d) => {
    const r = p.items.find(r => r.x === x && r.y === y && r.w === w && r.d === d && r.angle === 0);
    verify(r, p.id + ' 缺少基准柜体');
    return r;
  };
  const rotate = find('rotate');
  const a = cabinet(rotate, 270, 30, 120, 60);
  cabinet(rotate, 270, 250, 180, 100);
  testPlan('R1 靠墙原位', rotate, 140);
  Object.assign(a, {angle: 90, y: 60});
  testPlan('R2 转 90° 再贴墙', rotate, 80, ['route']);
  testPlan('R3 旋转后要求 80', {...rotate, threshold: 80}, 80);
  testPlan('R4 旋转后要求 81', {...rotate, threshold: 81}, 80, ['route']);
  const depth = find('depth');
  const c = cabinet(depth, 270, 55, 120, 110);
  cabinet(depth, 270, 245, 180, 110);
  testPlan('D1 两侧各深 110', depth, 80, ['route']);
  Object.assign(c, {d: 90, y: 45});
  testPlan('D2 一侧改深 90', depth, 100);
  const door = find('door');
  const e = cabinet(door, 120, 30, 120, 60);
  // 贴墙的鞋柜右下角与坐榻柜左上角处于同一竖线，纵差 140。
  testPlan('E1 墙面接触', door, 140);
  Object.assign(e, {x: 60, y: 150});
  testPlan('E2 柜体挡入口', door, 60, ['entry']);
  e.x = 480;
  testPlan('E3 柜体挡阳台', door, 60, ['exit']);
  const turn = structuredClone(data.plans.find(q => q.id === 'turn'));
  verify(turn && turn.width === 600 && turn.height === 360 && turn.threshold === 90, '绕柱样例尺寸发生变化');
  // 结构柱右下角 (245,154) 与餐桌左上角 (302,232) 形成斜向瓶颈。
  testPlan('T1 绕柱到阳台', turn, Math.hypot(302 - 245, 232 - 154));
}

function routeCases() {
  const r = rectangle;
  const fixture = room([r('A',270,50,120,100), r('B',270,245,120,110)]);
  for (const threshold of [89.99, 90, 90.01]) {
    testPlan('阈值 ' + threshold, {...fixture, threshold}, 90, threshold > 90 ? ['route'] : []);
  }
  testPlan('两端同时受阻', room([r('A',60,150,120,60),r('B',480,150,120,60)]), 60, ['entry','exit']);
  const narrow = room();
  narrow.doors.entry = {y:120, width:80};
  testPlan('入口自身过窄', narrow, 80, ['entry']);
  narrow.doors.entry = {y:75, width:100};
  narrow.doors.exit = {y:225, width:110};
  testPlan('门洞错位', narrow, 100);
  testPlan('绕固定柱', room([], [r('C',270,180,60,80)]), 140);
  testPlan('柱两侧均过窄', room([], [r('C',270,150,60,140)]), 80, ['route']);
  // 两个贴墙矩形错开，最近的对角顶点横差 60、纵差 80，瓶颈为斜线 100。
  const diagonal = room([r('A',195,55,90,110), r('B',345,245,90,110)]);
  testPlan('对角瓶颈', diagonal, Math.hypot(60,80));
  testPlan('对角瓶颈超宽', {...diagonal, threshold:101}, 100, ['route']);
  testPlan('反向折行', room([r('A',150,90,60,180),r('B',390,210,60,180)]), 120);
  testPlan('落地隔断', room([r('A',270,150,40,300)]), 0, ['route']);
  testPlan('家具贴边', room([r('A',220,25,100,50),r('B',320,25,100,50)]), 180);
  testPlan('家具重叠 1 cm', room([r('A',220,25,100,50),r('B',319,25,100,50)]), 0, [], [['A','B']]);
  testPlan('旋转后越界', room([r('A',270,30,120,60,90)]), 0, [], [['A','wall']]);
  testPlan('柜体撞柱', room([r('A',220,150,120,60,30)], [r('C',270,150,50,50)]), 0, [], [['A','C']]);
  // 中心矩形上下两条路等宽，最大直径由矩形的竖直投影决定。
  for (const angle of [0, 15, 30, 45, 60, 75, 90, 120, 135, 180, 270, 345]) {
    const t = angle * Math.PI / 180;
    const width = (300 - 120*Math.abs(Math.sin(t)) - 60*Math.abs(Math.cos(t))) / 2;
    testPlan('中心旋转 ' + angle + '°', room([r('A',270,150,120,60,angle)]), width, width < 90 - EPS ? ['route'] : []);
  }
}
function collisionCases() {
  let seed = SEED;
  const random = n => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) % n;
  const row = r => [r.x,r.y,r.w,r.d,r.angle];
  const r = rectangle;
  function pair(a,b) {
    ++count.satPairs;
    const expected = intersectionArea(a,b) > 1e-7;
    const actual = Geo.overlaps(a,b);
    const reverse = Geo.overlaps(b,a);
    const corners = Geo.corners(a), poly = vertices(a), box = Geo.bounds(a);
    const x = poly.map(v => v.x), y = poly.map(v => v.y);
    const err = Math.max(
      ...poly.map(v => Math.min(...corners.map(u => distance(u,v)))),
      Math.abs(box.left - Math.min(...x)), Math.abs(box.right - Math.max(...x)),
      Math.abs(box.top - Math.min(...y)), Math.abs(box.bottom - Math.max(...y))
    );
    count.vertices += corners.length;
    results.collisionTests.rows.push([row(a),row(b),expected,actual,reverse,err]);
    if (corners.length !== 4 || actual !== expected || reverse !== expected || !(err <= EPS)) {
      results.failures.push('碰撞或顶点 / 第 ' + count.satPairs + ' 组');
    }
  }
  // 两个斜向平行薄柜的外接框相交，实际占地分离。再检查贴面、贴角和 0.01 cm 穿入。
  pair(r('A',150,100,120,16,45), r('B',150,130,120,16,45));
  pair(r('A',150,100,120,16,45), r('B',150,100,120,16,135));
  for (const delta of [-0.01,0,0.01]) {
    pair(r('A',100,100,100,100),r('B',200+delta,100,100,100));
    pair(r('A',100,100,100,100),r('B',200+delta,200+delta,100,100));
  }
  for (let i=0; i<512; ++i) {
    const make = id => r(id, 170+random(201), 75+random(151), 20+random(151), 10+random(111), random(360));
    pair(make('A'), make('B'));
  }
}

for (const suite of [sampleCases, routeCases, collisionCases, checkDesign, checkEmbedding]) {
  try { suite(); } catch (err) { results.failures.push(suite.name + ' / ' + err.message); }
}
results.passed = !results.failures.length;
if (process.argv.includes('--json')) {
  console.log(JSON.stringify(results, null, 2));
} else {
  console.log('单位 cm  ·  尺寸绝对误差 ≤ ' + EPS + '  ·  布尔值和计数精确匹配');
  console.log('输入 SHA-256  ' + results.inputSha256);
  console.log('算法 SHA-256  ' + results.geometrySha256);
  console.log('六行设计摘要  ' + results.designKey);
  console.log('网页内嵌样例与输入文件', results.embeddedInputMatches ? '一致' : '核对失败');
  for (const p of results.profiles) {
    const state = r => r?.pass ? '通行' : r?.conflicts?.length ? '冲突' : r?.blocked?.join('+');
    const display = r => Number.isFinite(r?.width) ? +r.width.toFixed(8) + ' ' + state(r) : '无结果';
    console.log(p.ok ? '✓' : '✗', p.name, '| 预期', display(p.expected), '| 实测', display(p.actual), '| 误差', p.widthErrorCm ?? '—');
  }
  console.log('布局', count.profiles, '· 通行路径', count.passages, '· 逐段复核', count.pathEdges, '· 碰撞对照', count.satPairs, '· 顶点', count.vertices);
  for (const error of results.failures) console.error('✗', error);
  console.log(results.passed ? '数值复核通过。视觉与交互需另按 rubric.md 核对。' : '复核失败。');
}
if (!results.passed) process.exitCode = 1;

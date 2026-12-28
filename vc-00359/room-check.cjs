'use strict';
// 本地运行 node room-check.cjs。--json 输出输入、预期结果和实测值，脚本只读。
const { isDeepStrictEqual: same } = require('node:util');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const Room = require('./room.js'), Measure = require('./measure.js'), Geo = require('./geometry.js');
const source = require('./inputs/plans.json');
const base = source.plans[0];
const schema = 'qichi.room/1';
const eps = 1e-6;
const files = ['room.js', 'measure.js', 'geometry.js', 'inputs/plans.json'];
const sha = file => createHash('sha256').update(readFileSync(join(__dirname, file))).digest('hex');
const result = {
  unit: 'cm', tolerance: eps, sha256: Object.fromEntries(files.map(f => [f, sha(f)])),
  cases: [], failures: []
};
const initial = JSON.stringify(source);

function run(group, label, input, expected, action, judge = same) {
  let actual;
  try { actual = action(); }
  catch (error) { actual = { error: error.message }; }
  const ok = judge(actual, expected) && JSON.stringify(source) === initial;
  result.cases.push({ group, label, input: structuredClone(input), expected, actual, ok });
  if (!ok) result.failures.push(label);
}

function reject(group, label, input, action, pattern) {
  run(group, label, input, { reject: true, reasonMatches: pattern.source }, action,
    actual => typeof actual?.error === 'string' && pattern.test(actual.error));
}

function fields(plan) {
  const c = plan.columns[0];
  return {
    width: plan.width, height: plan.height,
    entryY: plan.doors.entry.y, entryWidth: plan.doors.entry.width,
    exitY: plan.doors.exit.y, exitWidth: plan.doors.exit.width,
    hasColumn: !!c, empty: false,
    ...(c ? { cx: c.x, cy: c.y, cw: c.w, cd: c.d } : {})
  };
}
const packet = (plan, custom = true) => ({
  ...(custom ? { schema } : {}), unit: 'cm', plan, analysis: { pass: true, clearance: 9999 }
});
const decode = raw => Measure.parse(JSON.stringify(raw), source);
const profile = p => [p.width, p.height, p.doors.entry.y, p.doors.entry.width, p.doors.exit.y, p.doors.exit.width];
const analyze = plan => {
  const { width, pass, blocked } = Geo.analyze(plan);
  return { width, pass, blocked };
};

function originals() {
  for (const plan of source.plans) {
    run('原图', plan.id + ' 原值重建与新旧回读', fields(plan),
      { unchanged: true, independent: true, custom: false, legacy: true, versioned: true }, () => {
        const q = Room.change(plan, fields(plan));
        return {
          unchanged: JSON.stringify(q) === JSON.stringify(plan),
          independent: q !== plan && q.items[0] !== plan.items[0] && q.columns[0] !== plan.columns[0]
            && q.doors.entry !== plan.doors.entry && q.doors.exit !== plan.doors.exit,
          custom: Room.isCustom(q, plan), legacy: same(decode(packet(q, false)), plan),
          versioned: same(decode(packet(q)), plan)
        };
      });
  }
  for (const [key, edit, expected] of [
    ['调整家具', p => p.items[0].x++, false],
    ['清空家具', p => p.items = [], false],
    ['通道要求', p => p.threshold++, false],
    ['房间宽度', p => p.width++, true],
    ['房间进深', p => p.height++, true],
    ['入户门位置', p => p.doors.entry.y++, true],
    ['阳台门宽度', p => p.doors.exit.width++, true],
    ['柱体移动', p => p.columns[0].x++, true],
    ['柱宽变化', p => p.columns[0].w++, true],
    ['移除固定柱', p => p.columns = [], true]
  ]) {
    const q = structuredClone(base);
    edit(q);
    run('变更识别', key, q, expected, () => Room.isCustom(q, base));
  }
}

function rooms() {
  const empty = { hasColumn: false, empty: true };
  // 空房沿左右方向贯通。横向净尺寸至少 240 厘米，大于或等于门宽，最窄处由较小的门洞决定。
  for (const [label, width, height, entryY, entryWidth, exitY, exitWidth] of [
    ['最小正方形、两门与墙同高', 240, 240, 120, 240, 120, 240],
    ['最大正方形、错位门洞', 960, 960, 310, 170, 760, 120],
    ['正方形居中门洞', 420, 420, 210, 120, 210, 180],
    ['纵向房间、左右门错开', 360, 600, 85, 130, 510, 160],
    ['宽深比 0.5、错位等宽门洞', 240, 480, 45, 90, 435, 90],
    ['宽深比 0.5、最大进深', 480, 960, 120, 240, 840, 240],
    ['宽深比 3、最小进深', 720, 240, 60, 120, 180, 120],
    ['宽深比 3、最大宽度', 960, 320, 120, 240, 200, 240],
    ['横向房间、门与墙同高', 320, 240, 120, 240, 120, 240],
    ['横向房间、两端最窄门', 960, 660, 30, 60, 630, 60],
    ['宽深比 1.1', 726, 660, 120, 240, 540, 240],
    ['宽深比 2.6', 624, 240, 120, 240, 120, 240],
    ['奇数门宽，端部半厘米', 625, 241, 31, 61, 210, 61],
    ['两端正好允许通过且门位错开', 320, 240, 45, 90, 195, 90],
    ['仅入户门过窄', 510, 350, 150, 88, 160, 110],
    ['仅阳台门过窄', 510, 350, 150, 100, 160, 87]
  ]) {
    const cfg = { width, height, entryY, entryWidth, exitY, exitWidth, ...empty };
    const gap = Math.min(entryWidth, exitWidth);
    const blocked = [...(entryWidth < 90 ? ['entry'] : []), ...(exitWidth < 90 ? ['exit'] : [])];
    run('空房', label, cfg, {
      dimensions: [width, height, entryY, entryWidth, exitY, exitWidth],
      entities: 0, custom: true, roundTrip: true, width: gap, pass: gap >= 90, blocked
    }, () => {
      const q = Room.change(base, cfg), saved = decode(packet(q));
      return {
        dimensions: profile(q), entities: q.items.length + q.columns.length,
        custom: Room.isCustom(q, base), roundTrip: same(saved, q), ...analyze(saved)
      };
    }, (actual, expected) => Math.abs(actual.width - gap) <= eps && same({ ...actual, width: gap }, expected));
  }
  const original = fields(base);
  const expanded = { ...original, width: 660, height: 360 };
  run('保留家具', '上墙、下墙与独立摆件', expanded,
    [[270, 30], [270, 310], [459, 243], [82, 248]],
    () => Room.change(base, expanded).items.map(r => [r.x, r.y]));
  const angled = structuredClone(base);
  const phi = Math.PI / 6, dx = 60 * Math.cos(phi) + 30 * Math.sin(phi);
  const dy = 60 * Math.sin(phi) + 30 * Math.cos(phi);
  angled.items = [{ ...base.items[0], angle: 30, x: 540 - dx, y: 300 - dy }];
  run('保留家具', '旋转件贴右墙与下墙，扩大后精确回读', { item: angled.items[0], ...expanded },
    { centerX: 660 - dx, centerY: 360 - dy, w: 120, d: 60, angle: 30, roundTrip: true }, () => {
      const q = Room.change(angled, expanded), r = q.items[0];
      return { centerX: r.x, centerY: r.y, w: r.w, d: r.d, angle: r.angle, roundTrip: same(decode(packet(q)), q) };
    }, (a, b) => Math.abs(a.centerX - b.centerX) <= eps && Math.abs(a.centerY - b.centerY) <= eps &&
      same({ ...a, centerX: b.centerX, centerY: b.centerY }, b));
  for (const [width, height] of [[420, 420], [300, 600]]) {
    const cfg = { ...original, width, height, hasColumn: false };
    run('保留家具', '旋转贴墙件随边线移入 ' + width + ' × ' + height, { item: angled.items[0], ...cfg },
      { right: width, bottom: height, roundTrip: true }, () => {
        const q = Room.change(angled, cfg), r = q.items[0];
        return { right: r.x + dx, bottom: r.y + dy, roundTrip: same(decode(packet(q)), q) };
      }, (a, b) => Math.abs(a.right - b.right) <= eps && Math.abs(a.bottom - b.bottom) <= eps && a.roundTrip);
  }
  const shrink = { ...original, width: 380, height: 260, empty: true };
  run('清空家具', '缩小房间仍保留固定柱', shrink,
    { items: [], columns: base.columns, threshold: 90 }, () => {
      const { items, columns, threshold } = Room.change(base, shrink);
      return { items, columns, threshold };
    });
  const omit = { ...original, hasColumn: false };
  run('柱体', '取消后恢复默认柱名及编号', omit,
    { id: 'P', name: '结构柱', x: 54, y: 17, w: 34, d: 34, angle: 0, style: 'column' },
    () => decode(packet(Room.change(Room.change(base, omit), original))).columns[0]);
  for (const [cx, cy, cw, cd] of [[8, 8, 15, 15], [465, 225, 150, 150], [270, 149, 40, 70]]) {
    const cfg = { ...original, empty: true, cx, cy, cw, cd };
    run('柱体', '修改固定柱 ' + cw + ' × ' + cd, cfg,
      { id: 'P', name: '承重柱', x: cx, y: cy, w: cw, d: cd, angle: 0, style: 'column' },
      () => decode(packet(Room.change(base, cfg))).columns[0]);
  }
  for (const [name, style] of [['单人椅', 'seat'], ['换鞋凳', 'bench']]) {
    for (const custom of [false, true]) {
      const cfg = { ...expanded, hasColumn: false, empty: true };
      const p = custom ? Room.change(base, cfg) : structuredClone(base);
      const item = { id: 'Z', name, w: 50, d: 42, angle: 15, style, x: custom ? 605 : 180, y: 150 };
      p.items = [item];
      run('家具导入', (custom ? '自定义' : '原图') + name, packet(p, custom), item,
        () => decode(packet(p, custom)).items[0]);
    }
  }
}

function invalidEdits() {
  const original = fields(base);
  for (const [label, edits, reason] of [
    ['宽度下限', { width: 239 }, /宽度/], ['宽度上限', { width: 961 }, /宽度/],
    ['进深下限', { height: 239 }, /进深/], ['进深上限', { height: 961 }, /进深/],
    ['纵向进深超出 1 厘米', { width: 240, height: 481 }, /比/],
    ['横向宽度超出 1 厘米', { width: 721, height: 240 }, /比/],
    ['最大进深时宽度少 1 厘米', { width: 479, height: 960 }, /比/],
    ['最大宽度时进深少 1 厘米', { width: 960, height: 319 }, /比/],
    ['尺寸含小数', { height: 300.1 }, /整数/], ['字符串尺寸', { width: '540' }, /整数/],
    ['宽度空值', { width: null }, /整数/], ['开关非布尔', { empty: 1 }, /清空/],
    ['柱体开关非布尔', { hasColumn: 'false' }, /柱体/], ['多余字段', { depth: 300 }, /字段/],
    ['门宽下限', { entryWidth: 59 }, /入户门/], ['门宽上限', { exitWidth: 241 }, /阳台门/],
    ['门宽小数', { entryWidth: 90.5 }, /整数/], ['门中心小数', { exitY: 149.5 }, /整数/],
    ['入户端越界半厘米', { entryWidth: 121, entryY: 60 }, /入户门/],
    ['阳台端越界半厘米', { exitWidth: 121, exitY: 240 }, /阳台门/],
    ['柱宽下限', { cw: 14 }, /柱宽/], ['柱深上限', { cd: 151 }, /柱深/],
    ['柱中心坐标小数', { cx: 65.1 }, /整数/], ['柱左越界', { cx: 16 }, /柱中心/],
    ['柱右越界', { cx: 524 }, /柱中心/], ['柱下越界', { cy: 284 }, /柱中心/],
    ['柱与家具重叠', { cx: 270, cy: 30 }, /重叠/],
    ['缩小后原家具越界', { width: 380 }, /越出/],
    ['未启用柱体仍有非数值字段', { hasColumn: false, cx: '10' }, /整数/]
  ]) {
    const spec = { ...original, ...edits };
    reject('非法编辑', label, spec, () => Room.change(base, spec), reason);
  }
  for (const key of ['width', 'entryY', 'exitWidth', 'hasColumn', 'empty', 'cd']) {
    const spec = { ...original };
    delete spec[key];
    reject('非法编辑', '缺少 ' + key, spec, () => Room.change(base, spec), /填写/);
  }
  const crowded = structuredClone(base);
  crowded.items = [
    { ...base.items[0], x: 280, y: 100 },
    { ...base.items[0], id: 'B', x: 480, y: 100 }
  ];
  const shrink = { ...original, width: 440 };
  reject('非法编辑', '右墙内移导致两件重叠', { before: crowded.items, shrink },
    () => Room.change(crowded, shrink), /重叠/);
}

function invalidImports() {
  const q = Room.change(base, { ...fields(base), width: 640, height: 380 });
  for (const [label, mutate, reason] of [
    ['缺少新格式标记', (p, f) => delete f.schema, /尺寸/],
    ['标记错误', (p, f) => f.schema = 'qichi.room/2', /版本/],
    ['标记为空', (p, f) => f.schema = null, /版本/],
    ['多出说明字段', (p, f) => f.note = '示例', /JSON/],
    ['图纸名被改变', p => p.name = '另一套', /名称/],
    ['入户门字段缺失', p => delete p.doors.entry.y, /参数/],
    ['门洞多出字段', p => p.doors.exit.name = '侧门', /参数/],
    ['门端越界', p => p.doors.exit.y = 10, /阳台门/],
    ['房间宽度小数', p => p.width = 540.25, /整数/],
    ['导入过窄纵向房间', p => Object.assign(p, { width: 240, height: 481 }), /比/],
    ['导入过宽横向房间', p => Object.assign(p, { width: 721, height: 240 }), /比/],
    ['导入进深超限', p => p.height = 961, /进深/],
    ['导入宽度不足', p => p.width = 239, /宽度/],
    ['柱编号不合法', p => p.columns[0].id = 'Z', /固定柱/],
    ['柱类型改变', p => p.columns[0].style = 'seat', /固定柱/],
    ['柱名称改变', p => p.columns[0].name = '陌生名称', /固定柱/],
    ['旋转固定柱', p => p.columns[0].angle = 15, /固定柱/],
    ['多柱', p => p.columns.push(p.columns[0]), /一根/],
    ['柱坐标越界', p => p.columns[0].x = 0, /柱中心/],
    ['柱体额外字段', p => p.columns[0].foot = true, /固定柱/],
    ['占地越界', p => p.items[0].x = 10, /越出/],
    ['家具间重叠', p => p.items[0].y = p.items[1].y, /重叠/],
    ['导入时柱体碰撞', p => p.columns[0].x = 270, /重叠/],
    ['空房柱号被冒用', p => { p.columns = []; Object.assign(p.items[0], { id: 'P', name: '小桌', style: 'table' }); }, /编号/],
    ['家具类型错配', p => Object.assign(p.items[0], { name: '换鞋凳', style: 'seat' }), /目录/],
    ['虚构通行要求', p => p.threshold = 59, /通道宽度/]
  ]) {
    const raw = packet(structuredClone(q));
    mutate(raw.plan, raw);
    reject('非法导入', label, raw, () => decode(raw), reason);
  }
}

for (const suite of [originals, rooms, invalidEdits, invalidImports]) {
  try { suite(); } catch (e) { result.failures.push(suite.name + ' / ' + e.message); }
}
result.passed = result.failures.length === 0;
if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
else {
  for (const group of new Set(result.cases.map(t => t.group))) {
    const rows = result.cases.filter(t => t.group === group);
    console.log(group, rows.filter(t => t.ok).length + '/' + rows.length);
  }
  for (const t of result.cases.filter(t => !t.ok)) console.error(t.label, t.expected, t.actual);
  for (const err of result.failures) console.error(err);
  console.log(result.cases.length, '组，' + (result.passed ? '户型编辑与导入复核通过。' : '复核失败。'));
}
if (!result.passed) process.exitCode = 1;

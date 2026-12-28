/* 局部测距与离线方案导入。长度单位 cm，测距始终使用图纸坐标。 */
(function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const geo = node ? require('./geometry.js') : root.PlanGeo;
  const EPS = 1e-9;
  const diff = (p, q) => ({ x: p.x - q.x, y: p.y - q.y });
  const dot = (u, v) => u.x * v.x + u.y * v.y;
  const cross = (u, v) => u.x * v.y - u.y * v.x;
  const move = (p, v, t) => ({ x: p.x + v.x * t, y: p.y + v.y * t });
  const norm = v => Math.hypot(v.x, v.y);
  const clip = t => Math.max(0, Math.min(1, t));
  const project = (p, a, u) => move(a, u, clip(dot(diff(p, a), u) / dot(u, u)));
  const clean = n => Math.abs(n - Math.round(n)) < 1e-10 ? Math.round(n) : n;
  const point = p => ({ x: clean(p.x), y: clean(p.y) });
  const wallNames = { top: '上边线', right: '右边线', bottom: '下边线', left: '左边线' };

  // 四条边线覆盖整个房间边界，门洞也在量尺范围内。通行判断另由 PlanGeo 处理。
  function outline({ width, height }) {
    const a = { x: 0, y: 0 }, b = { x: width, y: 0 };
    const c = { x: width, y: height }, d = { x: 0, y: height };
    return { top: [a, b], right: [b, c], bottom: [c, d], left: [d, a] };
  }

  // 最近点出现在端点投影或交点上。平行面有多组等价解，取投影重合段的中点。
  function shortest(P, Q) {
    let best = Infinity, span = -1, a, b;
    function offer(start, end, shared = 0) {
      const gap = norm(diff(start, end));
      if (gap < best - EPS || (Math.abs(gap - best) <= EPS && shared > span)) {
        best = gap;
        span = shared;
        a = start;
        b = end;
      }
    }
    for (let i = 0; i < P.length; i++) {
      const p = P[i], next = P[(i + 1) % P.length], u = diff(next, p);
      for (let j = 0; j < (Q.length === 2 ? 1 : Q.length); j++) {
        const q = Q[j], end = Q[(j + 1) % Q.length], v = diff(end, q);
        const w = diff(q, p), det = cross(u, v);
        if (Math.abs(det) <= 1e-13 * norm(u) * norm(v)) {
          const t = dot(w, u) / dot(u, u), s = dot(diff(end, p), u) / dot(u, u);
          const lo = Math.max(0, Math.min(t, s)), hi = Math.min(1, Math.max(t, s));
          if (hi > lo) {
            const m = move(p, u, (lo + hi) / 2);
            offer(m, project(m, q, v), (hi - lo) * norm(u));
          }
        } else {
          const t = cross(w, v) / det, s = cross(w, u) / det;
          if (t >= 0 && t <= 1 && s >= 0 && s <= 1) {
            const hit = move(p, u, t);
            offer(hit, hit);
          }
        }
        offer(p, project(p, q, v));
        offer(project(q, p, u), q);
        if (Q.length === 2) offer(project(end, p, u), end);
      }
    }
    // 拖动预览可出现完全包含。此时两占地区域相交，局部间隙为零。
    const inside = (p, polygon) => polygon.every((v, i) =>
      cross(diff(polygon[(i + 1) % polygon.length], v), diff(p, v)) >= -EPS);
    if (best > EPS && Q.length === 4 && inside(P[0], Q)) offer(P[0], P[0]);
    if (best > EPS && inside(Q[0], P)) offer(Q[0], Q[0]);
    return { distance: clean(best), a: point(a), b: point(b) };
  }

  function between(plan, id, target) {
    if (id === target) return null;
    const all = [...plan.items, ...(plan.columns || [])];
    const from = all.find(r => r.id === id);
    if (!from) return null;
    const wall = Object.hasOwn(wallNames, target);
    const to = wall ? null : all.find(r => r.id === target);
    if (!wall && !to) return null;
    const q = wall ? outline(plan)[target] : geo.corners(to);
    return { ...shortest(geo.corners(from), q), name: wall ? wallNames[target] : to.name, id: target };
  }

  function list(plan, id) {
    const ids = [...plan.items, ...(plan.columns || [])].map(t => t.id);
    return ids.concat(Object.keys(wallNames)).map(to => between(plan, id, to))
      .filter(Boolean).sort((a, b) => a.distance - b.distance);
  }

  const catalog = [
    { name: '小桌', style: 'table' }, { name: '矮柜', style: 'oak' },
    { name: '单人椅', style: 'seat' }, { name: '换鞋凳', style: 'bench' }
  ];
  const isRecord = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const inRange = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi;
  function ensure(test, message) {
    if (!test) throw new Error(message);
  }
  const exactKeys = (v, keys) => isRecord(v) && Object.keys(v).length === keys.length &&
    keys.every(k => Object.hasOwn(v, k));
  const fixed = (v, ref) => exactKeys(v, Object.keys(ref)) &&
    Object.entries(ref).every(([k, value]) => v[k] === value);

  // 自定义图纸也须来自已知场景。先按编辑器的同一组限制构造空房，
  // 再还原导出时的绝对坐标，避免第二次移动已贴墙的家具。
  function customRoom(p, base) {
    const kit = node ? require('./room.js') : root.RoomKit;
    ensure(kit, '缺少户型编辑组件，请完整解压后重新打开。');
    ensure(exactKeys(p.doors, ['entry', 'exit']) &&
      ['entry', 'exit'].every(k => exactKeys(p.doors[k], ['y', 'width'])), '请检查入户门与阳台门的参数。');
    ensure(Array.isArray(p.columns) && p.columns.length <= 1, '自定义房间只支持一根固定柱。');
    const spec = {
      width: p.width, height: p.height, empty: true, hasColumn: p.columns.length === 1,
      entryY: p.doors.entry.y, entryWidth: p.doors.entry.width,
      exitY: p.doors.exit.y, exitWidth: p.doors.exit.width
    };
    let template = base;
    if (spec.hasColumn) {
      const c = p.columns[0];
      ensure(exactKeys(c, ['id', 'name', 'style', 'angle', 'x', 'y', 'w', 'd']) &&
        c.id === 'P' && c.style === 'column' && c.angle === 0 &&
        (c.name === base.columns[0]?.name || c.name === '结构柱'), '固定柱编号、名称、类型或角度无效。');
      // 删除原始柱再启用时，编辑器会采用默认名称。
      if (c.name === '结构柱') template = { ...base, columns: [] };
      Object.assign(spec, { cx: c.x, cy: c.y, cw: c.w, cd: c.d });
    }
    return kit.change(template, spec);
  }

  // 仅重建已知图纸与可编辑参数。导出文件的 analysis 是历史快照，导入后重新计算。
  function parse(text, basePlans) {
    const limit = 64 * 1024;
    ensure(typeof text === 'string' && text.length, '请选择包含方案的 JSON 文件。');
    ensure(text.length <= limit && new TextEncoder().encode(text).length <= limit,
      '方案文件超过 64 KiB，请选择由本工具导出的原文件。');
    let row;
    try { row = JSON.parse(text.replace(/^\uFEFF/, '')); }
    catch { throw new Error('JSON 格式有误，请检查文件是否完整。'); }
    ensure(isRecord(row) && isRecord(row.plan) && row.unit === 'cm' &&
      Object.keys(row).every(k => ['unit', 'plan', 'analysis', 'schema'].includes(k)),
      '请使用栖尺导出的厘米制 JSON 方案。');
    const p = row.plan, source = Array.isArray(basePlans) ? basePlans : basePlans?.plans;
    const base = Array.isArray(source) && source.find(v => v.id === p.id);
    ensure(base, '图纸编号与本页户型不匹配。');
    ensure(exactKeys(p, Object.keys(base)) && p.name === base.name && p.hint === base.hint,
      '户型名称、说明或图纸字段已改变。');
    let plan;
    if (Object.hasOwn(row, 'schema')) {
      ensure(row.schema === 'qichi.room/1', '方案版本不受支持，请使用本工具导出的 JSON 文件。');
      plan = customRoom(p, base);
    } else {
      // 旧版未标记自定义户型，房间、两道门和固定柱须逐项匹配原图。
      ensure(p.width === base.width && p.height === base.height, '房间尺寸已改变。');
      ensure(exactKeys(p.doors, ['entry', 'exit']) && fixed(p.doors.entry, base.doors.entry) &&
        fixed(p.doors.exit, base.doors.exit), '门洞的位置和宽度须与原图一致。');
      ensure(Array.isArray(p.columns) && p.columns.length === base.columns.length &&
        p.columns.every((r, i) => fixed(r, base.columns[i])), '固定柱的位置、尺寸或标识与原图有差异。');
      plan = structuredClone(base);
    }
    ensure(Number.isInteger(p.threshold) && inRange(p.threshold, 60, 150),
      '最小通道宽度须为 60–150 厘米的整数。');
    const used = new Set(['P', ...plan.columns.map(c => c.id)]); // 保留柱号，便于无柱方案再次启用固定柱。
    ensure(Array.isArray(p.items) && p.items.length <= 26 - used.size, '家具清单无效或超过可用编号数。');
    plan.threshold = p.threshold;
    plan.items = p.items.map((r, i) => {
      const label = '第 ' + (i + 1) + ' 件家具';
      ensure(exactKeys(r, ['id', 'name', 'style', 'x', 'y', 'w', 'd', 'angle']),
        label + '的参数字段与导出格式不匹配。');
      ensure(typeof r.id === 'string' && /^[A-Z]$/.test(r.id) && !used.has(r.id),
        label + '的编号无效、重复或已用于固定柱。');
      used.add(r.id);
      const original = base.items.find(v => v.id === r.id && v.name === r.name && v.style === r.style);
      const added = catalog.find(v => v.name === r.name && v.style === r.style);
      ensure(original || added, label + '的编号、名称和类型与家具目录不匹配。');
      ensure(inRange(r.w, 20, 600) && inRange(r.d, 20, 600), label + '的宽和进深须在 20–600 厘米内。');
      ensure(inRange(r.x, 0, plan.width) && inRange(r.y, 0, plan.height), label + '的中心坐标超出图纸范围。');
      ensure(inRange(r.angle, 0, 345) && r.angle % 15 === 0, label + '的角度须为 0–345°，每档 15°。');
      const { id, x, y, w, d, angle } = r;
      if (original) return { ...original, x, y, w, d, angle };
      return { id, name: added.name, w, d, angle, style: added.style, x, y };
    });
    const hit = geo.conflicts(plan)[0];
    if (hit) throw new Error(hit.b === 'wall' ? '家具 ' + hit.a + ' 越出了房间边线。'
      : '图中 ' + hit.a + ' 与 ' + hit.b + ' 占地重叠，请检查方案。');
    return plan;
  }

  const api = Object.freeze({ between, list, parse });
  if (node) module.exports = api;
  else root.PlanMeasure = api;
})(globalThis);

/* 户型与家具统一用 cm。半径 r 的圆盘沿中心线平移，恰好相切视作可通过。
 * 外部只需载入本文件；数值测试和浏览器使用同一份实现。 */
(function (root) {
  'use strict';
  const EPS = 1e-7;
  const clamp = (v, low, high) => Math.max(low, Math.min(high, v));
  const delta = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
  const dot = (a, b) => a.x * b.x + a.y * b.y;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const axis = angle => ({ x: Math.cos(angle), y: Math.sin(angle) });

  function box(rect) {
    const u = axis((rect.angle || 0) * Math.PI / 180), v = { x: -u.y, y: u.x };
    const hw = rect.w / 2, hd = rect.d / 2;
    const dx = Math.abs(u.x) * hw + Math.abs(v.x) * hd;
    const dy = Math.abs(u.y) * hw + Math.abs(v.y) * hd;
    const point = (i, j) => ({
      x: rect.x + i * u.x * hw + j * v.x * hd,
      y: rect.y + i * u.y * hw + j * v.y * hd
    });
    const points = hd > 0
      ? [point(-1, -1), point(1, -1), point(1, 1), point(-1, 1)]
      : [point(-1, 0), point(1, 0)];
    return {
      id: rect.id, x: rect.x, y: rect.y, u, v, hw, hd, points,
      limits: { left: rect.x - dx, right: rect.x + dx, top: rect.y - dy, bottom: rect.y + dy }
    };
  }
  const corners = rect => box(rect).points;
  const bounds = rect => box(rect).limits;
  const extent = (b, n) => b.hw * Math.abs(dot(b.u, n)) + b.hd * Math.abs(dot(b.v, n));

  function intersect(a, b) {
    // 分离轴定理。两个矩形各贡献两条独立的法向。
    const v = delta(a, b);
    return [a.u, a.v, b.u, b.v].every(n =>
      Math.abs(dot(v, n)) < extent(a, n) + extent(b, n) - EPS);
  }
  const overlaps = (a, b) => intersect(box(a), box(b));
  const solids = plan => [...(plan.items || []), ...(plan.columns || [])].map(box);

  function conflicts(plan, objects = solids(plan)) {
    const hits = [];
    for (let i = 0; i < objects.length; i++) {
      const a = objects[i], s = a.limits;
      if (s.left < -EPS || s.top < -EPS || s.right > plan.width + EPS || s.bottom > plan.height + EPS)
        hits.push({ a: a.id, b: 'wall' });
      for (let j = i + 1; j < objects.length; j++)
        if (intersect(a, objects[j])) hits.push({ a: a.id, b: objects[j].id });
    }
    return hits;
  }

  function scene(plan, objects) {
    const { width: w, height: h, doors } = plan;
    function jambs(door) {
      return [clamp(door.y - door.width / 2, 0, h), clamp(door.y + door.width / 2, 0, h)];
    }
    const entry = jambs(doors.entry), exit = jambs(doors.exit);
    const vertical = (x, a, b) => box({ x, y: (a + b) / 2, w: b - a, d: 0, angle: 90 });
    const walls = [
      box({ x: w / 2, y: 0, w, d: 0 }), vertical(0, 0, entry[0]), vertical(w, 0, exit[0]),
      box({ x: w / 2, y: h, w, d: 0 }), vertical(0, entry[1], h), vertical(w, exit[1], h)
    ];
    return { w, h, entry, exit, shapes: [...walls, ...objects] };
  }

  // 两个凸实体的最近点。布局合法时，最近距离由顶点到边的投影取得。
  // 对平行边投影重叠段取中点，让图上标尺在柜面中间而非悬在端点。
  function nearest(A, B) {
    let best = Infinity, pair, span = -1;
    function consider(a, b, length) {
      const d = distance(a, b);
      if (d < best - EPS || (Math.abs(d - best) < EPS && length > span)) {
        best = d;
        pair = [a, b];
        span = length;
      }
    }
    function scan(P, Q, reverse) {
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length], ab = delta(b, a);
        for (let j = 0; j < Q.length; j++) {
          const c = Q[j], d = Q[(j + 1) % Q.length], cd = delta(d, c);
          const l2 = dot(cd, cd);
          const t0 = l2 ? dot(delta(a, c), cd) / l2 : 0;
          let t = clamp(t0, 0, 1), start = a, length = 0;
          if (l2 && Math.abs(ab.x * cd.y - ab.y * cd.x) < 1e-9) {
            const t1 = dot(delta(b, c), cd) / l2;
            const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(1, Math.max(t0, t1));
            if (hi > lo) {
              t = (lo + hi) / 2;
              length = (hi - lo) * Math.sqrt(l2);
              const f = (t - t0) / (t1 - t0);
              start = { x: a.x + ab.x * f, y: a.y + ab.y * f };
            }
          }
          const end = { x: c.x + t * cd.x, y: c.y + t * cd.y };
          if (reverse) consider(end, start, length);
          else consider(start, end, length);
        }
      }
    }
    scan(A.points, B.points, false);
    scan(B.points, A.points, true);
    return { gap: best < EPS ? 0 : best, pair };
  }

  // 连续空间的瓶颈。上下两条墙链各自包含左右门框的对应部分。
  // 净宽增大时，间距小于该宽度的两实体的膨胀区开始相叠。
  // 第一次上下墙链连通即截断所有左右通路；临界接触本身仍允许相切。
  function bottleneck(shapes) {
    const edges = [], parent = shapes.map((_, i) => i);
    const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
    parent[1] = parent[2] = 0;
    parent[4] = parent[5] = 3;
    for (let i = 0; i < shapes.length; i++) {
      for (let j = i + 1; j < shapes.length; j++) {
        if (find(i) === find(j)) continue;
        edges.push({ i, j, ...nearest(shapes[i], shapes[j]) });
      }
    }
    edges.sort((a, b) => a.gap - b.gap);
    for (const edge of edges) {
      parent[find(edge.i)] = find(edge.j);
      if (find(0) === find(3)) return { width: edge.gap, pinch: edge.pair, indices: [edge.i,edge.j], edges };
    }
  }

  // 线段到旋转矩形的平方距离。先转到局部坐标并做相交测试，再比较
  // 两端点到矩形及四角到线段的距离。墙段是深度为零的特例。
  function segmentBox2(a, b, s) {
    const ax = (a.x - s.x) * s.u.x + (a.y - s.y) * s.u.y;
    const ay = (a.x - s.x) * s.v.x + (a.y - s.y) * s.v.y;
    const bx = (b.x - s.x) * s.u.x + (b.y - s.y) * s.u.y;
    const by = (b.x - s.x) * s.v.x + (b.y - s.y) * s.v.y;
    const dx = bx - ax, dy = by - ay, hw = s.hw, hd = s.hd;
    if (Math.min(ax, bx) <= hw && Math.max(ax, bx) >= -hw &&
        Math.min(ay, by) <= hd && Math.max(ay, by) >= -hd &&
        Math.abs(ax * dy - ay * dx) <= hw * Math.abs(dy) + hd * Math.abs(dx)) return 0;
    let min = Math.min(
      Math.max(0, Math.abs(ax) - hw) ** 2 + Math.max(0, Math.abs(ay) - hd) ** 2,
      Math.max(0, Math.abs(bx) - hw) ** 2 + Math.max(0, Math.abs(by) - hd) ** 2);
    const length2 = dx * dx + dy * dy;
    if (length2 > 0) for (const p of s.points) {
      const t = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / length2;
      if (t > 0 && t < 1) {
        const x = p.x - a.x - t * (b.x - a.x), y = p.y - a.y - t * (b.y - a.y);
        min = Math.min(min, x * x + y * y);
      }
    }
    return min;
  }
  function segmentClearance(plan, a, b) {
    const { shapes } = scene(plan, solids(plan));
    return Math.sqrt(Math.min(...shapes.map(s => segmentBox2(a, b, s))));
  }
  function safe(shapes, r, a, b) {
    const left = Math.min(a.x, b.x) - r, right = Math.max(a.x, b.x) + r;
    const top = Math.min(a.y, b.y) - r, bottom = Math.max(a.y, b.y) + r;
    const target = Math.max(0, r - EPS) ** 2;
    for (const s of shapes) {
      const t = s.limits;
      if (t.left > right || t.right < left || t.top > bottom || t.bottom < top) continue;
      if (segmentBox2(a, b, s) < target) return false;
    }
    return true;
  }

  // 对半宽膨胀后的圆角矩形竖切。直边偏移 r，顶点取半径 r 的圆。
  // 返回内部占据区间的上下端；整条切线都与障碍相切时内部区间为空。
  function slice(s, x, r) {
    if (x <= s.limits.left - r + EPS || x >= s.limits.right + r - EPS) return null;
    let low = Infinity, high = -Infinity;
    const take = y => { low = Math.min(low, y); high = Math.max(high, y); };
    const p = s.points;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], disc = r * r - (a.x - x) ** 2;
      if (disc >= 0) {
        take(a.y - Math.sqrt(disc));
        take(a.y + Math.sqrt(disc));
      }
      const dx = b.x - a.x, dy = b.y - a.y;
      if (Math.abs(dx) < EPS) continue;
      const k = r / Math.hypot(dx, dy);
      const t = (x - a.x - k * dy) / dx;
      if (t >= -1e-12 && t <= 1 + 1e-12) take(a.y + t * dy - k * dx);
    }
    return high > low ? [low, high] : null;
  }

  function slots(scene, x, r) {
    let free = [[0, scene.h]];
    for (const s of scene.shapes) {
      const blocked = slice(s, x, r);
      if (!blocked) continue;
      const [lo, hi] = blocked, next = [];
      for (const [u, v] of free) {
        if (lo >= v - EPS || hi <= u + EPS) next.push([u, v]);
        else {
          if (lo >= u - EPS) next.push([u, Math.max(u, lo)]);
          if (hi <= v + EPS) next.push([Math.min(v, hi), v]);
        }
      }
      free = next;
    }
    return free;
  }

  // 为窄缝增补网格结点。每个圆角外接切线，法向包括所有分离物体的
  // 最近连线；因此即使间隙刚好等于直径，也保留共同切线。
  function tangentNodes(scene, r, edges, add) {
    const rays = scene.shapes.map(s => {
      const dirs = Array.from({ length: 16 }, (_, i) => i * Math.PI / 8);
      const t = Math.atan2(s.u.y, s.u.x);
      for (let i = 0; i < 4; i++) dirs.push(t + i * Math.PI / 2);
      return dirs;
    });
    for (const { i, j, pair: [a, b], gap } of edges) {
      if (gap < 2 * r - EPS) continue;
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      rays[i].push(angle);
      rays[j].push(angle + Math.PI);
      add(mid(a, b));
    }
    scene.shapes.forEach((s, i) => {
      const angles = rays[i].map(t => (t + 2 * Math.PI) % (2 * Math.PI)).sort((a, b) => a - b);
      for (let j = 0; j < angles.length; j++) {
        const a = angles[j], b = angles[j + 1] ?? (angles[0] + 2 * Math.PI);
        if (b - a < 1e-10) continue;
        const n = axis((a + b) / 2);
        const u = Math.sign(dot(n, s.u)) * s.hw, v = Math.sign(dot(n, s.v)) * s.hd;
        const f = r / Math.cos((b - a) / 2);
        add({ x: s.x + u * s.u.x + v * s.v.x + f * n.x,
              y: s.y + u * s.u.y + v * s.v.y + f * n.y });
      }
    });
  }

  // 在非均匀连通网格上做多源 A*，以到右边界的水平距离为下界。
  // 每条候选边检查整段圆盘扫掠区，避免格点安全但连线穿角的情况。
  function search(scene, r, nodes) {
    const costs = nodes.map(p => p.x === 0 ? 0 : Infinity);
    const done = new Uint8Array(nodes.length), prev = new Int32Array(nodes.length).fill(-1);
    for (;;) {
      let current = -1, best = Infinity;
      for (let i = 0; i < nodes.length; i++) {
        if (done[i]) continue;
        const score = costs[i] + scene.w - nodes[i].x;
        if (score < best) { best = score; current = i; }
      }
      if (current < 0) return [];
      const a = nodes[current];
      if (a.x === scene.w) {
        const path = [];
        for (let k = current; k >= 0; k = prev[k]) path.push(nodes[k]);
        return path.reverse();
      }
      done[current] = 1;
      for (let k = 0; k < nodes.length; k++) {
        if (done[k]) continue;
        const b = nodes[k], cost = costs[current] + distance(a, b) + 0.05;
        if (cost >= costs[k] || !safe(scene.shapes, r, a, b)) continue;
        costs[k] = cost;
        prev[k] = current;
      }
    }
  }

  function route(scene, r, limit, left, right) {
    const nodes = [], seen = new Set();
    function add(p) {
      if (p.x < -EPS || p.x > scene.w + EPS || p.y < 0 || p.y > scene.h) return;
      const x = Math.abs(p.x) < EPS ? 0 : Math.abs(p.x - scene.w) < EPS ? scene.w : p.x;
      const q = { x, y: p.y };
      const key = x.toFixed(7) + ',' + q.y.toFixed(7);
      if (seen.has(key) || !safe(scene.shapes, r, q, q)) return;
      seen.add(key);
      nodes.push(q);
    }
    const throat = mid(...limit.pinch);
    // 优先避开贴角折返。可直接穿越的门洞先尝试水平中线。
    for (const [a, b] of left) for (const [c, d] of right) {
      const lo = Math.max(a, c), hi = Math.min(b, d);
      if (lo > hi + EPS) continue;
      for (const y of [clamp(throat.y, lo, hi), (lo + hi) / 2]) {
        const p = { x: 0, y }, q = { x: scene.w, y };
        if (safe(scene.shapes, r, p, q)) return [p, q];
      }
    }
    for (const [x, choices] of [[0, left], [scene.w, right]]) {
      for (const [a, b] of choices) for (const y of [(a + b) / 2, a, b]) add({ x, y });
    }
    add(throat);
    const steps = Math.max(8, Math.min(32, Math.ceil(scene.w / 35)));
    for (let i = 1; i < steps; i++) {
      const x = i * scene.w / steps;
      for (const [a, b] of slots(scene, x, r)) add({ x, y: (a + b) / 2 });
    }
    const coarse = search(scene, r, nodes);
    if (coarse.length) return coarse;
    tangentNodes(scene, r, limit.edges, add);
    return search(scene, r, nodes);
  }

  function analyze(plan) {
    const objects = solids(plan), hits = conflicts(plan, objects);
    const result = { pass: false, width: 0, path: [], blocked: [], conflicts: hits, pinch: null };
    if (hits.length) return result;
    const space = scene(plan, objects), limit = bottleneck(space.shapes), r = plan.threshold / 2;
    result.width = limit.width;
    result.pinch = limit.pinch;
    const boundaries=['上墙','入户门上沿','阳台门上沿','下墙','入户门下沿','阳台门下沿'];
    result.between = limit.indices.map(i=>boundaries[i] || space.shapes[i].id);
    const left = slots(space, 0, r), right = slots(space, space.w, r);
    if (!left.length) result.blocked.push('entry');
    if (!right.length) result.blocked.push('exit');
    if (result.blocked.length) return result;
    if (limit.width + EPS >= plan.threshold) {
      // Prefer a path that actually realises the widest opening. If a path through
      // exact tangencies is numerically elusive, still test the requested diameter.
      const full = limit.width / 2;
      if (full > r + EPS) {
        const a = slots(space, 0, full), b = slots(space, space.w, full);
        if (a.length && b.length) result.path = route(space, full, limit, a, b);
      }
      if (result.path.length < 2) result.path = route(space, r, limit, left, right);
    }
    result.pass = result.path.length > 1;
    if (!result.pass) result.blocked.push('route');
    return result;
  }

  const api = Object.freeze({ corners, bounds, overlaps, conflicts, analyze, segmentClearance });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PlanGeo = api;
})(globalThis);

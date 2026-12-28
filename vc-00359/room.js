/* 以室内净尺寸编辑原图。坐标、门宽、净尺寸均为厘米，门中心从上边线量起。 */
(function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const geo = node ? require('./geometry.js') : root.PlanGeo;
  const wallEpsilon = 1e-6;
  const roomFields = ['width', 'height', 'entryY', 'entryWidth', 'exitY', 'exitWidth', 'hasColumn', 'empty'];
  const pillarFields = ['cx', 'cy', 'cw', 'cd'];
  const allowed = new Set(roomFields.concat(pillarFields));

  function ensure(condition, text) {
    if (!condition) throw new Error(text);
  }

  function integer(n, min, max, title) {
    ensure(Number.isInteger(n) && n >= min && n <= max,
      title + '须为 ' + min + '–' + max + ' 厘米的整数。');
  }

  function door(y, width, height, title) {
    integer(width, 60, 240, title + '宽度');
    const half = Math.ceil(width / 2);
    integer(y, half, height - half, title + '中心距上边线的距离');
    return { y, width };
  }

  function columns(plan, spec) {
    if (!spec.hasColumn) {
      ensure(pillarFields.every(key => !Object.hasOwn(spec, key) || Number.isSafeInteger(spec[key])),
        '未启用的柱体参数请留空或传入整数。');
      return [];
    }
    ensure(pillarFields.every(k => Object.hasOwn(spec, k)), '请填写柱体中心坐标、宽度和进深。');
    const { cx, cy, cw, cd, width, height } = spec;
    integer(cw, 15, 150, '柱宽');
    integer(cd, 15, 150, '柱深');
    const dx = Math.ceil(cw / 2), dy = Math.ceil(cd / 2);
    integer(cx, dx, width - dx, '柱中心 X');
    integer(cy, dy, height - dy, '柱中心 Y');
    return [{
      id: 'P', name: plan.columns[0]?.name ?? '结构柱',
      x: cx, y: cy, w: cw, d: cd, angle: 0, style: 'column'
    }];
  }

  function change(plan, spec) {
    ensure(spec && typeof spec === 'object' && !Array.isArray(spec) &&
      Object.keys(spec).every(k => allowed.has(k)) && roomFields.every(k => Object.hasOwn(spec, k)),
      '请完整填写房间尺寸和两个门洞的参数，并检查是否有多余字段。');
    ensure(typeof spec.hasColumn === 'boolean' && typeof spec.empty === 'boolean',
      '请明确选择是否保留柱体和是否清空家具。');
    const { width, height } = spec;
    integer(width, 240, 960, '房间宽度');
    integer(height, 240, 960, '房间进深');
    // 整数交叉比较，包含 0.5 和 3 两个临界值。
    ensure(2 * width >= height && width <= 3 * height,
      '房间宽度与进深之比须在 0.5 至 3 之间。');
    const doors = {
      entry: door(spec.entryY, spec.entryWidth, height, '入户门'),
      exit: door(spec.exitY, spec.exitWidth, height, '阳台门')
    };
    const pillars = columns(plan, spec);
    const items = spec.empty ? [] : structuredClone(plan.items);
    for (const item of items) {
      ensure(!pillars.length || item.id !== 'P', '编号 P 已用于家具，请先移除该件家具或清空后再加柱。');
      // 左上原点不动。原来贴右边或下边的旋转件，按实际包围框跟随相应边线。
      const b = geo.bounds(item);
      if (Math.abs(b.right - plan.width) < wallEpsilon) item.x += width - plan.width;
      if (Math.abs(b.bottom - plan.height) < wallEpsilon) item.y += height - plan.height;
    }
    const result = {
      id: plan.id, name: plan.name, hint: plan.hint,
      width, height, threshold: plan.threshold, doors, columns: pillars, items
    };
    const hit = geo.conflicts(result)[0];
    if (hit) {
      const subject = id => id === 'P' && pillars.length ? '固定柱 P' : '家具 ' + id;
      const reason = hit.b === 'wall' ? subject(hit.a) + ' 越出新房间边线'
        : subject(hit.a) + ' 与' + subject(hit.b) + ' 占地重叠';
      throw new Error(reason + '。请调整尺寸、位置，或选择清空家具。');
    }
    return result;
  }

  function isCustom(plan, original) {
    if (plan.width !== original.width || plan.height !== original.height) return true;
    for (const key of ['entry', 'exit']) {
      const a = plan.doors[key], b = original.doors[key];
      if (a.y !== b.y || a.width !== b.width) return true;
    }
    return plan.columns.length !== original.columns.length ||
      plan.columns.some((p, i) => ['id', 'name', 'style', 'angle', 'x', 'y', 'w', 'd']
        .some(k => p[k] !== original.columns[i][k]));
  }

  const api = Object.freeze({ change, isCustom });
  if (node) module.exports = api;
  else root.RoomKit = api;
})(globalThis);

/**
 * ============================================================================
 * 6×5 竖屏轻战棋网格（BattleGrid）
 * ----------------------------------------------------------------------------
 * 坐标：row 0..5（上→下），col 0..4（左→右）
 * 布阵：敌方 row 0..1（上）；中立争夺区 row 2..3（中）；我方 row 4..5（下）
 * 朝向：我方朝上（ALLY_FACING = -1）；敌方朝下（ENEMY_FACING = +1）
 * 注意：保留 9 格出战编队索引用于兼容 6×5 初始站位映射（原九宫格属性加成已移除）。
 * 战斗中的实际站位由本模块的 gridRow/gridCol 维护。
 * ============================================================================
 */

export const GRID_ROWS = 6;
export const GRID_COLS = 5;
export const ENEMY_START_ROWS = Object.freeze([0, 1]);
export const NEUTRAL_ROWS = Object.freeze([2, 3]);
export const ALLY_START_ROWS = Object.freeze([4, 5]);
export const ALLY_FACING = -1; // 向上（朝向敌方）
export const ENEMY_FACING = 1; // 向下（朝向我方）

/** 碰撞规则：强制位移撞墙/撞人时按施法者攻击的固定比例造成伤害，并附加 1 回合失衡 */
export const COLLISION_DAMAGE_RATIO = 0.35;
export const COLLISION_STATUS_ID = 'imbalance';
export const COLLISION_STATUS_DURATION = 1;

export function inBounds(row, col) {
  return Number.isInteger(row) && Number.isInteger(col) && row >= 0 && row < GRID_ROWS && col >= 0 && col < GRID_COLS;
}

export function cellKey(row, col) {
  return `${row},${col}`;
}

export function manhattan(a, b) {
  return Math.abs((a?.row ?? 0) - (b?.row ?? 0)) + Math.abs((a?.col ?? 0) - (b?.col ?? 0));
}

export function chebyshev(a, b) {
  return Math.max(Math.abs((a?.row ?? 0) - (b?.row ?? 0)), Math.abs((a?.col ?? 0) - (b?.col ?? 0)));
}

export function allCells() {
  const out = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) out.push({ row, col });
  }
  return out;
}

/** 我方 9 个布阵槽位 → 6×5 初始格（前排/侧翼落 row 4；后排落 row 5，9 个槽位一一对应不冲突） */
const ALLY_FORMATION_PREFS = Object.freeze([
  { row: 4, col: 1 }, // 0 前排·左
  { row: 4, col: 2 }, // 1 前排·中（圣盾骑士）
  { row: 4, col: 3 }, // 2 前排·右
  { row: 4, col: 0 }, // 3 中排·左（暗影刺客）
  { row: 5, col: 0 }, // 4 中排·中
  { row: 4, col: 4 }, // 5 中排·右
  { row: 5, col: 1 }, // 6 后排·左（烈焰法师）
  { row: 5, col: 2 }, // 7 后排·中（圣光主教，位于圣盾骑士正后方）
  { row: 5, col: 3 }, // 8 后排·右
]);

const ALLY_ZONE_ORDER = Object.freeze([
  { row: 4, col: 2 }, { row: 4, col: 1 }, { row: 4, col: 3 }, { row: 4, col: 0 }, { row: 4, col: 4 },
  { row: 5, col: 2 }, { row: 5, col: 1 }, { row: 5, col: 3 }, { row: 5, col: 0 }, { row: 5, col: 4 },
]);

const ENEMY_ZONE_ORDER = Object.freeze([
  { row: 1, col: 2 }, { row: 1, col: 1 }, { row: 1, col: 3 }, { row: 1, col: 0 }, { row: 1, col: 4 },
  { row: 0, col: 2 }, { row: 0, col: 1 }, { row: 0, col: 3 }, { row: 0, col: 0 }, { row: 0, col: 4 },
]);

/** 旧 0..8 格位 → 6×5 初始格（仅作为无坐标时的兼容回退） */
const LEGACY_ENEMY_CELLS = Object.freeze([
  { row: 1, col: 1 }, { row: 1, col: 2 }, { row: 1, col: 3 },
  { row: 1, col: 0 }, { row: 0, col: 2 }, { row: 1, col: 4 },
  { row: 0, col: 1 }, { row: 0, col: 3 }, { row: 0, col: 0 },
]);

export function enemyInitialPrefs(classCfg, rawSlot = 0, isCaptain = false) {
  if (classCfg?.role === 'healer' || classCfg?.preferBackRow) {
    return [
      { row: 0, col: 3 }, { row: 0, col: 1 }, { row: 0, col: 2 }, { row: 0, col: 4 }, { row: 0, col: 0 },
      { row: 1, col: 3 }, { row: 1, col: 1 }, { row: 1, col: 2 }, { row: 1, col: 4 }, { row: 1, col: 0 },
    ];
  }
  if (classCfg?.role === 'support' || isCaptain) {
    return [
      { row: 0, col: 2 }, { row: 0, col: 1 }, { row: 0, col: 3 }, { row: 1, col: 2 }, { row: 1, col: 1 },
      { row: 1, col: 3 }, { row: 0, col: 0 }, { row: 0, col: 4 }, { row: 1, col: 0 }, { row: 1, col: 4 },
    ];
  }
  if (rawSlot <= 1 || classCfg?.role === 'tank') {
    return [
      { row: 1, col: 2 }, { row: 1, col: 1 }, { row: 1, col: 3 }, { row: 1, col: 0 }, { row: 1, col: 4 },
      { row: 0, col: 2 }, { row: 0, col: 1 }, { row: 0, col: 3 }, { row: 0, col: 0 }, { row: 0, col: 4 },
    ];
  }
  return [
    { row: 1, col: 1 }, { row: 1, col: 3 }, { row: 0, col: 2 }, { row: 0, col: 1 }, { row: 0, col: 3 },
    { row: 1, col: 2 }, { row: 1, col: 0 }, { row: 1, col: 4 }, { row: 0, col: 0 }, { row: 0, col: 4 },
  ];
}

function pickPreferredCell(prefs, zoneOrder, occupied) {
  for (const cell of prefs || []) {
    if (inBounds(cell.row, cell.col) && !occupied.has(cellKey(cell.row, cell.col))) return cell;
  }
  for (const cell of zoneOrder) {
    if (!occupied.has(cellKey(cell.row, cell.col))) return cell;
  }
  return null;
}

/** 根据布阵槽位选择初始格；occupied 为已占用 cellKey 集合（会被写入） */
export function pickAllyInitialCell(slotIndex = 0, occupied = new Set()) {
  const pref = ALLY_FORMATION_PREFS[slotIndex] || ALLY_FORMATION_PREFS[4];
  const cell = pickPreferredCell([pref], ALLY_ZONE_ORDER, occupied);
  if (cell) occupied.add(cellKey(cell.row, cell.col));
  return cell;
}

/** 根据敌方职业/队长选择初始格；保留旧 gridIndex 仅用于阵型加成 */
export function pickEnemyInitialCell(classCfg, rawSlot = 0, isCaptain = false, occupied = new Set()) {
  const cell = pickPreferredCell(enemyInitialPrefs(classCfg, rawSlot, isCaptain), ENEMY_ZONE_ORDER, occupied);
  if (cell) occupied.add(cellKey(cell.row, cell.col));
  return cell;
}

export function getHeroRuntime(combat, memberOrHero) {
  const id = memberOrHero?.hero?.id || memberOrHero?.id;
  return id ? combat.heroRuntime?.[id] || null : null;
}

export function getHeroPosition(combat, member) {
  const rt = getHeroRuntime(combat, member);
  if (rt && Number.isInteger(rt.gridRow) && Number.isInteger(rt.gridCol)) {
    return { row: rt.gridRow, col: rt.gridCol, facing: rt.facing ?? ALLY_FACING };
  }
  const cell = ALLY_FORMATION_PREFS[member?.slotIndex ?? 4] || ALLY_FORMATION_PREFS[4];
  return { row: cell.row, col: cell.col, facing: ALLY_FACING };
}

export function getEnemyPosition(enemy) {
  if (enemy && Number.isInteger(enemy.gridRow) && Number.isInteger(enemy.gridCol)) {
    return { row: enemy.gridRow, col: enemy.gridCol, facing: enemy.facing ?? ENEMY_FACING };
  }
  const cell = LEGACY_ENEMY_CELLS[enemy?.gridIndex ?? 4] || LEGACY_ENEMY_CELLS[4];
  return { row: cell.row, col: cell.col, facing: ENEMY_FACING };
}

/**
 * 收集当前存活战斗单位（附带坐标）。
 * 返回 descriptor: { side:'hero'|'enemy', id, ref, member?, row, col, facing }
 */
export function collectUnits(combat, activeMembers = []) {
  const out = [];
  for (const enemy of combat.enemies || []) {
    if (!enemy?.alive) continue;
    const pos = getEnemyPosition(enemy);
    out.push({ side: 'enemy', id: enemy.uid, ref: enemy, row: pos.row, col: pos.col, facing: pos.facing });
  }
  for (const member of activeMembers || []) {
    if (!member?.hero?.alive) continue;
    const pos = getHeroPosition(combat, member);
    out.push({ side: 'hero', id: member.hero.id, ref: member, member, row: pos.row, col: pos.col, facing: pos.facing });
  }
  return out;
}

export function findUnit(units, side, id) {
  return units.find((u) => u.side === side && u.id === id) || null;
}

export function unitAtCell(units, row, col) {
  return units.find((u) => u.row === row && u.col === col) || null;
}

export function setUnitPosition(combat, unit, row, col) {
  if (!unit || !inBounds(row, col)) return false;
  if (unit.side === 'hero') {
    const rt = getHeroRuntime(combat, unit.member || unit.ref);
    if (!rt) return false;
    rt.gridRow = row;
    rt.gridCol = col;
    return true;
  }
  if (unit.ref) {
    unit.ref.gridRow = row;
    unit.ref.gridCol = col;
    return true;
  }
  unit.row = row;
  unit.col = col;
  return true;
}

/** 相邻（上下左右）空格；不含自身格 */
export function adjacentEmptyCells(units, unit) {
  const out = [];
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const row = unit.row + dr;
    const col = unit.col + dc;
    if (!inBounds(row, col)) continue;
    if (!unitAtCell(units, row, col)) out.push({ row, col });
  }
  return out;
}

export function getMovableCells(combat, activeMembers, side, id) {
  const units = collectUnits(combat, activeMembers);
  const unit = findUnit(units, side, id);
  if (!unit) return [];
  const runtimeId = side === 'hero' ? id : null;
  if (runtimeId) {
    const rt = getHeroRuntime(combat, { id: runtimeId });
    if (rt?.moveUsed) return [];
  } else {
    const enemy = combat.enemies?.find((e) => e.uid === id);
    if (enemy?.moveUsed) return [];
  }
  return adjacentEmptyCells(units, unit);
}

/** 仅执行 1 格相邻移动（不带碰撞/伤害；由 CombatSystem 负责回合状态与事件） */
export function moveUnit(combat, activeMembers, side, id, toRow, toCol) {
  const units = collectUnits(combat, activeMembers);
  const unit = findUnit(units, side, id);
  if (!unit) return { ok: false, reason: '单位不存在或已阵亡' };
  if (unit.row === toRow && unit.col === toCol) return { ok: false, reason: '已经在该格' };
  if (!inBounds(toRow, toCol)) return { ok: false, reason: '目标格越界' };
  if (manhattan(unit, { row: toRow, col: toCol }) !== 1) return { ok: false, reason: '每次只能上下左右移动 1 格' };
  if (unitAtCell(units, toRow, toCol)) return { ok: false, reason: '目标格已有单位' };
  const from = { row: unit.row, col: unit.col };
  setUnitPosition(combat, unit, toRow, toCol);
  return { ok: true, side, id, from, to: { row: toRow, col: toCol }, path: [from, { row: toRow, col: toCol }] };
}

// ==================== 范围形状 ====================

/**
 * 纯坐标范围函数：
 * - cross: 目标格 + 上下左右 4 格（曼哈顿≤1）
 * - square: 3×3（切比雪夫≤1）
 * - row: 目标所在整行 5 格
 * - column: 目标所在整列 4 格
 * - front / behind: 以 center 为原点、facing 为朝向的前/后 N 格
 *   sameRow=true 时只取同一行；false 时取前方 N 列的整列带
 * - single: 仅中心格
 */
export function shapeCells(shape, center, opts = {}) {
  const { facing = ALLY_FACING, steps = 1, sameRow = true } = opts;
  const { row, col } = center || {};
  if (!inBounds(row, col)) return [];
  const map = new Map();
  const add = (r, c) => {
    if (inBounds(r, c)) map.set(cellKey(r, c), { row: r, col: c });
  };
  switch (shape) {
    case 'single':
      add(row, col);
      break;
    case 'cross':
      add(row, col);
      add(row - 1, col);
      add(row + 1, col);
      add(row, col - 1);
      add(row, col + 1);
      break;
    case 'square':
      for (let r = row - 1; r <= row + 1; r++) for (let c = col - 1; c <= col + 1; c++) add(r, c);
      break;
    case 'row':
      for (let c = 0; c < GRID_COLS; c++) add(row, c);
      break;
    case 'column':
      for (let r = 0; r < GRID_ROWS; r++) add(r, col);
      break;
    case 'front':
    case 'behind': {
      // 6×5 竖屏对峙：沿行轴前进/后退（我方 facing=-1 朝上，敌方 facing=+1 朝下）
      // sameRow(兼容别名 sameLane)=true 时取同列前/后 N 格；false 时取前方 N 整横排
      const sameLane = opts.sameLane !== undefined ? opts.sameLane : sameRow;
      const dir = shape === 'front' ? facing : -facing;
      for (let k = 1; k <= Math.max(1, steps); k++) {
        const r = row + dir * k;
        if (!inBounds(r, col)) break;
        if (sameLane) add(r, col);
        else for (let c = 0; c < GRID_COLS; c++) add(r, c);
      }
      break;
    }
    default:
      add(row, col);
  }
  return [...map.values()];
}

/** 基于目标侧存活单位的「最前排/最后排」行（6×5 竖屏：我方朝上 facing=-1，敌方最前排=最大 row；敌方朝下 facing=+1，我方最前排=最小 row） */
export function frontRowOf(units, targetSide, casterFacing) {
  const list = units.filter((u) => u.side === targetSide);
  if (!list.length) return null;
  return casterFacing < 0 ? Math.max(...list.map((u) => u.row)) : Math.min(...list.map((u) => u.row));
}

export function backRowOf(units, targetSide, casterFacing) {
  const list = units.filter((u) => u.side === targetSide);
  if (!list.length) return null;
  return casterFacing < 0 ? Math.min(...list.map((u) => u.row)) : Math.max(...list.map((u) => u.row));
}

// 兼容旧命名导出
export const frontColumnOf = frontRowOf;
export const backColumnOf = backRowOf;

/**
 * 网格范围规则：
 * - 默认继承旧 targetType，但全部落到标准形状上；
 * - 技能可用 gridShape / gridSteps / gridSameRow 覆盖；
 * - 施法距离 gridRange 为可选字段，缺省 Infinity（兼容旧技能/测试）。
 */
export const SKILL_GRID_SHAPES = Object.freeze({
  sk_a1: { shape: 'single', range: 2 }, // 盾牌打击：近战 2 格
  sk_a2: { shape: 'single', range: 3 }, // 挑衅：中近距 3 格
  sk_i1: { shape: 'single', range: 3 }, // 盾墙架势：中近距 3 格
  sk_i2: { shape: 'cross', range: 2 }, // 震地猛击：近战 2 格，目标及其上下左右
  bg_a1: { shape: 'single', range: 2 }, // 重斩：近战 2 格
  bg_a2: { shape: 'front', steps: 2, sameRow: false, fallback: 'front_row', range: Infinity }, // 战吼：前方两排
  cf_a2: { shape: 'single', range: 2 }, // 三连击：近战 2 格
  cf_a3: { shape: 'single', range: 2 }, // 破甲拳：近战 2 格
  cf_a4: { shape: 'single', range: 2 }, // 疾风连打：近战 2 格
  sa_a1: { shape: 'single', range: 6 }, // 暗影突袭：6×5 远距突进 6 格（远程+1）
  sa_a5: { shape: 'single', range: 5 }, // 破绽打击：中远距 5 格（+1）
  sa_a6: { shape: 'single', range: 5 }, // 瞬狱杀：中远距 5 格（+1）
  tm_a2: { shape: 'square', range: 6 }, // 连锁闪电：远程 6 格（+1），目标周围 3×3
  sk_a4: { shape: 'behind', steps: 2, sameRow: true, range: Infinity }, // 骑士援护：身后同列队友（无则回退常规选人）
});

const SHAPE_LABELS = Object.freeze({
  single: '单体',
  cross: '十字',
  square: '九宫3×3',
  row: '整排',
  column: '整列',
  front: '正面',
  behind: '身后',
  front_row: '前排整排',
  front_column: '前排整排',
  back_row_single: '后排单体',
  back_column_single: '后排单体',
  all: '全体',
});

const DISPLACE_LABELS = Object.freeze({
  push: '击退',
  pull: '拉拽',
  charge: '冲锋',
  swap: '换位',
});

/** C3 混合双轨判定：范围/多格或含位移效果的技能走“拖拽/按住预览→松手释放”；纯单体无位移走“点 1 次直发” */
export function isPreviewDragSkill(skill) {
  if (!skill) return false;
  const spec = getGridShapeSpec(skill);
  return spec.shape !== 'single' || getGridEffectsForSkill(skill.id).length > 0;
}

export function describeSkillGridMeta(skill) {
  if (!skill) return { range: Infinity, rangeLabel: '全图', shape: 'single', shapeLabel: '单体', displaceLabel: '', isComplex: false };
  const spec = getGridShapeSpec(skill);
  const fx = getGridEffectsForSkill(skill.id)[0] || null;
  const rangeLabel = Number.isFinite(spec.range) ? `射程${spec.range}格` : '全图';
  const shapeLabel = SHAPE_LABELS[spec.shape] || '单体';
  const displaceLabel = fx
    ? fx.mode === 'swap'
      ? DISPLACE_LABELS.swap
      : `${DISPLACE_LABELS[fx.mode] || fx.mode}${fx.distance ?? 1}格`
    : '';
  const isComplex = spec.shape !== 'single' || Boolean(fx);
  return { range: spec.range, rangeLabel, shape: spec.shape, shapeLabel, displaceLabel, isComplex };
}

/** 列出从原点出发、曼哈顿距离 ≤ range 的全部合法棋盘格 */
export function cellsWithinRange(origin, range) {
  if (!origin || !inBounds(origin.row, origin.col)) return [];
  if (!Number.isFinite(range)) return allCells();
  const out = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      if (Math.abs(row - origin.row) + Math.abs(col - origin.col) <= range) {
        out.push({ row, col });
      }
    }
  }
  return out;
}

const HOSTILE_TARGET_TYPES = new Set([
  'single_enemy', 'all_enemies', 'front_row', 'back_row_single',
  'back_row', 'row_enemies', 'column_enemies', 'same_column', 'chain_enemies',
]);

/**
 * 检查英雄技能射程（纯查询）：
 * - 返回最近敌人距离、选中目标距离、射程内所有格与可命中敌人列表；
 * - 当没有敌人落入射程（或指定目标超出射程）时，给出清晰可读的中文原因提示。
 */
export function checkHeroSkillRange(combat, activeMembers, member, skill, preferredEnemyUid = null) {
  const spec = getGridShapeSpec(skill);
  const range = spec?.range ?? Infinity;
  const units = collectUnits(combat, activeMembers);
  const caster = findUnit(units, 'hero', member?.hero?.id) || {
    side: 'hero', id: member?.hero?.id, row: 1, col: 1, facing: ALLY_FACING,
  };
  const enemies = units.filter((u) => u.side === 'enemy');
  const isHostile = HOSTILE_TARGET_TYPES.has(skill?.targetType);

  if (!isHostile || !Number.isFinite(range)) {
    return {
      ok: true,
      anyInRange: true,
      targetInRange: true,
      range,
      minDist: enemies.length ? Math.min(...enemies.map((e) => manhattan(caster, e))) : null,
      targetDist: null,
      caster: { row: caster.row, col: caster.col },
      inRangeCells: cellsWithinRange(caster, range),
      inRangeEnemyIds: enemies.map((e) => e.id),
      reason: null,
    };
  }

  if (!enemies.length) {
    return {
      ok: false,
      anyInRange: false,
      targetInRange: false,
      range,
      minDist: null,
      targetDist: null,
      caster: { row: caster.row, col: caster.col },
      inRangeCells: cellsWithinRange(caster, range),
      inRangeEnemyIds: [],
      reason: '当前没有存活敌人',
    };
  }

  const dists = enemies.map((e) => ({ unit: e, dist: manhattan(caster, e) }));
  const minDist = Math.min(...dists.map((d) => d.dist));
  const inRangeEnemies = dists.filter((d) => d.dist <= range).map((d) => d.unit);
  const inRangeEnemyIds = inRangeEnemies.map((u) => u.id);
  const inRangeCells = cellsWithinRange(caster, range);

  const prefEntry = preferredEnemyUid ? dists.find((d) => d.unit.id === preferredEnemyUid) : null;
  const targetDist = prefEntry ? prefEntry.dist : null;
  const anyInRange = inRangeEnemies.length > 0;
  const targetInRange = prefEntry ? prefEntry.dist <= range : anyInRange;

  if (!anyInRange) {
    const rt = getHeroRuntime(combat, member);
    const moveTip = rt && !rt.moveUsed ? '，请先点击蓝色格靠近' : '，需等下回合移动靠近';
    return {
      ok: false,
      anyInRange: false,
      targetInRange: false,
      range,
      minDist,
      targetDist,
      caster: { row: caster.row, col: caster.col },
      inRangeCells,
      inRangeEnemyIds,
      reason: `距离不够：射程 ${range} 格，最近敌人距离 ${minDist} 格${moveTip}`,
    };
  }

  if (prefEntry && !targetInRange) {
    return {
      ok: false,
      anyInRange: true,
      targetInRange: false,
      range,
      minDist,
      targetDist,
      caster: { row: caster.row, col: caster.col },
      inRangeCells,
      inRangeEnemyIds,
      reason: `距离不够：当前目标距离 ${targetDist} 格（射程 ${range} 格，可改选射程内敌人或先移动）`,
    };
  }

  return {
    ok: true,
    anyInRange: true,
    targetInRange: true,
    range,
    minDist,
    targetDist,
    caster: { row: caster.row, col: caster.col },
    inRangeCells,
    inRangeEnemyIds,
    reason: null,
  };
}

/** 位移效果表：由技能 ID 声明，统一在技能结算后执行 */
export const GRID_SKILL_EFFECTS = Object.freeze({
  sk_a1: [{ type: 'displace', mode: 'push', distance: 1, direction: 'away' }], // 盾牌打击：击退 1 格
  sk_i2: [{ type: 'displace', mode: 'push', distance: 1, direction: 'away' }], // 震地猛击：击退命中目标
  sa_a1: [{ type: 'displace', mode: 'charge', distance: 1, direction: 'toward' }], // 暗影突袭：冲锋 1 格
  sa_a3: [{ type: 'displace', mode: 'swap' }], // 背刺：绕后换位
  tdm_a6: [{ type: 'displace', mode: 'pull', distance: 1, direction: 'toward' }], // 深海漩涡：拉拽 1 格
});

export function getGridEffectsForSkill(skillId) {
  return GRID_SKILL_EFFECTS[skillId] || [];
}

export function getGridShapeSpec(skill) {
  if (!skill) return { shape: 'single', range: Infinity };
  const override = SKILL_GRID_SHAPES[skill.id];
  if (override) return { ...override, range: override.range ?? skill.gridRange ?? Infinity };
  switch (skill.targetType) {
    case 'all_enemies':
      return { shape: 'all', range: skill.gridRange ?? Infinity };
    case 'front_row':
      return (skill.tags || []).includes('row_damage')
        ? { shape: 'row', range: skill.gridRange ?? Infinity }
        : { shape: 'front_row', range: skill.gridRange ?? Infinity };
    case 'row_enemies':
      return { shape: 'row', range: skill.gridRange ?? Infinity };
    case 'column_enemies':
      return { shape: 'column', range: skill.gridRange ?? Infinity };
    case 'back_row':
    case 'back_row_single':
      return { shape: 'back_row_single', range: skill.gridRange ?? Infinity };
    case 'same_column':
      return { shape: 'column', range: skill.gridRange ?? Infinity };
    case 'chain_enemies':
      return { shape: 'square', range: skill.gridRange ?? 6 };
    case 'single_enemy': {
      // 6×5 竖屏远程法术单体默认射程 6 格（+1，可从己方后排覆盖至敌方大部分目标，最远对角仍需走位）
      const defaultRange = skill.damageType === 'magic' ? 6 : Infinity;
      return { shape: skill.gridShape || 'single', range: skill.gridRange ?? defaultRange };
    }
    default:
      return { shape: skill.gridShape || 'single', range: skill.gridRange ?? Infinity };
  }
}

function unitsInCells(units, cells, targetSide) {
  const keySet = new Set(cells.map((c) => cellKey(c.row, c.col)));
  return units.filter((u) => u.side === targetSide && keySet.has(cellKey(u.row, u.col)));
}

function pickBackRowUnit(units, targetSide, casterFacing, preferredId) {
  const list = units.filter((u) => u.side === targetSide);
  if (!list.length) return null;
  const backRow = backRowOf(units, targetSide, casterFacing);
  const inBack = list.filter((u) => u.row === backRow);
  return inBack.find((u) => u.id === preferredId) || inBack[0] || null;
}

function withinRange(caster, unit, spec) {
  const range = spec?.range ?? Infinity;
  if (!Number.isFinite(range)) return true;
  return manhattan(caster, unit) <= range;
}

/**
 * 我方技能 → 网格目标。
 * 返回 { side:'enemy', targets: descriptor[], shape, primary, cells, anchor }
 */
export function resolveHeroGridTargets(combat, activeMembers, member, skill, preferredEnemyUid = null) {
  const units = collectUnits(combat, activeMembers);
  const caster = findUnit(units, 'hero', member.hero.id) || {
    side: 'hero', id: member.hero.id, row: 0, col: 0, facing: ALLY_FACING,
  };
  const spec = getGridShapeSpec(skill);
  const targetUnits = units.filter((u) => u.side === 'enemy');
  if (!targetUnits.length) return { side: 'enemy', targets: [], shape: spec.shape, primary: null, cells: [], anchor: null };

  const primaryRef = skill.targetType === 'back_row_single' || skill.targetType === 'back_row'
    ? null
    : combat._resolveHeroTarget(preferredEnemyUid, false);
  let primary = primaryRef ? findUnit(units, 'enemy', primaryRef.uid) : null;
  if (spec.shape === 'back_row_single' || spec.shape === 'back_column_single') {
    primary = pickBackRowUnit(units, 'enemy', caster.facing, preferredEnemyUid);
  }
  if (!primary) primary = targetUnits.find((u) => u.id === preferredEnemyUid) || targetUnits[0];
  // 若技能有有限射程且未指定明确目标，优先挑选射程内最近的敌人作为默认主目标
  if (Number.isFinite(spec.range) && primary && !withinRange(caster, primary, spec) && !preferredEnemyUid) {
    const inRange = targetUnits
      .filter((u) => withinRange(caster, u, spec))
      .sort((a, b) => manhattan(caster, a) - manhattan(caster, b));
    if (inRange.length) primary = inRange[0];
  }

  let targets = [];
  let anchor = primary ? { row: primary.row, col: primary.col } : null;
  let cells = [];
  switch (spec.shape) {
    case 'all':
      targets = targetUnits;
      break;
    case 'front_row':
    case 'front_column': {
      const row = frontRowOf(units, 'enemy', caster.facing);
      targets = targetUnits.filter((u) => u.row === row);
      anchor = targets[0] ? { row: targets[0].row, col: targets[0].col } : null;
      cells = targets.map((u) => ({ row: u.row, col: u.col }));
      break;
    }
    case 'back_row_single':
    case 'back_column_single':
      targets = primary ? [primary] : [];
      break;
    case 'front':
    case 'behind': {
      // 正面/身后：以施法者为原点，按朝向取前方/后方 N 格或 N 整排
      anchor = { row: caster.row, col: caster.col };
      cells = shapeCells(spec.shape, anchor, {
        facing: caster.facing,
        steps: spec.steps ?? 1,
        sameRow: spec.sameRow !== false,
      });
      targets = unitsInCells(units, cells, 'enemy');
      if (!targets.length && (spec.fallback === 'front_row' || spec.fallback === 'front_column')) {
        const row = frontRowOf(units, 'enemy', caster.facing);
        targets = targetUnits.filter((u) => u.row === row);
        cells = targets.map((u) => ({ row: u.row, col: u.col }));
      }
      if (!targets.length && primary) targets = [primary];
      break;
    }
    case 'single':
      targets = primary ? [primary] : [];
      cells = primary ? [{ row: primary.row, col: primary.col }] : [];
      break;
    case 'cross':
    case 'square':
    case 'row':
    case 'column': {
      if (!primary) break;
      anchor = { row: primary.row, col: primary.col };
      cells = shapeCells(spec.shape, anchor, { facing: caster.facing });
      targets = unitsInCells(units, cells, 'enemy');
      if (!targets.length) targets = [primary];
      break;
    }
    default:
      targets = primary ? [primary] : [];
  }
  const rangeSpec = { range: spec.range };
  if (Number.isFinite(rangeSpec.range)) {
    const isSplashShape = spec.shape === 'cross' || spec.shape === 'square' || spec.shape === 'row' || spec.shape === 'column';
    if (isSplashShape) {
      if (!primary || !withinRange(caster, primary, rangeSpec)) {
        targets = [];
        cells = [];
      }
    } else {
      targets = targets.filter((t) => withinRange(caster, t, rangeSpec));
    }
  }
  if (!targets.length && primary && withinRange(caster, primary, rangeSpec)) targets = [primary];
  if ((!cells || !cells.length) && targets.length) cells = targets.map((t) => ({ row: t.row, col: t.col }));

  // 保持稳定顺序：主目标优先，其余按格子（行、列）排序
  targets = [...new Map(targets.map((t) => [t.id, t])).values()].sort((a, b) => {
    if (a.id === primary?.id) return -1;
    if (b.id === primary?.id) return 1;
    return a.row - b.row || a.col - b.col;
  });
  return { side: 'enemy', targets, shape: spec.shape, primary, cells, anchor, range: spec.range };
}

/** 敌方技能 → 我方网格目标（返回成员对象 targets） */
export function resolveEnemyGridTargets(combat, activeMembers, enemy, skill, tauntSourceId = null) {
  const units = collectUnits(combat, activeMembers);
  const caster = findUnit(units, 'enemy', enemy.uid) || { side: 'enemy', id: enemy.uid, row: 0, col: 4, facing: ENEMY_FACING };
  const spec = getGridShapeSpec(skill);
  const targetUnits = units.filter((u) => u.side === 'hero');
  if (!targetUnits.length) return { side: 'hero', targets: [], shape: spec.shape, primary: null, cells: [], anchor: null };

  const preferBack = skill.targetType === 'back_row_single' || skill.targetType === 'back_row' || enemy.preferBackRow;
  let primary = null;
  if (spec.shape === 'back_row_single' || spec.shape === 'back_column_single') {
    primary = pickBackRowUnit(units, 'hero', caster.facing, null);
  } else if (spec.shape !== 'all') {
    const ref = combat._pickHeroTarget(activeMembers, preferBack, tauntSourceId);
    primary = ref ? findUnit(units, 'hero', ref.hero.id) : null;
  }

  let targets = [];
  let anchor = primary ? { row: primary.row, col: primary.col } : null;
  let cells = [];
  switch (spec.shape) {
    case 'all':
      targets = targetUnits;
      break;
    case 'front_row':
    case 'front_column': {
      const row = frontRowOf(units, 'hero', caster.facing);
      targets = targetUnits.filter((u) => u.row === row);
      anchor = targets[0] ? { row: targets[0].row, col: targets[0].col } : null;
      cells = targets.map((u) => ({ row: u.row, col: u.col }));
      break;
    }
    case 'back_row_single':
    case 'back_column_single':
      targets = primary ? [primary] : [];
      break;
    case 'front':
    case 'behind': {
      anchor = { row: caster.row, col: caster.col };
      cells = shapeCells(spec.shape, anchor, {
        facing: caster.facing,
        steps: spec.steps ?? 1,
        sameRow: spec.sameRow !== false,
      });
      targets = unitsInCells(units, cells, 'hero');
      if (!targets.length && primary) targets = [primary];
      break;
    }
    case 'single':
      targets = primary ? [primary] : [];
      cells = primary ? [{ row: primary.row, col: primary.col }] : [];
      break;
    case 'cross':
    case 'square':
    case 'row':
    case 'column': {
      if (!primary) break;
      anchor = { row: primary.row, col: primary.col };
      cells = shapeCells(spec.shape, anchor, { facing: caster.facing });
      targets = unitsInCells(units, cells, 'hero');
      if (!targets.length) targets = [primary];
      break;
    }
    default:
      targets = primary ? [primary] : [];
  }
  targets = [...new Map(targets.map((t) => [t.id, t])).values()].sort((a, b) => {
    if (a.id === primary?.id) return -1;
    if (b.id === primary?.id) return 1;
    return a.row - b.row || a.col - b.col;
  });
  if ((!cells || !cells.length) && targets.length) cells = targets.map((t) => ({ row: t.row, col: t.col }));
  return { side: 'hero', targets: targets.map((u) => u.member || activeMembers.find((m) => m.hero.id === u.id)).filter(Boolean), shape: spec.shape, primary, cells, anchor };
}

/** 针对我方目标的「身后同行」筛选（如骑士援护）；无命中时返回 [] 交给调用方回退 */
export function alliesBehindCaster(combat, activeMembers, member, { steps = 1, sameRow = true } = {}) {
  const units = collectUnits(combat, activeMembers);
  const caster = findUnit(units, 'hero', member.hero.id);
  if (!caster) return [];
  const cells = shapeCells('behind', caster, { facing: caster.facing, steps, sameRow });
  const keySet = new Set(cells.map((c) => cellKey(c.row, c.col)));
  return activeMembers.filter((m) => m.hero.id !== member.hero.id && m.hero.alive && keySet.has(cellKey(getHeroPosition(combat, m).row, getHeroPosition(combat, m).col)));
}

// ==================== 轻位移：击退 / 拉拽 / 冲锋 / 换位 ====================

function directionVector(mode, direction, actor, target) {
  const dir = direction || (mode === 'push' ? 'away' : mode === 'pull' || mode === 'charge' ? 'toward' : null);
  const explicit = {
    up: { dr: -1, dc: 0 },
    down: { dr: 1, dc: 0 },
    left: { dr: 0, dc: -1 },
    right: { dr: 0, dc: 1 },
    forward: { dr: actor.facing, dc: 0 },
    backward: { dr: -actor.facing, dc: 0 },
  };
  if (explicit[dir]) return explicit[dir];
  const dr = (target?.row ?? 0) - (actor?.row ?? 0);
  const dc = (target?.col ?? 0) - (actor?.col ?? 0);
  // 推/冲锋默认沿 actor→target；拉拽默认沿 target→actor
  let sign;
  if (dir === 'toward') sign = mode === 'pull' ? -1 : 1;
  else if (dir === 'away') sign = mode === 'charge' ? -1 : 1;
  else sign = mode === 'pull' ? -1 : 1;
  let sdr = Math.sign(dr) * sign;
  let sdc = Math.sign(dc) * sign;
  if (!sdr && !sdc) {
    return { dr: actor.facing || ALLY_FACING, dc: 0 };
  }
  // 6×5 竖屏对峙主轴：行列差绝对值更大者；相同则优先纵向（推向敌后墙 / 拉向我方）
  if (Math.abs(dr) >= Math.abs(dc)) return { dr: sdr, dc: 0 };
  return { dr: 0, dc: sdc };
}

/**
 * 计算并（默认）应用一次强制位移。
 * spec: { actorSide, actorId, targetSide, targetId, mode:'push'|'pull'|'charge'|'swap', distance=1, direction }
 * 返回 { ok, mode, moved:[{side,id,from,to}], displaced:{side,id,from,to}, collided:{side,id,row,col,blocker}|null, path }
 * dryRun=true 时不写回坐标（用于 UI 落点预览）。
 */
export function resolveDisplacement(combat, activeMembers, spec, { dryRun = false } = {}) {
  const { actorSide, actorId, targetSide, targetId, mode = 'push', distance = 1, direction = null } = spec || {};
  const units = collectUnits(combat, activeMembers);
  const actor = findUnit(units, actorSide, actorId);
  const target = findUnit(units, targetSide, targetId);
  if (!actor || !target) return { ok: false, reason: '位移单位不存在或已阵亡' };
  if (actor.side === target.side) return { ok: false, reason: '只能对敌方单位位移' };

  const moved = [];
  const applyPos = (unit, row, col) => {
    const from = { row: unit.row, col: unit.col };
    if (from.row === row && from.col === col) return;
    unit.row = row;
    unit.col = col;
    moved.push({ side: unit.side, id: unit.id, from, to: { row, col } });
    if (!dryRun) setUnitPosition(combat, unit, row, col);
  };

  if (mode === 'swap') {
    const aFrom = { row: actor.row, col: actor.col };
    const tFrom = { row: target.row, col: target.col };
    applyPos(actor, tFrom.row, tFrom.col);
    applyPos(target, aFrom.row, aFrom.col);
    return {
      ok: true, mode, moved,
      displaced: { side: target.side, id: target.id, from: tFrom, to: aFrom },
      collided: null,
    };
  }

  const mover = mode === 'charge' ? actor : target;
  const anchor = mode === 'charge' ? target : actor;
  const vec = directionVector(mode, direction, actor, target);
  const occupied = new Map();
  for (const u of units) {
    if (u.id === mover.id && u.side === mover.side) continue;
    occupied.set(cellKey(u.row, u.col), u);
  }
  const maxSteps = Math.max(0, Math.min(4, Math.floor(distance ?? 1)));
  let cur = { row: mover.row, col: mover.col };
  const from = { ...cur };
  const path = [{ ...cur }];
  let collided = null;
  let steps = 0;
  for (let i = 0; i < maxSteps; i++) {
    const next = { row: cur.row + vec.dr, col: cur.col + vec.dc };
    if (!inBounds(next.row, next.col)) {
      collided = { side: mover.side, id: mover.id, row: cur.row, col: cur.col, blocker: null, wall: true };
      break;
    }
    const blocker = occupied.get(cellKey(next.row, next.col));
    if (blocker) {
      collided = { side: mover.side, id: mover.id, row: cur.row, col: cur.col, blocker: { side: blocker.side, id: blocker.id, row: blocker.row, col: blocker.col }, wall: false };
      break;
    }
    cur = next;
    steps++;
    path.push({ ...cur });
  }
  applyPos(mover, cur.row, cur.col);
  return {
    ok: true,
    mode,
    moved,
    displaced: { side: mover.side, id: mover.id, from, to: cur, steps },
    collided,
    path,
    direction: vec,
  };
}

/** 预览强制位移：不修改坐标 */
export function previewDisplacement(combat, activeMembers, spec) {
  return resolveDisplacement(combat, activeMembers, spec, { dryRun: true });
}

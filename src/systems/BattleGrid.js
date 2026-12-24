import { FIELD_SKILLS } from '../data/fieldPaths.js';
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

/** 查询某坐标是否处于任意有效烟雾弹区域内 */
export function isCellInSmoke(c, row, col) {
  if (!c?.smokeZones?.length || !inBounds(row, col)) return false;
  return c.smokeZones.some(
    (z) => z.remainingTurns > 0 && z.cells.some((p) => p.row === row && p.col === col)
  );
}

/** 查询我方英雄当前是否处于隐身状态（自身隐身 或 处于烟雾弹九宫格内） */
export function isHeroStealthed(c, member) {
  if (!c || !member?.hero?.alive) return false;
  const rt = c.heroRuntime?.[member.hero.id];
  if (rt?.stealthSelf) return true;
  if (c.statusSystem?.hasStatus(member.hero.id, 'stealth')) return true;
  const pos = getHeroPosition(c, member);
  return isCellInSmoke(c, pos.row, pos.col);
}

/** 查询敌方单位当前是否处于烟雾隐身内 */
export function isEnemyStealthed(c, enemy) {
  if (!c || !enemy?.alive) return false;
  return isCellInSmoke(c, enemy.gridRow, enemy.gridCol);
}


function requiresVisibleTarget(spec) {
  return ['single', 'back_row_single', 'back_column_single'].includes(spec.shape);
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
  for(const t of combat.terrain||[])if(t.kind==='volcano')
    out.push({side:'obstacle',id:'volcano:'+cellKey(t.row,t.col),row:t.row,col:t.col,ref:t});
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
    if (rt?.moveUsed || rt?.field?.immobile) return [];
    const radius=rt?.field?.moveRange||1;
    if(radius>1 || rt?.field?.followUp==='side') return allCells().filter(p=>manhattan(p,unit)<=radius &&
      (!rt.field.followUp || rt.field.followUp!=='side'||p.row===unit.row)&&!unitAtCell(units,p.row,p.col));
  } else {
    const enemy = combat.enemies?.find((e) => e.uid === id);
    if (enemy?.moveUsed || combat.fieldRooted?.(unit)) return [];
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
  const f=side==='hero'?getHeroRuntime(combat,unit.member)?.field:null;
  if(f?.immobile || side==='enemy'&&combat.fieldRooted?.(unit) || f?.followUp==='side'&&toRow!==unit.row)
    return {ok:false,reason:'移动受限'};
  if (manhattan(unit, { row: toRow, col: toCol }) > (f?.moveRange||1)) return { ok: false, reason: '每次只能上下左右移动 1 格' };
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
    case 'front_1x3': {
      // 身前 1×3 横向弧面（正前方 1 格及其左右各 1 格）
      const r = row + facing;
      add(r, col - 1);
      add(r, col);
      add(r, col + 1);
      break;
    }
    case 'front_arc': {
      // 身前半圈 5 格（正前方一排左中右 3 格 + 自身左右各 1 格，不含自身）
      const r = row + facing;
      add(r, col - 1);
      add(r, col);
      add(r, col + 1);
      add(row, col - 1);
      add(row, col + 1);
      break;
    }
    case 'row_1x3': {
      // 目标所在 1×3 横排（目标格及其左右各 1 格）
      add(row, col - 1);
      add(row, col);
      add(row, col + 1);
      break;
    }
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
  // 圣盾骑士新三流派技能
  sk_s1: { shape: 'single', range: 2 }, // 盾牌猛击：近战 2 格
  sk_s3: { shape: 'cross', range: Infinity }, // 圣光爆破：引爆友方护盾造成十字法伤
  sk_s4: { shape: 'square', range: Infinity }, // 充能气场：周围一圈 3×3
  sk_i3: { shape: 'single', range: 4 }, // 强制嘲讽：中距 4 格
  sk_i4: { shape: 'all', range: Infinity }, // 着装冲击：场上全体敌方
  sk_g1: { shape: 'front_1x3', range: Infinity }, // 圣光冲击：身前 1×3 格
  sk_g2: { shape: 'square', range: Infinity }, // 虚弱光环：自身周围八格 3×3
  // 其他职业技能
  // 暗影刺客新三流派技能
  sa_b1: { shape: 'single', range: 2 }, // 匕首连击：近战 2 格
  sa_b3: { shape: 'cross', range: 4 }, // 暗影突击：突进最多 3 格 + 落地十字
  sa_b4: { shape: 'single', range: 2 }, // 恩赐解脱：近战 2 格
  sa_t1: { shape: 'single', range: 2, rangeMetric: 'chebyshev' }, // 突进刺击：5×5 半径 2 格内闪击 + 瞬移背后
  sa_t3: { shape: 'square', range: Infinity }, // 烟雾弹：自身周围九宫格 3×3
  sa_t4: { shape: 'front_arc', range: 1, rangeMetric: 'chebyshev' }, // 终极一击：身前半圈 5 格 + 后撤 2 格
  sa_c1: { shape: 'single', range: 2 }, // 投掷苦无：2 格单体破甲禁暴
  sa_c4: { shape: 'row_1x3', range: 3 }, // 影杀：3 格内 1×3 横排 + 十字空位闪现
  tm_a2: { shape: 'square', range: 6 }, // 连锁闪电：远程 6 格（+1），目标周围 3×3
});

const SHAPE_LABELS = Object.freeze({
  single: '单体',
  cross: '十字',
  square: '九宫3×3',
  row: '整排',
  row_1x3: '横排1×3',
  column: '整列',
  front: '正面',
  front_1x3: '身前1×3',
  front_arc: '身前半圈',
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
  const shapeLabel = ({around:'九宫格',forward:'正前方',wall:'横向三格',dance:'多点穿梭',lane:'整行或整列',
    diamond:'菱形13格',area:'十字',blink:'绕背',flank:'锁定',tango:'折返',ray:'直线',empty:'指定空地',slide:'滑步',charge:'冲撞',line:'直线',ally:'友方',self:'自身',free:'免费行动'})[spec.shape] || SHAPE_LABELS[spec.shape] || '单体';
  const displaceLabel = fx
    ? fx.mode === 'swap'
      ? DISPLACE_LABELS.swap
      : `${DISPLACE_LABELS[fx.mode] || fx.mode}${fx.distance ?? 1}格`
    : '';
  const isComplex = spec.shape !== 'single' || Boolean(fx);
  return { range: spec.range, rangeLabel, shape: spec.shape, shapeLabel, displaceLabel, isComplex };
}

/** 列出从原点出发、距离 ≤ range 的全部合法棋盘格（支持 manhattan / chebyshev） */
export function cellsWithinRange(origin, range, metric = 'manhattan') {
  if (!origin || !inBounds(origin.row, origin.col)) return [];
  if (!Number.isFinite(range)) return allCells();
  const out = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      const dist =
        metric === 'chebyshev'
          ? Math.max(Math.abs(row - origin.row), Math.abs(col - origin.col))
          : Math.abs(row - origin.row) + Math.abs(col - origin.col);
      if (dist <= range) {
        out.push({ row, col });
      }
    }
  }
  return out;
}

export const HOSTILE_TARGET_TYPES = new Set([
  'single_enemy', 'all_enemies', 'front_row', 'back_row_single',
  'back_row', 'row_enemies', 'column_enemies', 'same_column', 'chain_enemies',
]);

/**
 * 检查英雄技能射程（纯查询）：
 * - 返回最近敌人距离、选中目标距离、射程内所有格与可命中敌人列表；
 * - 当没有敌人落入射程（或指定目标超出射程）时，给出清晰可读的中文原因提示。
 */
// 自动朝向相邻目标。斜角优先纵向，未点选时选择覆盖最多的半圈。
export function finisherArc(caster, enemies, preferredId) {
  const near = enemies.filter(u => chebyshev(u, caster) === 1);
  const aim = near.find(u => u.id === preferredId);
  if (preferredId && !aim) return {side:'enemy', shape:'front_arc', primary:null, targets:[], cells:[], anchor:null};
  const dirs = aim ? [[Math.sign(aim.row-caster.row), aim.row === caster.row ? Math.sign(aim.col-caster.col) : 0]]
    : [[-1,0],[1,0],[0,-1],[0,1]];
  return dirs.map(([dr,dc]) => {
    const cells = shapeCells('square', caster).filter(p =>
      (p.row !== caster.row || p.col !== caster.col) && (p.row-caster.row)*dr + (p.col-caster.col)*dc >= 0);
    const targets = unitsInCells(near, cells, 'enemy');
    return { dr, dc, cells, targets, primary: aim || targets[0] || null, anchor: {row:caster.row,col:caster.col}, shape:'front_arc', side:'enemy' };
  }).sort((a,b) => b.targets.length-a.targets.length)[0];
}

export function checkHeroSkillRange(combat, activeMembers, member, skill, preferredEnemyUid = null) {
  if(skill?.field)return fieldPreview(combat,activeMembers,member,skill,preferredEnemyUid).rangeInfo;
  const spec = getGridShapeSpec(skill);
  const range = spec?.range ?? Infinity;
  const units = collectUnits(combat, activeMembers);
  const caster = findUnit(units, 'hero', member?.hero?.id) || {
    side: 'hero', id: member?.hero?.id, row: 1, col: 1, facing: ALLY_FACING,
  };
  const direct = requiresVisibleTarget(spec);
  const enemies = units.filter(u => u.side === 'enemy' && (!direct || !isEnemyStealthed(combat,u.ref)));
  const isHostile = HOSTILE_TARGET_TYPES.has(skill?.targetType);

  if (skill?.id === 'sa_t4') {
    const cells = shapeCells('square', caster).filter(p => p.row !== caster.row || p.col !== caster.col);
    const ids = unitsInCells(enemies,cells,'enemy').map(u => u.id);
    const ok = preferredEnemyUid ? ids.includes(preferredEnemyUid) : ids.length > 0;
    return { ok, anyInRange: !!ids.length, targetInRange: ok, inRangeCells: cells, inRangeEnemyIds: ids,
      range:1, caster, reason: ok ? null : '终极一击需要相邻敌人' };
  }
  if (isHostile && direct && (!enemies.length || (preferredEnemyUid && !enemies.some(u=>u.id===preferredEnemyUid)))) {
    const reachable = enemies.filter(u=>withinRange(caster,u,spec));
    return {ok:false, anyInRange:!!reachable.length, targetInRange:false, range,
      inRangeEnemyIds:reachable.map(u=>u.id),inRangeCells:cellsWithinRange(caster,range,spec.rangeMetric),
      reason:'目标隐身或已离场，无法直接指定'};
  }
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

  const metric = spec?.rangeMetric || skill?.rangeMetric || 'manhattan';
  const distFn = (a, b) =>
    metric === 'chebyshev'
      ? Math.max(Math.abs(a.row - b.row), Math.abs(a.col - b.col))
      : manhattan(a, b);
  const dists = enemies.map((e) => ({ unit: e, dist: distFn(caster, e) }));
  const minDist = Math.min(...dists.map((d) => d.dist));
  const inRangeEnemies = dists.filter((d) => d.dist <= range).map((d) => d.unit);
  const inRangeEnemyIds = inRangeEnemies.map((u) => u.id);
  const inRangeCells = cellsWithinRange(caster, range, metric);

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
  fl_b3:[{type:'displace',mode:'push',distance:1}],
  gd_w2:[{type:'displace',mode:'push',distance:1}],
  td_s1:[{type:'displace',mode:'pull',distance:1}],
});

export function getGridEffectsForSkill(skillId) {
  return GRID_SKILL_EFFECTS[skillId] || [];
}

export function getGridShapeSpec(skill) {
  if (!skill) return { shape: 'single', range: Infinity };
  if(skill.field)return {shape:skill.gridShape,range:skill.gridShape==='all'?Infinity:skill.gridRange};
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
  const dist =
    spec?.rangeMetric === 'chebyshev'
      ? Math.max(Math.abs(caster.row - unit.row), Math.abs(caster.col - unit.col))
      : manhattan(caster, unit);
  return dist <= range;
}

/**
 * 我方技能 → 网格目标。
 * 返回 { side:'enemy', targets: descriptor[], shape, primary, cells, anchor }
 */
export function resolveHeroGridTargets(combat, activeMembers, member, skill, preferredEnemyUid = null) {
  if(skill?.field){
    const plan=fieldPreview(combat,activeMembers,member,skill,preferredEnemyUid);
    const all=collectUnits(combat,activeMembers);
    const targets=(plan.targets||[]).map(t=>findUnit(all,t.side,t.id)).filter(Boolean);
    return {side:'enemy',targets,shape:plan.shape,primary:targets.find(t=>t.id===plan.targetUid)||targets[0]||null,
      cells:plan.cells||[],anchor:plan.center||null,allies:plan.allies||[]};
  }
  const units = collectUnits(combat, activeMembers);
  const caster = findUnit(units, 'hero', member.hero.id) || {
    side: 'hero', id: member.hero.id, row: 0, col: 0, facing: ALLY_FACING,
  };
  const spec = getGridShapeSpec(skill);
  const direct = requiresVisibleTarget(spec);
  const targetUnits = units.filter(u=>u.side==='enemy' && (!direct || !isEnemyStealthed(combat,u.ref)));
  if (direct && preferredEnemyUid && !targetUnits.some(u=>u.id===preferredEnemyUid))
    return {side:'enemy',targets:[],shape:spec.shape,primary:null,cells:[],anchor:null};
  if (!targetUnits.length) return { side: 'enemy', targets: [], shape: spec.shape, primary: null, cells: [], anchor: null };

  if (skill.id === 'sa_t4') return finisherArc(caster, targetUnits, preferredEnemyUid);
  const primaryRef = skill.targetType === 'back_row_single' || skill.targetType === 'back_row'
    ? null
    : combat._resolveHeroTarget(preferredEnemyUid, false);
  let primary = primaryRef ? findUnit(units, 'enemy', primaryRef.uid) : null;
  if (spec.shape === 'back_row_single' || spec.shape === 'back_column_single') {
    primary = pickBackRowUnit(targetUnits, 'enemy', caster.facing, preferredEnemyUid);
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
    case 'front_1x3': {
      anchor = { row: caster.row, col: caster.col };
      cells = shapeCells('front_1x3', anchor, { facing: caster.facing });
      targets = unitsInCells(units, cells, 'enemy');
      break;
    }
    case 'front_arc': {
      anchor = { row: caster.row, col: caster.col };
      cells = shapeCells('front_arc', anchor, { facing: caster.facing });
      targets = unitsInCells(units, cells, 'enemy');
      break;
    }
    case 'row_1x3': {
      if (!primary) break;
      anchor = { row: primary.row, col: primary.col };
      cells = shapeCells('row_1x3', anchor, { facing: caster.facing });
      targets = unitsInCells(units, cells, 'enemy');
      if (!targets.length) targets = [primary];
      break;
    }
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
  const rangeSpec = { range: spec.range, rangeMetric: spec.rangeMetric };
  if (Number.isFinite(rangeSpec.range)) {
    const isSplashShape = spec.shape === 'cross' || spec.shape === 'square' || spec.shape === 'row' || spec.shape === 'row_1x3' || spec.shape === 'column';
    if (isSplashShape) {
      if (!primary || !withinRange(caster, primary, rangeSpec)) {
        targets = [];
        cells = [];
      }
    } else {
      targets = targets.filter((t) => withinRange(caster, t, rangeSpec));
    }
  }
  if (spec.shape !== 'front_1x3' && !targets.length && primary && withinRange(caster, primary, rangeSpec)) targets = [primary];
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
  const targetUnits = units.filter(u=>u.side==='hero' && (!requiresVisibleTarget(spec) || !isHeroStealthed(combat,u.member)));
  if (!targetUnits.length) return { side: 'hero', targets: [], shape: spec.shape, primary: null, cells: [], anchor: null };

  const preferBack = skill.targetType === 'back_row_single' || skill.targetType === 'back_row' || enemy.preferBackRow;
  let primary = null;
  if (spec.shape === 'back_row_single' || spec.shape === 'back_column_single') {
    primary = targetUnits.find(u => u.id === tauntSourceId)
      || pickBackRowUnit(targetUnits, 'hero', caster.facing, null);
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
  if ((mode!=='charge'&&combat.fieldRooted?.(target)) || (mode==='swap'&&combat.fieldRooted?.(actor)))
    return {ok:false,reason:'免疫强制位移'};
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

// 共享选格逻辑用于射程、预览、AI 与正式施法。只读取位置，不改变棋盘。
export const pos = ({row,col})=>({row,col});
export const same = (a,b)=>a.row===b.row && a.col===b.col;
export const contains = (cells,p)=>cells.some(q=>same(q,p));
export function step(a,b,sign=1) {
  const x=b.row-a.row, y=b.col-a.col;
  return Math.abs(x)>=Math.abs(y) ? {row:a.row+sign*Math.sign(x),col:a.col}
    : {row:a.row,col:a.col+sign*Math.sign(y)};
}
const unique = cells=>cells.filter((p,i)=>cells.findIndex(q=>same(p,q))===i);
const describe = ({side,id,row,col})=>({side,id,row,col});
const linesUp = (a,b)=>a.row===b.row || a.col===b.col;

// A request may be a unit id or a board position with optional axis, waypoints and secondary target.
export function fieldPreview(c,members,m,skill,request=null) {
  const id=skill.id, {path,shape,range:base}=FIELD_SKILLS[id];
  const rt=getHeroRuntime(c,m)||{}, f=rt.field||{};
  const units=collectUnits(c,members), me=units.find(u=>u.id===m.hero.id);
  if (!me) return {ok:false,reason:'施法者已离场',rangeInfo:{ok:false,anyInRange:false,targetInRange:false}};
  const enemies=units.filter(u=>u.side==='enemy'), friends=units.filter(u=>u.side==='hero');
  const board=allCells(), empty=p=>!unitAtCell(units,p.row,p.col);
  const light=f.light && ['slide','blink','dance'].includes(shape);
  const range=shape==='all'?Infinity:base+(base && (light || f.shell || (path==='fl_b'&&!rt.movedThisTurn)) ? 1:0);
  const fixed=!base || ['forward','charge'].includes(shape);
  let options=fixed?[me]:board.filter(p=>manhattan(p,me)<=range);
  const direct=['single','blink','flank','tango','line','ahead'].includes(shape);
  const adjacent=p=>shapeCells('cross',p).filter(empty);
  if (direct) options=enemies.filter(u=>!isEnemyStealthed(c,u.ref) && contains(options,u)
    && (shape!=='line'||linesUp(me,u)) && (shape!=='ahead'||(me.col===u.col&&me.row>u.row))
    && (shape!=='flank'||u.ref.marks?.lock?.owner===me.id)
    && (id!=='fl_i2'||u.ref.marks?.burn)
    && (!['blink','flank','tango'].includes(shape)||adjacent(u).length)
    && (id!=='gd_h3'||manhattan(u,me)===1||empty(step(u,me))));
  if (shape==='ally') options=friends.filter(u=>contains(options,u));
  if (shape==='ray') options=options.filter(p=>linesUp(me,p)&&!same(p,me));
  if (['empty','dance','slide'].includes(shape)) options=options.filter(empty);
  const cellsInRange=options.map(pos);
  const fire=(c.terrain||[]).filter(t=>t.kind==='fire');
  if (id==='fl_s2'&&!fire.some(t=>manhattan(t,me)<=3) || id==='fl_s4'&&!fire.length) options=[];
  const asked=request?.points?.[0]||(typeof request==='string'?units.find(u=>u.id===request)||request:request);
  if (!fixed && asked!=null) options=options.filter(p=>typeof asked==='object'?same(p,asked):p.id===asked);
  const plans=[];
  for (const p of options) {
    let area=[p], points=[], axis=request?.axis||'row';
    const square=q=>shapeCells('square',q), cross=q=>shapeCells('cross',q);
    switch(shape) {
      case 'around': case 'square': area=square(p); break;
      case 'area': case 'cross': case 'ally': area=cross(p); break;
      case 'diamond': area=board.filter(q=>manhattan(q,p)<=2); break;
      case 'front': area=shapeCells('front_1x3',me); break;
      case 'forward': area=board.filter(q=>q.row<me.row&&me.row-q.row<=3&&Math.abs(q.col-me.col)<=(id==='wc_t4'?1:0)); break;
      case 'all': area=board; break;
      case 'wall': area=shapeCells('row_1x3',p); break;
      case 'lane': area=shapeCells(axis==='column'?'column':'row',p); break;
      case 'ray': area=board.filter(q=>manhattan(me,q)<=range&&!same(me,q)&&same(step(me,q),step(me,p))&&linesUp(me,q)); break;
      case 'empty': if(id==='wc_t3'){points=[p];area=square(p);} else if(id==='gd_c2')points=[p];break;
      case 'charge': {
        for(let i=1;i<=3&&i<=me.row;i++){
          const q={row:me.row-i,col:me.col}, u=unitAtCell(units,q.row,q.col);
          if(u && (u.side!=='enemy'||!adjacent(q).length||c.fieldRooted?.(u))) break;
          points.push(q);
        }
        area=unique([...points,...cross(points.at(-1)||me)]); break;
      }
      case 'slide': {
        const choices=enemies.filter(u=>manhattan(u,p)<=3&&!isEnemyStealthed(c,u.ref)&&(!request?.targetId||request.targetId===u.id));
        points=[p];area=choices.slice(0,1);if(!area.length) continue;break;
      }
      case 'dance': {
        points=request?.points || [p];
        if(!request) points=[p,...options.filter(q=>!same(q,p)&&enemies.some(e=>contains(square(q),e))).slice(0,2)];
        if(!points.length||points.length>3||points.some(q=>!contains(cellsInRange,q))||unique(points).length!==points.length) continue;
        area=unique(points.flatMap(square)); break;
      }
      case 'blink': case 'flank': case 'tango': {
        const spaces=adjacent(p).sort((a,b)=>manhattan(a,me)-manhattan(b,me));
        const rear=step(p,me,-1);
        if(shape==='flank'&&request?.landing&&!contains(spaces,request.landing)) continue;
        points=shape==='tango'?spaces.slice(0,3):[request?.landing&&shape==='flank'?request.landing:
          shape==='blink'&&contains(spaces,rear)?rear:spaces[0]];break;
      }
    }
    if(id==='gd_h3'&&manhattan(me,p)>1)points=[step(p,me)];
    if(['fl_i1','td_m4'].includes(id))area=cross(p);
    if(id==='fl_s4')area=unique(fire.flatMap(cross));
    if(id==='fl_s2')area=fire.filter(t=>manhattan(t,me)<=3).sort((a,b)=>manhattan(me,a)-manhattan(me,b)).slice(0,3);
    if(id==='wc_t2')area=square(me);
    if(id==='wc_t4')area=unique([...area,...cross(me)]);
    const targets=enemies.filter(u=>contains(area,u)), allies=friends.filter(u=>contains(area,u));
    if(!targets.length && ['front','forward','around','cross','ray','charge'].includes(shape)) continue;
    const score=targets.length*10 + (['td_m2','td_m3','td_s4','td_s2'].includes(id)?allies.length*3:0)
      + (targets.some(t=>same(t,p))?1:0) - manhattan(me,p)*.01;
    plans.push({score,areaCells:area.map(pos),targets:targets.map(describe),allies:allies.map(describe),center:pos(p),points:points.map(pos),targetUid:direct?p.id:targets[0]?.id});
  }
  const plan=plans.sort((a,b)=>b.score-a.score)[0];
  const inRangeEnemyIds=enemies.filter(e=>contains(cellsInRange,e)).map(u=>u.id);
  const effect=getGridEffectsForSkill(id)[0];
  const displacement=plan&&effect?previewDisplacement(c,members,{actorSide:'hero',actorId:me.id,targetSide:'enemy',targetId:plan.targetUid,...effect})
    :plan?.points.length?{path:[pos(me),...plan.points],moved:[]}:null;
  const far=direct&&asked!=null&&!plan;
  const reason=far?'距离不够或目标不合法':'该位置没有合法目标或落点';
  const rangeInfo={ok:!!plan,range,reason:plan?'':reason,anyInRange:!!plan,targetInRange:!!plan,inRangeCells:cellsInRange,inRangeEnemyIds};
  return {ok:!!plan,reason:plan?'':reason,code:plan?undefined:far?'target_out_of_range':'no_target',meta:describeSkillGridMeta(skill),
    skillId:id,shape,caster:pos(me),...rangeInfo,rangeInfo,cells:plan?.areaCells||[],...plan,
    displacement};
}

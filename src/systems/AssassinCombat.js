/**
 * ============================================================================
 * 暗影刺客战斗引擎（放血流 / 刺杀流 / 分身流）
 * ----------------------------------------------------------------------------
 * 重点保障：
 * 1. 放血流：深度切割（当前生命 5% 流血最多 5 层刷新 3 回合）、快手如风（同目标 3 连伤全技能 CD-1）、
 *    蓄势待发（未移动延长 1 回合）、暗影突击（最多突进 3 格 + 落地十字 2 段）、恩赐解脱（3 段 + 每层流血 +5%）。
 * 2. 刺杀流：暗夜猎手（隐身每回合 +1 猎手、非隐身 -1 猎手，每层 +10% 暴击/+35% 爆伤）、
 *    遁入阴影（脱战 1 回合且周围八格无敌自动隐身）、突进刺击（5×5 闪击 + 瞬移至目标背后）、
 *    刺杀技巧（仅限隐身释放，+1 猎手无视被动上限）、烟雾弹（九宫 3×3 持续 2 回合全员隐身）、
 *    终极一击（身前半圈 5 格，1/2/3 层 120%/160%/220%，耗尽猎手后撤 2 格）。
 * 3. 分身流：影流分身（常驻实体分身 50% 攻击和生命上限可被选中，阵亡 10 回合复活冷却）、
 *    暗影标记（每次伤叠 1 层上限 3 层，每层分身/影子增伤 +10%）、
 *    投掷苦无（90% 伤 50% 穿甲不可暴击）、刺客本能（本体物攻双防+15%/影身攻击与实体生命+30% 2 回合，分身阵亡时复活 CD-3）、
 *    突袭（前方 2 格投射 15% 攻击无血量不可选中暗影幻象，持续 2 回合，支持多影并存并各自独立到期消失）、
 *    影杀（3 格内 1×3 横排 150% + 闪现目标十字空位，命中满 3 层暗影标记立即刷新突袭 CD）。
 * ============================================================================
 */
import { assassinCore } from '../data/assassin.js';
import { BALANCE_CONSTANTS, calcDamage } from '../data/formulas.js';
import { clamp } from '../core/NumberUtils.js';
import { Events } from '../core/EventBus.js';
import {
  ALLY_FACING,
  GRID_COLS,
  GRID_ROWS,
  cellKey,
  collectUnits,
  isHeroStealthed, isEnemyStealthed,
  resolveHeroGridTargets,
  checkHeroSkillRange,
  getHeroPosition,
  inBounds,
  manhattan,
  shapeCells,
  unitAtCell,
} from './BattleGrid.js';
import { computeEnemyDebuffModifiers, computeHeroRuntimeModifiers } from './BattleEffects.js';

const isAssassin = (m) => m?.hero?.characterId === 'shadow_assassin';
const statsOf = (c, m) => c.statSystem.getHeroStats(m.hero.id);
const rtOf = (c, m) => c._ensureRuntime(m.hero.id);

function skillLvScale(hero, skillId) {
  const lv = Math.max(1, hero?.skillLevels?.[skillId] || 1);
  return 1 + 0.06 * (lv - 1);
}

function note(c, m, text, amount = 0, kind = 'buff') {
  c._turnActions?.push({
    kind,
    targetSide: 'hero',
    targetId: m.hero.id,
    targetName: m.hero.name,
    note: text,
    amount,
  });
}

function chebyshev(a, b) {
  return Math.max(Math.abs(a.row - b.row), Math.abs(a.col - b.col));
}

// 保持存活分身血量比例。每次从基础上限重算，重复激活不叠加。
function syncCloneHealth(c, ownerId, active) {
  for (const sh of getOwnerShadows(c, ownerId)) {
    if (sh.kind !== 'clone') continue;
    const maxHp = Math.round(sh.baseMaxHp * (active ? 1.3 : 1));
    sh.hp = Math.max(1, Math.round(sh.hp * maxHp / sh.maxHp));
    sh.maxHp = maxHp;
  }
}

export { isCellInSmoke, isHeroStealthed, isEnemyStealthed } from './BattleGrid.js';
/** 获取暗影刺客实时战斗加成（猎手暴击/爆伤 + 刺客本能 +15% 全属性） */
export function getAssassinStatModifiers(hero, rt) {
  if (!hero || hero.characterId !== 'shadow_assassin' || !rt) {
    return { atkPct: 0, defPct: 0, magicDefPct: 0, critRateFlat: 0, critDmgFlat: 0 };
  }
  const core = assassinCore(hero);
  let atkPct = 0;
  let defPct = 0;
  let magicDefPct = 0;
  let critRateFlat = 0;
  let critDmgFlat = 0;

  if (core === 'sa_stealth_core') {
    const stacks = clamp(rt.hunterStacks || 0, 0, 3);
    critRateFlat += stacks * 0.10;
    critDmgFlat += stacks * 0.35;
  }
  if (core === 'sa_clone_core' && (rt.instinctTurns || 0) > 0) {
    atkPct += 0.15;
    defPct += 0.15;
    magicDefPct += 0.15;
  }
  return { atkPct, defPct, magicDefPct, critRateFlat, critDmgFlat };
}

/** 查询场上某暗影刺客当前存活的影身列表（分身 + 幻象） */
export function getOwnerShadows(c, ownerId) {
  return (c?.shadowUnits || []).filter(
    (s) => s.ownerId === ownerId && (s.kind === 'clone' ? s.alive && s.hp > 0 : s.remainingTurns > 0)
  );
}

/** 清理已到期或阵亡的分身与暗影幻象（含本体阵亡保护），确保不残留幽灵单位 */
export function cleanupAssassinFieldEffects(c, activeMembers = []) {
  if (!c) return;
  const aliveHeroIds = new Set(
    (activeMembers || []).filter((m) => m?.hero?.alive).map((m) => m.hero.id)
  );
  const beforeShadows = (c.shadowUnits || []).length;
  c.shadowUnits = (c.shadowUnits || []).filter((s) => {
    if (aliveHeroIds.size > 0 && !aliveHeroIds.has(s.ownerId)) return false;
    if (s.kind === 'clone') return Boolean(s.alive && s.hp > 0);
    return (s.remainingTurns || 0) > 0;
  });
  const beforeSmoke = (c.smokeZones || []).length;
  c.smokeZones = (c.smokeZones || []).filter((z) => (z.remainingTurns || 0) > 0 && (!activeMembers.length || aliveHeroIds.has(z.ownerId)));
  if (c.shadowUnits.length !== beforeShadows || c.smokeZones.length !== beforeSmoke) {
    c.gridRevision = (c.gridRevision || 0) + 1;
  }
}

/** 清空场上全部刺客召唤物与烟雾区域（换波/换关/撤退/切流派） */
export function clearAllAssassinFieldEffects(c) {
  if (!c) return;
  const had = (c.shadowUnits?.length || 0) > 0 || (c.smokeZones?.length || 0) > 0;
  c.shadowUnits = [];
  c.smokeZones = [];
  if (had) c.gridRevision = (c.gridRevision || 0) + 1;
}

/** 本体阵亡时立即清除其名下所有分身与影子 */
export function onAssassinOwnerDied(c, ownerId) {
  if (!c) return;
  const before = (c.shadowUnits?.length || 0) + (c.smokeZones?.length || 0);
  c.smokeZones = (c.smokeZones || []).filter(z=>z.ownerId !== ownerId);
  c.shadowUnits ||= [];
  c.shadowUnits = c.shadowUnits.filter((s) => s.ownerId !== ownerId);
  if (c.shadowUnits.length + c.smokeZones.length !== before) {
    c.gridRevision = (c.gridRevision || 0) + 1;
  }
}

/** 构造所有已占用格子集合（敌我存活单位 + 存活实体分身 + 可选排除已有幻象以尽量分散） */
function occupiedSet(c, activeMembers, includeIllusions = false) {
  const set = new Set();
  for (const u of collectUnits(c, activeMembers)) {
    set.add(cellKey(u.row, u.col));
  }
  for (const s of c.shadowUnits || []) {
    if (s.kind === 'clone' && s.alive && s.hp > 0) {
      set.add(cellKey(s.row, s.col));
    } else if (includeIllusions && s.kind === 'illusion' && s.remainingTurns > 0) {
      set.add(cellKey(s.row, s.col));
    }
  }
  return set;
}

/** 查找距离目标格最近的合法空格 */
function findNearestEmptyCell(c, activeMembers, preferredCells, fallbackOrigin, avoidIllusions = true) {
  const strictOcc = occupiedSet(c, activeMembers, avoidIllusions);
  for (const cell of preferredCells) {
    if (inBounds(cell.row, cell.col) && !strictOcc.has(cellKey(cell.row, cell.col))) {
      return { row: cell.row, col: cell.col };
    }
  }
  // 广度搜索全盘最近空格
  const candidates = [];
  for (let r = 0; r < GRID_ROWS; r++) {
    for (let col = 0; col < GRID_COLS; col++) {
      if (!strictOcc.has(cellKey(r, col))) {
        candidates.push({ row: r, col, d: manhattan(fallbackOrigin, { row: r, col }) });
      }
    }
  }
  if (candidates.length) {
    candidates.sort((a, b) => a.d - b.d || a.row - b.row || a.col - b.col);
    return { row: candidates[0].row, col: candidates[0].col };
  }
  if (avoidIllusions) {
    return findNearestEmptyCell(c, activeMembers, preferredCells, fallbackOrigin, false);
  }
  return null;
}

/** 召唤常驻实体分身（影流分身：继承本体 50% 属性，有生命值可被敌方选中） */
export function spawnPersistentClone(c, m, activeMembers) {
  if (!c || !m?.hero?.alive) return null;
  const st = statsOf(c, m);
  const rt = rtOf(c, m);
  if (!st) return null;
  // 场上同一刺客至多 1 名常驻实体分身
  const existing = (c.shadowUnits || []).find((s) => s.ownerId === m.hero.id && s.kind === 'clone' && s.alive && s.hp > 0);
  if (existing) return existing;

  const pos = getHeroPosition(c, m);
  const preferred = [
    { row: pos.row + ALLY_FACING, col: pos.col },
    { row: pos.row, col: pos.col - 1 },
    { row: pos.row, col: pos.col + 1 },
    { row: pos.row - ALLY_FACING, col: pos.col },
  ];
  const cell = findNearestEmptyCell(c, activeMembers, preferred, pos, true);
  if (!cell) return null;

  const baseMaxHp = Math.max(1, Math.round(st.maxHp * 0.50));
  const maxHp = Math.round(baseMaxHp * (rt.instinctTurns > 0 ? 1.30 : 1));
  c._shadowSeq = (c._shadowSeq || 0) + 1;
  const clone = {
    uid: `clone_${c._shadowSeq}`,
    kind: 'clone',
    name: '影流分身',
    ownerId: m.hero.id,
    ownerName: m.hero.name,
    ratio: 0.50,
    targetable: true,
    alive: true,
    hp: maxHp,
    baseMaxHp,
    maxHp,
    row: cell.row,
    col: cell.col,
    facing: ALLY_FACING,
    remainingTurns: Infinity,
    createdRound: c.round || 1,
    createdTurn: c.turnCount || 0,
  };
  c.shadowUnits = [...(c.shadowUnits || []), clone];
  rt.cloneRespawnTurns = 0;
  rt.resource = Math.min(3, getOwnerShadows(c, m.hero.id).length);
  c.gridRevision = (c.gridRevision || 0) + 1;
  c._recordGridEvent?.({ kind: 'summon', side: 'hero', id: clone.uid, to: { row: clone.row, col: clone.col }, label: '影流分身' });
  note(c, m, '召唤【影流分身】');
  return clone;
}

/** 召唤暗影幻象（突袭：前方 2 格处，15% 属性、无生命值、不可被选中，持续 2 回合，可多影共存） */
export function spawnShadowIllusion(c, m, activeMembers, duration = 2, ratio = 0.15) {
  if (!c || !m?.hero?.alive) return null;
  const rt = rtOf(c, m);
  const pos = getHeroPosition(c, m);
  const targetRow = clamp(pos.row + ALLY_FACING * 2, 0, GRID_ROWS - 1);
  const preferred = [
    { row: targetRow, col: pos.col },
    { row: targetRow, col: pos.col - 1 },
    { row: targetRow, col: pos.col + 1 },
    { row: clamp(pos.row + ALLY_FACING, 0, GRID_ROWS - 1), col: pos.col },
    { row: pos.row, col: pos.col - 1 },
    { row: pos.row, col: pos.col + 1 },
  ];
  const cell = findNearestEmptyCell(c, activeMembers, preferred, { row: targetRow, col: pos.col }, true);
  if (!cell) return null;

  c._shadowSeq = (c._shadowSeq || 0) + 1;
  const illusion = {
    uid: `shd_${c._shadowSeq}`,
    kind: 'illusion',
    name: '暗影幻象',
    ownerId: m.hero.id,
    ownerName: m.hero.name,
    ratio,
    targetable: false,
    alive: true,
    hp: null,
    maxHp: 0,
    row: cell.row,
    col: cell.col,
    facing: ALLY_FACING,
    remainingTurns: Math.max(1, duration),
    createdRound: c.round || 1,
    createdTurn: c.turnCount || 0,
  };
  c.shadowUnits = [...(c.shadowUnits || []), illusion];
  rt.resource = Math.min(3, getOwnerShadows(c, m.hero.id).length);
  c.gridRevision = (c.gridRevision || 0) + 1;
  c._recordGridEvent?.({ kind: 'summon', side: 'hero', id: illusion.uid, to: { row: illusion.row, col: illusion.col }, label: '暗影幻象' });
  note(c, m, `投射【暗影幻象】(${duration}回合)`);
  return illusion;
}

/** 敌方攻击常驻实体分身时的扣血与阵亡处理（阵亡立刻移出战场并进入 10 回合复活冷却） */
export function damageShadowClone(c, state, clone, rawDamage, enemy) {
  if (!clone || clone.kind !== 'clone' || !clone.alive) return null;
  const dmg = Math.max(1, Math.round(rawDamage));
  const actual = Math.min(clone.hp, dmg);
  clone.hp = Math.max(0, clone.hp - actual);
  c._turnActions?.push({
    kind: 'damage',
    targetSide: 'hero',
    targetId: clone.uid,
    targetName: clone.name,
    amount: actual,
    note: enemy?.name ? `${enemy.name}→影流分身` : '影流分身承伤',
  });
  if (clone.hp <= 0) {
    clone.alive = false;
    c.shadowUnits = (c.shadowUnits || []).filter((s) => s.uid !== clone.uid);
    const rt = c.heroRuntime?.[clone.ownerId];
    if (rt) {
      rt.cloneRespawnTurns = 10;
      rt.resource = Math.min(3, getOwnerShadows(c, clone.ownerId).length);
    }
    c.gridRevision = (c.gridRevision || 0) + 1;
    c._recordGridEvent?.({ kind: 'vanish', side: 'hero', id: clone.uid, from: { row: clone.row, col: clone.col }, label: '分身阵亡' });
  }
  return { damage: actual, killed: !clone.alive };
}

/** 战斗/波次开始时初始化暗影刺客状态（分身流开局自动召唤常驻影流分身） */
export function startAssassins(c, state, members) {
  c.smokeZones = [];
  c.shadowUnits = [];
  c._shadowSeq = 0;
  c._smokeSeq = 0;

  for (const m of (members || []).filter(isAssassin)) {
    const rt = rtOf(c, m);
    const core = assassinCore(m.hero);
    rt.bleedComboTarget = null;
    rt.bleedComboCount = 0;
    rt._pendingBleedCdr = 0;
    rt.hunterStacks = 0;
    rt.stealthSelf = false;
    rt.outOfCombatTurns = 0;
    rt.actedDamageThisTurn = false;
    rt.tookDamageSinceLastTurn = false;
    rt.movedThisTurn = false;
    rt.instinctTurns = 0;
    rt.cloneRespawnTurns = 0;
    rt.resource = 0;

    if (core === 'sa_clone_core' && m.hero.alive) {
      spawnPersistentClone(c, m, members);
    }
  }
}

/** 暗影刺客回合开始生命周期（烟雾倒计时、隐身/猎手层数、幻象独立倒计时与消失、分身复活） */
export function tickAssassin(rt, c, state, m) {
  if (!rt || !c || !m || !isAssassin(m) || !m.hero.alive) return;
  const core = assassinCore(m.hero);
  const activeMembers = c.party.getActiveMembers(state);
  rt.movedThisTurn = false;
  rt.actedDamageThisTurn = false;

  // 1. 递减本刺客投掷的烟雾弹剩余回合（非本回合新建的才递减），归零立即移除
  if (c.smokeZones?.length) {
    let changed = false;
    const kept = [];
    for (const z of c.smokeZones) {
      if (z.ownerId === m.hero.id && (z.createdTurn < (c.turnCount || 0) || z.createdRound < (c.round || 1))) {
        z.remainingTurns -= 1;
        changed = true;
      }
      if (z.remainingTurns > 0) kept.push(z);
      else changed = true;
    }
    c.smokeZones = kept;
    if (changed) c.gridRevision = (c.gridRevision || 0) + 1;
  }

  // 2. 流派专属回合开始结算
  if (core === 'sa_bleed_core') {
    rt.resource = clamp(rt.bleedComboCount || 0, 0, 3);
  } else if (core === 'sa_stealth_core') {
    if (isHeroStealthed(c, m)) {
      const next = Math.min(3, (rt.hunterStacks || 0) + 1);
      if (next > (rt.hunterStacks || 0)) note(c, m, `暗夜猎手 ${next}/3`);
      rt.hunterStacks = next;
    } else if ((rt.hunterStacks || 0) > 0) {
      rt.hunterStacks = Math.max(0, rt.hunterStacks - 1);
    }
    rt.resource = rt.hunterStacks || 0;
  } else if (core === 'sa_clone_core') {
    if ((rt.instinctTurns || 0) > 0) {
      rt.instinctTurns--;
      if (!rt.instinctTurns) syncCloneHealth(c, m.hero.id, false);
    }
    // 暗影幻象独立倒计时：仅对早于当前回合生成的幻象 -1，到期立刻移除！
    let shadowChanged = false;
    const keptShadows = [];
    for (const s of c.shadowUnits || []) {
      if (s.ownerId === m.hero.id && s.kind === 'illusion') {
        if (s.createdTurn < (c.turnCount || 0) || s.createdRound < (c.round || 1)) {
          s.remainingTurns -= 1;
          shadowChanged = true;
        }
        if (s.remainingTurns > 0) {
          keptShadows.push(s);
        } else {
          shadowChanged = true;
          c._recordGridEvent?.({ kind: 'vanish', side: 'hero', id: s.uid, from: { row: s.row, col: s.col }, label: '幻象消散' });
        }
      } else if (s.kind === 'clone' ? s.alive && s.hp > 0 : (s.remainingTurns || 0) > 0) {
        keptShadows.push(s);
      } else {
        shadowChanged = true;
      }
    }
    c.shadowUnits = keptShadows;
    if (shadowChanged) c.gridRevision = (c.gridRevision || 0) + 1;

    // 常驻影流分身阵亡冷却倒计时（10 回合结束后自动重新召唤）
    const hasClone = c.shadowUnits.some((s) => s.ownerId === m.hero.id && s.kind === 'clone' && s.alive && s.hp > 0);
    if (!hasClone) {
      if ((rt.cloneRespawnTurns || 0) > 0) {
        rt.cloneRespawnTurns = Math.max(0, rt.cloneRespawnTurns - 1);
      }
      if ((rt.cloneRespawnTurns || 0) <= 0) {
        spawnPersistentClone(c, m, activeMembers);
      }
    }
    rt.resource = Math.min(3, getOwnerShadows(c, m.hero.id).length);
  }
}

/** 放血流核心【快手如风】执行全技能 CD -1 */
function reduceAllAssassinCooldowns(c, m, rt, times = 1) {
  if (!rt || times <= 0) return;
  let reduced = 0;
  for (let i = 0; i < times; i++) {
    for (const sid of Object.keys(rt.skillCooldowns || {})) {
      if ((rt.skillCooldowns[sid] || 0) > 0) {
        rt.skillCooldowns[sid] = Math.max(0, rt.skillCooldowns[sid] - 1);
        reduced++;
      }
    }
  }
  if (reduced > 0) note(c, m, `快手如风·全技能CD-${times}`);
}

/** 技能写入基础冷却后结算延迟触发的快手如风 CD-1 */
export function flushAssassinPostCast(c, m, rt) {
  if (!m || !rt || !isAssassin(m)) return;
  if ((rt._pendingBleedCdr || 0) > 0) {
    const times = rt._pendingBleedCdr;
    rt._pendingBleedCdr = 0;
    reduceAllAssassinCooldowns(c, m, rt, times);
  }
}

/** 每次暗影刺客（或分身/影子）造成伤害后的统一联动钩子 */
export function onAssassinDealDamage(c, state, m, st, rt, enemy, { isShadow = false, deferCdr = false } = {}) {
  if (!m || !rt || !isAssassin(m)) return;
  const core = assassinCore(m.hero);

  if (!isShadow) {
    rt.actedDamageThisTurn = true;
    rt.outOfCombatTurns = 0;
    // 主动造成伤害打破自身隐身（处于烟雾区域内仍由烟雾实时维持隐身）
    if (rt.stealthSelf) {
      rt.stealthSelf = false;
      c.statusSystem.removeStatus(m.hero.id, 'stealth', { reason: 'broke_stealth' });
    }
  }

  // 放血流：被动【深度切割】每次造成伤害叠 1 层流血（5% 当前生命，上限 5 层，持续 3 回合刷新）；核心【快手如风】同目标 3 连伤全技能 CD-1
  if (core === 'sa_bleed_core' && !isShadow) {
    if (enemy?.alive) {
      c.statusSystem.applyStatus(enemy, 'bleed', {
        sourceUnitId: m.hero.id,
        casterStats: st,
        targetStats: enemy,
        duration: 3,
        currentHpPctPerStack: 0.05,
        guaranteed: true,
        skillName: '深度切割',
      });
    }
    if (enemy?.uid) {
      if (rt.bleedComboTarget === enemy.uid) {
        rt.bleedComboCount = (rt.bleedComboCount || 0) + 1;
      } else {
        rt.bleedComboTarget = enemy.uid;
        rt.bleedComboCount = 1;
      }
      if (rt.bleedComboCount >= 3) {
        rt.bleedComboCount = 0;
        if (deferCdr) {
          rt._pendingBleedCdr = (rt._pendingBleedCdr || 0) + 1;
        } else {
          reduceAllAssassinCooldowns(c, m, rt, 1);
        }
      }
      rt.resource = rt.bleedComboCount;
    }
  }

  // 分身流：核心【暗影标记】每次造成伤害（本体与分身/影子）叠加 1 层暗影标记（最多 3 层）
  if (core === 'sa_clone_core' && enemy?.alive) {
    c.statusSystem.applyStatus(enemy, 'shadow_mark', {
      sourceUnitId: m.hero.id,
      casterStats: st,
      targetStats: enemy,
      duration: 4,
      guaranteed: true,
      skillName: '暗影标记',
    });
  }
}

/** 暗影刺客承受敌方伤害时打断脱战计数 */
export function onAssassinDamageTaken(c, m) {
  if (!m || !isAssassin(m)) return;
  const rt = rtOf(c, m);
  rt.tookDamageSinceLastTurn = true;
  rt.outOfCombatTurns = 0;
}

/** 暗影刺客单次伤害统一结算（接入统一 calcDamage + DAMAGE_SCALE + 流血增伤 + 猎手暴击爆伤 + 禁暴） */
function dealAssassinHit(c, state, m, st, rt, enemy, {
  multiplier = 1.0,
  armorPen = 0,
  canCrit = true,
  bleedBonusPerStack = 0,
  skillName = '技能',
  isShadow = false,
  shadowRatio = 1.0,
  shadowLabel = '',
  deferCdr = true,
} = {}) {
  if (!enemy?.alive) return { damage: 0, isCrit: false };
  const rtMods = computeHeroRuntimeModifiers(rt, c.statusSystem, m.hero.id);
  const enemyDebuffs = computeEnemyDebuffModifiers(enemy, c.statusSystem);
  const saMods = getAssassinStatModifiers(m.hero, rt);
  const instinctShadowMul = isShadow && (rt.instinctTurns || 0) > 0 ? 1.30 : 1.0;

  let effAtk = Math.max(1, (st.atk || 1) * (1 + rtMods.atkPct) * (isShadow ? 1 : 1 + saMods.atkPct));
  if (isShadow) {
    effAtk = Math.max(1, effAtk * shadowRatio * instinctShadowMul);
  }

  const critRate = canCrit
    ? clamp((st.critRate || 0) + rtMods.critRateFlat + (isShadow ? 0 : saMods.critRateFlat), 0, BALANCE_CONSTANTS.MAX_CRIT_RATE)
    : 0;
  const critDmg = clamp((st.critDmg || 1.5) + (rtMods.critDmgFlat || 0) + (isShadow ? 0 : saMods.critDmgFlat), 1.2, 5.0);

  let extraMul = 1.0;
  if (bleedBonusPerStack > 0) {
    const bleedStacks = c.statusSystem.getStatusStacks(enemy.uid, 'bleed');
    extraMul *= 1 + bleedStacks * bleedBonusPerStack;
  }
  if (isShadow) {
    const shadowMarks = c.statusSystem.getStatusStacks(enemy.uid, 'shadow_mark');
    extraMul *= 1 + shadowMarks * 0.10;
  }

  const attacker = {
    ...st,
    atk: effAtk,
    critRate,
    critDmg,
    armorPen: clamp((st.armorPen || 0) + (armorPen || 0), 0, 0.85),
    lifesteal: isShadow ? 0 : (st.lifesteal || 0),
    damageType: 'physical',
  };
  const defender = {
    ...enemy,
    def: Math.max(0, (enemy.def || 0) * (1 - (enemyDebuffs.defDownPct || 0))),
    magicDef: Math.max(0, (enemy.magicDef ?? enemy.def ?? 0) * (1 - (enemyDebuffs.magicDefDownPct || 0))),
  };
  const res = calcDamage(
    attacker,
    defender,
    {
      skillMultiplier: multiplier,
      damageType: 'physical',
      attackerDmgMul: (m.formation?.dmgDealtMul || 1) * (1 + (rtMods.dmgAmp || 0)) * extraMul,
      defenderTakenMul: (enemy.formation?.dmgTakenMul || 1) * (1 + (enemyDebuffs.dmgTakenUpPct || 0)),
      attackerLevel: m.hero.level || 1,
      defenderLevel: enemy.level || 1,
    },
    c.rng
  );

  const {actual,absorbed,overkill} = c._applyEnemyDamage(state,enemy,res.damage,m.hero.id);
  if (res.lifestealHeal > 0 && !isShadow && m.hero.alive) {
    m.hero.hp = Math.min(st.maxHp, m.hero.hp + res.lifestealHeal);
  }
  c._turnActions?.push({
    kind: 'damage',
    targetSide: 'enemy',
    targetId: enemy.uid,
    targetName: enemy.name,
    amount: actual,
    absorbed, overkill,
    isCrit: res.isCrit,
    note: isShadow ? `${shadowLabel || '影身'}·${skillName}` : skillName,
  });
  c.bus?.emit(Events.COMBAT_SKILL, {
    source: 'hero',
    heroId: m.hero.id,
    heroName: isShadow ? (shadowLabel || '暗影幻象') : m.hero.name,
    target: enemy.name,
    targetId: enemy.uid,
    skillName,
    damage: actual + absorbed,
    damageType: 'physical',
    element: 'none',
    isCrit: res.isCrit,
  });

  if (enemy.hp <= 0 && enemy.alive) {
    c._handleEnemyKilled?.(state, enemy);
  }

  onAssassinDealDamage(c, state, m, st, rt, enemy, { isShadow, deferCdr });
  return { damage: actual + absorbed, isCrit: res.isCrit };
}

/** 暗影刺客回合结束钩子：刺杀流【遁入阴影】脱战检测 + 分身流所有在场分身/影子协同攻击 */
export function onAssassinTurnEnd(c, state, m, rt) {
  if (!c || !m || !rt || !isAssassin(m) || !m.hero.alive) return;
  const core = assassinCore(m.hero);
  const activeMembers = c.party.getActiveMembers(state);

  // 1. 刺杀流核心【遁入阴影】：脱战 1 回合且周围八格（3×3）无敌方单位 → 自动进入隐身
  if (core === 'sa_stealth_core') {
    if (!rt.actedDamageThisTurn && !rt.tookDamageSinceLastTurn) {
      rt.outOfCombatTurns = (rt.outOfCombatTurns || 0) + 1;
    } else {
      rt.outOfCombatTurns = 0;
    }
    rt.tookDamageSinceLastTurn = false;

    if (rt.outOfCombatTurns >= 1 && !rt.stealthSelf) {
      const pos = getHeroPosition(c, m);
      const hasAdjacentEnemy = (c.enemies || []).some(
        (e) => e.alive && chebyshev(pos, { row: e.gridRow, col: e.gridCol }) <= 1
      );
      if (!hasAdjacentEnemy) {
        rt.stealthSelf = true;
        c.statusSystem.applyStatus(m.hero, 'stealth', {
          sourceUnitId: m.hero.id,
          duration: 3,
          guaranteed: true,
          justApplied: true,
          skillName: '遁入阴影',
        });
        note(c, m, '遁入阴影·自动隐身');
      }
    }
  }

  // 2. 分身流协同攻击：场上全部存活实体分身与暗影幻象各进行 1 次协同暗影攻击
  if (core === 'sa_clone_core') {
    cleanupAssassinFieldEffects(c, activeMembers);
    const shadows = getOwnerShadows(c, m.hero.id);
    const st = statsOf(c, m);
    if (shadows.length > 0 && st) {
      for (const sh of shadows) {
        const aliveEnemies = (c.enemies || []).filter(e => e.alive && !isEnemyStealthed(c,e));
        if (!aliveEnemies.length) break;
        // 优先攻击暗影标记层数最高且距离最近的敌人
        const target = aliveEnemies.sort((a, b) => {
          const ma = c.statusSystem.getStatusStacks(a.uid, 'shadow_mark');
          const mb = c.statusSystem.getStatusStacks(b.uid, 'shadow_mark');
          if (mb !== ma) return mb - ma;
          return manhattan(sh, { row: a.gridRow, col: a.gridCol }) - manhattan(sh, { row: b.gridRow, col: b.gridCol });
        })[0];
        if (!target) break;
        dealAssassinHit(c, state, m, st, rt, target, {
          multiplier: 1.0,
          canCrit: true,
          skillName: sh.kind === 'clone' ? '分身斩击' : '幻象突刺',
          isShadow: true,
          shadowRatio: sh.ratio || (sh.kind === 'clone' ? 0.50 : 0.15),
          shadowLabel: sh.name,
          deferCdr: false,
        });
      }
    }
    rt.resource = Math.min(3, getOwnerShadows(c, m.hero.id).length);
  }
}

/** 施放暗影刺客 12 个流派专属技能 */
export function castAssassin(c, state, ctx, enemies) {
  const { member: m, rt, skill: s, heroStats: st, activeMembers } = ctx;
  const lvScale = skillLvScale(m.hero, s.id);
  let didAttack = false;
  let appliedDebuff = false;

  switch (s.id) {
    // ==================== 流派一：放血流 ====================
    case 'sa_b1': {
      // 匕首连击：连续造成 2 次 80% 物理伤害
      const target = enemies[0];
      if (target?.alive) {
        for (let i = 0; i < 2; i++) {
          if (!target.alive) break;
          dealAssassinHit(c, state, m, st, rt, target, {
            multiplier: 0.80 * lvScale,
            skillName: s.name,
            deferCdr: true,
          });
          didAttack = true;
          appliedDebuff = true;
        }
      }
      break;
    }
    case 'sa_b2': {
      // 蓄势待发：+25% 暴击率持续 1 回合；若本回合未发生移动，额外延长 1 回合（共 2 回合）
      const dur = rt.movedThisTurn ? 1 : 2;
      c.statusSystem.applyStatus(m.hero, 'crit_up', {
        sourceUnitId: m.hero.id,
        casterStats: st,
        targetStats: st,
        value: 0.25,
        duration: dur,
        guaranteed: true,
        justApplied: true,
        skillName: s.name,
      });
      note(c, m, dur > 1 ? '蓄势待发·未移动延至2回合(+25%暴)' : '蓄势待发(+25%暴·1回合)');
      break;
    }
    case 'sa_b3': {
      // 暗影突击：向前（朝目标或正前方）突进最多 3 格，落地横扫周围十字范围造成 2 段 60% 物理伤害
      const pos = getHeroPosition(c, m);
      const target = enemies[0] || (c.enemies || []).filter((e) => e.alive).sort((a, b) => manhattan(pos, { row: a.gridRow, col: a.gridCol }) - manhattan(pos, { row: b.gridRow, col: b.gridCol }))[0];
      const occ = occupiedSet(c, activeMembers, false);
      occ.delete(cellKey(pos.row, pos.col));

      // 选择最多 3 步内的最佳落脚格（优先朝目标方向，且落地十字能命中最多敌人）
      const reachable = [];
      let curRow = pos.row;
      let curCol = pos.col;
      const drPref = target ? Math.sign(target.gridRow - pos.row) : ALLY_FACING;
      const dcPref = target ? Math.sign(target.gridCol - pos.col) : 0;

      // 枚举距当前位置曼哈顿距离 1..3 的空格，且优先向前突进方向
      for (let r = 0; r < GRID_ROWS; r++) {
        for (let col = 0; col < GRID_COLS; col++) {
          const d = manhattan(pos, { row: r, col });
          if (d < 1 || d > 3) continue;
          if (occ.has(cellKey(r, col))) continue;
          // 必须属于向前/朝目标半平面（禁止往反方向逃跑）
          const forward = drPref !== 0 ? (r - pos.row) * drPref >= 0 : true;
          if (!forward) continue;
          const crossCells = shapeCells('cross', { row: r, col });
          const crossKeySet = new Set(crossCells.map((p) => cellKey(p.row, p.col)));
          const hitCount = (c.enemies || []).filter((e) => e.alive && crossKeySet.has(cellKey(e.gridRow, e.gridCol))).length;
          const distToTarget = target ? manhattan({ row: r, col }, { row: target.gridRow, col: target.gridCol }) : 0;
          const alignsCol = dcPref === 0 || (col - pos.col) * dcPref >= 0 ? 1 : 0;
          reachable.push({ row: r, col, d, hitCount, distToTarget, alignsCol });
        }
      }
      if (reachable.length > 0) {
        reachable.sort(
          (a, b) =>
            b.hitCount - a.hitCount ||
            a.distToTarget - b.distToTarget ||
            b.alignsCol - a.alignsCol ||
            b.d - a.d
        );
        curRow = reachable[0].row;
        curCol = reachable[0].col;
        if (curRow !== pos.row || curCol !== pos.col) {
          rt.gridRow = curRow;
          rt.gridCol = curCol;
          c.gridRevision = (c.gridRevision || 0) + 1;
          c._recordGridEvent?.({ kind: 'dash', side: 'hero', id: m.hero.id, from: pos, to: { row: curRow, col: curCol }, label: s.name });
        }
      }
      const crossSet = new Set(shapeCells('cross', { row: curRow, col: curCol }).map((p) => cellKey(p.row, p.col)));
      const hitList = (c.enemies || []).filter((e) => e.alive && crossSet.has(cellKey(e.gridRow, e.gridCol)));
      for (let hit = 0; hit < 2; hit++) {
        for (const e of hitList) {
          if (!e.alive) continue;
          dealAssassinHit(c, state, m, st, rt, e, {
            multiplier: 0.60 * lvScale,
            skillName: s.name,
            deferCdr: true,
          });
          didAttack = true;
          appliedDebuff = true;
        }
      }
      break;
    }
    case 'sa_b4': {
      // 恩赐解脱：3 连斩每段 90% 物理伤害；目标每层流血 +5% 本次技能伤害
      const target = enemies[0];
      if (target?.alive) {
        for (let i = 0; i < 3; i++) {
          if (!target.alive) break;
          dealAssassinHit(c, state, m, st, rt, target, {
            multiplier: 0.90 * lvScale,
            bleedBonusPerStack: 0.05,
            skillName: s.name,
            deferCdr: true,
          });
          didAttack = true;
          appliedDebuff = true;
        }
      }
      break;
    }

    // ==================== 流派二：刺杀流 ====================
    case 'sa_t1': {
      // 突进刺击：向半径 2 格（5×5）内敌人闪击 120% 物理伤害，并瞬移至目标背后
      const target = enemies[0];
      if (target?.alive) {
        const from = getHeroPosition(c, m);
        dealAssassinHit(c, state, m, st, rt, target, {
          multiplier: 1.20 * lvScale,
          skillName: s.name,
          deferCdr: true,
        });
        didAttack = true;
        // 目标背后：敌方朝向为向下 (+1)，背后为 row - 1（若越界或被占，顺次尝试左右/前方空格）
        const behindRow = target.gridRow - 1;
        const preferred = [
          { row: behindRow, col: target.gridCol },
          { row: target.gridRow, col: target.gridCol - 1 },
          { row: target.gridRow, col: target.gridCol + 1 },
          { row: target.gridRow + 1, col: target.gridCol },
        ];
        const occ = occupiedSet(c, activeMembers, false);
        occ.delete(cellKey(from.row, from.col));
        const dest = preferred.find((p) => inBounds(p.row, p.col) && !occ.has(cellKey(p.row, p.col)));
        if (dest) {
          rt.gridRow = dest.row;
          rt.gridCol = dest.col;
          c.gridRevision = (c.gridRevision || 0) + 1;
          c._recordGridEvent?.({ kind: 'blink', side: 'hero', id: m.hero.id, from, to: dest, label: '瞬移背袭' });
        }
      }
      break;
    }
    case 'sa_t2': {
      // 刺杀技巧：仅限隐身使用，立即额外 +1 层猎手（无视被动单回合上限，不破隐）
      const next = Math.min(3, (rt.hunterStacks || 0) + 1);
      rt.hunterStacks = next;
      rt.resource = next;
      note(c, m, `刺杀技巧·猎手 ${next}/3`);
      break;
    }
    case 'sa_t3': {
      // 烟雾弹：在自身周围九宫格（3×3）投掷烟雾弹，持续 2 回合，范围内所有单位进入隐身
      const pos = getHeroPosition(c, m);
      const cells = shapeCells('square', pos);
      c._smokeSeq = (c._smokeSeq || 0) + 1;
      const zone = {
        id: `smoke_${c._smokeSeq}`,
        ownerId: m.hero.id,
        centerRow: pos.row,
        centerCol: pos.col,
        cells,
        remainingTurns: 2,
        createdRound: c.round || 1,
        createdTurn: c.turnCount || 0,
      };
      c.smokeZones = [...(c.smokeZones || []), zone];
      c.gridRevision = (c.gridRevision || 0) + 1;
      c._recordGridEvent?.({ kind: 'smoke', side: 'hero', id: m.hero.id, to: pos, cells, label: '烟雾弹' });
      note(c, m, '烟雾弹·九宫隐身 2回合');
      break;
    }
    case 'sa_t4': {
      // 终极一击：身前半圈（5 格 front_arc），按猎手 1/2/3 层造成 120%/160%/220%（0 层保底 100%），耗尽猎手并向后撤步 2 格
      const pos = getHeroPosition(c, m);
      const hitList = enemies;
      if (!hitList.length) break;
      const { dr, dc } = ctx.arc;
      const hunters = clamp(rt.hunterStacks || 0, 0, 3);
      const mul = (hunters >= 3 ? 2.20 : hunters === 2 ? 1.60 : hunters === 1 ? 1.20 : 1.00) * lvScale;
      for (const e of hitList) {
        dealAssassinHit(c, state, m, st, rt, e, {
          multiplier: mul,
          skillName: `${s.name}(${hunters}猎手)`,
          deferCdr: true,
        });
        didAttack = true;
      }
      // 结算后消耗所有猎手层数
      rt.hunterStacks = 0;
      rt.resource = 0;

      // 沿攻击反方向逐格撤步，首个障碍截断路径。
      const occ = occupiedSet(c, activeMembers, false);
      let to = pos;
      for (let step = 1; step <= 2; step++) {
        const row = pos.row - dr * step, col = pos.col - dc * step;
        if (!inBounds(row,col) || occ.has(cellKey(row,col))) break;
        to = {row,col};
      }
      if (to !== pos) {
        rt.gridRow = to.row;
        rt.gridCol = to.col;
        c.gridRevision++;
        c._recordGridEvent?.({ kind:'retreat', side:'hero', id:m.hero.id, from:pos, to, label:'撤步' });
      }
      break;
    }

    // ==================== 流派三：分身流 ====================
    case 'sa_c1': {
      // 投掷苦无：2 格内单体 90% 物理伤害，无视 50% 护甲，无法暴击
      const target = enemies[0];
      if (target?.alive) {
        dealAssassinHit(c, state, m, st, rt, target, {
          multiplier: 0.90 * lvScale,
          armorPen: 0.50,
          canCrit: false,
          skillName: s.name,
          deferCdr: true,
        });
        didAttack = true;
      }
      break;
    }
    case 'sa_c2': {
      // 刺客本能：本体物攻双防 +15%，影身攻击与实体生命 +30%持续 2 回合；若分身阵亡则复活冷却 -3 回合
      rt.instinctTurns = 2;
      syncCloneHealth(c, m.hero.id, true);
      const hasClone = (c.shadowUnits || []).some((sh) => sh.ownerId === m.hero.id && sh.kind === 'clone' && sh.alive && sh.hp > 0);
      if (!hasClone && (rt.cloneRespawnTurns || 0) > 0) {
        rt.cloneRespawnTurns = Math.max(0, rt.cloneRespawnTurns - 3);
        if (rt.cloneRespawnTurns <= 0) {
          spawnPersistentClone(c, m, activeMembers);
          note(c, m, '刺客本能·影流分身提前复活!');
        } else {
          note(c, m, `刺客本能·分身复活CD-3(余${rt.cloneRespawnTurns})`);
        }
      } else {
        note(c, m, '刺客本能·本体+15%/影身+30% (2回合)');
      }
      break;
    }
    case 'sa_c3': {
      // 突袭：向前方 2 格投射 1 名 15% 属性暗影幻象（无血量、不可选中），持续 2 回合
      spawnShadowIllusion(c, m, activeMembers, 2, 0.15);
      break;
    }
    case 'sa_c4': {
      // 影杀：3 格内 1×3 横排敌人 150% 物理伤害 → 闪现至目标周围十字空位 → 若目标已满 3 层暗影标记，刷新突袭 CD
      const primary = enemies[0];
      if (primary?.alive) {
        const from = getHeroPosition(c, m);
        const rowCells = shapeCells('row_1x3', { row: primary.gridRow, col: primary.gridCol });
        const rowSet = new Set(rowCells.map((p) => cellKey(p.row, p.col)));
        const hitList = (c.enemies || []).filter((e) => e.alive && rowSet.has(cellKey(e.gridRow, e.gridCol)));
        let hitMaxMark = false;
        for (const e of hitList) {
          if (c.statusSystem.getStatusStacks(e.uid, 'shadow_mark') >= 3) {
            hitMaxMark = true;
          }
          dealAssassinHit(c, state, m, st, rt, e, {
            multiplier: 1.50 * lvScale,
            skillName: s.name,
            deferCdr: true,
          });
          didAttack = true;
        }
        // 闪现至主目标周围十字空位
        const occ = occupiedSet(c, activeMembers, false);
        occ.delete(cellKey(from.row, from.col));
        const crossNeighbors = [
          { row: primary.gridRow - 1, col: primary.gridCol },
          { row: primary.gridRow + 1, col: primary.gridCol },
          { row: primary.gridRow, col: primary.gridCol - 1 },
          { row: primary.gridRow, col: primary.gridCol + 1 },
        ];
        const blinkDest = crossNeighbors.find((p) => inBounds(p.row, p.col) && !occ.has(cellKey(p.row, p.col)));
        if (blinkDest) {
          rt.gridRow = blinkDest.row;
          rt.gridCol = blinkDest.col;
          c.gridRevision = (c.gridRevision || 0) + 1;
          c._recordGridEvent?.({ kind: 'blink', side: 'hero', id: m.hero.id, from, to: blinkDest, label: '影杀闪现' });
        }
        if (hitMaxMark) {
          rt.skillCooldowns.sa_c3 = 0;
          note(c, m, '满层影标·刷新【突袭】冷却!');
        }
      }
      break;
    }
    default:
      break;
  }

  return { ok: true, didAttack, appliedDebuff, totalStatusConsumed: 0, consumedResourceAmount: 0 };
}

/** 暗影刺客自动战斗 AI（贴合三大流派各自战术循环） */
export function assassinAuto(c, state, m, readySkills) {
  if (!readySkills?.length) return null;
  const rt = rtOf(c, m);
  const core = assassinCore(m.hero);
  const byId = (id) => readySkills.find((s) => s.id === id);
  const enemies = (c.enemies || []).filter((e) => e.alive);
  if (!enemies.length) return null;

  if (core === 'sa_bleed_core') {
    const b2 = byId('sa_b2');
    if (b2 && !rt.movedThisTurn && !c.statusSystem.hasStatus(m.hero.id, 'crit_up')) {
      return { skill: b2, reason: '蓄势待发未移动延长暴击' };
    }
    const b4 = byId('sa_b4');
    const maxBleedEnemy = enemies.filter(e=>!isEnemyStealthed(c,e)).sort((a, b) => c.statusSystem.getStatusStacks(b.uid, 'bleed') - c.statusSystem.getStatusStacks(a.uid, 'bleed'))[0];
    if (b4 && maxBleedEnemy && c.statusSystem.getStatusStacks(maxBleedEnemy.uid, 'bleed') >= 3) {
      return { skill: b4, targetEnemy: maxBleedEnemy, reason: '高层流血恩赐解脱爆发' };
    }
    const b1 = byId('sa_b1');
    if (b1) return { skill: b1, reason: '匕首连击叠流血减CD' };
    const b3 = byId('sa_b3');
    if (b3) return { skill: b3, reason: '暗影突击十字二段横扫' };
    if (b4) return { skill: b4, reason: '恩赐解脱三连斩' };
  } else if (core === 'sa_stealth_core') {
    const stealthed = isHeroStealthed(c, m);
    const hunters = rt.hunterStacks || 0;
    const t2 = byId('sa_t2');
    if (t2 && stealthed && hunters < 3) {
      return { skill: t2, reason: '隐身刺杀技巧叠猎手' };
    }
    const t4 = byId('sa_t4');
    const arcHits = t4 ? resolveHeroGridTargets(c, c.party.getActiveMembers(state), m, t4).targets : [];
    if (t4 && arcHits.length > 0 && hunters >= 2) {
      return { skill: t4, reason: `${hunters}层猎手终极一击` };
    }
    const t3 = byId('sa_t3');
    if (t3 && !stealthed) {
      return { skill: t3, reason: '烟雾弹进隐身蓄猎' };
    }
    const t1 = byId('sa_t1');
    if (t1) return { skill: t1, reason: '突进刺击瞬移背袭' };
    if (t4 && arcHits.length > 0) return { skill: t4, reason: '终极一击撤步' };
  } else if (core === 'sa_clone_core') {
    const c2 = byId('sa_c2');
    const shadows = getOwnerShadows(c, m.hero.id);
    if (c2 && (shadows.length >= 2 || (rt.cloneRespawnTurns || 0) > 0)) {
      return { skill: c2, reason: '刺客本能强化全影身' };
    }
    const c3 = byId('sa_c3');
    if (c3) return { skill: c3, reason: '突袭投射暗影幻象' };
    const c4 = byId('sa_c4');
    const reachable = c4 ? checkHeroSkillRange(c,c.party.getActiveMembers(state),m,c4).inRangeEnemyIds : [];
    const maxMarkEnemy = enemies.filter(e=>reachable.includes(e.uid)).sort((a, b) => c.statusSystem.getStatusStacks(b.uid, 'shadow_mark') - c.statusSystem.getStatusStacks(a.uid, 'shadow_mark'))[0];
    if (c4 && maxMarkEnemy) {
      return { skill: c4, targetEnemy: maxMarkEnemy, reason: '影杀横扫闪现刷新突袭' };
    }
    const c1 = byId('sa_c1');
    if (c1) return { skill: c1, reason: '投掷苦无破甲叠影标' };
  }
  const fallback = readySkills.find(sk => sk.id !== 'sa_t4' && sk.id !== 'sa_c4');
  return fallback ? { skill: fallback, reason: '刺客常规出手' } : null;
}

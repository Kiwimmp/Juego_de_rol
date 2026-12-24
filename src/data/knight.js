/**
 * ============================================================================
 * 圣盾骑士 —— 三大独立流派重做（圣盾流 / 铁壁流 / 守护流）
 * ----------------------------------------------------------------------------
 * - 移除旧通用被动「不屈之心/坚毅」与旧 16 技能；
 * - 每个流派拥有专属：1 个被动 + 1 个核心机制 + 4 个专属主动技能；
 * - 非战斗状态随时可在三大流派之间一键切换，切换后自动装配该流派全部 4 技能。
 * ============================================================================
 */

export const KNIGHT_PATHS = [
  {
    id: 'aegis',
    name: '圣盾流',
    shortName: '圣盾',
    tag: '护盾循环 · 破盾减CD · 圣光爆破',
    color: '#38bdf8',
    passive: 'sk_aegis_passive',
    core: 'sk_aegis_core',
    skills: ['sk_s1', 'sk_s2', 'sk_s3', 'sk_s4'],
    resource: { id: 'aegis_cycle', name: '圣盾周期', max: 3, icon: 'shield', color: '#38bdf8', desc: '每 3 回合自动获得最大生命 10% 护盾（生命低于 30% 时翻倍）。' },
  },
  {
    id: 'iron',
    name: '铁壁流',
    shortName: '铁壁',
    tag: '蓄势强化 · 防守反击 · 失衡转晕',
    color: '#f59e0b',
    passive: 'sk_iron_passive',
    core: 'sk_iron_core',
    skills: ['sk_i1', 'sk_i2', 'sk_i3', 'sk_i4'],
    resource: { id: 'iron_charge', name: '铁壁蓄势', max: 2, icon: 'castle', color: '#f59e0b', desc: '每释放 2 个技能，下一次技能获得【强化】效果。' },
  },
  {
    id: 'guard',
    name: '守护流',
    shortName: '守护',
    tag: '双抗转法伤 · 战意叠层 · 承伤共命',
    color: '#34d399',
    passive: 'sk_guard_passive',
    core: 'sk_guard_core',
    skills: ['sk_g1', 'sk_g2', 'sk_g3', 'sk_g4'],
    resource: { id: 'war_intent', name: '战意', max: 7, icon: 'sword', color: '#34d399', desc: '每次替队友承伤或施放圣光冲击获得 1 层战意（每层法术攻击 +10%，最多 7 层，每 3 回合衰减 1 层）。' },
  },
];

export const knightActives = KNIGHT_PATHS.flatMap((p) => p.skills);
export const knightCores = KNIGHT_PATHS.map((p) => p.core);
export const knightPassives = KNIGHT_PATHS.map((p) => p.passive);

/** 需要选择友方目标的骑士技能 */
export const allySkills = ['sk_s2', 'sk_s3', 'sk_g3'];
/** 只能选择「除自己外」队友的技能 */
export const otherOnly = ['sk_g3'];

const LEGACY_CORE_MAP = {
  sk_light: 'sk_aegis_core',
  sk_iron: 'sk_iron_core',
  sk_oath: 'sk_guard_core',
  aegis: 'sk_aegis_core',
  iron: 'sk_iron_core',
  guard: 'sk_guard_core',
};

export function resolveKnightPath(pathOrCoreId) {
  const mapped = LEGACY_CORE_MAP[pathOrCoreId] || pathOrCoreId;
  return KNIGHT_PATHS.find((p) => p.core === mapped || p.id === mapped || p.passive === mapped) || KNIGHT_PATHS[0];
}

export function knightPath(hero) {
  if (!hero || hero.characterId !== 'shield_knight') return null;
  return resolveKnightPath(hero.knightCore);
}

export function knightCore(hero) {
  return knightPath(hero)?.core || null;
}

export function knightPassive(hero) {
  return knightPath(hero)?.passive || null;
}

export function knightPathResource(hero) {
  return knightPath(hero)?.resource || KNIGHT_PATHS[0].resource;
}

export function knightLevel(id) {
  if (knightPassives.includes(id) || knightCores.includes(id) || knightActives.includes(id)) return 1;
  return Infinity;
}

export function switchKnightPath(hero, pathOrCoreId) {
  if (!hero || hero.characterId !== 'shield_knight') return null;
  const path = resolveKnightPath(pathOrCoreId);
  hero.knightCore = path.core;
  hero.knightVersion = 2;
  hero.equippedUltimateId = null;
  hero.equippedActiveIds = [...path.skills];
  return path;
}

export function initKnight(hero) {
  if (!hero || hero.characterId !== 'shield_knight') return;
  const path = resolveKnightPath(hero.knightCore);
  hero.knightCore = path.core;
  hero.equippedUltimateId = null;
  if (hero.knightVersion !== 2) {
    hero.knightVersion = 2;
    hero.equippedActiveIds = [...path.skills];
    return;
  }
  const valid = [...new Set(hero.equippedActiveIds || [])].filter((id) => path.skills.includes(id));
  hero.equippedActiveIds = valid.length === path.skills.length ? valid : [...path.skills];
}

export function knightSkills(active, passive) {
  const ch = 'shield_knight';
  const makePassive = (id, name, desc, extra = {}) =>
    Object.freeze({
      ...passive(ch, id, name, { passiveKind: id, desc, ...extra }),
      unlockLevel: 1,
    });
  const makeSkill = (id, name, cd, targetType, desc, opts = {}) =>
    active(ch, id, name, 1, {
      cooldownTurns: cd,
      targetType,
      desc,
      damageType: opts.damageType || 'physical',
      tags: opts.tags || [],
      damageMultiplier: opts.damageMultiplier ?? 0,
      defScaling: opts.defScaling ?? 0,
      shieldMaxHpRatio: opts.shieldMaxHpRatio ?? 0,
      healAtkMultiplier: opts.healAtkMultiplier ?? 0,
      effects: opts.effects || [],
      knightPath: opts.path,
    });

  return [
    // ==================== 流派 1：圣盾流 ====================
    makePassive(
      'sk_aegis_passive',
      '圣盾庇佑',
      '【圣盾流被动】每 3 回合获得一个基于自身最大生命 10% 的护盾；若当前生命低于 30%，获得的护盾量翻倍（20%）。'
    ),
    makePassive(
      'sk_aegis_core',
      '圣盾共振',
      '【圣盾流核心】由自身施加的护盾被击破，或自身引爆护盾时，所有技能冷却时间减少 1 回合（每回合最多触发 1 次）。'
    ),
    makeSkill(
      'sk_s1',
      '盾牌猛击',
      2,
      'single_enemy',
      '造成 5% 最大生命 + 140% 物理防御的物理伤害，造成伤害的一半会转换为自身护盾。',
      { path: 'aegis', damageType: 'physical', defScaling: 1.4, damageMultiplier: 1.0, tags: ['damage', 'shield'] }
    ),
    makeSkill(
      'sk_s2',
      '圣盾守护',
      5,
      'lowest_ally',
      '给予一位友方单位（包括自己）圣盾骑士最大生命 20% 的护盾，并驱散其所有异常状态。',
      { path: 'aegis', damageType: 'magic', shieldMaxHpRatio: 0.2, tags: ['shield', 'cleanse'] }
    ),
    makeSkill(
      'sk_s3',
      '圣光爆破',
      4,
      'lowest_ally',
      '引爆一位友方单位（包括自己）身上的护盾，对十字范围的敌人造成护盾数值 220% 的法术伤害，并触发核心减冷却。',
      { path: 'aegis', damageType: 'magic', damageMultiplier: 2.2, tags: ['damage', 'aoe', 'shield_burst'] }
    ),
    makeSkill(
      'sk_s4',
      '充能气场',
      4,
      'self',
      '立刻获得最大生命 10% 的护盾，并对周围一圈（3×3）的敌人造成每回合 5% 最大生命的法术伤害，持续 3 回合。',
      { path: 'aegis', damageType: 'magic', shieldMaxHpRatio: 0.1, damageMultiplier: 0.5, tags: ['shield', 'aoe', 'aura'] }
    ),

    // ==================== 流派 2：铁壁流 ====================
    makePassive(
      'sk_iron_passive',
      '铁壁蓄势',
      '【铁壁流被动】每释放 2 个技能后，下一次释放的技能获得【强化】：常规强化附带【失衡】（2 回合）；若技能本身带【失衡】或目标已【失衡】，直接升级为【眩晕】（1 回合）并使伤害提高 50%。'
    ),
    makePassive(
      'sk_iron_core',
      '反守为攻',
      '【铁壁流核心】成功触发【防守反击】的反击效果后，使其他技能的冷却时间减少 1 回合。'
    ),
    makeSkill(
      'sk_i1',
      '防守反击',
      2,
      'self',
      '进入守备状态 1 回合。期间受敌方攻击时免疫本次伤害并反击攻击来源（限 1 次），造成减伤前伤害 220% 的法术伤害并使其陷入【失衡】。【强化】：反击伤害额外提高 50%，且直接使目标陷入【眩晕】。',
      { path: 'iron', damageType: 'magic', damageMultiplier: 2.2, tags: ['counter', 'protect', 'control'] }
    ),
    makeSkill(
      'sk_i2',
      '举盾',
      4,
      'self',
      '向前举起盾牌，在身前一格为己方全体撑起正面屏障，减免来自正面的伤害 30%，持续 2 回合。【强化】：屏障持续期间，任何攻击该屏障的敌方单位都会陷入【失衡】（2 回合）。',
      { path: 'iron', damageType: 'physical', tags: ['protect', 'barrier'] }
    ),
    makeSkill(
      'sk_i3',
      '强制嘲讽',
      4,
      'single_enemy',
      '对指定敌方目标施加【嘲讽】（2 回合），同时提升自身 50% 防御力（3 回合）。【强化】：额外使目标陷入【失衡】（2 回合）。',
      { path: 'iron', damageType: 'physical', tags: ['taunt', 'buff'] }
    ),
    makeSkill(
      'sk_i4',
      '着装冲击',
      3,
      'all_enemies',
      '冲向最近的可用中心格，已在中心或两格均被占用时原地施放。对场上所有敌方造成 100% 防御力的伤害，并使所有目标陷入【失衡】（2 回合）。【强化】：伤害提高 50%，且直接使所有敌方陷入【眩晕】（1 回合）。',
      { path: 'iron', damageType: 'physical', defScaling: 1.0, damageMultiplier: 1.0, tags: ['damage', 'aoe', 'control'] }
    ),

    // ==================== 流派 3：守护流 ====================
    makePassive(
      'sk_guard_passive',
      '圣抗化魔',
      '【守护流被动】自身物理防御与魔法防御总和的 50% 转换成法术攻击。'
    ),
    makePassive(
      'sk_guard_core',
      '战意',
      '【守护流核心】每次替队友承伤增加 1 层【战意】，每层提升自身法术攻击 10%，最多 7 层，每 3 回合衰减 1 层。'
    ),
    makeSkill(
      'sk_g1',
      '圣光冲击',
      2,
      'front_row',
      '对身前 1×3 格的敌人造成 120% 法术攻击的法术伤害，并获得 1 层【战意】。',
      { path: 'guard', damageType: 'magic', damageMultiplier: 1.2, tags: ['damage', 'aoe'] }
    ),
    makeSkill(
      'sk_g2',
      '虚弱光环',
      4,
      'self',
      '对自身周围八格（3×3）的敌人造成虚弱，减少 35% 伤害（每层【战意】额外 +2%），持续 2 回合。',
      { path: 'guard', damageType: 'magic', tags: ['debuff', 'aoe'] }
    ),
    makeSkill(
      'sk_g3',
      '挺身而出',
      6,
      'lowest_ally',
      '获得 30% 免伤（2 回合），并指定一名队友代替其承受所有伤害，最高累计圣盾骑士 50% 最大生命，持续时间无限。',
      { path: 'guard', damageType: 'magic', tags: ['redirect', 'protect'] }
    ),
    makeSkill(
      'sk_g4',
      '生命共享',
      6,
      'self',
      '与一名生命值最低的友军建立链接，均分双方生命值百分比，并额外恢复基于圣盾骑士 70% 法术攻击的生命值。',
      { path: 'guard', damageType: 'magic', healAtkMultiplier: 0.7, tags: ['heal', 'link'] }
    ),
  ];
}

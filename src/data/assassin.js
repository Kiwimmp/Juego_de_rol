/**
 * ============================================================================
 * 暗影刺客 —— 三大独立流派重做（放血流 / 刺杀流 / 分身流）
 * ----------------------------------------------------------------------------
 * - 移除旧通用被动「猎杀本能」与旧 16 技能；
 * - 每个流派拥有专属：1 个被动 + 1 个核心机制 + 4 个专属主动技能；
 * - 非战斗状态随时可在三大流派之间一键切换，切换后自动装配该流派全部 4 技能。
 * ============================================================================
 */

export const ASSASSIN_PATHS = [
  {
    id: 'bleed',
    name: '放血流',
    shortName: '放血',
    tag: '深度流血 · 连击减CD · 三连斩杀',
    color: '#f43f5e',
    passive: 'sa_bleed_passive',
    core: 'sa_bleed_core',
    skills: ['sa_b1', 'sa_b2', 'sa_b3', 'sa_b4'],
    resource: {
      id: 'bleed_combo',
      name: '连击',
      max: 3,
      icon: 'dagger',
      color: '#f43f5e',
      desc: '连续对同一目标造成 3 次伤害后，自身所有技能冷却时间减少 1 回合。',
    },
  },
  {
    id: 'stealth',
    name: '刺杀流',
    shortName: '刺杀',
    tag: '隐身蓄猎 · 烟雾藏形 · 爆发撤步',
    color: '#818cf8',
    passive: 'sa_stealth_passive',
    core: 'sa_stealth_core',
    skills: ['sa_t1', 'sa_t2', 'sa_t3', 'sa_t4'],
    resource: {
      id: 'hunter_stacks',
      name: '猎手',
      max: 3,
      icon: 'skull',
      color: '#818cf8',
      desc: '隐身状态下每回合获 1 层【猎手】（每层 +10% 暴击率与 +35% 暴击伤害，上限 3 层）；脱离隐身后每回合失去 1 层。',
    },
  },
  {
    id: 'clone',
    name: '分身流',
    shortName: '分身',
    tag: '影流分身 · 暗影标记 · 多影突袭',
    color: '#a855f7',
    passive: 'sa_clone_passive',
    core: 'sa_clone_core',
    skills: ['sa_c1', 'sa_c2', 'sa_c3', 'sa_c4'],
    resource: {
      id: 'shadow_count',
      name: '影身',
      max: 3,
      icon: 'shadow',
      color: '#a855f7',
      desc: '当前在场的分身与暗影幻象数量；每次伤害叠加【暗影标记】（上限 3 层，每层使分身与影子伤害 +10%）。',
    },
  },
];

export const assassinActives = ASSASSIN_PATHS.flatMap((p) => p.skills);
export const assassinCores = ASSASSIN_PATHS.map((p) => p.core);
export const assassinPassives = ASSASSIN_PATHS.map((p) => p.passive);

const LEGACY_CORE_MAP = {
  sa_execution: 'sa_bleed_core',
  sa_breach: 'sa_stealth_core',
  sa_hunt: 'sa_clone_core',
  bleed: 'sa_bleed_core',
  stealth: 'sa_stealth_core',
  clone: 'sa_clone_core',
};

export function resolveAssassinPath(pathOrCoreId) {
  const mapped = LEGACY_CORE_MAP[pathOrCoreId] || pathOrCoreId;
  return ASSASSIN_PATHS.find((p) => p.core === mapped || p.id === mapped || p.passive === mapped) || ASSASSIN_PATHS[0];
}

export function assassinPath(hero) {
  return resolveAssassinPath(hero?.routeCore || hero?.assassinCore);
}

export function assassinCore(hero) {
  return assassinPath(hero).core;
}

export function assassinPassive(hero) {
  return assassinPath(hero).passive;
}

export function assassinPathResource(hero) {
  return assassinPath(hero).resource;
}

export function assassinLevel(id) {
  if (assassinCores.includes(id) || assassinPassives.includes(id) || assassinActives.includes(id)) return 1;
  return Infinity;
}

export function switchAssassinPath(hero, pathOrCoreId) {
  if (!hero) return null;
  const path = resolveAssassinPath(pathOrCoreId);
  hero.routeCore = path.core;
  hero.assassinCore = path.core;
  hero.equippedActiveIds = [...path.skills];
  hero.equippedUltimateId = null;
  hero.assassinVersion = 2;
  return path;
}

export function initAssassin(hero) {
  if (!hero || hero.characterId !== 'shadow_assassin') return;
  if (hero.name === '影刃刺客') hero.name = '暗影刺客';
  hero.equippedUltimateId = null;
  const currentCore = hero.routeCore || hero.assassinCore;
  const isV2 = hero.assassinVersion === 2 && assassinCores.includes(currentCore);
  if (!isV2) {
    const path = resolveAssassinPath(currentCore);
    hero.routeCore = path.core;
    hero.assassinCore = path.core;
    hero.equippedActiveIds = [...path.skills];
    hero.assassinVersion = 2;
    return;
  }
  const path = resolveAssassinPath(currentCore);
  hero.routeCore = path.core;
  hero.assassinCore = path.core;
  const valid = (hero.equippedActiveIds || []).filter((id) => assassinActives.includes(id));
  hero.equippedActiveIds = valid.length ? [...new Set(valid)].slice(0, 4) : [...path.skills];
}

export function assassinSkills(active, passive) {
  const ch = 'shadow_assassin';
  const makePassive = (id, name, desc, extra = {}) =>
    Object.freeze({
      ...passive(ch, id, name, { passiveKind: id, desc, ...extra }),
      unlockLevel: 1,
    });
  const makeCore = (id, name, desc, extra = {}) =>
    Object.freeze({
      ...passive(ch, id, name, { passiveKind: id, isRouteCore: true, desc, ...extra }),
      unlockLevel: 1,
    });
  const makeActive = (id, name, cd, targetType, extra) =>
    active(ch, id, name, 1, {
      cooldownTurns: cd,
      targetType,
      isTurnCooldown: true,
      ...extra,
    });

  return [
    // ==================== 流派一：放血流 ====================
    makePassive(
      'sa_bleed_passive',
      '深度切割',
      '每次普通攻击或技能造成伤害时，均为目标施加 1 层【流血】（每回合损失当前生命值的 5%，最多叠加 5 层，持续 3 回合，叠加时刷新持续时间）。'
    ),
    makeCore(
      'sa_bleed_core',
      '快手如风',
      '连续对同一目标造成 3 次伤害后，自身所有技能的冷却时间减少 1 回合。'
    ),
    makeActive('sa_b1', '匕首连击', 2, 'single_enemy', {
      damageType: 'physical',
      damageMultiplier: 0.80,
      hits: 2,
      gridRange: 2,
      tags: ['damage', 'bleed', 'multi_hit'],
      effects: [{ type: 'multi_hit_damage', hits: 2, multiplier: 0.80, scalable: true }],
      desc: '疾风般挥舞双刃，对目标连续造成 2 次 80% 的物理伤害（每段均触发深度切割与连击计数）。',
    }),
    makeActive('sa_b2', '蓄势待发', 3, 'self', {
      damageType: 'physical',
      tags: ['buff', 'crit_buff', 'bleed'],
      effects: [{ type: 'stat_buff', stat: 'critRate', flat: 0.25, duration: 1, label: '暴击率 +25%' }],
      desc: '原地屏息蓄力，获得 25% 暴击率，持续 1 回合；若本回合未发生移动，则该效果额外延长 1 回合。',
    }),
    makeActive('sa_b3', '暗影突击', 4, 'single_enemy', {
      damageType: 'physical',
      damageMultiplier: 0.60,
      hits: 2,
      gridRange: 4,
      gridShape: 'cross',
      tags: ['damage', 'aoe', 'dash', 'bleed'],
      effects: [{ type: 'multi_hit_damage', hits: 2, multiplier: 0.60, scalable: true }],
      desc: '化作暗影向前突进最多 3 格，落地时横扫周围十字范围，对范围内敌人造成 2 段 60% 的物理伤害。',
    }),
    makeActive('sa_b4', '恩赐解脱', 6, 'single_enemy', {
      damageType: 'physical',
      damageMultiplier: 0.90,
      hits: 3,
      gridRange: 2,
      tags: ['damage', 'burst', 'multi_hit', 'bleed'],
      effects: [{ type: 'multi_hit_damage', hits: 3, multiplier: 0.90, bleedBonusPerStack: 0.05, scalable: true }],
      desc: '对目标发动致命的三连斩，每段造成 90% 物理伤害（共 270%）；目标身上每有 1 层【流血】，本次技能伤害额外提高 5%。',
    }),

    // ==================== 流派二：刺杀流 ====================
    makePassive(
      'sa_stealth_passive',
      '暗夜猎手',
      '处于隐身状态时，每回合获得 1 层【猎手】（每层提供 +10% 暴击率与 +35% 暴击伤害，最多叠加 3 层，每回合通过此被动最多获得 1 层）；脱离隐身后，每回合失去 1 层【猎手】。'
    ),
    makeCore(
      'sa_stealth_core',
      '遁入阴影',
      '脱战 1 回合后，若自身周围八格内不存在敌人，则自动进入隐身状态。'
    ),
    makeActive('sa_t1', '突进刺击', 2, 'single_enemy', {
      damageType: 'physical',
      damageMultiplier: 1.20,
      gridRange: 2,
      rangeMetric: 'chebyshev',
      tags: ['damage', 'blink', 'stealth'],
      effects: [{ type: 'damage', multiplier: 1.20, scalable: true }],
      desc: '向半径 2 格内（5×5）的一名敌人发起闪击，造成 120% 物理伤害，并瞬移至目标背后。',
    }),
    makeActive('sa_t2', '刺杀技巧', 4, 'self', {
      damageType: 'physical',
      requiresStealth: true,
      tags: ['buff', 'stealth'],
      effects: [{ type: 'resource_gain', amount: 1 }],
      desc: '仅限隐身状态下使用。调整呼吸锁定弱点，立即额外获得 1 层【猎手】（无视被动单回合获取上限，且不打破隐身）。',
    }),
    makeActive('sa_t3', '烟雾弹', 4, 'self', {
      damageType: 'physical',
      gridShape: 'square',
      tags: ['buff', 'stealth', 'zone'],
      effects: [{ type: 'smoke_zone', duration: 2 }],
      desc: '在自身周围九宫格区域（3×3）投掷烟雾弹，持续 2 回合；处于烟雾中的所有单位都将进入隐身状态。',
    }),
    makeActive('sa_t4', '终极一击', 6, 'front_row', {
      damageType: 'physical',
      damageMultiplier: 2.20,
      gridShape: 'front_arc',
      tags: ['damage', 'aoe', 'burst', 'retreat', 'stealth'],
      effects: [{ type: 'damage', multiplier: 2.20, scalable: true }],
      desc: '转向相邻目标，对身前半圈范围（5 格）的敌人发动毁灭性斩击，按【猎手】1/2/3 层造成 120%/160%/220% 物理伤害；结算后消耗全部【猎手】并向后撤步 2 格。',
    }),

    // ==================== 流派三：分身流 ====================
    makePassive(
      'sa_clone_passive',
      '影流分身',
      '战斗开始时召唤 1 名继承本体 50% 攻击和生命上限的常驻实体分身协助作战（可被敌方选中）；分身阵亡后进入 10 回合复活冷却，冷却结束自动重新召唤。'
    ),
    makeCore(
      'sa_clone_core',
      '暗影标记',
      '每次造成伤害时，均为目标附加 1 层【暗影标记】（持续 4 回合，最多叠加 3 层）；每层标记使分身与影子对该目标造成的伤害提高 10%。'
    ),
    makeActive('sa_c1', '投掷苦无', 2, 'single_enemy', {
      damageType: 'physical',
      damageMultiplier: 0.90,
      armorPen: 0.50,
      canCrit: false,
      gridRange: 2,
      tags: ['damage', 'armor_pen', 'clone'],
      effects: [{ type: 'damage', multiplier: 0.90, armorPen: 0.50, canCrit: false, scalable: true }],
      desc: '向 2 格内的一名敌人精准掷出淬暗苦无，造成 90% 物理伤害；无视目标 50% 护甲，但无法触发暴击。',
    }),
    makeActive('sa_c2', '刺客本能', 4, 'self', {
      damageType: 'physical',
      tags: ['buff', 'clone'],
      effects: [{ type: 'stat_buff', stat: 'all', pct: 0.15, duration: 2, label: '本体物攻与双防 +15% / 影身攻击与实体生命 +30%' }],
      desc: '激发暗影潜能，自身物攻、物防和魔防提升 15%，分身和幻象攻击提升 30%，实体分身生命上限提升 30%（保持生命比例），持续 2 回合；若分身处于阵亡冷却，则使其复活冷却减少 3 回合。',
    }),
    makeActive('sa_c3', '突袭', 4, 'self', {
      damageType: 'physical',
      tags: ['summon', 'clone'],
      effects: [{ type: 'summon_illusion', ratio: 0.15, duration: 2 }],
      desc: '向前方 2 格处投射 1 名仅继承本体 15% 攻击的暗影幻象（无生命值、不可被选中），持续 2 回合协同作战。',
    }),
    makeActive('sa_c4', '影杀', 6, 'row_enemies', {
      damageType: 'physical',
      damageMultiplier: 1.50,
      gridRange: 3,
      gridShape: 'row_1x3',
      tags: ['damage', 'aoe', 'blink', 'clone'],
      effects: [{ type: 'damage', multiplier: 1.50, scalable: true }],
      desc: '对 3 格内 1×3 横排范围的敌人发动瞬影横扫，造成 150% 物理伤害，随后闪现至目标周围的十字空位上；若目标已叠满 3 层【暗影标记】，立即刷新【突袭】冷却。',
    }),
  ];
}

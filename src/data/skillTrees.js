/**
 * ============================================================================
 * 技能树系统配置表（每 5 级 1 个节点，每节点分小阶段消耗天赋点升级）
 * ----------------------------------------------------------------------------
 * 结构说明：
 * - 通用根基分支（Lv.5 / Lv.10 / Lv.15）：所有勇者共享，3 个节点 × 3 小阶段；
 * - 专精进阶分支（Lv.20 / 25 / 30 / 35 / 40 / 45 / 50 / 55 / 60）：
 *   角色 Lv.20 选择 7 大专精之一后展开 9 个专属节点（每 5 级 1 个节点）；
 * - 每个节点包含：
 *   - unlockLevel：所需角色等级（5 的倍数）
 *   - maxRank：小阶段上限（3 或 5 阶），每升 1 阶消耗 1 点天赋点
 *   - perRankModifiers：每升 1 小阶段立即提供的永久属性加成
 *   - unlockSkills：该节点升到 ≥ 1 阶时解锁的主动/被动技能 ID 列表
 *     （7 大专精的 8 主动 + 4 被动全部合理分布于 Lv.20~Lv.50 各节点中！）
 * ============================================================================
 */

export const NOVICE_TREE_NODES = [
  {
    id: 'nov_n5',
    unlockLevel: 5,
    name: '勇者启蒙',
    maxRank: 3,
    unlockSkills: ['nov_sweep'],
    perRankModifiers: [
      { stat: 'atk', mode: 'pct', value: 0.04 },
      { stat: 'maxHp', mode: 'pct', value: 0.04 },
    ],
    desc: '每阶攻击 +4%、生命 +4%（1阶解锁主动【回旋横斩】）',
  },
  {
    id: 'nov_n10',
    unlockLevel: 10,
    name: '战备磨炼',
    maxRank: 3,
    unlockSkills: ['nov_guard_strike', 'nov_p_bond'],
    perRankModifiers: [
      { stat: 'def', mode: 'pct', value: 0.05 },
      { stat: 'critRate', mode: 'flat', value: 0.015 },
    ],
    desc: '每阶防御 +5%、暴击 +1.5%（1阶解锁【护盾突刺】与【同伴羁绊】）',
  },
  {
    id: 'nov_n15',
    unlockLevel: 15,
    name: '战地素养',
    maxRank: 3,
    unlockSkills: ['nov_first_aid'],
    perRankModifiers: [
      { stat: 'critDmg', mode: 'flat', value: 0.04 },
      { stat: 'hpRegen', mode: 'pct', value: 0.1 },
    ],
    desc: '每阶爆伤 +4%、回血 +10%（1阶解锁主动【战地包扎】）',
  },
];

/**
 * 分支树构造器（v5 起）：每个专精 3 条分支 × 5 阶，每阶 5 段 × 2 点
 * - tier 1..5 对应 Lv.20/30/40/50/60
 * - branchReq：(tier-1) × 10，即"本分支已投入点数"达到门槛才能点下一阶
 * - 单支点满 50 点；三条分支合计 150 点，远高于满级可用点数 → 逼迫专精
 */
const TIER_LEVELS = [20, 30, 40, 50, 60];
const TIER_COST = 10;

function buildBranchSpec(specId, branches) {
  return branches.flatMap((b) =>
    b.tiers.map((t, idx) => ({
      id: `${specId}_${b.id}_t${idx + 1}`,
      specId,
      branch: b.id,
      branchLabel: b.name,
      branchDesc: b.desc,
      tier: idx + 1,
      unlockLevel: TIER_LEVELS[idx],
      name: t.name,
      maxRank: 5,
      costPerRank: 2,
      branchReq: idx * TIER_COST,
      unlockSkills: t.skills || [],
      perRankModifiers: t.mods || [],
      isCapstone: idx === TIER_LEVELS.length - 1,
      desc: t.desc,
    }))
  );
}

/**
 * 分支元数据（UI 分列 / 转职前置用）
 */
export const SPEC_BRANCHES = {
  tank: [
    {
      id: 'guard',
      name: '守护',
      icon: '🛡️',
      desc: '给队友套盾与团队减伤，靠吸收伤害保住全队',
      comboTitle: '护盾共鸣',
      comboDesc: '对已有护盾的队友施放护盾/治疗时，额外增厚 +25% 护盾并回复 5% 最大生命',
    },
    {
      id: 'bulwark',
      name: '壁垒',
      icon: '⚔️',
      desc: '嘲讽吸仇恨 + 自身防御/反击，把火力全揽到自己身上',
      comboTitle: '嘲讽反震',
      comboDesc: '处于嘲讽或防御姿态下施放技能，附加 +30% 防御系数伤害并自回 6% 生命',
    },
    {
      id: 'suppress',
      name: '压制',
      icon: '💥',
      desc: '破甲 / 减攻 / 群体削弱，让敌人越打越软',
      comboTitle: '崩甲连锁',
      comboDesc: '攻击已破甲或降攻的敌人时伤害 +28%，并延长其减益 1 回合',
    },
  ],
  warrior: [
    {
      id: 'berserk',
      name: '狂战',
      icon: '🔥',
      desc: '暴击与斩杀：目标越残血，伤害越离谱',
      comboTitle: '绝境处决',
      comboDesc: '攻击血量低于 50% 的敌人时，主动技能额外 +25% 暴击率与 +22% 伤害',
    },
    {
      id: 'bloodlust',
      name: '嗜血',
      icon: '🩸',
      desc: '吸血续航与低血狂暴，越打越难死',
      comboTitle: '血怒连环',
      comboDesc: '自身每损失 10% 生命，主动技能伤害 +6% 并额外获得 +10% 吸血转化',
    },
    {
      id: 'breaker',
      name: '破阵',
      icon: '🪓',
      desc: '群攻与破甲，一刀把整排敌人削软',
      comboTitle: '碎甲横扫',
      comboDesc: '命中已破甲目标时，群体/前排技能伤害 +30% 且额外无视 15% 防御',
    },
  ],
  assassin: [
    {
      id: 'shadow',
      name: '影袭',
      icon: '🗡️',
      desc: '爆发与背刺：绕后一击，残局收割',
      comboTitle: '孤影绝杀',
      comboDesc: '攻击敌方后排或血量低于 60% 的目标时，暴伤 +28% 且无视额外 20% 防御',
    },
    {
      id: 'venom',
      name: '剧毒',
      icon: '🧪',
      desc: '持续伤害与禁疗：让敌人慢慢烂掉',
      comboTitle: '引爆剧毒',
      comboDesc: '技能命中已中毒敌人时立即引爆毒素，每层毒伤额外造成 22% 爆发伤害',
    },
    {
      id: 'swift',
      name: '疾影',
      icon: '💨',
      desc: '爆伤与连击：快到看不清',
      comboTitle: '连斩节奏',
      comboDesc: '多段连击技能每多命中 1 段，后续每段伤害递增 +12%',
    },
  ],
  archer: [
    {
      id: 'snipe',
      name: '狙击',
      icon: '🎯',
      desc: '单体穿甲，专杀后排核心',
      comboTitle: '锁定穿心',
      comboDesc: '攻击后排或已锁定集火目标时，暴击率 +20% 且无视额外 25% 防御',
    },
    {
      id: 'rain',
      name: '箭雨',
      icon: '🌧️',
      desc: '群体覆盖，清场',
      comboTitle: '箭幕压制',
      comboDesc: '场上敌方 ≥ 2 人时，群体技能伤害 +20% 并附带 10% 破甲',
    },
    {
      id: 'hunt',
      name: '游猎',
      icon: '🏹',
      desc: '爆伤机动与多段连射',
      comboTitle: '狩猎律动',
      comboDesc: '主动技能暴击命中后，自身其他冷却中的技能立即冷却 -1 回合',
    },
  ],
  mage: [
    {
      id: 'pyro',
      name: '烈焰',
      icon: '🔥',
      desc: '爆发与灼烧',
      comboTitle: '灼魂爆燃',
      comboDesc: '攻击已带持续灼烧/毒伤的目标时触发爆燃，技能伤害 +32%',
    },
    {
      id: 'arcane',
      name: '奥术',
      icon: '🔮',
      desc: '穿防单体，专杀硬目标',
      comboTitle: '奥术超载',
      comboDesc: '单体法术伤害 +24% 并额外无视目标 20% 魔抗',
    },
    {
      id: 'frost',
      name: '冰霜',
      icon: '❄️',
      desc: '控制与削弱，让敌人又慢又脆',
      comboTitle: '碎冰连携',
      comboDesc: '命中已降攻或破甲的敌人时触发碎冰：必定暴击且伤害 +25%',
    },
  ],
  priest: [
    {
      id: 'holy',
      name: '圣愈',
      icon: '✨',
      desc: '单体强疗与急救免死',
      comboTitle: '救赎奇迹',
      comboDesc: '治疗血量低于 50% 的队友时，治疗量 +35% 并附加 10% 最大生命护盾',
    },
    {
      id: 'prayer',
      name: '祷言',
      icon: '📖',
      desc: '群疗与持续回复',
      comboTitle: '圣光回响',
      comboDesc: '施放群体治疗后，全队所有英雄冷却最长的技能立即冷却 -1 回合',
    },
    {
      id: 'judgement',
      name: '惩戒',
      icon: '⚖️',
      desc: '治疗转伤害，边打边奶',
      comboTitle: '圣怒转化',
      comboDesc: '进攻技能造成伤害时，自动将 25% 伤害转化为血量最低队友的圣光治疗',
    },
  ],
  support: [
    {
      id: 'war',
      name: '战歌',
      icon: '🎺',
      desc: '攻击与爆伤增益，全队增伤',
      comboTitle: '高潮合奏',
      comboDesc: '施放任意主动技能后，为全队攻击最高的友军附加⚡蓄力状态（下击+45%伤/+20%暴）',
    },
    {
      id: 'guard',
      name: '守护',
      icon: '🛡️',
      desc: '减伤护盾与团队续航',
      comboTitle: '律动壁垒',
      comboDesc: '群体护盾与治疗技能效果 +25%，且护盾持续延长 1 回合',
    },
    {
      id: 'harvest',
      name: '丰饶',
      icon: '🌾',
      desc: '金币经验与掉落增益',
      comboTitle: '战利回响',
      comboDesc: '攻击已带减益的敌人伤害 +25%，并顺带为血量最低队友回复 5% 最大生命',
    },
  ],
};

export function getSpecBranches(classId) {
  return SPEC_BRANCHES[classId] || [];
}

/** 某专精全部 capstone（招牌）技能 id —— 装配时每个角色只允许携带 1 个 */
export function getCapstoneSkillIds(classId) {
  return (SPECIALIZATION_TREES[classId] || [])
    .filter((n) => n.isCapstone)
    .flatMap((n) => n.unlockSkills || []);
}

export const SPECIALIZATION_TREES = {
  // ==================== 坦克：3 分支 × 5 阶（v5 首个分支化专精）====================
  tank: buildBranchSpec('tank', [
    {
      id: 'guard',
      name: '守护',
      desc: '给队友套盾与团队减伤，靠吸收伤害保住全队',
      tiers: [
        {
          name: '壁垒誓言',
          skills: ['tank_fortress_vow'],
          mods: [{ stat: 'maxHp', mode: 'pct', value: 0.03 }, { stat: 'def', mode: 'pct', value: 0.03 }],
          desc: '每阶生命 +3%、防御 +3%（解锁【壁垒誓言】群体护盾）',
        },
        {
          name: '神盾光环',
          skills: ['tank_p_aegis_aura'],
          mods: [{ stat: 'def', mode: 'pct', value: 0.04 }],
          desc: '每阶防御 +4%（解锁【神盾光环】全队防御光环）',
        },
        {
          name: '圣盾脉动',
          skills: ['tank_aegis_pulse'],
          mods: [{ stat: 'maxHp', mode: 'pct', value: 0.04 }, { stat: 'healPower', mode: 'flat', value: 0.03 }],
          desc: '每阶生命 +4%、治疗 +3%（解锁【圣盾脉动】急救护盾）',
        },
        {
          name: '不动明王阵',
          skills: ['tank_p_phalanx'],
          mods: [{ stat: 'dmgReduction', mode: 'flat', value: 0.012 }, { stat: 'hpRegen', mode: 'pct', value: 0.06 }],
          desc: '每阶固定减伤 +1.2%、回血 +6%（解锁【不动明王阵】）',
        },
        {
          name: '泰坦神盾',
          skills: ['tank_titan_bulwark'],
          mods: [{ stat: 'maxHp', mode: 'pct', value: 0.05 }, { stat: 'dmgReduction', mode: 'flat', value: 0.015 }],
          desc: '【守护·招牌】每阶生命 +5%、减伤 +1.5%（解锁【泰坦神盾】全队大护盾）',
        },
      ],
    },
    {
      id: 'bulwark',
      name: '壁垒',
      desc: '嘲讽吸仇恨 + 自身防御/反击，把火力全揽到自己身上',
      tiers: [
        {
          name: '盾牌猛击',
          skills: ['tank_shield_slam'],
          mods: [{ stat: 'def', mode: 'pct', value: 0.04 }],
          desc: '每阶防御 +4%（解锁【盾牌猛击】防御转伤）',
        },
        {
          name: '金刚之躯',
          skills: ['tank_p_adamant'],
          mods: [{ stat: 'maxHp', mode: 'pct', value: 0.05 }, { stat: 'dmgReduction', mode: 'flat', value: 0.01 }],
          desc: '每阶生命 +5%、减伤 +1%（解锁【金刚之躯】）',
        },
        {
          name: '钢铁复苏',
          skills: ['tank_iron_recovery'],
          mods: [{ stat: 'def', mode: 'pct', value: 0.04 }, { stat: 'lifesteal', mode: 'flat', value: 0.01 }],
          desc: '每阶防御 +4%、吸血 +1%（解锁【钢铁复苏】自愈打击）',
        },
        {
          name: '不屈血脉',
          skills: ['tank_p_regen'],
          mods: [{ stat: 'hpRegen', mode: 'pct', value: 0.08 }, { stat: 'def', mode: 'pct', value: 0.04 }],
          desc: '每阶回血 +8%、防御 +4%（解锁【不屈血脉】）',
        },
        {
          name: '堡垒碾压',
          skills: ['tank_bastion_crush'],
          mods: [{ stat: 'def', mode: 'pct', value: 0.05 }, { stat: 'atk', mode: 'pct', value: 0.04 }],
          desc: '【壁垒·招牌】每阶防御 +5%、攻击 +4%（解锁【堡垒碾压】强制嘲讽）',
        },
      ],
    },
    {
      id: 'suppress',
      name: '压制',
      desc: '破甲 / 减攻 / 群体削弱，让敌人越打越软',
      tiers: [
        {
          name: '震荡盾波',
          skills: ['tank_shockwave'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'armorPen', mode: 'flat', value: 0.01 }],
          desc: '每阶攻击 +3%、穿甲 +1%（解锁【震荡盾波】群体震击）',
        },
        {
          name: '破甲专精',
          skills: ['tank_p_sunder'],
          mods: [{ stat: 'armorPen', mode: 'flat', value: 0.015 }],
          desc: '每阶穿甲 +1.5%（解锁【破甲专精】全队穿甲光环）',
        },
        {
          name: '裂地重压',
          skills: ['tank_earthshatter'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }, { stat: 'armorPen', mode: 'flat', value: 0.01 }],
          desc: '每阶攻击 +4%、穿甲 +1%（解锁【裂地重压】前排破防）',
        },
        {
          name: '战栗威压',
          skills: ['tank_p_intimidate'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }, { stat: 'critRate', mode: 'flat', value: 0.005 }],
          desc: '每阶攻击 +4%、暴击 +0.5%（解锁【战栗威压】）',
        },
        {
          name: '战栗领域',
          skills: ['tank_dread_domain'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.05 }, { stat: 'armorPen', mode: 'flat', value: 0.015 }],
          desc: '【压制·招牌】每阶攻击 +5%、穿甲 +1.5%（解锁【战栗领域】群体破甲减攻）',
        },
      ],
    },
  ]),

  // ==================== 战士：3 分支 × 5 阶 ====================
  warrior: buildBranchSpec('warrior', [
    {
      id: 'berserk',
      name: '狂战',
      desc: '暴击与斩杀：目标越残血，伤害越离谱',
      tiers: [
        {
          name: '破甲猛斩',
          skills: ['war_sunder'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'critRate', mode: 'flat', value: 0.005 }],
          desc: '每阶攻击 +3%、暴击 +0.5%（解锁【破甲猛斩】穿甲斩击）',
        },
        {
          name: '无双锋芒',
          skills: ['war_p_berserk_edge'],
          mods: [{ stat: 'critRate', mode: 'flat', value: 0.008 }, { stat: 'critDmg', mode: 'flat', value: 0.03 }],
          desc: '每阶暴击 +0.8%、爆伤 +3%（解锁【无双锋芒】）',
        },
        {
          name: '血怒震爆',
          skills: ['war_crimson_nova'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }, { stat: 'critDmg', mode: 'flat', value: 0.02 }],
          desc: '每阶攻击 +4%、爆伤 +2%（解锁【血怒震爆】群体爆发）',
        },
        {
          name: '战神战意',
          skills: ['war_p_war_banner'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }, { stat: 'lifesteal', mode: 'flat', value: 0.005 }],
          desc: '每阶攻击 +4%、吸血 +0.5%（解锁【战神战意】全队攻击光环）',
        },
        {
          name: '处决风暴',
          skills: ['war_execute'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.05 }, { stat: 'critDmg', mode: 'flat', value: 0.04 }],
          desc: '【狂战·招牌】每阶攻击 +5%、爆伤 +4%（解锁【处决风暴】残血斩杀）',
        },
      ],
    },
    {
      id: 'bloodlust',
      name: '嗜血',
      desc: '吸血续航与低血狂暴，越打越难死',
      tiers: [
        {
          name: '嗜血重劈',
          skills: ['war_blood_cleave'],
          mods: [{ stat: 'lifesteal', mode: 'flat', value: 0.01 }, { stat: 'maxHp', mode: 'pct', value: 0.03 }],
          desc: '每阶吸血 +1%、生命 +3%（解锁【嗜血重劈】自愈重击）',
        },
        {
          name: '狂热血统',
          skills: ['war_p_bloodlust'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'critDmg', mode: 'flat', value: 0.02 }],
          desc: '每阶攻击 +3%、爆伤 +2%（解锁【狂热血统】）',
        },
        {
          name: '狂血连斩',
          skills: ['war_vampiric_fury'],
          mods: [{ stat: 'lifesteal', mode: 'flat', value: 0.012 }, { stat: 'atk', mode: 'pct', value: 0.03 }],
          desc: '每阶吸血 +1.2%、攻击 +3%（解锁【狂血连斩】）',
        },
        {
          name: '百战之躯',
          skills: ['war_p_battle_hardened'],
          mods: [{ stat: 'maxHp', mode: 'pct', value: 0.05 }, { stat: 'def', mode: 'pct', value: 0.03 }],
          desc: '每阶生命 +5%、防御 +3%（解锁【百战之躯】）',
        },
        {
          name: '裂空霸斩',
          skills: ['war_sky_splitter'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.05 }, { stat: 'lifesteal', mode: 'flat', value: 0.01 }],
          desc: '【嗜血·招牌】每阶攻击 +5%、吸血 +1%（解锁【裂空霸斩】群体吸血）',
        },
      ],
    },
    {
      id: 'breaker',
      name: '破阵',
      desc: '群攻与破甲，一刀把整排敌人削软',
      tiers: [
        {
          name: '旋风横扫',
          skills: ['war_whirlwind'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'armorPen', mode: 'flat', value: 0.01 }],
          desc: '每阶攻击 +3%、穿甲 +1%（解锁【旋风横扫】群体横扫）',
        },
        {
          name: '破阵专精',
          skills: ['war_p_breaker'],
          mods: [{ stat: 'armorPen', mode: 'flat', value: 0.015 }],
          desc: '每阶穿甲 +1.5%（解锁【破阵专精】全队穿甲光环）',
        },
        {
          name: '断阵重斧',
          skills: ['war_front_breaker'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }, { stat: 'armorPen', mode: 'flat', value: 0.01 }],
          desc: '每阶攻击 +4%、穿甲 +1%（解锁【断阵重斧】前排重创）',
        },
        {
          name: '乘胜追击',
          skills: ['war_p_momentum'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'critDmg', mode: 'flat', value: 0.02 }],
          desc: '每阶攻击 +3%、爆伤 +2%（解锁【乘胜追击】）',
        },
        {
          name: '崩阵践踏',
          skills: ['war_dread_charge'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.05 }, { stat: 'armorPen', mode: 'flat', value: 0.015 }],
          desc: '【破阵·招牌】每阶攻击 +5%、穿甲 +1.5%（解锁【崩阵践踏】群体破甲）',
        },
      ],
    },
  ]),

  assassin: buildBranchSpec('assassin', [
    {
      id: 'shadow',
      name: '影袭',
      desc: '爆发与背刺：绕后一击，残局收割',
      tiers: [
        {
          name: '暗影背刺',
          skills: ['asn_shadow_step'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'critRate', mode: 'flat', value: 0.005 }],
          desc: '每阶攻击 +3%、暴击 +0.5%（解锁【暗影背刺】切后爆发）',
        },
        {
          name: '致命要害',
          skills: ['asn_p_lethal'],
          mods: [{ stat: 'critDmg', mode: 'flat', value: 0.03 }, { stat: 'critRate', mode: 'flat', value: 0.008 }],
          desc: '每阶爆伤 +3%、暴击 +0.8%（解锁【致命要害】）',
        },
        {
          name: '饮血瞬杀',
          skills: ['asn_siphon_blade'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }, { stat: 'lifesteal', mode: 'flat', value: 0.005 }],
          desc: '每阶攻击 +4%、吸血 +0.5%（解锁【饮血瞬杀】）',
        },
        {
          name: '猎杀直觉',
          skills: ['asn_p_ambush_aura'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }, { stat: 'armorPen', mode: 'flat', value: 0.01 }],
          desc: '每阶攻击 +4%、穿甲 +1%（解锁【猎杀直觉】）',
        },
        {
          name: '永夜千刃舞',
          skills: ['asn_nightmare_dance'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.05 }, { stat: 'critDmg', mode: 'flat', value: 0.04 }],
          desc: '【影袭·招牌】每阶攻击 +5%、爆伤 +4%（解锁【永夜千刃舞】）',
        },
      ],
    },
    {
      id: 'venom',
      name: '剧毒',
      desc: '持续伤害与禁疗：让敌人慢慢烂掉',
      tiers: [
        {
          name: '淬毒割喉',
          skills: ['asn_venom_cut'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'armorPen', mode: 'flat', value: 0.008 }],
          desc: '每阶攻击 +3%、穿甲 +0.8%（解锁【淬毒割喉】）',
        },
        {
          name: '剧毒专精',
          skills: ['asn_p_venom'],
          mods: [{ stat: 'armorPen', mode: 'flat', value: 0.012 }, { stat: 'atk', mode: 'pct', value: 0.02 }],
          desc: '每阶穿甲 +1.2%、攻击 +2%（解锁【剧毒专精】）',
        },
        {
          name: '死神印记',
          skills: ['asn_death_mark'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }, { stat: 'critRate', mode: 'flat', value: 0.005 }],
          desc: '每阶攻击 +4%、暴击 +0.5%（解锁【死神印记】）',
        },
        {
          name: '慢性毒发',
          skills: ['asn_p_chronic'],
          mods: [{ stat: 'critRate', mode: 'flat', value: 0.005 }, { stat: 'critDmg', mode: 'flat', value: 0.02 }],
          desc: '每阶暴击 +0.5%、爆伤 +2%（解锁【慢性毒发】）',
        },
        {
          name: '瘟疫爆发',
          skills: ['asn_plague_burst'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.05 }, { stat: 'armorPen', mode: 'flat', value: 0.012 }],
          desc: '【剧毒·招牌】每阶攻击 +5%、穿甲 +1.2%（解锁【瘟疫爆发】群体剧毒+禁疗）',
        },
      ],
    },
    {
      id: 'swift',
      name: '疾影',
      desc: '爆伤与连击：快到看不清',
      tiers: [
        {
          name: '双刃连刺',
          skills: ['asn_twin_fang'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'critDmg', mode: 'flat', value: 0.02 }],
          desc: '每阶攻击 +3%、爆伤 +2%（解锁【双刃连刺】）',
        },
        {
          name: '影步疾行',
          skills: ['asn_p_shadow_haste'],
          mods: [{ stat: 'critDmg', mode: 'flat', value: 0.025 }, { stat: 'critRate', mode: 'flat', value: 0.005 }],
          desc: '每阶爆伤 +2.5%、暴击 +0.5%（解锁【影步疾行】）',
        },
        {
          name: '暗刃风暴',
          skills: ['asn_blade_fan'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }, { stat: 'critDmg', mode: 'flat', value: 0.015 }],
          desc: '每阶攻击 +4%、爆伤 +1.5%（解锁【暗刃风暴】）',
        },
        {
          name: '暗影汲取',
          skills: ['asn_p_leech'],
          mods: [{ stat: 'lifesteal', mode: 'flat', value: 0.01 }, { stat: 'critDmg', mode: 'flat', value: 0.015 }],
          desc: '每阶吸血 +1%、爆伤 +1.5%（解锁【暗影汲取】）',
        },
        {
          name: '幻影十字斩',
          skills: ['asn_phantom_slash'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.05 }, { stat: 'critRate', mode: 'flat', value: 0.01 }],
          desc: '【疾影·招牌】每阶攻击 +5%、暴击 +1%（解锁【幻影十字斩】）',
        },
      ],
    },
  ]),

  archer: buildBranchSpec('archer', [
    {
      id: 'snipe',
      name: '狙击',
      desc: '单体穿甲，专杀后排核心',
      tiers: [
        {
          name: '穿云裂箭',
          skills: ['arc_piercing_arrow'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'armorPen', mode: 'flat', value: 0.01 }],
          desc: '每阶攻击 +3%、穿甲 +1%（解锁【穿云裂箭】狙杀后排）',
        },
        {
          name: '鹰眼专注',
          skills: ['arc_p_eagle_eye'],
          mods: [{ stat: 'critRate', mode: 'flat', value: 0.008 }, { stat: 'critDmg', mode: 'flat', value: 0.03 }],
          desc: '每阶暴击 +0.8%、爆伤 +3%（解锁【鹰眼专注】）',
        },
        {
          name: '精准爆头',
          skills: ['arc_headshot'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }, { stat: 'armorPen', mode: 'flat', value: 0.01 }],
          desc: '每阶攻击 +4%、穿甲 +1%（解锁【精准爆头】）',
        },
        {
          name: '稳固瞄准',
          skills: ['arc_p_steady_aim'],
          mods: [{ stat: 'critDmg', mode: 'flat', value: 0.03 }, { stat: 'atk', mode: 'pct', value: 0.03 }],
          desc: '每阶爆伤 +3%、攻击 +3%（解锁【稳固瞄准】）',
        },
        {
          name: '星辰狙击',
          skills: ['arc_sniper_shot'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.05 }, { stat: 'armorPen', mode: 'flat', value: 0.015 }],
          desc: '【狙击·招牌】每阶攻击 +5%、穿甲 +1.5%（解锁【星辰狙击】）',
        },
      ],
    },
    {
      id: 'rain',
      name: '箭雨',
      desc: '群体覆盖，清场',
      tiers: [
        {
          name: '漫天箭雨',
          skills: ['arc_arrow_rain'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }],
          desc: '每阶攻击 +3%（解锁【漫天箭雨】群体覆盖）',
        },
        {
          name: '箭雨专精',
          skills: ['arc_p_rainmaster'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'critDmg', mode: 'flat', value: 0.03 }],
          desc: '每阶攻击 +3%、爆伤 +3%（解锁【箭雨专精】）',
        },
        {
          name: '飓风贯穿',
          skills: ['arc_wind_pierce'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }, { stat: 'armorPen', mode: 'flat', value: 0.01 }],
          desc: '每阶攻击 +4%、穿甲 +1%（解锁【飓风贯穿】）',
        },
        {
          name: '破空箭袋',
          skills: ['arc_p_quiver'],
          mods: [{ stat: 'armorPen', mode: 'flat', value: 0.012 }],
          desc: '每阶穿甲 +1.2%（解锁【破空箭袋】全队穿甲）',
        },
        {
          name: '风暴万箭诀',
          skills: ['arc_tempest_storm'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.05 }, { stat: 'armorPen', mode: 'flat', value: 0.01 }],
          desc: '【箭雨·招牌】每阶攻击 +5%、穿甲 +1%（解锁【风暴万箭诀】）',
        },
      ],
    },
    {
      id: 'hunt',
      name: '游猎',
      desc: '爆伤机动与多段连射',
      tiers: [
        {
          name: '疾风连射',
          skills: ['arc_rapid_volley'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'critDmg', mode: 'flat', value: 0.02 }],
          desc: '每阶攻击 +3%、爆伤 +2%（解锁【疾风连射】）',
        },
        {
          name: '迅捷拉弦',
          skills: ['arc_p_quickdraw'],
          mods: [{ stat: 'critDmg', mode: 'flat', value: 0.025 }, { stat: 'critRate', mode: 'flat', value: 0.005 }],
          desc: '每阶爆伤 +2.5%、暴击 +0.5%（解锁【迅捷拉弦】）',
        },
        {
          name: '苍穹齐射',
          skills: ['arc_gale_barrage'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }, { stat: 'critRate', mode: 'flat', value: 0.005 }],
          desc: '每阶攻击 +4%、暴击 +0.5%（解锁【苍穹齐射】三段连射）',
        },
        {
          name: '疾风行军',
          skills: ['arc_p_wind_aura'],
          mods: [{ stat: 'critDmg', mode: 'flat', value: 0.02 }, { stat: 'atk', mode: 'pct', value: 0.02 }],
          desc: '每阶爆伤 +2%、攻击 +2%（解锁【疾风行军】）',
        },
        {
          name: '天降箭幕',
          skills: ['arc_skyfall'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.05 }, { stat: 'critRate', mode: 'flat', value: 0.008 }],
          desc: '【游猎·招牌】每阶攻击 +5%、暴击 +0.8%（解锁【天降箭幕】两轮群射）',
        },
      ],
    },
  ]),

  mage: buildBranchSpec('mage', [
    {
      id: 'pyro',
      name: '烈焰',
      desc: '爆发与灼烧',
      tiers: [
        {
          name: '烈阳焚天',
          skills: ['mag_solar_flare'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'critDmg', mode: 'flat', value: 0.02 }],
          desc: '每阶攻击 +3%、爆伤 +2%（解锁【烈阳焚天】）',
        },
        {
          name: '烈焰专精',
          skills: ['mag_p_pyro'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'critDmg', mode: 'flat', value: 0.03 }],
          desc: '每阶攻击 +3%、爆伤 +3%（解锁【烈焰专精】）',
        },
        {
          name: '焰浪',
          skills: ['mag_flame_wave'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }, { stat: 'critDmg', mode: 'flat', value: 0.02 }],
          desc: '每阶攻击 +4%、爆伤 +2%（解锁【焰浪】前排灼烧）',
        },
        {
          name: '元素主宰',
          skills: ['mag_p_elemental_mastery'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }],
          desc: '每阶攻击 +4%（解锁【元素主宰】）',
        },
        {
          name: '末日星陨',
          skills: ['mag_cataclysm'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.05 }, { stat: 'critDmg', mode: 'flat', value: 0.04 }],
          desc: '【烈焰·招牌】每阶攻击 +5%、爆伤 +4%（解锁【末日星陨】）',
        },
      ],
    },
    {
      id: 'arcane',
      name: '奥术',
      desc: '穿防单体，专杀硬目标',
      tiers: [
        {
          name: '星陨射线',
          skills: ['mag_meteor_lance'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'armorPen', mode: 'flat', value: 0.01 }],
          desc: '每阶攻击 +3%、穿甲 +1%（解锁【星陨射线】）',
        },
        {
          name: '奥术洪流',
          skills: ['mag_p_arcane_focus'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'critDmg', mode: 'flat', value: 0.02 }],
          desc: '每阶攻击 +3%、爆伤 +2%（解锁【奥术洪流】）',
        },
        {
          name: '虚空穿刺',
          skills: ['mag_void_lance'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }, { stat: 'armorPen', mode: 'flat', value: 0.01 }],
          desc: '每阶攻击 +4%、穿甲 +1%（解锁【虚空穿刺】）',
        },
        {
          name: '秘法共鸣',
          skills: ['mag_p_wisdom_aura'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'armorPen', mode: 'flat', value: 0.01 }],
          desc: '每阶攻击 +3%、穿甲 +1%（解锁【秘法共鸣】）',
        },
        {
          name: '奥术解离',
          skills: ['mag_arcane_disintegrate'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.05 }, { stat: 'armorPen', mode: 'flat', value: 0.015 }],
          desc: '【奥术·招牌】每阶攻击 +5%、穿甲 +1.5%（解锁【奥术解离】）',
        },
      ],
    },
    {
      id: 'frost',
      name: '冰霜',
      desc: '控制与削弱，让敌人又慢又脆',
      tiers: [
        {
          name: '奥术新星',
          skills: ['mag_arcane_nova'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'critRate', mode: 'flat', value: 0.005 }],
          desc: '每阶攻击 +3%、暴击 +0.5%（解锁【奥术新星】）',
        },
        {
          name: '永冻领域',
          skills: ['mag_p_permafrost'],
          mods: [{ stat: 'dmgReduction', mode: 'flat', value: 0.008 }],
          desc: '每阶固定减伤 +0.8%（解锁【永冻领域】）',
        },
        {
          name: '雷霆链击',
          skills: ['mag_chain_lightning'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }],
          desc: '每阶攻击 +4%（解锁【雷霆链击】）',
        },
        {
          name: '碎冰',
          skills: ['mag_p_shatter'],
          mods: [{ stat: 'critRate', mode: 'flat', value: 0.008 }],
          desc: '每阶暴击 +0.8%（解锁【碎冰】）',
        },
        {
          name: '极寒爆裂',
          skills: ['mag_frost_burst'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.05 }, { stat: 'armorPen', mode: 'flat', value: 0.01 }],
          desc: '【冰霜·招牌】每阶攻击 +5%、穿甲 +1%（解锁【极寒爆裂】减攻减防）',
        },
      ],
    },
  ]),

  priest: buildBranchSpec('priest', [
    {
      id: 'holy',
      name: '圣愈',
      desc: '单体强疗与急救免死',
      tiers: [
        {
          name: '圣光治愈',
          skills: ['pri_holy_mend'],
          mods: [{ stat: 'healPower', mode: 'flat', value: 0.02 }, { stat: 'maxHp', mode: 'pct', value: 0.02 }],
          desc: '每阶治疗 +2%、生命 +2%（解锁【圣光治愈】）',
        },
        {
          name: '恩典光环',
          skills: ['pri_p_grace_aura'],
          mods: [{ stat: 'maxHp', mode: 'pct', value: 0.03 }, { stat: 'hpRegen', mode: 'pct', value: 0.04 }],
          desc: '每阶生命 +3%、回血 +4%（解锁【恩典光环】）',
        },
        {
          name: '瞬发急救',
          skills: ['pri_flash_heal'],
          mods: [{ stat: 'healPower', mode: 'flat', value: 0.03 }],
          desc: '每阶治疗 +3%（解锁【瞬发急救】）',
        },
        {
          name: '圣洁护体',
          skills: ['pri_p_sanctified'],
          mods: [{ stat: 'maxHp', mode: 'pct', value: 0.04 }, { stat: 'dmgReduction', mode: 'flat', value: 0.008 }],
          desc: '每阶生命 +4%、减伤 +0.8%（解锁【圣洁护体】）',
        },
        {
          name: '天使之触',
          skills: ['pri_angelic_touch'],
          mods: [{ stat: 'healPower', mode: 'flat', value: 0.04 }, { stat: 'maxHp', mode: 'pct', value: 0.03 }],
          desc: '【圣愈·招牌】每阶治疗 +4%、生命 +3%（解锁【天使之触】）',
        },
      ],
    },
    {
      id: 'prayer',
      name: '祷言',
      desc: '群疗与持续回复',
      tiers: [
        {
          name: '神圣庇护',
          skills: ['pri_divine_sanctuary'],
          mods: [{ stat: 'healPower', mode: 'flat', value: 0.02 }, { stat: 'maxHp', mode: 'pct', value: 0.02 }],
          desc: '每阶治疗 +2%、生命 +2%（解锁【神圣庇护】群疗）',
        },
        {
          name: '虔诚祷告',
          skills: ['pri_p_devotion'],
          mods: [{ stat: 'healPower', mode: 'flat', value: 0.03 }],
          desc: '每阶治疗 +3%（解锁【虔诚祷告】）',
        },
        {
          name: '生命赞美诗',
          skills: ['pri_prayer_renewal'],
          mods: [{ stat: 'healPower', mode: 'flat', value: 0.03 }, { stat: 'maxHp', mode: 'pct', value: 0.02 }],
          desc: '每阶治疗 +3%、生命 +2%（解锁【生命赞美诗】）',
        },
        {
          name: '圣光壁垒',
          skills: ['pri_p_blessed_shield'],
          mods: [{ stat: 'dmgReduction', mode: 'flat', value: 0.008 }, { stat: 'maxHp', mode: 'pct', value: 0.03 }],
          desc: '每阶减伤 +0.8%、生命 +3%（解锁【圣光壁垒】）',
        },
        {
          name: '神迹降临',
          skills: ['pri_miracle'],
          mods: [{ stat: 'healPower', mode: 'flat', value: 0.04 }, { stat: 'maxHp', mode: 'pct', value: 0.04 }],
          desc: '【祷言·招牌】每阶治疗 +4%、生命 +4%（解锁【神迹降临】）',
        },
      ],
    },
    {
      id: 'judgement',
      name: '惩戒',
      desc: '治疗转伤害，边打边奶',
      tiers: [
        {
          name: '神圣惩击',
          skills: ['pri_smite'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'critRate', mode: 'flat', value: 0.005 }],
          desc: '每阶攻击 +3%、暴击 +0.5%（解锁【神圣惩击】）',
        },
        {
          name: '审判',
          skills: ['pri_p_judgement'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'armorPen', mode: 'flat', value: 0.008 }],
          desc: '每阶攻击 +3%、穿甲 +0.8%（解锁【审判】）',
        },
        {
          name: '圣光新星',
          skills: ['pri_holy_nova'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }],
          desc: '每阶攻击 +4%（解锁【圣光新星】伤害转治疗）',
        },
        {
          name: '慈悲',
          skills: ['pri_p_mercy'],
          mods: [{ stat: 'healPower', mode: 'flat', value: 0.03 }, { stat: 'atk', mode: 'pct', value: 0.02 }],
          desc: '每阶治疗 +3%、攻击 +2%（解锁【慈悲】）',
        },
        {
          name: '末日审判',
          skills: ['pri_judgement_day'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.05 }, { stat: 'armorPen', mode: 'flat', value: 0.01 }],
          desc: '【惩戒·招牌】每阶攻击 +5%、穿甲 +1%（解锁【末日审判】）',
        },
      ],
    },
  ]),

  support: buildBranchSpec('support', [
    {
      id: 'war',
      name: '战歌',
      desc: '攻击与爆伤增益，全队增伤',
      tiers: [
        {
          name: '破阵乐章',
          skills: ['sup_war_hymn'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.02 }, { stat: 'critDmg', mode: 'flat', value: 0.015 }],
          desc: '每阶攻击 +2%、爆伤 +1.5%（解锁【破阵乐章】）',
        },
        {
          name: '战神颂歌',
          skills: ['sup_p_war_anthem'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'critRate', mode: 'flat', value: 0.005 }],
          desc: '每阶攻击 +3%、暴击 +0.5%（解锁【战神颂歌】）',
        },
        {
          name: '鼓舞和弦',
          skills: ['sup_rally_chord'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'critDmg', mode: 'flat', value: 0.015 }],
          desc: '每阶攻击 +3%、爆伤 +1.5%（解锁【鼓舞和弦】）',
        },
        {
          name: '狂澜协奏',
          skills: ['sup_p_crit_symphony'],
          mods: [{ stat: 'critDmg', mode: 'flat', value: 0.04 }, { stat: 'lifesteal', mode: 'flat', value: 0.005 }],
          desc: '每阶爆伤 +4%、吸血 +0.5%（解锁【狂澜协奏】）',
        },
        {
          name: '史诗终章',
          skills: ['sup_heroic_finale'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }, { stat: 'critDmg', mode: 'flat', value: 0.03 }],
          desc: '【战歌·招牌】每阶攻击 +4%、爆伤 +3%（解锁【史诗终章】）',
        },
      ],
    },
    {
      id: 'guard',
      name: '守护',
      desc: '减伤护盾与团队续航',
      tiers: [
        {
          name: '治愈小夜曲',
          skills: ['sup_soothing_ballad'],
          mods: [{ stat: 'healPower', mode: 'flat', value: 0.02 }, { stat: 'maxHp', mode: 'pct', value: 0.02 }],
          desc: '每阶治疗 +2%、生命 +2%（解锁【治愈小夜曲】）',
        },
        {
          name: '守护进行曲',
          skills: ['sup_p_guardian_march'],
          mods: [{ stat: 'def', mode: 'pct', value: 0.03 }, { stat: 'maxHp', mode: 'pct', value: 0.03 }],
          desc: '每阶防御 +3%、生命 +3%（解锁【守护进行曲】）',
        },
        {
          name: '生命交响曲',
          skills: ['sup_symphony_heal'],
          mods: [{ stat: 'healPower', mode: 'flat', value: 0.03 }, { stat: 'maxHp', mode: 'pct', value: 0.02 }],
          desc: '每阶治疗 +3%、生命 +2%（解锁【生命交响曲】）',
        },
        {
          name: '守护和弦',
          skills: ['sup_p_ward'],
          mods: [{ stat: 'dmgReduction', mode: 'flat', value: 0.008 }],
          desc: '每阶固定减伤 +0.8%（解锁【守护和弦】）',
        },
        {
          name: '圣盾合唱',
          skills: ['sup_aegis_chorus'],
          mods: [{ stat: 'healPower', mode: 'flat', value: 0.04 }, { stat: 'maxHp', mode: 'pct', value: 0.03 }],
          desc: '【守护·招牌】每阶治疗 +4%、生命 +3%（解锁【圣盾合唱】全队护盾）',
        },
      ],
    },
    {
      id: 'harvest',
      name: '丰饶',
      desc: '金币经验与掉落增益',
      tiers: [
        {
          name: '穿心音刃',
          skills: ['sup_sonic_bolt'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'critRate', mode: 'flat', value: 0.005 }],
          desc: '每阶攻击 +3%、暴击 +0.5%（解锁【穿心音刃】）',
        },
        {
          name: '丰饶旋律',
          skills: ['sup_p_fortune_tune'],
          mods: [{ stat: 'goldBonus', mode: 'flat', value: 0.02 }, { stat: 'expBonus', mode: 'flat', value: 0.02 }],
          desc: '每阶金币 +2%、经验 +2%（解锁【丰饶旋律】）',
        },
        {
          name: '破甲不协和音',
          skills: ['sup_dissonance'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.03 }, { stat: 'armorPen', mode: 'flat', value: 0.01 }],
          desc: '每阶攻击 +3%、穿甲 +1%（解锁【破甲不协和音】）',
        },
        {
          name: '丰收',
          skills: ['sup_p_harvest'],
          mods: [{ stat: 'goldBonus', mode: 'flat', value: 0.015 }, { stat: 'expBonus', mode: 'flat', value: 0.015 }],
          desc: '每阶金币 +1.5%、经验 +1.5%（解锁【丰收】）',
        },
        {
          name: '丰收圆舞曲',
          skills: ['sup_harvest_waltz'],
          mods: [{ stat: 'atk', mode: 'pct', value: 0.04 }, { stat: 'healPower', mode: 'flat', value: 0.03 }],
          desc: '【丰饶·招牌】每阶攻击 +4%、治疗 +3%（解锁【丰收圆舞曲】）',
        },
      ],
    },
  ]),
};

/**
 * 获取某英雄当前可见的完整技能树节点列表
 * - 通用天赋（单路径，Lv.5/10/15，所有职业共享）
 * - 专精分支（Lv.20 起，3 条流派）
 */
export function getHeroSkillTreeNodes(classId) {
  const specNodes = SPECIALIZATION_TREES[classId] || [];
  const generalNodes = NOVICE_TREE_NODES.map((n, idx) => ({
    ...n,
    path: 'general',
    tier: idx + 1,
    costPerRank: n.costPerRank || 1,
  }));
  return [...generalNodes, ...specNodes];
}

export const SKILL_RANK_ACTIVE_BONUS = 0.14;
export const SKILL_RANK_PASSIVE_BONUS = 0.15;

/**
 * 查找解锁指定技能 ID 的技能树节点
 */
export function getSkillUnlockNode(classId, skillId) {
  if (!skillId) return null;
  const nodes = getHeroSkillTreeNodes(classId);
  return nodes.find((n) => (n.unlockSkills || []).includes(skillId)) || null;
}

/**
 * 按技能树节点投入阶数实时强化技能威力（解决“点高阶只耗点不强化技能”的问题）：
 * - 主动技能：2 阶起每阶伤害/治疗/护盾/持续伤害倍率 +14%、穿甲/减益/吸血 +2%；满阶额外冷却 -1.2 秒（约 -1 回合）
 * - 被动技能：2 阶起每阶被动词条数值 +15%
 */
export function getEffectiveSkillForHero(hero, baseSkill) {
  if (!baseSkill) return null;
  if (!hero) return baseSkill;
  const node = getSkillUnlockNode(hero.classId, baseSkill.id);
  const rank = node ? Math.max(0, hero.skillRanks?.[node.id] || 0) : 1;
  const maxRank = node ? node.maxRank || 5 : 1;
  const effectiveRank = Math.max(1, rank);
  const extraRanks = Math.max(0, effectiveRank - 1);
  const isMaxed = Boolean(node && rank >= maxRank && maxRank > 1);

  if (baseSkill.type === 'passive') {
    const scale = 1 + extraRanks * SKILL_RANK_PASSIVE_BONUS;
    return {
      ...baseSkill,
      skillRank: effectiveRank,
      skillMaxRank: maxRank,
      rankScale: scale,
      isMaxRank: isMaxed,
      branchId: node?.branch || null,
      modifiers: (baseSkill.modifiers || []).map((m) => ({
        ...m,
        value: Math.round(m.value * scale * 10000) / 10000,
      })),
    };
  }

  const scale = 1 + extraRanks * SKILL_RANK_ACTIVE_BONUS;
  const round2 = (v) => Math.round(v * 100) / 100;
  const round3 = (v) => Math.round(v * 1000) / 1000;
  return {
    ...baseSkill,
    skillRank: effectiveRank,
    skillMaxRank: maxRank,
    rankScale: scale,
    isMaxRank: isMaxed,
    branchId: node?.branch || null,
    cooldown: isMaxed ? Math.max(2.5, round2((baseSkill.cooldown || 6) - 1.2)) : baseSkill.cooldown,
    damageMultiplier: baseSkill.damageMultiplier ? round2(baseSkill.damageMultiplier * scale) : 0,
    defScaling: baseSkill.defScaling ? round2(baseSkill.defScaling * scale) : 0,
    healAtkMultiplier: baseSkill.healAtkMultiplier ? round2(baseSkill.healAtkMultiplier * scale) : 0,
    healMaxHpRatio: baseSkill.healMaxHpRatio ? round3(baseSkill.healMaxHpRatio * scale) : 0,
    shieldAtkMultiplier: baseSkill.shieldAtkMultiplier ? round2(baseSkill.shieldAtkMultiplier * scale) : 0,
    shieldMaxHpRatio: baseSkill.shieldMaxHpRatio ? round3(baseSkill.shieldMaxHpRatio * scale) : 0,
    dotPctAtk: baseSkill.dotPctAtk ? round2(baseSkill.dotPctAtk * scale) : 0,
    armorPen: baseSkill.armorPen ? Math.min(0.85, round3(baseSkill.armorPen + extraRanks * 0.02)) : 0,
    defDownPct: baseSkill.defDownPct ? Math.min(0.65, round3(baseSkill.defDownPct + extraRanks * 0.02)) : 0,
    atkDownPct: baseSkill.atkDownPct ? Math.min(0.55, round3(baseSkill.atkDownPct + extraRanks * 0.02)) : 0,
    healRatio: baseSkill.healRatio ? Math.min(0.95, round3(baseSkill.healRatio + extraRanks * 0.025)) : 0,
    executeBonus: baseSkill.executeBonus ? round2(baseSkill.executeBonus + extraRanks * 0.15) : 0,
  };
}

/**
 * 获取角色已激活的同分支路线连动效果（在某分支投入 ≥ 2 点即激活该流派的专属机制连动）
 */
export function getHeroActiveBranchCombos(hero) {
  if (!hero) return [];
  const branches = getSpecBranches(hero.classId);
  if (branches.length === 0) return [];
  const nodes = SPECIALIZATION_TREES[hero.classId] || [];
  const active = [];
  for (const b of branches) {
    let pts = 0;
    for (const n of nodes) {
      if (n.branch === b.id) pts += (hero.skillRanks?.[n.id] || 0) * (n.costPerRank || 1);
    }
    if (pts >= 2) {
      active.push({ ...b, points: pts, comboKey: `${hero.classId}:${b.id}` });
    }
  }
  return active;
}

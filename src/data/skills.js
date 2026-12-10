/**
 * ============================================================================
 * 全职业技能库（共 90 个技能）
 * ----------------------------------------------------------------------------
 * - 勇者 (novice)：4 主动 + 2 被动
 * - 7 大专精职业（tank / warrior / assassin / archer / mage / priest / support）：
 *   每个职业严格配备【8 个主动技能 + 4 个被动技能】（7 × 12 = 84 个专精技能）
 * - 每名角色最多同时装备【4 个主动技能 + 2 个被动技能】
 * ============================================================================
 */

function active(classId, id, name, cfg) {
  return {
    id,
    classId,
    name,
    type: 'active',
    targetType: cfg.targetType || 'single_enemy',
    cooldown: cfg.cooldown ?? 6.0,
    damageMultiplier: cfg.damageMultiplier ?? 0,
    defScaling: cfg.defScaling ?? 0,
    armorPen: cfg.armorPen ?? 0,
    healRatio: cfg.healRatio ?? 0,
    healAtkMultiplier: cfg.healAtkMultiplier ?? 0,
    healMaxHpRatio: cfg.healMaxHpRatio ?? 0,
    // ---- 分支机制（护盾 / 嘲讽 / 削弱）----
    shieldAtkMultiplier: cfg.shieldAtkMultiplier ?? 0,
    shieldMaxHpRatio: cfg.shieldMaxHpRatio ?? 0,
    shieldSeconds: cfg.shieldSeconds ?? 8,
    tauntSeconds: cfg.tauntSeconds ?? 0,
    defDownPct: cfg.defDownPct ?? 0,
    defDownSeconds: cfg.defDownSeconds ?? 0,
    atkDownPct: cfg.atkDownPct ?? 0,
    atkDownSeconds: cfg.atkDownSeconds ?? 0,
    // 斩杀：目标每损失 1% 生命，本次伤害额外提高 executeBonus%
    executeBonus: cfg.executeBonus ?? 0,
    // 连击：一次施放命中 N 次（每次按 damageMultiplier 结算）
    hits: cfg.hits ?? 1,
    // 持续伤害：每秒造成 dotPctAtk × 施法者攻击的伤害，持续 dotSeconds 秒
    dotPctAtk: cfg.dotPctAtk ?? 0,
    dotSeconds: cfg.dotSeconds ?? 0,
    // 禁疗：命中后目标 N 秒内无法被治疗
    healBlockSeconds: cfg.healBlockSeconds ?? 0,
    desc: cfg.desc,
  };
}

function passive(classId, id, name, scope, modifiers, desc) {
  return {
    id,
    classId,
    name,
    type: 'passive',
    scope, // 'self' | 'party'
    modifiers,
    desc,
  };
}

const ALL_SKILLS = [
  // ==================== 勇者 (novice: 8 主动 + 3 被动 · 开局即有 5 主动 + 2 被动差异化流派可选) ====================
  active('novice', 'nov_slash', '勇者斩击', {
    cooldown: 4.5,
    damageMultiplier: 1.85,
    desc: '对主目标造成 185% 攻击力伤害，稳定的单体直伤',
  }),
  active('novice', 'nov_taunt_guard', '守护架势', {
    targetType: 'single_enemy',
    cooldown: 6.5,
    damageMultiplier: 1.15,
    defScaling: 0.85,
    shieldMaxHpRatio: 0.14,
    shieldSeconds: 6,
    tauntSeconds: 4,
    desc: '【初始·守护向】造成 115% 攻 + 85% 防，为自身附加 14% 最大生命护盾并嘲讽敌人 4 秒',
  }),
  active('novice', 'nov_pierce_shot', '穿隙毒箭', {
    targetType: 'back_row_single',
    cooldown: 5.5,
    damageMultiplier: 1.4,
    armorPen: 0.15,
    dotPctAtk: 0.45,
    dotSeconds: 6,
    desc: '【初始·游猎向】狙击敌方后排造成 140% 伤害（无视 15% 防御）并附加持续毒伤',
  }),
  active('novice', 'nov_ember_bolt', '余烬火球', {
    targetType: 'front_row',
    cooldown: 6.0,
    damageMultiplier: 1.25,
    defDownPct: 0.15,
    defDownSeconds: 6,
    desc: '【初始·法术向】轰击敌方前排造成 125% 伤害，并施加 15% 破甲持续 6 秒',
  }),
  active('novice', 'nov_battle_hymn', '战地鼓舞', {
    targetType: 'lowest_ally',
    cooldown: 6.5,
    healAtkMultiplier: 1.05,
    healMaxHpRatio: 0.06,
    shieldMaxHpRatio: 0.06,
    shieldSeconds: 6,
    desc: '【初始·支援向】为血量最低队友回复 105% 攻 + 6% 最大生命，并附加 6% 生命护盾',
  }),
  active('novice', 'nov_sweep', '回旋横斩', {
    targetType: 'all_enemies',
    cooldown: 7.0,
    damageMultiplier: 1.25,
    desc: '横扫全体敌人，造成 125% 攻击力伤害',
  }),
  active('novice', 'nov_guard_strike', '护盾突刺', {
    cooldown: 6.0,
    damageMultiplier: 1.4,
    defScaling: 0.9,
    desc: '造成 140% 攻击 + 90% 防御的稳健打击',
  }),
  active('novice', 'nov_first_aid', '战地包扎', {
    targetType: 'lowest_ally',
    cooldown: 7.5,
    healAtkMultiplier: 1.4,
    healMaxHpRatio: 0.08,
    desc: '为血量比例最低队友回复 140% 攻击 + 8% 目标最大生命',
  }),
  passive(
    'novice',
    'nov_p_resolve',
    '勇者之心',
    'self',
    [
      { stat: 'atk', mode: 'pct', value: 0.1 },
      { stat: 'maxHp', mode: 'pct', value: 0.1 },
    ],
    '自身攻击 +10%，最大生命 +10%'
  ),
  passive(
    'novice',
    'nov_p_swift',
    '灵巧步伐',
    'self',
    [
      { stat: 'critRate', mode: 'flat', value: 0.05 },
      { stat: 'cdr', mode: 'flat', value: 0.05 },
    ],
    '【初始·敏捷向】自身暴击率 +5%，技能冷却缩减 +5%'
  ),
  passive(
    'novice',
    'nov_p_bond',
    '同伴羁绊',
    'party',
    [
      { stat: 'def', mode: 'pct', value: 0.08 },
      { stat: 'expBonus', mode: 'flat', value: 0.05 },
    ],
    '全队光环：防御 +8%，经验获取 +5%'
  ),

  // ==================== 1. 坦克 (tank: 3 分支 × 3 主动 + 2 被动) ====================
  // ---- 分支 A：守护（给队友套盾 / 团队减伤）----
  active('tank', 'tank_fortress_vow', '壁垒誓言', {
    targetType: 'all_allies',
    cooldown: 10.5,
    shieldMaxHpRatio: 0.1,
    shieldAtkMultiplier: 0.8,
    shieldSeconds: 10,
    desc: '为全体队友套上吸收盾：10% 各自最大生命 + 80% 攻击（持续 10 秒）',
  }),
  active('tank', 'tank_aegis_pulse', '圣盾脉动', {
    targetType: 'lowest_ally',
    cooldown: 6.0,
    healAtkMultiplier: 0.9,
    healMaxHpRatio: 0.1,
    shieldMaxHpRatio: 0.12,
    shieldSeconds: 8,
    desc: '守护最危急队友：回复 90% 攻 + 10% 最大生命，并附加 12% 最大生命护盾',
  }),
  active('tank', 'tank_titan_bulwark', '泰坦神盾', {
    targetType: 'all_allies',
    cooldown: 14.0,
    shieldMaxHpRatio: 0.22,
    shieldAtkMultiplier: 1.2,
    shieldSeconds: 12,
    desc: '【守护·招牌】全队护盾吸收：22% 各自最大生命 + 120% 攻击，持续 12 秒',
  }),

  // ---- 分支 B：壁垒（嘲讽吸仇恨 / 自身防御 / 反击）----
  active('tank', 'tank_shield_slam', '盾牌猛击', {
    cooldown: 5.0,
    damageMultiplier: 1.5,
    defScaling: 1.35,
    desc: '造成 150% 攻击 + 135% 防御的单体猛击',
  }),
  active('tank', 'tank_iron_recovery', '钢铁复苏', {
    targetType: 'self_heal',
    cooldown: 8.0,
    damageMultiplier: 1.4,
    defScaling: 1.0,
    healRatio: 0.45,
    desc: '重击目标并将 45% 伤害转化为自身生命',
  }),
  active('tank', 'tank_bastion_crush', '堡垒碾压', {
    cooldown: 6.5,
    damageMultiplier: 1.3,
    defScaling: 1.85,
    armorPen: 0.2,
    tauntSeconds: 6,
    desc: '【壁垒·招牌】造成 130% 攻 + 185% 防，并强制嘲讽敌方单体目标 6 秒',
  }),

  // ---- 分支 C：压制（破甲 / 减攻 / 群体削弱）----
  active('tank', 'tank_shockwave', '震荡盾波', {
    targetType: 'all_enemies',
    cooldown: 7.5,
    damageMultiplier: 1.0,
    defScaling: 0.95,
    desc: '以重盾砸地，对全体敌人造成 100% 攻 + 95% 防伤害',
  }),
  active('tank', 'tank_earthshatter', '裂地重压', {
    targetType: 'front_row',
    cooldown: 7.0,
    damageMultiplier: 1.35,
    defScaling: 1.4,
    defDownPct: 0.25,
    defDownSeconds: 8,
    desc: '重创敌方前排，造成 135% 攻 + 140% 防，并降低其 25% 防御 8 秒',
  }),
  active('tank', 'tank_dread_domain', '战栗领域', {
    targetType: 'all_enemies',
    cooldown: 12.0,
    damageMultiplier: 1.15,
    defScaling: 1.0,
    defDownPct: 0.35,
    defDownSeconds: 10,
    atkDownPct: 0.15,
    atkDownSeconds: 10,
    desc: '【压制·招牌】全体敌人防御 -35%、攻击 -15%，持续 10 秒',
  }),

  passive(
    'tank',
    'tank_p_aegis_aura',
    '神盾光环',
    'party',
    [
      { stat: 'def', mode: 'pct', value: 0.18 },
      { stat: 'maxHp', mode: 'pct', value: 0.1 },
    ],
    '全队光环：防御 +18%，最大生命 +10%'
  ),
  passive(
    'tank',
    'tank_p_phalanx',
    '不动明王阵',
    'party',
    [
      { stat: 'dmgReduction', mode: 'flat', value: 0.06 },
      { stat: 'hpRegen', mode: 'pct', value: 0.2 },
    ],
    '全队光环：固定减伤 +6%，每秒回血 +20%'
  ),
  passive(
    'tank',
    'tank_p_adamant',
    '金刚之躯',
    'self',
    [
      { stat: 'maxHp', mode: 'pct', value: 0.28 },
      { stat: 'dmgReduction', mode: 'flat', value: 0.1 },
    ],
    '自身最大生命 +28%，固定减伤 +10%'
  ),
  passive(
    'tank',
    'tank_p_regen',
    '不屈血脉',
    'self',
    [
      { stat: 'hpRegen', mode: 'pct', value: 0.5 },
      { stat: 'def', mode: 'pct', value: 0.22 },
    ],
    '自身每秒回血 +50%，防御 +22%'
  ),
  passive(
    'tank',
    'tank_p_sunder',
    '破甲专精',
    'party',
    [{ stat: 'armorPen', mode: 'flat', value: 0.1 }],
    '全队光环：无视目标 10% 防御'
  ),
  passive(
    'tank',
    'tank_p_intimidate',
    '战栗威压',
    'party',
    [
      { stat: 'atk', mode: 'pct', value: 0.1 },
      { stat: 'critRate', mode: 'flat', value: 0.03 },
    ],
    '全队光环：攻击 +10%，暴击率 +3%'
  ),

  // ==================== 2. 战士 (warrior: 8 主动 + 4 被动) ====================
  active('warrior', 'war_whirlwind', '旋风横扫', {
    targetType: 'all_enemies',
    cooldown: 6.0,
    damageMultiplier: 1.55,
    desc: '横扫全体敌人，造成 155% 攻击力伤害',
  }),
  active('warrior', 'war_blood_cleave', '嗜血重劈', {
    targetType: 'self_heal',
    cooldown: 7.0,
    damageMultiplier: 2.35,
    healRatio: 0.4,
    desc: '造成 235% 攻击伤害，40% 伤害转为自身回血',
  }),
  active('warrior', 'war_sunder', '破甲猛斩', {
    cooldown: 5.5,
    damageMultiplier: 2.2,
    armorPen: 0.35,
    desc: '劈裂敌甲，无视 35% 防御造成 220% 伤害',
  }),
  active('warrior', 'war_front_breaker', '断阵重斧', {
    targetType: 'front_row',
    cooldown: 6.5,
    damageMultiplier: 2.05,
    armorPen: 0.2,
    desc: '重创敌方全体前排，造成 205% 伤害（穿防 20%）',
  }),
  active('warrior', 'war_execute', '处决风暴', {
    cooldown: 8.5,
    damageMultiplier: 3.15,
    armorPen: 0.25,
    executeBonus: 0.8,
    desc: '蓄力处决一击：315% 伤害（穿防 25%），目标每损失 1% 生命额外 +0.8% 伤害',
  }),
  active('warrior', 'war_crimson_nova', '血怒震爆', {
    targetType: 'all_enemies',
    cooldown: 8.5,
    damageMultiplier: 1.9,
    desc: '引爆战意冲击全体敌人，造成 190% 攻击伤害',
  }),
  active('warrior', 'war_vampiric_fury', '狂血连斩', {
    targetType: 'self_heal',
    cooldown: 9.0,
    damageMultiplier: 2.85,
    healRatio: 0.48,
    desc: '狂暴连斩造成 285% 伤害，并吸取 48% 伤害生命',
  }),
  active('warrior', 'war_sky_splitter', '裂空霸斩', {
    targetType: 'all_enemies',
    cooldown: 11.0,
    damageMultiplier: 2.35,
    armorPen: 0.3,
    healRatio: 0.22,
    desc: '【嗜血·招牌】全体 235% 伤害（穿防 30%），并把 22% 伤害转化为自身生命',
  }),
  passive(
    'warrior',
    'war_p_bloodlust',
    '狂热血统',
    'self',
    [
      { stat: 'atk', mode: 'pct', value: 0.16 },
      { stat: 'critDmg', mode: 'flat', value: 0.12 },
      { stat: 'lifesteal', mode: 'flat', value: 0.05 },
    ],
    '自身攻击 +16%，爆伤 +12%，吸血 +5%'
  ),
  passive(
    'warrior',
    'war_p_battle_hardened',
    '百战之躯',
    'self',
    [
      { stat: 'maxHp', mode: 'pct', value: 0.22 },
      { stat: 'def', mode: 'pct', value: 0.16 },
    ],
    '自身最大生命 +22%，防御 +16%'
  ),
  passive(
    'warrior',
    'war_p_berserk_edge',
    '无双锋芒',
    'self',
    [
      { stat: 'critRate', mode: 'flat', value: 0.09 },
      { stat: 'critDmg', mode: 'flat', value: 0.3 },
    ],
    '自身暴击率 +9%，暴击伤害 +30%'
  ),
  passive(
    'warrior',
    'war_p_war_banner',
    '战神战意',
    'party',
    [
      { stat: 'atk', mode: 'pct', value: 0.12 },
      { stat: 'lifesteal', mode: 'flat', value: 0.025 },
    ],
    '全队光环：攻击 +12%，吸血 +2.5%'
  ),
  active('warrior', 'war_dread_charge', '崩阵践踏', {
    targetType: 'all_enemies',
    cooldown: 9.5,
    damageMultiplier: 1.7,
    defScaling: 0.4,
    armorPen: 0.2,
    defDownPct: 0.3,
    defDownSeconds: 8,
    desc: '【破阵·招牌】踏碎敌阵：全体 170% 伤害，并降低全体敌人 30% 防御 8 秒',
  }),
  passive(
    'warrior',
    'war_p_breaker',
    '破阵专精',
    'party',
    [{ stat: 'armorPen', mode: 'flat', value: 0.1 }],
    '全队光环：无视目标 10% 防御'
  ),
  passive(
    'warrior',
    'war_p_momentum',
    '乘胜追击',
    'party',
    [
      { stat: 'atk', mode: 'pct', value: 0.08 },
      { stat: 'critDmg', mode: 'flat', value: 0.06 },
    ],
    '全队光环：攻击 +8%，爆伤 +6%'
  ),

  // ==================== 3. 刺客 (assassin: 8 主动 + 4 被动) ====================
  active('assassin', 'asn_shadow_step', '暗影背刺', {
    targetType: 'back_row_single',
    cooldown: 5.0,
    damageMultiplier: 2.45,
    armorPen: 0.3,
    desc: '闪现切敌方后排（优先治疗），造成 245% 伤害并穿防 30%',
  }),
  active('assassin', 'asn_twin_fang', '双刃连刺', {
    cooldown: 4.5,
    damageMultiplier: 2.25,
    desc: '高速双刺，对目标造成 225% 攻击伤害',
  }),
  active('assassin', 'asn_venom_cut', '淬毒割喉', {
    targetType: 'back_row_single',
    cooldown: 6.5,
    damageMultiplier: 2.85,
    armorPen: 0.4,
    desc: '直取敌方后排要害，无视 40% 防御造成 285% 伤害',
  }),
  active('assassin', 'asn_blade_fan', '暗刃风暴', {
    targetType: 'all_enemies',
    cooldown: 7.0,
    damageMultiplier: 1.55,
    armorPen: 0.2,
    desc: '散射暗影飞刃，对全体敌人造成 155% 伤害（穿防 20%）',
  }),
  active('assassin', 'asn_siphon_blade', '饮血瞬杀', {
    targetType: 'self_heal',
    cooldown: 7.5,
    damageMultiplier: 2.6,
    armorPen: 0.25,
    healRatio: 0.35,
    desc: '瞬杀造成 260% 穿防伤害，回复 35% 伤害生命',
  }),
  active('assassin', 'asn_phantom_slash', '幻影十字斩', {
    targetType: 'back_row_single',
    cooldown: 8.5,
    damageMultiplier: 3.4,
    armorPen: 0.45,
    desc: '对敌方后排核心发动 340% 致命斩击（穿防 45%）',
  }),
  active('assassin', 'asn_death_mark', '死神印记', {
    cooldown: 9.0,
    damageMultiplier: 3.6,
    armorPen: 0.5,
    desc: '极高穿甲爆发：无视 50% 防御造成 360% 单体伤害',
  }),
  active('assassin', 'asn_nightmare_dance', '永夜千刃舞', {
    targetType: 'all_enemies',
    cooldown: 10.5,
    damageMultiplier: 2.2,
    armorPen: 0.35,
    desc: '终极影舞：穿梭全体敌人造成 220% 伤害（穿防 35%）',
  }),
  passive(
    'assassin',
    'asn_p_lethal',
    '致命要害',
    'self',
    [
      { stat: 'critRate', mode: 'flat', value: 0.14 },
      { stat: 'critDmg', mode: 'flat', value: 0.36 },
    ],
    '自身暴击率 +14%，暴击伤害 +36%'
  ),
  passive(
    'assassin',
    'asn_p_shadow_haste',
    '影步疾行',
    'self',
    [
      { stat: 'critDmg', mode: 'flat', value: 0.22 },
      { stat: 'atk', mode: 'pct', value: 0.14 },
    ],
    '自身爆伤 +22%，攻击 +14%'
  ),
  passive(
    'assassin',
    'asn_p_leech',
    '暗影汲取',
    'self',
    [
      { stat: 'lifesteal', mode: 'flat', value: 0.07 },
      { stat: 'critDmg', mode: 'flat', value: 0.25 },
    ],
    '自身吸血 +7%，暴击伤害 +25%'
  ),
  passive(
    'assassin',
    'asn_p_ambush_aura',
    '猎杀直觉',
    'party',
    [
      { stat: 'critRate', mode: 'flat', value: 0.06 },
      { stat: 'critDmg', mode: 'flat', value: 0.18 },
    ],
    '全队光环：暴击率 +6%，暴击伤害 +18%'
  ),

  active('assassin', 'asn_plague_burst', '瘟疫爆发', {
    targetType: 'all_enemies',
    cooldown: 12.0,
    damageMultiplier: 1.1,
    dotPctAtk: 0.22,
    dotSeconds: 10,
    healBlockSeconds: 6,
    desc: '【剧毒·招牌】全体 110% 伤害并附加剧毒（每秒 22% 攻击，持续 10 秒），中毒目标 6 秒内无法被治疗',
  }),
  passive(
    'assassin',
    'asn_p_venom',
    '剧毒专精',
    'self',
    [
      { stat: 'armorPen', mode: 'flat', value: 0.08 },
      { stat: 'atk', mode: 'pct', value: 0.06 },
    ],
    '自身穿甲 +8%，攻击 +6%'
  ),
  passive(
    'assassin',
    'asn_p_chronic',
    '慢性毒发',
    'self',
    [
      { stat: 'critRate', mode: 'flat', value: 0.05 },
      { stat: 'critDmg', mode: 'flat', value: 0.06 },
    ],
    '自身暴击 +5%，爆伤 +6%'
  ),

  // ==================== 4. 射手 (archer: 8 主动 + 4 被动) ====================
  active('archer', 'arc_rapid_volley', '疾风连射', {
    cooldown: 4.5,
    damageMultiplier: 2.35,
    desc: '高速连发箭矢，对主目标造成 235% 伤害',
  }),
  active('archer', 'arc_piercing_arrow', '穿云裂箭', {
    targetType: 'back_row_single',
    cooldown: 7.5,
    damageMultiplier: 3.05,
    armorPen: 0.4,
    desc: '优先狙杀敌方后排（治疗/法师），无视 40% 防御造成 305% 伤害',
  }),
  active('archer', 'arc_arrow_rain', '漫天箭雨', {
    targetType: 'all_enemies',
    cooldown: 7.0,
    damageMultiplier: 1.65,
    desc: '箭雨覆盖全体敌人，造成 165% 攻击伤害',
  }),
  active('archer', 'arc_headshot', '精准爆头', {
    cooldown: 6.5,
    damageMultiplier: 2.9,
    armorPen: 0.3,
    desc: '瞄准弱点造成 290% 单体伤害（穿防 30%）',
  }),
  active('archer', 'arc_wind_pierce', '飓风贯穿', {
    targetType: 'front_row',
    cooldown: 6.5,
    damageMultiplier: 2.05,
    armorPen: 0.35,
    desc: '贯穿敌方整个前排，造成 205% 伤害（穿防 35%）',
  }),
  active('archer', 'arc_gale_barrage', '苍穹齐射', {
    targetType: 'single_enemy',
    cooldown: 9.0,
    damageMultiplier: 0.95,
    hits: 3,
    armorPen: 0.2,
    desc: '【游猎·招牌】对主目标连射 3 次，每次 95% 伤害（穿防 20%）',
  }),
  active('archer', 'arc_sniper_shot', '星辰狙击', {
    targetType: 'back_row_single',
    cooldown: 9.5,
    damageMultiplier: 3.65,
    armorPen: 0.5,
    desc: '超远狙杀敌方后排核心：365% 伤害且无视 50% 防御',
  }),
  active('archer', 'arc_tempest_storm', '风暴万箭诀', {
    targetType: 'all_enemies',
    cooldown: 11.5,
    damageMultiplier: 2.45,
    armorPen: 0.3,
    desc: '终极箭术：万箭齐发造成全体 245% 伤害（穿防 30%）',
  }),
  passive(
    'archer',
    'arc_p_eagle_eye',
    '鹰眼专注',
    'self',
    [
      { stat: 'critRate', mode: 'flat', value: 0.12 },
      { stat: 'critDmg', mode: 'flat', value: 0.32 },
    ],
    '自身暴击率 +12%，暴击伤害 +32%'
  ),
  passive(
    'archer',
    'arc_p_quickdraw',
    '迅捷拉弦',
    'self',
    [
      { stat: 'critDmg', mode: 'flat', value: 0.28 },
      { stat: 'atk', mode: 'pct', value: 0.1 },
    ],
    '自身爆伤 +28%，攻击 +10%'
  ),
  passive(
    'archer',
    'arc_p_steady_aim',
    '稳固瞄准',
    'self',
    [
      { stat: 'atk', mode: 'pct', value: 0.24 },
      { stat: 'critRate', mode: 'flat', value: 0.07 },
    ],
    '自身攻击 +24%，暴击率 +7%'
  ),
  passive(
    'archer',
    'arc_p_wind_aura',
    '疾风行军',
    'party',
    [
      { stat: 'critDmg', mode: 'flat', value: 0.14 },
      { stat: 'goldBonus', mode: 'flat', value: 0.08 },
    ],
    '全队光环：爆伤 +14%，金币获取 +8%'
  ),

  passive(
    'archer',
    'arc_p_rainmaster',
    '箭雨专精',
    'party',
    [
      { stat: 'atk', mode: 'pct', value: 0.08 },
      { stat: 'critDmg', mode: 'flat', value: 0.1 },
    ],
    '全队光环：攻击 +8%，爆伤 +10%'
  ),
  passive(
    'archer',
    'arc_p_quiver',
    '破空箭袋',
    'party',
    [{ stat: 'armorPen', mode: 'flat', value: 0.08 }],
    '全队光环：无视目标 8% 防御'
  ),

  // ==================== 5. 法师 (mage: 8 主动 + 4 被动) ====================
  active('mage', 'mag_arcane_nova', '奥术新星', {
    targetType: 'all_enemies',
    cooldown: 6.0,
    damageMultiplier: 1.85,
    armorPen: 0.25,
    desc: '引爆奥术能量，全体 185% 伤害（无视 25% 防御）',
  }),
  active('mage', 'mag_meteor_lance', '星陨射线', {
    cooldown: 7.5,
    damageMultiplier: 3.3,
    armorPen: 0.45,
    desc: '高能奥术贯通，单体 330% 伤害（无视 45% 防御）',
  }),
  active('mage', 'mag_frost_burst', '极寒爆裂', {
    targetType: 'front_row',
    cooldown: 6.0,
    damageMultiplier: 2.25,
    armorPen: 0.3,
    atkDownPct: 0.18,
    atkDownSeconds: 7,
    defDownPct: 0.15,
    defDownSeconds: 7,
    desc: '【冰霜·招牌】冰爆重创敌方前排：225% 伤害（穿防 30%），并降低其 18% 攻击与 15% 防御 7 秒',
  }),
  active('mage', 'mag_chain_lightning', '雷霆链击', {
    targetType: 'all_enemies',
    cooldown: 7.5,
    damageMultiplier: 2.05,
    armorPen: 0.3,
    desc: '连锁闪电轰击全体敌人，造成 205% 穿防伤害',
  }),
  active('mage', 'mag_void_lance', '虚空穿刺', {
    targetType: 'back_row_single',
    cooldown: 8.0,
    damageMultiplier: 3.2,
    armorPen: 0.55,
    desc: '穿透前排直击敌方后排，无视 55% 防御造成 320% 伤害',
  }),
  active('mage', 'mag_solar_flare', '烈阳焚天', {
    targetType: 'all_enemies',
    cooldown: 9.5,
    damageMultiplier: 2.4,
    armorPen: 0.35,
    desc: '召唤烈阳灼烧全体敌人，造成 240% 穿防伤害',
  }),
  active('mage', 'mag_arcane_disintegrate', '奥术解离', {
    cooldown: 9.5,
    damageMultiplier: 3.95,
    armorPen: 0.6,
    desc: '单体法术极值：无视 60% 防御造成 395% 毁灭伤害',
  }),
  active('mage', 'mag_cataclysm', '末日星陨', {
    targetType: 'all_enemies',
    cooldown: 12.0,
    damageMultiplier: 2.85,
    armorPen: 0.45,
    desc: '终极禁咒：陨石雨轰击全体 285% 伤害（无视 45% 防御）',
  }),
  passive(
    'mage',
    'mag_p_arcane_focus',
    '奥术洪流',
    'self',
    [
      { stat: 'atk', mode: 'pct', value: 0.25 },
      { stat: 'critDmg', mode: 'flat', value: 0.24 },
    ],
    '自身攻击 +25%，暴击伤害 +24%'
  ),
  passive(
    'mage',
    'mag_p_mana_surge',
    '法力涌动',
    'self',
    [
      { stat: 'critDmg', mode: 'flat', value: 0.18 },
      { stat: 'critRate', mode: 'flat', value: 0.1 },
    ],
    '自身爆伤 +18%，暴击率 +10%'
  ),
  passive(
    'mage',
    'mag_p_elemental_mastery',
    '元素主宰',
    'self',
    [
      { stat: 'atk', mode: 'pct', value: 0.3 },
      { stat: 'critRate', mode: 'flat', value: 0.06 },
    ],
    '自身攻击 +30%，暴击率 +6%'
  ),
  passive(
    'mage',
    'mag_p_wisdom_aura',
    '秘法共鸣',
    'party',
    [
      { stat: 'atk', mode: 'pct', value: 0.14 },
      { stat: 'expBonus', mode: 'flat', value: 0.1 },
    ],
    '全队光环：攻击 +14%，经验获取 +10%'
  ),

  passive(
    'mage',
    'mag_p_pyro',
    '烈焰专精',
    'self',
    [
      { stat: 'atk', mode: 'pct', value: 0.1 },
      { stat: 'critDmg', mode: 'flat', value: 0.12 },
    ],
    '自身攻击 +10%，爆伤 +12%'
  ),
  passive(
    'mage',
    'mag_p_permafrost',
    '永冻领域',
    'party',
    [{ stat: 'dmgReduction', mode: 'flat', value: 0.04 }],
    '全队光环：固定减伤 +4%'
  ),
  passive(
    'mage',
    'mag_p_shatter',
    '碎冰',
    'party',
    [{ stat: 'critRate', mode: 'flat', value: 0.04 }],
    '全队光环：暴击率 +4%'
  ),

  // ==================== 6. 牧师/治疗 (priest: 8 主动 + 4 被动) ====================
  active('priest', 'pri_holy_mend', '圣光治愈', {
    targetType: 'lowest_ally',
    cooldown: 4.0,
    healAtkMultiplier: 2.4,
    healMaxHpRatio: 0.13,
    desc: '为血量最低队友回复 240% 攻击 + 13% 目标最大生命',
  }),
  active('priest', 'pri_divine_sanctuary', '神圣庇护', {
    targetType: 'all_allies',
    cooldown: 9.0,
    healAtkMultiplier: 1.55,
    healMaxHpRatio: 0.14,
    desc: '群体圣疗：全队回复 155% 攻击 + 14% 各自最大生命',
  }),
  active('priest', 'pri_smite', '神圣惩击', {
    cooldown: 5.5,
    damageMultiplier: 2.15,
    armorPen: 0.25,
    desc: '释放圣光射线，造成 215% 穿防伤害',
  }),
  active('priest', 'pri_flash_heal', '瞬发急救', {
    targetType: 'lowest_ally',
    cooldown: 3.0,
    healAtkMultiplier: 1.75,
    healMaxHpRatio: 0.09,
    desc: '极短 CD 急救：为危急队友回复 175% 攻 + 9% 最大生命',
  }),
  active('priest', 'pri_holy_nova', '圣光新星', {
    targetType: 'all_enemies',
    cooldown: 7.5,
    damageMultiplier: 1.55,
    armorPen: 0.2,
    healRatio: 0.25,
    desc: '【惩戒·招牌】圣光爆发：全体 155% 伤害，并把 25% 伤害转化为自身治疗',
  }),
  active('priest', 'pri_prayer_renewal', '生命赞美诗', {
    targetType: 'all_allies',
    cooldown: 7.0,
    healAtkMultiplier: 1.2,
    healMaxHpRatio: 0.11,
    desc: '持续群疗：全队回复 120% 攻击 + 11% 最大生命',
  }),
  active('priest', 'pri_angelic_touch', '天使之触', {
    targetType: 'lowest_ally',
    cooldown: 6.5,
    healAtkMultiplier: 3.3,
    healMaxHpRatio: 0.22,
    desc: '强效单体抬血：回复 330% 攻 + 22% 目标最大生命',
  }),
  active('priest', 'pri_miracle', '神迹降临', {
    targetType: 'all_allies',
    cooldown: 12.5,
    healAtkMultiplier: 2.2,
    healMaxHpRatio: 0.24,
    desc: '终极群疗神迹：全队回复 220% 攻击 + 24% 最大生命',
  }),
  passive(
    'priest',
    'pri_p_grace_aura',
    '恩典光环',
    'party',
    [
      { stat: 'maxHp', mode: 'pct', value: 0.14 },
      { stat: 'hpRegen', mode: 'pct', value: 0.3 },
    ],
    '全队光环：最大生命 +14%，每秒回血 +30%'
  ),
  passive(
    'priest',
    'pri_p_devotion',
    '虔诚祷告',
    'self',
    [
      { stat: 'healPower', mode: 'flat', value: 0.35 },
      { stat: 'atk', mode: 'pct', value: 0.18 },
    ],
    '自身治疗加成 +35%，攻击（法强）+18%'
  ),
  passive(
    'priest',
    'pri_p_sanctified',
    '圣洁护体',
    'self',
    [
      { stat: 'maxHp', mode: 'pct', value: 0.24 },
      { stat: 'def', mode: 'pct', value: 0.2 },
    ],
    '自身最大生命 +24%，防御 +20%'
  ),
  passive(
    'priest',
    'pri_p_blessed_shield',
    '圣光壁垒',
    'party',
    [
      { stat: 'def', mode: 'pct', value: 0.14 },
      { stat: 'dmgReduction', mode: 'flat', value: 0.05 },
    ],
    '全队光环：防御 +14%，固定减伤 +5%'
  ),

  passive(
    'priest',
    'pri_p_mercy',
    '慈悲',
    'self',
    [
      { stat: 'healPower', mode: 'flat', value: 0.15 },
      { stat: 'maxHp', mode: 'pct', value: 0.1 },
    ],
    '自身治疗 +15%，最大生命 +10%'
  ),
  passive(
    'priest',
    'pri_p_judgement',
    '审判',
    'party',
    [
      { stat: 'atk', mode: 'pct', value: 0.1 },
      { stat: 'armorPen', mode: 'flat', value: 0.05 },
    ],
    '全队光环：攻击 +10%，穿甲 +5%'
  ),

  // ==================== 7. 辅助 (support: 8 主动 + 4 被动) ====================
  active('support', 'sup_war_hymn', '破阵乐章', {
    targetType: 'all_enemies',
    cooldown: 6.0,
    damageMultiplier: 1.4,
    desc: '声波震慑全体敌人，造成 140% 攻击伤害',
  }),
  active('support', 'sup_soothing_ballad', '治愈小夜曲', {
    targetType: 'all_allies',
    cooldown: 8.0,
    healAtkMultiplier: 1.2,
    healMaxHpRatio: 0.09,
    desc: '为全体队友回复 120% 攻击 + 9% 各自最大生命',
  }),
  active('support', 'sup_sonic_bolt', '穿心音刃', {
    targetType: 'back_row_single',
    cooldown: 6.0,
    damageMultiplier: 2.25,
    armorPen: 0.3,
    desc: '穿透音刃干扰敌方后排，造成 225% 穿防伤害',
  }),
  active('support', 'sup_rally_chord', '鼓舞和弦', {
    targetType: 'lowest_ally',
    cooldown: 5.0,
    healAtkMultiplier: 1.85,
    healMaxHpRatio: 0.12,
    desc: '振奋危急队友，回复 185% 攻击 + 12% 最大生命',
  }),
  active('support', 'sup_dissonance', '破甲不协和音', {
    targetType: 'front_row',
    cooldown: 6.5,
    damageMultiplier: 1.8,
    armorPen: 0.4,
    desc: '瓦解敌方前排护甲，造成 180% 伤害（穿防 40%）',
  }),
  active('support', 'sup_symphony_heal', '生命交响曲', {
    targetType: 'all_allies',
    cooldown: 10.5,
    healAtkMultiplier: 1.6,
    healMaxHpRatio: 0.14,
    desc: '宏大乐章回复全队 160% 攻 + 14% 最大生命',
  }),
  active('support', 'sup_crescendo', '狂想高潮', {
    targetType: 'all_enemies',
    cooldown: 8.5,
    damageMultiplier: 1.95,
    armorPen: 0.25,
    desc: '音浪轰击全体敌人，造成 195% 穿防伤害',
  }),
  active('support', 'sup_heroic_finale', '史诗终章', {
    targetType: 'all_enemies',
    cooldown: 11.0,
    damageMultiplier: 2.35,
    armorPen: 0.35,
    desc: '终极战歌爆发：全体 235% 伤害（穿防 35%）',
  }),
  passive(
    'support',
    'sup_p_war_anthem',
    '战神颂歌',
    'party',
    [
      { stat: 'atk', mode: 'pct', value: 0.16 },
      { stat: 'critDmg', mode: 'flat', value: 0.12 },
      { stat: 'critRate', mode: 'flat', value: 0.05 },
    ],
    '全队光环：攻击 +16%，爆伤 +12%，暴击率 +5%'
  ),
  passive(
    'support',
    'sup_p_guardian_march',
    '守护进行曲',
    'party',
    [
      { stat: 'def', mode: 'pct', value: 0.16 },
      { stat: 'maxHp', mode: 'pct', value: 0.12 },
    ],
    '全队光环：防御 +16%，最大生命 +12%'
  ),
  passive(
    'support',
    'sup_p_fortune_tune',
    '丰饶旋律',
    'party',
    [
      { stat: 'goldBonus', mode: 'flat', value: 0.18 },
      { stat: 'expBonus', mode: 'flat', value: 0.18 },
    ],
    '全队光环：金币获取 +18%，经验获取 +18%'
  ),
  passive(
    'support',
    'sup_p_crit_symphony',
    '狂澜协奏',
    'party',
    [
      { stat: 'critDmg', mode: 'flat', value: 0.26 },
      { stat: 'lifesteal', mode: 'flat', value: 0.03 },
    ],
    '全队光环：暴击伤害 +26%，吸血 +3%'
  ),
  passive(
    'support',
    'sup_p_ward',
    '守护和弦',
    'party',
    [{ stat: 'dmgReduction', mode: 'flat', value: 0.04 }],
    '全队光环：固定减伤 +4%'
  ),
  passive(
    'support',
    'sup_p_harvest',
    '丰收',
    'party',
    [
      { stat: 'goldBonus', mode: 'flat', value: 0.08 },
      { stat: 'expBonus', mode: 'flat', value: 0.08 },
    ],
    '全队光环：金币 +8%，经验 +8%'
  ),
  active('support', 'sup_harvest_waltz', '丰收圆舞曲', {
    targetType: 'all_allies',
    cooldown: 11.5,
    healAtkMultiplier: 1.1,
    healMaxHpRatio: 0.12,
    shieldMaxHpRatio: 0.1,
    shieldSeconds: 9,
    desc: '【丰饶·招牌】全队回复 110% 攻 + 12% 最大生命，并附加 10% 最大生命护盾',
  }),

  // ==================== 分支补全：射手 / 法师 / 牧师 / 辅助 的招牌主动 ====================
  active('archer', 'arc_skyfall', '天降箭幕', {
    targetType: 'all_enemies',
    cooldown: 11.0,
    damageMultiplier: 1.05,
    hits: 2,
    armorPen: 0.2,
    desc: '【游猎·招牌】箭幕覆盖全体，连续 2 轮、每轮 105% 伤害（穿防 20%）',
  }),
  active('mage', 'mag_flame_wave', '焰浪', {
    targetType: 'front_row',
    cooldown: 7.0,
    damageMultiplier: 1.9,
    dotPctAtk: 0.15,
    dotSeconds: 6,
    desc: '【烈焰·招牌】烈焰浪潮灼烧敌方前排：190% 伤害 + 每秒 15% 攻击的灼烧（6 秒）',
  }),
  active('priest', 'pri_judgement_day', '末日审判', {
    targetType: 'all_enemies',
    cooldown: 12.0,
    damageMultiplier: 2.2,
    armorPen: 0.3,
    healRatio: 0.2,
    desc: '【惩戒·招牌】审判全体敌人：220% 穿防伤害，并把 20% 伤害转化为治疗',
  }),
  active('support', 'sup_aegis_chorus', '圣盾合唱', {
    targetType: 'all_allies',
    cooldown: 12.0,
    healAtkMultiplier: 0.8,
    healMaxHpRatio: 0.08,
    shieldMaxHpRatio: 0.14,
    shieldSeconds: 10,
    desc: '【守护·招牌】全队回复 80% 攻 + 8% 最大生命，并获得 14% 最大生命护盾',
  }),
];

export const SKILLS = ALL_SKILLS;
export const SKILLS_MAP = Object.fromEntries(ALL_SKILLS.map((s) => [s.id, s]));

export function getSkillsByClass(classId) {
  return ALL_SKILLS.filter((s) => s.classId === classId);
}

/** 兼容旧函数名 */
export function getClassSkills(classCfg) {
  if (!classCfg) return [];
  return getSkillsByClass(classCfg.id);
}

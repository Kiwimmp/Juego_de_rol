/**
 * ============================================================================
 * 放置 RPG V8.0 —— 12 固定角色 × 3 分支 × 5 节点 = 36 分支 / 180 数据驱动技能树
 * ----------------------------------------------------------------------------
 * - 技能树与技能解锁/技能等级完全解耦：
 *   - skillLevels (1..10)：通过金币升级技能基础倍率；
 *   - talentRanks (每节点 0..3 阶，总点数 Lv.10 起 5 点，每 +2 级 +1 点，上限 30 点)；
 * - 单分支 5 节点 × 3 阶 = 15 点，完整 3 分支 45 点空间，强制流派构筑取舍；
 * - 解锁门槛：Tier 1..5 分别要求角色 Lv.10 / 20 / 30 / 40 / 50，且前置节点满阶 (3/3)；
 * - 全部节点纯数据驱动，使用 11 种标准效果类型，不含任何可执行代码。
 * ============================================================================
 */

import { calcSkillLevelMultiplier, SKILL_MAX_LEVEL } from './formulas.js';

const TIER_LEVELS = [10, 20, 30, 40, 50];

/**
 * 构建单个角色 3 条分支 × 5 个节点的标准技能树配置
 */
function buildCharacterTree(characterId, prefix, branches) {
  const branchMeta = [];
  const nodes = [];

  for (const b of branches) {
    branchMeta.push({
      id: b.id,
      characterId,
      name: b.name,
      desc: b.desc,
    });

    b.nodes.forEach((n, idx) => {
      const tier = idx + 1;
      const id = `${prefix}_${b.id}_0${tier}`;
      const prevId = tier > 1 ? `${prefix}_${b.id}_0${tier - 1}` : null;
      const reqLv = TIER_LEVELS[idx];
      nodes.push({
        id,
        characterId,
        specId: characterId,
        branchId: b.id,
        branch: b.id,
        branchLabel: b.name,
        branchDesc: b.desc,
        tier,
        name: n.name,
        maxRank: 3,
        costPerRank: 1,
        requiredLevel: reqLv,
        unlockLevel: reqLv,
        prerequisites: prevId ? [prevId] : [],
        isCapstone: tier === 5,
        effects: n.effects,
        desc: n.desc,
      });
    });
  }

  return { branchMeta, nodes };
}

const TREE_DEFINITIONS = [
  // ==================== 1. 圣盾骑士：铁壁 / 守护 / 圣盾 ====================
  buildCharacterTree('shield_knight', 'sk', [
    {
      id: 'ironwall',
      name: '铁壁',
      desc: '以【盾反】为核心：用盾牌打击/钢铁壁垒进入反击姿态，嘲讽承伤、叠守护值并缩短盾击冷却，满阶化为范围盾反。',
      nodes: [
        { name: '重甲精通', desc: '每阶物抗 +4%、魔抗 +3%、效抗/控抗 +4%；使用【盾牌打击】后获得 1 层【盾反】（2 回合，受击时反击 70% 物攻，每阶 +12%）', effects: [{ type: 'stat_modifier', stat: 'def', mode: 'pct', valuePerRank: 0.04 }, { type: 'stat_modifier', stat: 'magicDef', mode: 'pct', valuePerRank: 0.03 }, { type: 'stat_modifier', stat: 'effectResist', mode: 'flat', valuePerRank: 0.04 }, { type: 'control_resist', valuePerRank: 0.04 }, { type: 'skill_effect', skillIds: ['sk_a1'], effect: { type: 'counter_attack', charges: 1, duration: 2, multiplier: 0.7 }, perRank: { multiplier: 0.12 } }] },
        { name: '壁垒深化', desc: '每阶【钢铁壁垒】双防增益强度 +8%；施放【钢铁壁垒】时获得 1 层【盾反】（2 回合，反击 70% 物攻，每阶 +12%）', effects: [{ type: 'buff_strength', skillIds: ['sk_a3'], valuePerRank: 0.08 }, { type: 'skill_effect', skillIds: ['sk_a3'], effect: { type: 'counter_attack', charges: 1, duration: 2, multiplier: 0.7 }, perRank: { multiplier: 0.12 } }] },
        { name: '坚定誓约', desc: '每阶受击/保护每周期守护值获取上限 +1；每次【盾反】命中额外获得 1 点守护值（每阶 +1）', effects: [{ type: 'passive_modifier', passiveId: 'sk_passive', key: 'maxPerCycle', valuePerRank: 1 }, { type: 'passive_modifier', passiveId: 'sk_passive', key: 'counterGuardGain', valuePerRank: 1 }] },
        { name: '铁壁回响', desc: '每阶【钢铁壁垒】【强制挑衅】增益持续 +0.34 回合（满阶 +1 回合），3阶【强制挑衅】冷却 -1；【盾反】触发时使【盾牌打击】冷却 -1 回合（每阶 +1）', effects: [{ type: 'buff_duration', skillIds: ['sk_a3'], valuePerRank: 0.34 }, { type: 'skill_cooldown', skillIds: ['sk_a2'], valuePerRank: 0.34 }, { type: 'passive_modifier', passiveId: 'sk_passive', key: 'counterCdReduce', valuePerRank: 1 }] },
        { name: '不动要塞', desc: '每阶固定减伤 +2.5%，【盾牌打击】防御系数倍率 +12%；【盾反】变为对全体敌人的范围反击', effects: [{ type: 'stat_modifier', stat: 'dmgReduction', mode: 'flat', valuePerRank: 0.025 }, { type: 'skill_multiplier', skillIds: ['sk_a1'], valuePerRank: 0.12 }, { type: 'passive_modifier', passiveId: 'sk_passive', key: 'counterAoe', valuePerRank: 1 }] },
      ],
    },
    {
      id: 'guardian',
      name: '守护',
      desc: '以【誓约链接】为核心：庇护队友时，替伤会治疗、驱散并回馈守护值，终极可替队友承受致死伤害。',
      nodes: [
        { name: '骑士体魄', desc: '每阶最大生命 +4.5%；【骑士庇护】与【终极·绝对守护】的誓约链接使被庇护队友在被分担伤害时回复相当于分担量 8% 的生命（每阶 +4%）', effects: [{ type: 'stat_modifier', stat: 'maxHp', mode: 'pct', valuePerRank: 0.045 }, { type: 'skill_effect', skillIds: ['sk_a4', 'sk_u2'], effect: { type: 'guardian_oath', healRatio: 0.08, duration: 2 }, perRank: { healRatio: 0.04 } }] },
        { name: '援护技艺', desc: '每阶【骑士庇护】【终极·绝对守护】分担期间自身减伤 +4%；每次替队友分担伤害获得 1 点守护值（满阶 2 点）', effects: [{ type: 'skill_effect', skillIds: ['sk_a4', 'sk_u2'], effect: { type: 'guardian_oath', protectorDr: 0.04, guardGain: 1, duration: 2 }, perRank: { protectorDr: 0.02, guardGain: 0.5 } }] },
        { name: '守护流转', desc: '每阶【坚毅意志】守护值消耗降低（满阶 -1），回血 +10%，满阶额外驱散 +1 负面状态；誓约链接每次替队友分担时驱散其 1 个负面状态（满阶 2 个）', effects: [{ type: 'resource_cost', skillIds: ['sk_a6'], valuePerRank: -0.34 }, { type: 'heal_multiplier', skillIds: ['sk_a6'], valuePerRank: 0.1 }, { type: 'status_dispel_count', skillIds: ['sk_a6'], valuePerRank: 0.34 }, { type: 'skill_effect', skillIds: ['sk_a4', 'sk_u2'], effect: { type: 'guardian_oath', dispel: 1, duration: 2 }, perRank: { dispel: 0.5 } }] },
        { name: '长效庇护', desc: '每阶【骑士庇护】冷却降低（满阶 -1 回合），每阶受疗与回血 +8%；誓约链接的治疗量额外 +6%（每阶 +4%）', effects: [{ type: 'skill_cooldown', skillIds: ['sk_a4'], valuePerRank: 0.34 }, { type: 'stat_modifier', stat: 'hpRegen', mode: 'pct', valuePerRank: 0.08 }, { type: 'skill_effect', skillIds: ['sk_a4', 'sk_u2'], effect: { type: 'guardian_oath', healRatio: 0.06, duration: 2 }, perRank: { healRatio: 0.04 } }] },
        { name: '绝对壁垒', desc: '每阶【终极·绝对守护】护盾量 +18%，自身减伤 +2%；终极持续期间，被庇护队友受到致死伤害时由骑士代替承受（每次链接每名队友限 1 次），并回复相当于被分担伤害 10% 的生命', effects: [{ type: 'shield_multiplier', skillIds: ['sk_u2'], valuePerRank: 0.18 }, { type: 'stat_modifier', stat: 'dmgReduction', mode: 'flat', valuePerRank: 0.02 }, { type: 'skill_effect', skillIds: ['sk_u2'], effect: { type: 'guardian_oath', lethalGuard: true, healRatio: 0.1, duration: 2 } }] },
      ],
    },
    {
      id: 'aegis',
      name: '圣盾',
      desc: '以【圣盾爆裂】为核心：护盾被击破时造成圣光范围伤害；盾牌打击将护盾转化为额外伤害，终极全队护盾同样可爆裂。',
      nodes: [
        { name: '圣盾亲和', desc: '每阶最大生命 +3%、护盾强度 +5%、冷却缩减 +2%；每次施放【圣盾祝福】或【终极·不落之城】为队友施加护盾时，自身获得 1 点守护值（每阶 +1）', effects: [{ type: 'stat_modifier', stat: 'maxHp', mode: 'pct', valuePerRank: 0.03 }, { type: 'stat_modifier', stat: 'shieldPower', mode: 'flat', valuePerRank: 0.05 }, { type: 'stat_modifier', stat: 'cdr', mode: 'flat', valuePerRank: 0.02 }, { type: 'passive_modifier', passiveId: 'sk_passive', key: 'shieldCastGuard', valuePerRank: 1 }] },
        { name: '圣光护膜', desc: '每阶【圣盾祝福】护盾量 +12%；护盾被击破时对全体敌人造成相当于本次吸收量 35% 的圣光伤害（每阶 +10%）', effects: [{ type: 'shield_multiplier', skillIds: ['sk_a5'], valuePerRank: 0.12 }, { type: 'skill_effect', skillIds: ['sk_a5'], effect: { type: 'shield_burst', ratio: 0.35, element: 'holy' }, perRank: { ratio: 0.1 } }] },
        { name: '盾击充能', desc: '每阶【盾牌打击】伤害 +10%，满阶额外 +1 守护值获取；同时追加一道相当于当前护盾量 35% 的圣光伤害（每阶 +15%）', effects: [{ type: 'skill_multiplier', skillIds: ['sk_a1'], valuePerRank: 0.1 }, { type: 'resource_gain', skillIds: ['sk_a1'], valuePerRank: 0.34 }, { type: 'skill_effect', skillIds: ['sk_a1'], effect: { type: 'damage', multiplier: 0, bonusFromSelfShieldRatio: 0.35, element: 'holy' }, perRank: { bonusFromSelfShieldRatio: 0.15 } }] },
        { name: '圣盾连护', desc: '每阶【圣盾祝福】护盾持续 +0.34 回合（满阶 +1），冷却 -0.34 回合；护盾被击破时的圣光伤害额外 +15%（每阶 +5%）', effects: [{ type: 'buff_duration', skillIds: ['sk_a5'], valuePerRank: 0.34 }, { type: 'skill_cooldown', skillIds: ['sk_a5'], valuePerRank: 0.34 }, { type: 'skill_effect', skillIds: ['sk_a5'], effect: { type: 'shield_burst', ratio: 0.15, element: 'holy' }, perRank: { ratio: 0.05 } }] },
        { name: '不落圣城', desc: '每阶【终极·不落之城】全队护盾量 +18%、物抗增益 +6%；终极护盾被击破时对全体敌人造成相当于吸收量 60% 的圣光伤害（每阶 +15%）', effects: [{ type: 'shield_multiplier', skillIds: ['sk_u1'], valuePerRank: 0.18 }, { type: 'buff_strength', skillIds: ['sk_u1'], valuePerRank: 0.06 }, { type: 'skill_effect', skillIds: ['sk_u1'], effect: { type: 'shield_burst', ratio: 0.6, element: 'holy' }, perRank: { ratio: 0.15 } }] },
      ],
    },
  ]),

  // ==================== 2. 狂战守卫：血怒 / 不灭 / 复仇 ====================
  buildCharacterTree('berserker_guard', 'bg', [
    {
      id: 'bloodfury',
      name: '血怒',
      desc: '加速怒气积攒并放大狂暴姿态与战神降临的范围破坏力。',
      nodes: [
        { name: '狂战体格', desc: '每阶物攻 +4%、暴击率 +2%', effects: [{ type: 'stat_modifier', stat: 'atk', mode: 'pct', valuePerRank: 0.04 }, { type: 'stat_modifier', stat: 'critRate', mode: 'flat', valuePerRank: 0.02 }] },
        { name: '猛裂重斩', desc: '每阶【重斩】【战吼】伤害 +12%，【重斩】每阶附加 20% 概率施加【流血】（2 回合）', effects: [{ type: 'skill_multiplier', skillIds: ['bg_a1', 'bg_a2'], valuePerRank: 0.12 }, { type: 'status_trigger_modifier', skillIds: ['bg_a1'], statusId: 'bleed', baseChancePerRank: 0.2, duration: 2, stacks: 1 }] },
        { name: '沸腾怒血', desc: '每阶主动技能额外获取 +4 怒气，损血产怒效率 +12%', effects: [{ type: 'resource_gain', skillIds: ['bg_a1', 'bg_a2', 'bg_a3'], valuePerRank: 4 }, { type: 'passive_modifier', passiveId: 'bg_passive', key: 'rageMul', valuePerRank: 0.12 }] },
        { name: '狂暴延长', desc: '每阶【狂暴姿态】攻击增益 +8%，满阶持续 +1 回合', effects: [{ type: 'buff_strength', skillIds: ['bg_a5'], valuePerRank: 0.08 }, { type: 'buff_duration', skillIds: ['bg_a5'], valuePerRank: 0.34 }] },
        { name: '战神之怒', desc: '每阶【终极·战神降临】伤害倍率 +16%，暴击伤害 +8%', effects: [{ type: 'skill_multiplier', skillIds: ['bg_u1'], valuePerRank: 0.16 }, { type: 'stat_modifier', stat: 'critDmg', mode: 'flat', valuePerRank: 0.08 }] },
      ],
    },
    {
      id: 'undying',
      name: '不灭',
      desc: '强化吸血、鲜血汲取、不屈护盾与浴血重生，打造前排永动机。',
      nodes: [
        { name: '不灭血脉', desc: '每阶最大生命 +4.5%、生命偷取 +1.5%', effects: [{ type: 'stat_modifier', stat: 'maxHp', mode: 'pct', valuePerRank: 0.045 }, { type: 'stat_modifier', stat: 'lifesteal', mode: 'flat', valuePerRank: 0.015 }] },
        { name: '深渊汲血', desc: '每阶【鲜血汲取】治疗量 +14%', effects: [{ type: 'heal_multiplier', skillIds: ['bg_a4'], valuePerRank: 0.14 }] },
        { name: '节省怒焰', desc: '每阶【鲜血汲取】【不屈战意】怒气消耗 -3 点', effects: [{ type: 'resource_cost', skillIds: ['bg_a4', 'bg_a6'], valuePerRank: -3 }] },
        { name: '不屈铁躯', desc: '每阶【不屈战意】护盾量 +15%，满阶冷却 -1 回合', effects: [{ type: 'shield_multiplier', skillIds: ['bg_a6'], valuePerRank: 0.15 }, { type: 'skill_cooldown', skillIds: ['bg_a6'], valuePerRank: 0.34 }] },
        { name: '浴血不倒', desc: '每阶【终极·浴血重生】治疗量 +18%，自身减伤 +2%', effects: [{ type: 'heal_multiplier', skillIds: ['bg_u2'], valuePerRank: 0.18 }, { type: 'stat_modifier', stat: 'dmgReduction', mode: 'flat', valuePerRank: 0.02 }] },
      ],
    },
    {
      id: 'vengeance',
      name: '复仇',
      desc: '专精血怒反击伤害与嘲讽覆盖，将敌方攻势转化为致命反打。',
      nodes: [
        { name: '荆棘护甲', desc: '每阶物抗 +4%、最大生命 +3%', effects: [{ type: 'stat_modifier', stat: 'def', mode: 'pct', valuePerRank: 0.04 }, { type: 'stat_modifier', stat: 'maxHp', mode: 'pct', valuePerRank: 0.03 }] },
        { name: '反击精通', desc: '每阶【血怒反击】与【浴血重生】反击倍率 +14%', effects: [{ type: 'skill_multiplier', skillIds: ['bg_a3', 'bg_u2'], valuePerRank: 0.14 }] },
        { name: '挑衅压迫', desc: '每阶【战吼】满阶冷却 -1、附加 12%/阶低概率【眩晕】（1 回合），受击产怒保底 +2', effects: [{ type: 'skill_cooldown', skillIds: ['bg_a2'], valuePerRank: 0.34 }, { type: 'status_trigger_modifier', skillIds: ['bg_a2'], statusId: 'stun', baseChancePerRank: 0.12, duration: 1 }, { type: 'passive_modifier', passiveId: 'bg_passive', key: 'minRageBonus', valuePerRank: 2 }] },
        { name: '连环反制', desc: '每阶【血怒反击】冷却降低（满阶 -1 回合），持续时间 +0.34 回合', effects: [{ type: 'skill_cooldown', skillIds: ['bg_a3'], valuePerRank: 0.34 }, { type: 'buff_duration', skillIds: ['bg_a3'], valuePerRank: 0.34 }] },
        { name: '复仇风暴', desc: '每阶所有反击伤害 +16%，自身物攻 +4%', effects: [{ type: 'passive_modifier', passiveId: 'bg_passive', key: 'counterBonus', valuePerRank: 0.16 }, { type: 'stat_modifier', stat: 'atk', mode: 'pct', valuePerRank: 0.04 }] },
      ],
    },
  ]),

  // ==================== 3. 影刃刺客：暗杀 / 破绽 / 猎杀 ====================
  buildCharacterTree('shadow_assassin', 'sa', [
    {
      id: 'assassinate',
      name: '暗杀',
      desc: '极致放大单次背刺与暴击爆发，一击定生死。',
      nodes: [
        { name: '锋利刀刃', desc: '每阶物攻 +4%', effects: [{ type: 'stat_modifier', stat: 'atk', mode: 'pct', valuePerRank: 0.04 }] },
        { name: '致命一击', desc: '每阶暴击率 +2.5%、暴击伤害 +6%', effects: [{ type: 'stat_modifier', stat: 'critRate', mode: 'flat', valuePerRank: 0.025 }, { type: 'stat_modifier', stat: 'critDmg', mode: 'flat', valuePerRank: 0.06 }] },
        { name: '暗影潜伏', desc: '每阶【暗影隐匿】暴击增益 +8%，满阶冷却 -1 回合', effects: [{ type: 'buff_strength', skillIds: ['sa_a4'], valuePerRank: 0.08 }, { type: 'skill_cooldown', skillIds: ['sa_a4'], valuePerRank: 0.34 }] },
        { name: '瞬间爆发', desc: '每阶【背刺】伤害倍率 +14%，满阶冷却 -1 回合', effects: [{ type: 'skill_multiplier', skillIds: ['sa_a3'], valuePerRank: 0.14 }, { type: 'skill_cooldown', skillIds: ['sa_a3'], valuePerRank: 0.34 }] },
        { name: '死亡艺术', desc: '每阶单次暴击伤害 +12%，【终极·死亡宣判】倍率 +15%', effects: [{ type: 'stat_modifier', stat: 'critDmg', mode: 'flat', valuePerRank: 0.12 }, { type: 'skill_multiplier', skillIds: ['sa_u1'], valuePerRank: 0.15 }] },
      ],
    },
    {
      id: 'exploit',
      name: '破绽',
      desc: '专攻护甲穿透与无影绝杀，无视重甲坦克直接贯穿要害。',
      nodes: [
        { name: '穿甲利刃', desc: '每阶护甲穿透 +3.5%', effects: [{ type: 'stat_modifier', stat: 'armorPen', mode: 'flat', valuePerRank: 0.035 }] },
        { name: '弱点识破', desc: '每阶【破绽打击】伤害倍率 +14%', effects: [{ type: 'skill_multiplier', skillIds: ['sa_a5'], valuePerRank: 0.14 }] },
        { name: '蓄谋致命', desc: '每阶【致命准备】增伤强度 +8%，满阶冷却 -1 回合', effects: [{ type: 'buff_strength', skillIds: ['sa_a2'], valuePerRank: 0.08 }, { type: 'skill_cooldown', skillIds: ['sa_a2'], valuePerRank: 0.34 }] },
        { name: '破防连刺', desc: '每阶【破绽打击】冷却降低（满阶 -1 回合），物攻 +3%', effects: [{ type: 'skill_cooldown', skillIds: ['sa_a5'], valuePerRank: 0.34 }, { type: 'stat_modifier', stat: 'atk', mode: 'pct', valuePerRank: 0.03 }] },
        { name: '无影绝命', desc: '每阶【终极·无影绝杀】伤害倍率 +16%，全局穿甲 +4%', effects: [{ type: 'skill_multiplier', skillIds: ['sa_u2'], valuePerRank: 0.16 }, { type: 'stat_modifier', stat: 'armorPen', mode: 'flat', valuePerRank: 0.04 }] },
      ],
    },
    {
      id: 'hunt',
      name: '猎杀',
      desc: '优化杀意循环与瞬狱杀频率，加快残血收割节奏。',
      nodes: [
        { name: '猎手直觉', desc: '每阶冷却缩减 +2.5%、物攻 +2.5%', effects: [{ type: 'stat_modifier', stat: 'cdr', mode: 'flat', valuePerRank: 0.025 }, { type: 'stat_modifier', stat: 'atk', mode: 'pct', valuePerRank: 0.025 }] },
        { name: '迅影突袭', desc: '每阶【暗影突袭】伤害 +14%，对【猎杀标记】目标增伤 +4%，满阶标记持续 +1 回合', effects: [{ type: 'skill_multiplier', skillIds: ['sa_a1'], valuePerRank: 0.14 }, { type: 'passive_modifier', passiveId: 'sa_passive', key: 'markDamageBonus', valuePerRank: 0.04 }, { type: 'status_duration', skillIds: ['sa_a1', 'sa_a5'], valuePerRank: 0.34 }] },
        { name: '杀意盈满', desc: '每阶击杀目标额外返还杀意与 EP，【瞬狱杀】伤害 +10%', effects: [{ type: 'passive_modifier', passiveId: 'sa_passive', key: 'killRefund', valuePerRank: 1 }, { type: 'skill_multiplier', skillIds: ['sa_a6'], valuePerRank: 0.1 }] },
        { name: '瞬狱精进', desc: '每阶【瞬狱杀】满阶消耗 -1 杀意（3→2），冷却降低（满阶 -1）', effects: [{ type: 'resource_cost', skillIds: ['sa_a6'], valuePerRank: -0.34 }, { type: 'skill_cooldown', skillIds: ['sa_a6'], valuePerRank: 0.34 }] },
        { name: '收割宣判', desc: '每阶对生命低于 35% 目标伤害额外 +8%，【终极·死亡宣判】+12%', effects: [{ type: 'passive_modifier', passiveId: 'sa_passive', key: 'executeBonus', valuePerRank: 0.08 }, { type: 'skill_multiplier', skillIds: ['sa_u1'], valuePerRank: 0.12 }] },
      ],
    },
  ]),

  // ==================== 4. 连击武者：蓄势 / 百裂 / 破军 ====================
  buildCharacterTree('combo_fighter', 'cf', [
    {
      id: 'momentum',
      name: '蓄势',
      desc: '强化蓄势获取、减伤与极限蓄力爆发，快速堆满 6 层斗气。',
      nodes: [
        { name: '气劲根基', desc: '每阶物攻 +3.5%、最大生命 +3%', effects: [{ type: 'stat_modifier', stat: 'atk', mode: 'pct', valuePerRank: 0.035 }, { type: 'stat_modifier', stat: 'maxHp', mode: 'pct', valuePerRank: 0.03 }] },
        { name: '沉稳蓄势', desc: '每阶【蓄势】减伤 +5%，满阶额外 +1 蓄势', effects: [{ type: 'buff_strength', skillIds: ['cf_a1'], valuePerRank: 0.05 }, { type: 'resource_gain', skillIds: ['cf_a1'], valuePerRank: 0.34 }] },
        { name: '势不可挡', desc: '每阶普通攻击额外触发连击伤害 +10%，满阶普攻蓄势 +1', effects: [{ type: 'passive_modifier', passiveId: 'cf_passive', key: 'basicBonus', valuePerRank: 0.1 }, { type: 'passive_modifier', passiveId: 'cf_passive', key: 'basicMomentumBonus', valuePerRank: 0.34 }] },
        { name: '极限爆发', desc: '每阶【极限蓄力】增伤 +8%，满阶冷却 -1 回合', effects: [{ type: 'buff_strength', skillIds: ['cf_a6'], valuePerRank: 0.08 }, { type: 'skill_cooldown', skillIds: ['cf_a6'], valuePerRank: 0.34 }] },
        { name: '百裂蓄极', desc: '每阶【终极·百裂奥义】每段倍率 +15%，满蓄势释放额外 +1 段', effects: [{ type: 'skill_multiplier', skillIds: ['cf_u1'], valuePerRank: 0.15 }, { type: 'extra_hits', skillIds: ['cf_u1'], valuePerRank: 0.34 }] },
      ],
    },
    {
      id: 'hundred_strikes',
      name: '百裂',
      desc: '专注高频多段连打与节奏返还，让三连击、疾风连打与武神乱舞输出拉满。',
      nodes: [
        { name: '连击精通', desc: '每阶暴击率 +2%、暴击伤害 +6%', effects: [{ type: 'stat_modifier', stat: 'critRate', mode: 'flat', valuePerRank: 0.02 }, { type: 'stat_modifier', stat: 'critDmg', mode: 'flat', valuePerRank: 0.06 }] },
        { name: '连环拳法', desc: '每阶【三连击】【疾风连打】每段倍率 +12%', effects: [{ type: 'skill_multiplier', skillIds: ['cf_a2', 'cf_a4'], valuePerRank: 0.12 }] },
        { name: '节奏掌控', desc: '每阶施放 ≥3 蓄势连击时有条件返还 1 蓄势（每阶概率 +33%）', effects: [{ type: 'passive_modifier', passiveId: 'cf_passive', key: 'comboRefundChance', valuePerRank: 0.33 }] },
        { name: '百裂之势', desc: '每阶后续段增伤 +4%（满阶【疾风连打】+1 段），【疾风连打】每次行动附加 10%/阶低概率【眩晕】', effects: [{ type: 'passive_modifier', passiveId: 'cf_passive', key: 'rampPerHit', valuePerRank: 0.04 }, { type: 'extra_hits', skillIds: ['cf_a4'], valuePerRank: 0.34 }, { type: 'status_trigger_modifier', skillIds: ['cf_a4'], statusId: 'stun', baseChancePerRank: 0.1, duration: 1 }] },
        { name: '武神意志', desc: '每阶【终极·武神乱舞】倍率 +12%，满阶攻击段数 +1 段（9 段）', effects: [{ type: 'skill_multiplier', skillIds: ['cf_u2'], valuePerRank: 0.12 }, { type: 'extra_hits', skillIds: ['cf_u2'], valuePerRank: 0.34 }] },
      ],
    },
    {
      id: 'breaker',
      name: '破军',
      desc: '专精破甲拳与贯穿连击，针对前中后排纵列进行穿甲瓦解。',
      nodes: [
        { name: '破军劲力', desc: '每阶护甲穿透 +3%、物攻 +2.5%', effects: [{ type: 'stat_modifier', stat: 'armorPen', mode: 'flat', valuePerRank: 0.03 }, { type: 'stat_modifier', stat: 'atk', mode: 'pct', valuePerRank: 0.025 }] },
        { name: '碎甲铁拳', desc: '每阶【破甲拳】伤害 +12%、破防强度 +4%，每次行动附加 18%/阶概率【缴械】（2 回合）', effects: [{ type: 'skill_multiplier', skillIds: ['cf_a3'], valuePerRank: 0.12 }, { type: 'debuff_strength', skillIds: ['cf_a3'], valuePerRank: 0.04 }, { type: 'status_trigger_modifier', skillIds: ['cf_a3'], statusId: 'disarm', baseChancePerRank: 0.18, duration: 2 }] },
        { name: '贯通气脉', desc: '每阶【贯穿连击】伤害倍率 +13%', effects: [{ type: 'skill_multiplier', skillIds: ['cf_a5'], valuePerRank: 0.13 }] },
        { name: '省劲连贯', desc: '每阶【贯穿连击】满阶蓄势消耗 -1（3→2），冷却 -0.34 回合', effects: [{ type: 'resource_cost', skillIds: ['cf_a5'], valuePerRank: -0.34 }, { type: 'skill_cooldown', skillIds: ['cf_a5'], valuePerRank: 0.34 }] },
        { name: '破阵武魂', desc: '每阶对已降防目标伤害 +8%，全局穿甲 +3%', effects: [{ type: 'passive_modifier', passiveId: 'cf_passive', key: 'vsDefDownBonus', valuePerRank: 0.08 }, { type: 'stat_modifier', stat: 'armorPen', mode: 'flat', valuePerRank: 0.03 }] },
      ],
    },
  ]),

  // ==================== 5. 冰霜法师：极寒 / 冰爆 / 冰晶 ====================
  buildCharacterTree('frost_mage', 'fm', [
    {
      id: 'bitter_cold',
      name: '极寒',
      desc: '扩大寒霜领域与极寒锁链的降攻压制，全面削弱敌方火力。',
      nodes: [
        { name: '严寒体质', desc: '每阶法伤 +3.5%、效果命中 +4%、控制强度 +6%', effects: [{ type: 'stat_modifier', stat: 'magicAtk', mode: 'pct', valuePerRank: 0.035 }, { type: 'stat_modifier', stat: 'effectHit', mode: 'flat', valuePerRank: 0.04 }, { type: 'control_power', valuePerRank: 0.06 }] },
        { name: '凛冬扩散', desc: '每阶【寒霜领域】伤害 +12%、降攻 +3%，满阶额外 +1 层【寒霜】', effects: [{ type: 'skill_multiplier', skillIds: ['fm_a2'], valuePerRank: 0.12 }, { type: 'debuff_strength', skillIds: ['fm_a2'], valuePerRank: 0.03 }, { type: 'status_stack_gain', skillIds: ['fm_a2'], valuePerRank: 0.34 }] },
        { name: '寒意绵延', desc: '每阶【寒霜领域】【极寒锁链】状态持续 +0.34 回合（满阶 +1）', effects: [{ type: 'status_duration', skillIds: ['fm_a2', 'fm_a6'], valuePerRank: 0.34 }] },
        { name: '冰链深锁', desc: '每阶【极寒锁链】【沉默】施加概率 +8%、压制 +5%，满阶冷却 -1', effects: [{ type: 'status_apply_chance', skillIds: ['fm_a6'], valuePerRank: 0.08 }, { type: 'debuff_strength', skillIds: ['fm_a6'], valuePerRank: 0.05 }, { type: 'skill_cooldown', skillIds: ['fm_a6'], valuePerRank: 0.34 }] },
        { name: '零度统治', desc: '每阶【终极·绝对零度】伤害 +15%、双减益 +5%、控制时间加成 +8%', effects: [{ type: 'skill_multiplier', skillIds: ['fm_u1'], valuePerRank: 0.15 }, { type: 'debuff_strength', skillIds: ['fm_u1'], valuePerRank: 0.05 }, { type: 'stat_modifier', stat: 'controlDurationBonus', mode: 'flat', valuePerRank: 0.08 }] },
      ],
    },
    {
      id: 'ice_shatter',
      name: '冰爆',
      desc: '加快寒霜叠层并最大化冰晶爆裂与冰刺的爆发伤害。',
      nodes: [
        { name: '凝冰魔力', desc: '每阶法伤 +4%、暴击率 +2%', effects: [{ type: 'stat_modifier', stat: 'magicAtk', mode: 'pct', valuePerRank: 0.04 }, { type: 'stat_modifier', stat: 'critRate', mode: 'flat', valuePerRank: 0.02 }] },
        { name: '锐利冰刺', desc: '每阶【冰刺】伤害倍率 +14%，满阶额外叠加 +1 层【寒霜】', effects: [{ type: 'skill_multiplier', skillIds: ['fm_a1'], valuePerRank: 0.14 }, { type: 'status_stack_gain', skillIds: ['fm_a1'], valuePerRank: 0.34 }] },
        { name: '极寒蓄能', desc: '每阶【冰晶爆裂】消耗每层【寒霜】额外 +12% 倍率，满阶【寒霜】上限 +1 层', effects: [{ type: 'status_consumption_bonus', skillIds: ['fm_a4'], valuePerRank: 0.12 }, { type: 'status_max_stacks', skillIds: ['fm_a1', 'fm_a2', 'fm_u1'], valuePerRank: 0.34 }] },
        { name: '爆裂回响', desc: '每阶【冰晶爆裂】倍率 +14%，满阶冷却 -1 回合', effects: [{ type: 'skill_multiplier', skillIds: ['fm_a4'], valuePerRank: 0.14 }, { type: 'skill_cooldown', skillIds: ['fm_a4'], valuePerRank: 0.34 }] },
        { name: '冰陨裂空', desc: '每阶爆伤 +10%，冰系暴击伤害额外增幅 +6%', effects: [{ type: 'stat_modifier', stat: 'critDmg', mode: 'flat', valuePerRank: 0.1 }, { type: 'passive_modifier', passiveId: 'fm_passive', key: 'critBonus', valuePerRank: 0.06 }] },
      ],
    },
    {
      id: 'crystal',
      name: '冰晶',
      desc: '专攻冰封冻结控场、永恒冰棺与冰墙护盾，攻守兼备。',
      nodes: [
        { name: '晶化法阵', desc: '每阶护盾强度 +6%、冷却缩减 +2%', effects: [{ type: 'stat_modifier', stat: 'shieldPower', mode: 'flat', valuePerRank: 0.06 }, { type: 'stat_modifier', stat: 'cdr', mode: 'flat', valuePerRank: 0.02 }] },
        { name: '深寒冰封', desc: '每阶【冰封术】伤害 +12%、【冻结】施加概率 +8%', effects: [{ type: 'skill_multiplier', skillIds: ['fm_a3'], valuePerRank: 0.12 }, { type: 'status_apply_chance', skillIds: ['fm_a3'], valuePerRank: 0.08 }] },
        { name: '厚重冰墙', desc: '每阶【冰墙】护盾量 +16%，满阶持续 +1 回合', effects: [{ type: 'shield_multiplier', skillIds: ['fm_a5'], valuePerRank: 0.16 }, { type: 'buff_duration', skillIds: ['fm_a5'], valuePerRank: 0.34 }] },
        { name: '晶盾速筑', desc: '每阶【冰墙】与【冰封术】冷却降低（满阶 -1 回合）', effects: [{ type: 'skill_cooldown', skillIds: ['fm_a5', 'fm_a3'], valuePerRank: 0.34 }] },
        { name: '永恒晶棺', desc: '每阶【终极·永恒冰棺】倍率 +16%、【冻结】概率 +8%、控制强度 +6%', effects: [{ type: 'skill_multiplier', skillIds: ['fm_u2'], valuePerRank: 0.16 }, { type: 'status_apply_chance', skillIds: ['fm_u2'], valuePerRank: 0.08 }, { type: 'control_power', valuePerRank: 0.06 }] },
      ],
    },
  ]),

  // ==================== 6. 烈焰法师：蓄热 / 爆炎 / 焚天 ====================
  buildCharacterTree('flame_mage', 'flm', [
    {
      id: 'heat_store',
      name: '蓄热',
      desc: '强化灼烧持续伤害、灼烧叠层上限与燃烧蔓延扩散。',
      nodes: [
        { name: '火灵共鸣', desc: '每阶法伤 +3.5%、持续伤害加成 +8%', effects: [{ type: 'stat_modifier', stat: 'magicAtk', mode: 'pct', valuePerRank: 0.035 }, { type: 'dot_multiplier', valuePerRank: 0.08 }] },
        { name: '炽焰冲击', desc: '每阶【火球术】【烈焰冲击】伤害 +12%、【灼烧】威力 +8%', effects: [{ type: 'skill_multiplier', skillIds: ['flm_a1', 'flm_a2'], valuePerRank: 0.12 }, { type: 'status_damage', skillIds: ['flm_a1', 'flm_a2'], valuePerRank: 0.08 }] },
        { name: '燎原蔓延', desc: '每阶【燃烧蔓延】扩散目标/层数提高，满阶额外叠加 +1 层【灼烧】', effects: [{ type: 'status_spread_count', skillIds: ['flm_a4'], valuePerRank: 0.5 }, { type: 'status_stack_gain', skillIds: ['flm_a4'], valuePerRank: 0.34 }] },
        { name: '烈火循环', desc: '每阶【燃烧蔓延】【烈焰冲击】冷却降低且满阶【灼烧】持续 +1 回合', effects: [{ type: 'skill_cooldown', skillIds: ['flm_a4', 'flm_a2'], valuePerRank: 0.34 }, { type: 'status_duration', skillIds: ['flm_a1', 'flm_a2', 'flm_a4'], valuePerRank: 0.34 }] },
        { name: '永燃炽心', desc: '每阶目标每层【灼烧】使烈焰法师伤害 +3%，满阶【灼烧】上限 +1 层', effects: [{ type: 'passive_modifier', passiveId: 'flm_passive', key: 'dmgPerHeat', valuePerRank: 0.03 }, { type: 'status_max_stacks', skillIds: ['flm_a1', 'flm_a2', 'flm_a3', 'flm_a4', 'flm_u1'], valuePerRank: 0.34 }] },
      ],
    },
    {
      id: 'pyroblast',
      name: '爆炎',
      desc: '极致增幅爆炎术与焚天爆裂的灼烧引爆核爆伤害。',
      nodes: [
        { name: '爆燃魔核', desc: '每阶暴击率 +2.5%、暴击伤害 +6%', effects: [{ type: 'stat_modifier', stat: 'critRate', mode: 'flat', valuePerRank: 0.025 }, { type: 'stat_modifier', stat: 'critDmg', mode: 'flat', valuePerRank: 0.06 }] },
        { name: '压缩炎核', desc: '每阶【爆炎术】基础倍率 +12%、引爆每层【灼烧】额外 +14% 倍率', effects: [{ type: 'skill_multiplier', skillIds: ['flm_a5'], valuePerRank: 0.12 }, { type: 'status_consumption_bonus', skillIds: ['flm_a5'], valuePerRank: 0.14 }] },
        { name: '余烬回燃', desc: '每阶引爆 ≥2 层灼烧后保留 1 点余烬（每阶概率 +33%）', effects: [{ type: 'passive_modifier', passiveId: 'flm_passive', key: 'heatRefundChance', valuePerRank: 0.33 }] },
        { name: '连环爆炎', desc: '每阶【爆炎术】冷却降低（满阶 -1 回合），每阶持续伤害加成 +6%', effects: [{ type: 'skill_cooldown', skillIds: ['flm_a5'], valuePerRank: 0.34 }, { type: 'dot_multiplier', valuePerRank: 0.06 }] },
        { name: '焚天灭世', desc: '每阶【终极·焚天爆裂】倍率 +16%、引爆每层【灼烧】额外 +12%、爆伤 +8%', effects: [{ type: 'skill_multiplier', skillIds: ['flm_u2'], valuePerRank: 0.16 }, { type: 'status_consumption_bonus', skillIds: ['flm_u2'], valuePerRank: 0.12 }, { type: 'stat_modifier', stat: 'critDmg', mode: 'flat', valuePerRank: 0.08 }] },
      ],
    },
    {
      id: 'skyburn',
      name: '焚天',
      desc: '强化火焰风暴、地狱之火重伤与流星火雨的范围焦土压制。',
      nodes: [
        { name: '炎域扩张', desc: '每阶法伤 +3.5%、效果命中 +4%', effects: [{ type: 'stat_modifier', stat: 'magicAtk', mode: 'pct', valuePerRank: 0.035 }, { type: 'stat_modifier', stat: 'effectHit', mode: 'flat', valuePerRank: 0.04 }] },
        { name: '烈焰飓风', desc: '每阶【火焰风暴】伤害 +14%、【灼烧】施加概率 +6%', effects: [{ type: 'skill_multiplier', skillIds: ['flm_a3'], valuePerRank: 0.14 }, { type: 'status_apply_chance', skillIds: ['flm_a3'], valuePerRank: 0.06 }] },
        { name: '狱火横扫', desc: '每阶【地狱之火】伤害 +14%、【重伤】施加概率 +8%', effects: [{ type: 'skill_multiplier', skillIds: ['flm_a6'], valuePerRank: 0.14 }, { type: 'status_apply_chance', skillIds: ['flm_a6'], valuePerRank: 0.08 }] },
        { name: '焦土节奏', desc: '每阶【火焰风暴】【地狱之火】冷却降低（满阶 -1 回合）', effects: [{ type: 'skill_cooldown', skillIds: ['flm_a3', 'flm_a6'], valuePerRank: 0.34 }] },
        { name: '天坠星火', desc: '每阶【终极·流星火雨】全体倍率 +16%、【灼烧】威力 +10%', effects: [{ type: 'skill_multiplier', skillIds: ['flm_u1'], valuePerRank: 0.16 }, { type: 'status_damage', skillIds: ['flm_u1'], valuePerRank: 0.1 }] },
      ],
    },
  ]),

  // ==================== 7. 雷霆法师：超载 / 雷链 / 天罚 ====================
  buildCharacterTree('thunder_mage', 'tm', [
    {
      id: 'overload',
      name: '超载',
      desc: '加速电荷充能并放大超载雷击的追加落雷爆发。',
      nodes: [
        { name: '雷电亲和', desc: '每阶法伤 +4%、暴击率 +2%', effects: [{ type: 'stat_modifier', stat: 'magicAtk', mode: 'pct', valuePerRank: 0.04 }, { type: 'stat_modifier', stat: 'critRate', mode: 'flat', valuePerRank: 0.02 }] },
        { name: '高压雷击', desc: '每阶【雷击】【电磁冲击】伤害倍率 +13%', effects: [{ type: 'skill_multiplier', skillIds: ['tm_a1', 'tm_a3'], valuePerRank: 0.13 }] },
        { name: '急速充能', desc: '每阶【电流充能】暴击增益 +6%，满阶冷却 -1 回合', effects: [{ type: 'buff_strength', skillIds: ['tm_a4'], valuePerRank: 0.06 }, { type: 'skill_cooldown', skillIds: ['tm_a4'], valuePerRank: 0.34 }] },
        { name: '超载精控', desc: '每阶【超载雷击】倍率 +14%，满阶消耗 -1 电荷（3→2）', effects: [{ type: 'skill_multiplier', skillIds: ['tm_a5'], valuePerRank: 0.14 }, { type: 'resource_cost', skillIds: ['tm_a5'], valuePerRank: -0.34 }] },
        { name: '雷核超频', desc: '每阶所有追加攻击伤害 +18%，爆伤 +8%', effects: [{ type: 'passive_modifier', passiveId: 'tm_passive', key: 'followUpBonus', valuePerRank: 0.18 }, { type: 'stat_modifier', stat: 'critDmg', mode: 'flat', valuePerRank: 0.08 }] },
      ],
    },
    {
      id: 'chain',
      name: '雷链',
      desc: '专精连锁闪电弹射与雷暴领域全体破魔，主宰多目标战局。',
      nodes: [
        { name: '电弧传导', desc: '每阶冷却缩减 +2.5%、法伤 +2.5%', effects: [{ type: 'stat_modifier', stat: 'cdr', mode: 'flat', valuePerRank: 0.025 }, { type: 'stat_modifier', stat: 'magicAtk', mode: 'pct', valuePerRank: 0.025 }] },
        { name: '强力雷链', desc: '每阶【连锁闪电】伤害倍率 +14%', effects: [{ type: 'skill_multiplier', skillIds: ['tm_a2'], valuePerRank: 0.14 }] },
        { name: '无损传导', desc: '每阶【连锁闪电】弹射衰减降低 5%（满阶衰减从 20% 降至 5%）', effects: [{ type: 'passive_modifier', passiveId: 'tm_passive', key: 'chainDecayReduce', valuePerRank: 0.05 }] },
        { name: '风暴侵蚀', desc: '每阶【雷暴领域】伤害 +12%、破魔强度 +4%，满阶冷却 -1', effects: [{ type: 'skill_multiplier', skillIds: ['tm_a6'], valuePerRank: 0.12 }, { type: 'buff_strength', skillIds: ['tm_a6'], valuePerRank: 0.04 }, { type: 'skill_cooldown', skillIds: ['tm_a6'], valuePerRank: 0.34 }] },
        { name: '天雷连环', desc: '每阶【终极·天雷降世】全体与追加倍率 +15%', effects: [{ type: 'skill_multiplier', skillIds: ['tm_u1'], valuePerRank: 0.15 }] },
      ],
    },
    {
      id: 'wrath',
      name: '天罚',
      desc: '主打极限单体审判之雷与高爆伤穿魔终结技。',
      nodes: [
        { name: '天威雷法', desc: '每阶暴击伤害 +8%、穿魔 +2.5%', effects: [{ type: 'stat_modifier', stat: 'critDmg', mode: 'flat', valuePerRank: 0.08 }, { type: 'stat_modifier', stat: 'armorPen', mode: 'flat', valuePerRank: 0.025 }] },
        { name: '电磁麻痹', desc: '每阶【电磁冲击】倍率 +12%、【麻痹】概率 +8%、控制强度 +5%', effects: [{ type: 'skill_multiplier', skillIds: ['tm_a3'], valuePerRank: 0.12 }, { type: 'status_apply_chance', skillIds: ['tm_a3'], valuePerRank: 0.08 }, { type: 'control_power', valuePerRank: 0.05 }] },
        { name: '雷神蓄势', desc: '每阶满电荷（3 层）时普攻与雷系技能暴击率额外 +6%', effects: [{ type: 'passive_modifier', passiveId: 'tm_passive', key: 'fullChargeCrit', valuePerRank: 0.06 }] },
        { name: '蓄电导引', desc: '每阶【终极·审判之雷】消耗每点电荷额外 +15% 倍率', effects: [{ type: 'passive_modifier', passiveId: 'tm_passive', key: 'ultChargeBonus', valuePerRank: 0.15 }] },
        { name: '雷霆审判', desc: '每阶【终极·审判之雷】基础倍率 +16%，法伤 +4%', effects: [{ type: 'skill_multiplier', skillIds: ['tm_u2'], valuePerRank: 0.16 }, { type: 'stat_modifier', stat: 'magicAtk', mode: 'pct', valuePerRank: 0.04 }] },
      ],
    },
  ]),

  // ==================== 8. 潮汐法师：深海 / 潮汐 / 泉涌 ====================
  buildCharacterTree('tide_mage', 'tdm', [
    {
      id: 'abyss',
      name: '深海',
      desc: '强化同列贯穿、深海漩涡易伤与海神之怒的范围输出压制。',
      nodes: [
        { name: '深海魔流', desc: '每阶法伤 +4%', effects: [{ type: 'stat_modifier', stat: 'magicAtk', mode: 'pct', valuePerRank: 0.04 }] },
        { name: '激流贯通', desc: '每阶【水流贯穿】【巨浪】伤害倍率 +13%', effects: [{ type: 'skill_multiplier', skillIds: ['tdm_a3', 'tdm_a2'], valuePerRank: 0.13 }] },
        { name: '深渊重压', desc: '每阶【深海漩涡】易伤强度 +4%，满阶状态持续 +1 回合', effects: [{ type: 'debuff_strength', skillIds: ['tdm_a6'], valuePerRank: 0.04 }, { type: 'status_duration', skillIds: ['tdm_a6'], valuePerRank: 0.34 }] },
        { name: '漩涡节律', desc: '每阶【水流贯穿】【深海漩涡】冷却降低（满阶 -1 回合）', effects: [{ type: 'skill_cooldown', skillIds: ['tdm_a3', 'tdm_a6'], valuePerRank: 0.34 }] },
        { name: '海神震怒', desc: '每阶【终极·海神之怒】伤害 +16%、易伤 +4%', effects: [{ type: 'skill_multiplier', skillIds: ['tdm_u1'], valuePerRank: 0.16 }, { type: 'buff_strength', skillIds: ['tdm_u1'], valuePerRank: 0.04 }] },
      ],
    },
    {
      id: 'tidal',
      name: '潮汐',
      desc: '放大潮汐循环 30% 增幅收益与双端技能循环频率。',
      nodes: [
        { name: '汐流律动', desc: '每阶冷却缩减 +3%、法伤 +2%', effects: [{ type: 'stat_modifier', stat: 'cdr', mode: 'flat', valuePerRank: 0.03 }, { type: 'stat_modifier', stat: 'magicAtk', mode: 'pct', valuePerRank: 0.02 }] },
        { name: '高压水弹', desc: '每阶【水弹】伤害倍率 +15%', effects: [{ type: 'skill_multiplier', skillIds: ['tdm_a1'], valuePerRank: 0.15 }] },
        { name: '大潮涌动', desc: '每阶【潮汐循环】满层触发增幅额外 +8%（30%→54%）', effects: [{ type: 'passive_modifier', passiveId: 'tdm_passive', key: 'empowerBonusAdd', valuePerRank: 0.08 }] },
        { name: '潮汐回流', desc: '每阶满层【潮汐循环】触发时额外回复 5 点 EP', effects: [{ type: 'passive_modifier', passiveId: 'tdm_passive', key: 'empowerEpBonus', valuePerRank: 5 }] },
        { name: '无尽沧溟', desc: '每阶【终极·无尽潮汐】伤害 +14%、全队护盾 +16%', effects: [{ type: 'skill_multiplier', skillIds: ['tdm_u2'], valuePerRank: 0.14 }, { type: 'shield_multiplier', skillIds: ['tdm_u2'], valuePerRank: 0.16 }] },
      ],
    },
    {
      id: 'spring',
      name: '泉涌',
      desc: '强化潮汐护盾与净化之泉，打造高容错副辅法核。',
      nodes: [
        { name: '清泉滋润', desc: '每阶治疗加成 +6%、最大生命 +3%', effects: [{ type: 'stat_modifier', stat: 'healPower', mode: 'flat', valuePerRank: 0.06 }, { type: 'stat_modifier', stat: 'maxHp', mode: 'pct', valuePerRank: 0.03 }] },
        { name: '水幕坚盾', desc: '每阶【潮汐护盾】护盾量 +16%', effects: [{ type: 'shield_multiplier', skillIds: ['tdm_a5'], valuePerRank: 0.16 }] },
        { name: '净泉涌流', desc: '每阶【净化之泉】全队治疗量 +16%，满阶额外驱散 +1 负面状态', effects: [{ type: 'heal_multiplier', skillIds: ['tdm_a4'], valuePerRank: 0.16 }, { type: 'status_dispel_count', skillIds: ['tdm_a4'], valuePerRank: 0.34 }] },
        { name: '源源不绝', desc: '每阶【净化之泉】【潮汐护盾】冷却降低（满阶 -1 回合）', effects: [{ type: 'skill_cooldown', skillIds: ['tdm_a4', 'tdm_a5'], valuePerRank: 0.34 }] },
        { name: '沧海庇佑', desc: '每阶全队护盾持续 +0.34 回合，法伤 +4%、魔抗 +5%', effects: [{ type: 'buff_duration', skillIds: ['tdm_a5', 'tdm_u2'], valuePerRank: 0.34 }, { type: 'stat_modifier', stat: 'magicAtk', mode: 'pct', valuePerRank: 0.04 }, { type: 'stat_modifier', stat: 'magicDef', mode: 'pct', valuePerRank: 0.05 }] },
      ],
    },
  ]),

  // ==================== 9. 生命祭司：生长 / 绽放 / 庇护 ====================
  buildCharacterTree('life_priest', 'lp', [
    {
      id: 'growth',
      name: '生长',
      desc: '专精持续治疗数值、持续回合与生命之树长期团队续航。',
      nodes: [
        { name: '生命亲和', desc: '每阶治疗效果 +5%、持续治疗加成 +7%', effects: [{ type: 'stat_modifier', stat: 'healPower', mode: 'flat', valuePerRank: 0.05 }, { type: 'hot_multiplier', valuePerRank: 0.07 }] },
        { name: '自然滋养', desc: '每阶【自然祝福】【生机扩散】持续治疗量 +14%', effects: [{ type: 'heal_multiplier', skillIds: ['lp_a2', 'lp_a3'], valuePerRank: 0.14 }] },
        { name: '生机循环', desc: '每阶每周期生机获取上限 +1，【生生不息】满阶消耗 -1 生机', effects: [{ type: 'passive_modifier', passiveId: 'lp_passive', key: 'maxPerCycle', valuePerRank: 1 }, { type: 'resource_cost', skillIds: ['lp_a6'], valuePerRank: -0.34 }] },
        { name: '茂盛生长', desc: '每阶【自然祝福】持续回合 +0.34（满阶 4 回合）', effects: [{ type: 'buff_duration', skillIds: ['lp_a2'], valuePerRank: 0.34 }] },
        { name: '永恒生命', desc: '每阶【终极·生命之树】持续治疗量 +18%，满阶额外 +1 回合', effects: [{ type: 'heal_multiplier', skillIds: ['lp_u1'], valuePerRank: 0.18 }, { type: 'buff_duration', skillIds: ['lp_u1'], valuePerRank: 0.34 }] },
      ],
    },
    {
      id: 'bloom',
      name: '绽放',
      desc: '强化生命绽放提前引爆、生机扩散与万物复苏的爆发抬血。',
      nodes: [
        { name: '花蕾魔力', desc: '每阶法伤 +4%、冷却缩减 +2%', effects: [{ type: 'stat_modifier', stat: 'magicAtk', mode: 'pct', valuePerRank: 0.04 }, { type: 'stat_modifier', stat: 'cdr', mode: 'flat', valuePerRank: 0.02 }] },
        { name: '生命之触精进', desc: '每阶【生命之触】即时治疗 +15%', effects: [{ type: 'heal_multiplier', skillIds: ['lp_a1'], valuePerRank: 0.15 }] },
        { name: '绚丽绽放', desc: '每阶【生命绽放】提前结算比例 +8%（70%→94%），满阶冷却 -1', effects: [{ type: 'buff_strength', skillIds: ['lp_a4'], valuePerRank: 0.08 }, { type: 'skill_cooldown', skillIds: ['lp_a4'], valuePerRank: 0.34 }] },
        { name: '繁茂扩散', desc: '每阶【生机扩散】满阶冷却 -1、满阶额外多扩散给 +1 名队友，治疗加成 +4%', effects: [{ type: 'skill_cooldown', skillIds: ['lp_a3'], valuePerRank: 0.34 }, { type: 'status_spread_count', skillIds: ['lp_a3'], valuePerRank: 0.34 }, { type: 'stat_modifier', stat: 'healPower', mode: 'flat', valuePerRank: 0.04 }] },
        { name: '万物欣荣', desc: '每阶【终极·万物复苏】群疗倍率 +18%，每点生机增幅额外 +4%', effects: [{ type: 'heal_multiplier', skillIds: ['lp_u2'], valuePerRank: 0.18 }, { type: 'passive_modifier', passiveId: 'lp_passive', key: 'ultVitalityBonus', valuePerRank: 0.04 }] },
      ],
    },
    {
      id: 'sanctuary',
      name: '庇护',
      desc: '强化自然庇护减伤、受疗增幅与团队耐久保护。',
      nodes: [
        { name: '森林厚土', desc: '每阶最大生命 +4.5%、双抗 +3%', effects: [{ type: 'stat_modifier', stat: 'maxHp', mode: 'pct', valuePerRank: 0.045 }, { type: 'stat_modifier', stat: 'def', mode: 'pct', valuePerRank: 0.03 }, { type: 'stat_modifier', stat: 'magicDef', mode: 'pct', valuePerRank: 0.03 }] },
        { name: '自然护佑', desc: '每阶【自然庇护】减伤与受疗增幅强度 +6%', effects: [{ type: 'buff_strength', skillIds: ['lp_a5'], valuePerRank: 0.06 }] },
        { name: '长青结界', desc: '每阶【自然庇护】持续 +0.34 回合，满阶冷却 -1 回合', effects: [{ type: 'buff_duration', skillIds: ['lp_a5'], valuePerRank: 0.34 }, { type: 'skill_cooldown', skillIds: ['lp_a5'], valuePerRank: 0.34 }] },
        { name: '生机延绵', desc: '每阶【生生不息】冷却降低（满阶 -1 回合），附带治疗 +15%', effects: [{ type: 'skill_cooldown', skillIds: ['lp_a6'], valuePerRank: 0.34 }, { type: 'heal_multiplier', skillIds: ['lp_a6'], valuePerRank: 0.15 }] },
        { name: '自然圣域', desc: '每阶自身冷却缩减 +3%、治疗加成 +5%、自身减伤 +2%', effects: [{ type: 'stat_modifier', stat: 'cdr', mode: 'flat', valuePerRank: 0.03 }, { type: 'stat_modifier', stat: 'healPower', mode: 'flat', valuePerRank: 0.05 }, { type: 'stat_modifier', stat: 'dmgReduction', mode: 'flat', valuePerRank: 0.02 }] },
      ],
    },
  ]),

  // ==================== 10. 圣光主教：圣愈 / 祷言 / 神迹 ====================
  buildCharacterTree('holy_bishop', 'hb', [
    {
      id: 'holy_heal',
      name: '圣愈',
      desc: '极致放大单体圣光术与神圣治愈的残血急救抬血能力。',
      nodes: [
        { name: '圣光亲和', desc: '每阶治疗加成 +6%、法伤 +2.5%', effects: [{ type: 'stat_modifier', stat: 'healPower', mode: 'flat', valuePerRank: 0.06 }, { type: 'stat_modifier', stat: 'magicAtk', mode: 'pct', valuePerRank: 0.025 }] },
        { name: '炽盛圣光', desc: '每阶【圣光术】治疗倍率 +15%', effects: [{ type: 'heal_multiplier', skillIds: ['hb_a1'], valuePerRank: 0.15 }] },
        { name: '危急恩典', desc: '每阶【神圣庇护】残血急救阈值 +5%（35%→50%），急救增幅 +6%', effects: [{ type: 'passive_modifier', passiveId: 'hb_passive', key: 'thresholdAdd', valuePerRank: 0.05 }, { type: 'passive_modifier', passiveId: 'hb_passive', key: 'bonusAdd', valuePerRank: 0.06 }] },
        { name: '神圣速愈', desc: '每阶【神圣治愈】治疗倍率 +14%，满阶冷却 -1 回合', effects: [{ type: 'heal_multiplier', skillIds: ['hb_a2'], valuePerRank: 0.14 }, { type: 'skill_cooldown', skillIds: ['hb_a2'], valuePerRank: 0.34 }] },
        { name: '圣辉极光', desc: '每阶【紧急救援】治疗量 +16%，满阶圣辉消耗 -1（2→1）', effects: [{ type: 'heal_multiplier', skillIds: ['hb_a5'], valuePerRank: 0.16 }, { type: 'resource_cost', skillIds: ['hb_a5'], valuePerRank: -0.34 }] },
      ],
    },
    {
      id: 'prayer',
      name: '祷言',
      desc: '强化群体祷言、圣光守护减伤与神迹降临全队急救。',
      nodes: [
        { name: '虔诚祝祷', desc: '每阶冷却缩减 +2.5%、治疗加成 +4%', effects: [{ type: 'stat_modifier', stat: 'cdr', mode: 'flat', valuePerRank: 0.025 }, { type: 'stat_modifier', stat: 'healPower', mode: 'flat', valuePerRank: 0.04 }] },
        { name: '圣歌齐鸣', desc: '每阶【群体祷言】治疗倍率 +15%', effects: [{ type: 'heal_multiplier', skillIds: ['hb_a3'], valuePerRank: 0.15 }] },
        { name: '圣光净护', desc: '每阶【圣光净化】治疗 +12%、减伤 +4%，满阶额外驱散 +1 负面状态', effects: [{ type: 'heal_multiplier', skillIds: ['hb_a4'], valuePerRank: 0.12 }, { type: 'buff_strength', skillIds: ['hb_a4'], valuePerRank: 0.04 }, { type: 'status_dispel_count', skillIds: ['hb_a4'], valuePerRank: 0.34 }] },
        { name: '虔诚回响', desc: '每阶【群体祷言】【圣光守护】冷却降低（满阶 -1 回合）', effects: [{ type: 'skill_cooldown', skillIds: ['hb_a3', 'hb_a4'], valuePerRank: 0.34 }] },
        { name: '神迹普照', desc: '每阶【终极·神迹降临】全队治疗量 +18%', effects: [{ type: 'heal_multiplier', skillIds: ['hb_u1'], valuePerRank: 0.18 }] },
      ],
    },
    {
      id: 'miracle',
      name: '神迹',
      desc: '强化战地复活血量与圣光奇迹免死保护，扭转团灭危局。',
      nodes: [
        { name: '圣殿根基', desc: '每阶魔抗 +5%、最大生命 +3.5%', effects: [{ type: 'stat_modifier', stat: 'magicDef', mode: 'pct', valuePerRank: 0.05 }, { type: 'stat_modifier', stat: 'maxHp', mode: 'pct', valuePerRank: 0.035 }] },
        { name: '光辉复生', desc: '每阶【复活术】复活后恢复生命比例 +10%（25%→55%）', effects: [{ type: 'buff_strength', skillIds: ['hb_a6'], valuePerRank: 0.1 }] },
        { name: '圣辉常驻', desc: '每阶【圣光术】对低于 60% 血队友也额外 +10% 治疗，并有 33%/阶概率获 1 圣辉', effects: [{ type: 'passive_modifier', passiveId: 'hb_passive', key: 'midHpRadianceChance', valuePerRank: 0.33 }] },
        { name: '神恩续命', desc: '每阶【终极·圣光奇迹】免死保护持续 +0.34 回合（满阶 4 回合）', effects: [{ type: 'buff_duration', skillIds: ['hb_u2'], valuePerRank: 0.34 }] },
        { name: '圣光不灭', desc: '每阶【终极·圣光奇迹】治疗量 +18%，自身减伤 +2.5%', effects: [{ type: 'heal_multiplier', skillIds: ['hb_u2'], valuePerRank: 0.18 }, { type: 'stat_modifier', stat: 'dmgReduction', mode: 'flat', valuePerRank: 0.025 }] },
      ],
    },
  ]),

  // ==================== 11. 诅咒术士：虚弱 / 腐蚀 / 深渊 ====================
  buildCharacterTree('curse_warlock', 'cw', [
    {
      id: 'weakness',
      name: '虚弱',
      desc: '强化虚弱诅咒与灵魂枷锁的降攻压制，大幅削减敌方输出。',
      nodes: [
        { name: '暗影洞察', desc: '每阶效果命中 +5%、减益强度 +5%、冷却缩减 +2%', effects: [{ type: 'stat_modifier', stat: 'effectHit', mode: 'flat', valuePerRank: 0.05 }, { type: 'debuff_strength', valuePerRank: 0.05 }, { type: 'stat_modifier', stat: 'cdr', mode: 'flat', valuePerRank: 0.02 }] },
        { name: '衰竭加深', desc: '每阶【虚弱诅咒】降攻 +4%、施加概率 +6%', effects: [{ type: 'debuff_strength', skillIds: ['cw_a1'], valuePerRank: 0.04 }, { type: 'status_apply_chance', skillIds: ['cw_a1'], valuePerRank: 0.06 }] },
        { name: '枷锁缠身', desc: '每阶【灵魂枷锁】降伤 +4%、【重伤】概率 +6%，满阶冷却 -1', effects: [{ type: 'debuff_strength', skillIds: ['cw_a3'], valuePerRank: 0.04 }, { type: 'status_apply_chance', skillIds: ['cw_a3'], valuePerRank: 0.06 }, { type: 'skill_cooldown', skillIds: ['cw_a3'], valuePerRank: 0.34 }] },
        { name: '长效虚弱', desc: '每阶【虚弱诅咒】【灵魂枷锁】状态持续 +0.34 回合（满阶 +1）', effects: [{ type: 'status_duration', skillIds: ['cw_a1', 'cw_a3'], valuePerRank: 0.34 }] },
        { name: '绝望深域', desc: '每阶【终极·深渊降临】全体减益强度 +5%、伤害 +14%', effects: [{ type: 'buff_strength', skillIds: ['cw_u1'], valuePerRank: 0.05 }, { type: 'skill_multiplier', skillIds: ['cw_u1'], valuePerRank: 0.14 }] },
      ],
    },
    {
      id: 'corrosion',
      name: '腐蚀',
      desc: '强化防御侵蚀、破灭印记与破盾能力，最大化全队输出放大倍数。',
      nodes: [
        { name: '蚀骨魔纹', desc: '每阶法伤 +3.5%、魔抗穿透 +3%', effects: [{ type: 'stat_modifier', stat: 'magicAtk', mode: 'pct', valuePerRank: 0.035 }, { type: 'stat_modifier', stat: 'armorPen', mode: 'flat', valuePerRank: 0.03 }] },
        { name: '双抗崩解', desc: '每阶【防御侵蚀】双抗削弱 +4%', effects: [{ type: 'buff_strength', skillIds: ['cw_a2'], valuePerRank: 0.04 }] },
        { name: '破灭深印', desc: '每阶【破灭印记】易伤效果 +4%，满阶持续 +1 回合', effects: [{ type: 'buff_strength', skillIds: ['cw_a4'], valuePerRank: 0.04 }, { type: 'buff_duration', skillIds: ['cw_a4'], valuePerRank: 0.34 }] },
        { name: '蚀盾暗潮', desc: '每阶【黑暗侵袭】伤害 +16%，满阶额外驱散 +1 敌方增益', effects: [{ type: 'skill_multiplier', skillIds: ['cw_a5'], valuePerRank: 0.16 }, { type: 'status_dispel_count', skillIds: ['cw_a5'], valuePerRank: 0.34 }] },
        { name: '灵魂彻底崩解', desc: '每阶【终极·灵魂崩解】易伤 +5%、法伤倍率 +16%', effects: [{ type: 'buff_strength', skillIds: ['cw_u2'], valuePerRank: 0.05 }, { type: 'skill_multiplier', skillIds: ['cw_u2'], valuePerRank: 0.16 }] },
      ],
    },
    {
      id: 'abyssal',
      name: '深渊',
      desc: '强化咒力积攒与诅咒扩散频率，将单体减益铺满整个敌阵。',
      nodes: [
        { name: '深渊冥想', desc: '每阶最大生命 +3.5%、魔抗 +4%', effects: [{ type: 'stat_modifier', stat: 'maxHp', mode: 'pct', valuePerRank: 0.035 }, { type: 'stat_modifier', stat: 'magicDef', mode: 'pct', valuePerRank: 0.04 }] },
        { name: '咒力涌流', desc: '每阶【虚弱诅咒】【防御侵蚀】满阶额外 +1 咒力', effects: [{ type: 'resource_gain', skillIds: ['cw_a1', 'cw_a2'], valuePerRank: 0.34 }] },
        { name: '广域扩散', desc: '每阶【诅咒扩散】满阶咒力消耗 -1、扩散减益上限提升，伤害 +12%', effects: [{ type: 'resource_cost', skillIds: ['cw_a6'], valuePerRank: -0.34 }, { type: 'status_spread_count', skillIds: ['cw_a6'], valuePerRank: 0.5 }, { type: 'skill_multiplier', skillIds: ['cw_a6'], valuePerRank: 0.12 }] },
        { name: '深渊回响', desc: '每阶【诅咒扩散】【破灭印记】冷却降低（满阶 -1 回合）', effects: [{ type: 'skill_cooldown', skillIds: ['cw_a6', 'cw_a4'], valuePerRank: 0.34 }] },
        { name: '灾厄共鸣', desc: '每阶目标每身负 1 个减益，术士对其伤害 +8%（最多计 4 个），自身 CDR +3%', effects: [{ type: 'passive_modifier', passiveId: 'cw_passive', key: 'dmgPerDebuff', valuePerRank: 0.08 }, { type: 'stat_modifier', stat: 'cdr', mode: 'flat', valuePerRank: 0.03 }] },
      ],
    },
  ]),

  // ==================== 12. 战歌吟游者：战歌 / 颂歌 / 乐章 ====================
  buildCharacterTree('war_bard', 'wb', [
    {
      id: 'warsong',
      name: '战歌',
      desc: '最大化激昂战歌、胜利序曲与英雄交响曲的团队输出增幅。',
      nodes: [
        { name: '激昂嗓音', desc: '每阶增益强度 +5%、冷却缩减 +2%', effects: [{ type: 'buff_strength', valuePerRank: 0.05 }, { type: 'stat_modifier', stat: 'cdr', mode: 'flat', valuePerRank: 0.02 }] },
        { name: '高亢战歌', desc: '每阶【激昂战歌】双攻增幅 +4%', effects: [{ type: 'buff_strength', skillIds: ['wb_a1'], valuePerRank: 0.04 }] },
        { name: '序曲高潮', desc: '每阶【胜利序曲】下击增伤 +6%，满阶冷却 -1 回合', effects: [{ type: 'buff_strength', skillIds: ['wb_a6'], valuePerRank: 0.06 }, { type: 'skill_cooldown', skillIds: ['wb_a6'], valuePerRank: 0.34 }] },
        { name: '余音绕梁', desc: '每阶增益时间加成 +10%，【激昂战歌】【英勇乐章】持续 +0.34 回合', effects: [{ type: 'stat_modifier', stat: 'buffDurationBonus', mode: 'flat', valuePerRank: 0.1 }, { type: 'buff_duration', skillIds: ['wb_a1', 'wb_a3'], valuePerRank: 0.34 }] },
        { name: '史诗交响', desc: '每阶【终极·英雄交响曲】攻击与暴击增益强度 +6%', effects: [{ type: 'buff_strength', skillIds: ['wb_u1'], valuePerRank: 0.06 }] },
      ],
    },
    {
      id: 'anthem',
      name: '颂歌',
      desc: '强化守护旋律防御增益与旋律共鸣的音符爆发增幅。',
      nodes: [
        { name: '和谐韵律', desc: '每阶最大生命 +4%、效果抵抗 +4%、控制抗性 +4%', effects: [{ type: 'stat_modifier', stat: 'maxHp', mode: 'pct', valuePerRank: 0.04 }, { type: 'stat_modifier', stat: 'effectResist', mode: 'flat', valuePerRank: 0.04 }, { type: 'control_resist', valuePerRank: 0.04 }] },
        { name: '铁壁颂歌', desc: '每阶【守护旋律】双抗增幅 +5%', effects: [{ type: 'buff_strength', skillIds: ['wb_a2'], valuePerRank: 0.05 }] },
        { name: '共鸣升华', desc: '每阶【旋律共鸣】满音符增幅额外 +8%（25%→49%）', effects: [{ type: 'passive_modifier', passiveId: 'wb_passive', key: 'empowerBonusAdd', valuePerRank: 0.08 }] },
        { name: '守护绵延', desc: '每阶【守护旋律】持续 +0.34 回合，满阶冷却 -1 回合', effects: [{ type: 'buff_duration', skillIds: ['wb_a2'], valuePerRank: 0.34 }, { type: 'skill_cooldown', skillIds: ['wb_a2'], valuePerRank: 0.34 }] },
        { name: '不朽赞歌', desc: '每阶吟游者施放辅助技能时为全队回复自身 2.5% 最大生命', effects: [{ type: 'passive_modifier', passiveId: 'wb_passive', key: 'supportTeamHealRatio', valuePerRank: 0.025 }] },
      ],
    },
    {
      id: 'movement',
      name: '乐章',
      desc: '专精回响之曲充能、战斗节拍减冷却与永恒乐章节奏调度。',
      nodes: [
        { name: '节拍掌控', desc: '每阶冷却缩减 +3%', effects: [{ type: 'stat_modifier', stat: 'cdr', mode: 'flat', valuePerRank: 0.03 }] },
        { name: '英勇强音', desc: '每阶【英勇乐章】暴击率增幅 +5%', effects: [{ type: 'buff_strength', skillIds: ['wb_a3'], valuePerRank: 0.05 }] },
        { name: '能量回响', desc: '每阶【回响之曲】与【永恒乐章】EP 充能 +2（受上限约束）', effects: [{ type: 'buff_strength', skillIds: ['wb_a4', 'wb_u2'], valuePerRank: 2 }] },
        { name: '快板节拍', desc: '每阶【战斗节拍】【回响之曲】冷却降低（满阶 -1 回合）', effects: [{ type: 'skill_cooldown', skillIds: ['wb_a5', 'wb_a4'], valuePerRank: 0.34 }] },
        { name: '永恒华彩', desc: '每阶【终极·永恒乐章】额外延长全队增益 +0.34 回合（满阶 +2 回合），自身法伤 +4%', effects: [{ type: 'buff_duration', skillIds: ['wb_u2'], valuePerRank: 0.34 }, { type: 'stat_modifier', stat: 'magicAtk', mode: 'pct', valuePerRank: 0.04 }] },
      ],
    },
  ]),
];

export const SPEC_BRANCHES = Object.freeze(
  Object.fromEntries(TREE_DEFINITIONS.map((t) => [t.branchMeta[0].characterId, t.branchMeta]))
);

export const SPECIALIZATION_TREES = Object.freeze(
  Object.fromEntries(TREE_DEFINITIONS.map((t) => [t.nodes[0].characterId, t.nodes]))
);

export const ALL_SKILL_TREE_NODES = Object.freeze(TREE_DEFINITIONS.flatMap((t) => t.nodes));
export const SKILL_TREE_NODE_MAP = Object.freeze(
  Object.fromEntries(ALL_SKILL_TREE_NODES.map((n) => [n.id, n]))
);

/** @deprecated V8.0 已移除通用勇者线性天赋树 */
export const NOVICE_TREE_NODES = Object.freeze([]);

export function getSpecBranches(characterId) {
  return SPEC_BRANCHES[characterId] || [];
}

export function getHeroSkillTreeNodes(characterId) {
  return SPECIALIZATION_TREES[characterId] || [];
}

/**
 * 汇总英雄当前所有已投入技能树节点 (talentRanks) 产生的效果对象列表
 */
export function getHeroTalentEffects(hero) {
  if (!hero) return [];
  const charId = hero.characterId || hero.classId;
  const ranks = hero.talentRanks || {};
  const nodes = getHeroSkillTreeNodes(charId);
  const out = [];
  for (const node of nodes) {
    const rk = Math.max(0, Math.min(node.maxRank || 3, ranks[node.id] || 0));
    if (rk <= 0) continue;
    for (const eff of node.effects || []) {
      out.push({
        ...eff,
        rank: rk,
        totalValue: (eff.valuePerRank || 0) * rk,
        nodeId: node.id,
        branchId: node.branchId,
      });
    }
  }
  return out;
}

/**
 * 汇总英雄某项核心被动受到的技能树 passive_modifier 强化映射
 */
export function getPassiveTalentModifiers(hero, passiveId) {
  const mods = {};
  for (const eff of getHeroTalentEffects(hero)) {
    if (eff.type === 'passive_modifier' && (!eff.passiveId || eff.passiveId === passiveId)) {
      mods[eff.key] = (mods[eff.key] || 0) + eff.totalValue;
    }
  }
  return mods;
}

/**
 * 计算英雄某技能在【独立技能等级 skillLevels】与【技能树 talentRanks】共同修正后的实际生效参数：
 * - skillLevels (1..10)：基础倍率 × (1 + 0.06*(lv-1))，仅作用于伤害/治疗/护盾/持续治疗倍率；
 * - talentRanks：按标准效果类型叠乘/叠加（skill_multiplier, heal_multiplier, shield_multiplier,
 *   skill_cooldown, resource_gain, resource_cost, extra_hits, buff_strength, buff_duration）。
 */
export function getEffectiveSkillForHero(hero, baseSkill) {
  if (!baseSkill) return null;
  if (!hero || baseSkill.type === 'passive') return baseSkill;

  const skillLevel = Math.max(1, Math.min(SKILL_MAX_LEVEL, Math.floor(hero.skillLevels?.[baseSkill.id] || 1)));
  const levelMul = calcSkillLevelMultiplier(skillLevel);
  const talentEffects = getHeroTalentEffects(hero);

  let dmgTalentBonus = 0;
  let healTalentBonus = 0;
  let shieldTalentBonus = 0;
  let cdReduce = 0;
  let resGainAdd = 0;
  let resCostDelta = 0;
  let extraHitsAdd = 0;
  let buffStrengthAdd = 0;
  let debuffStrengthAdd = 0;
  let buffDurationAdd = 0;
  // V8.0 修订：新增 15 种状态/控制/DoT/HoT 技能树效果汇总
  let statusChanceAdd = 0;
  let statusDurationAdd = 0;
  let statusMaxStacksAdd = 0;
  let statusStackGainAdd = 0;
  let statusDamageAdd = 0;
  let statusConsumptionBonusAdd = 0;
  let statusDispelCountAdd = 0;
  let statusSpreadCountAdd = 0;
  const extraEffects = [];

  for (const eff of talentEffects) {
    if (eff.skillIds && !eff.skillIds.includes(baseSkill.id)) continue;
    if (eff.type === 'skill_multiplier') dmgTalentBonus += eff.totalValue;
    else if (eff.type === 'heal_multiplier' || (eff.type === 'hot_multiplier' && eff.skillIds)) healTalentBonus += eff.totalValue;
    else if (eff.type === 'shield_multiplier') shieldTalentBonus += eff.totalValue;
    else if (eff.type === 'skill_cooldown') cdReduce += eff.totalValue;
    else if (eff.type === 'resource_gain') resGainAdd += eff.totalValue;
    else if (eff.type === 'resource_cost') resCostDelta += eff.totalValue;
    else if (eff.type === 'extra_hits') extraHitsAdd += eff.totalValue;
    else if (eff.type === 'buff_strength' && eff.skillIds) buffStrengthAdd += eff.totalValue;
    else if (eff.type === 'debuff_strength' && eff.skillIds) debuffStrengthAdd += eff.totalValue;
    else if (eff.type === 'buff_duration') buffDurationAdd += eff.totalValue;
    else if (eff.type === 'status_apply_chance') statusChanceAdd += eff.totalValue;
    else if (eff.type === 'status_duration') statusDurationAdd += eff.totalValue;
    else if (eff.type === 'status_max_stacks') statusMaxStacksAdd += eff.totalValue;
    else if (eff.type === 'status_stack_gain') statusStackGainAdd += eff.totalValue;
    else if (eff.type === 'status_damage' || (eff.type === 'dot_multiplier' && eff.skillIds)) statusDamageAdd += eff.totalValue;
    else if (eff.type === 'status_consumption_bonus') statusConsumptionBonusAdd += eff.totalValue;
    else if (eff.type === 'status_dispel_count') statusDispelCountAdd += eff.totalValue;
    else if (eff.type === 'status_spread_count') statusSpreadCountAdd += eff.totalValue;
    else if (eff.type === 'skill_effect' && eff.effect) {
      // 技能树向技能注入新机制（盾反 / 誓约链接 / 圣盾爆裂 / 盾击追加圣光伤害）。
      // effect 为 1 阶基准值，perRank 为每多 1 阶的增量。
      const injected = { ...eff.effect };
      const extraRanks = Math.max(0, (eff.rank || 1) - 1);
      if (eff.perRank) {
        for (const [key, delta] of Object.entries(eff.perRank)) {
          if (typeof delta === 'number') {
            injected[key] = (Number(injected[key]) || 0) + delta * extraRanks;
          }
        }
      }
      extraEffects.push({ ...injected, fromTalentNode: eff.nodeId });
    }
    else if (eff.type === 'status_trigger_modifier' && eff.statusId) {
      extraEffects.push({
        type: 'apply_status',
        statusId: eff.statusId,
        baseChance: (eff.baseChancePerRank || 0.15) * (eff.rank || 1),
        duration: eff.duration || 1,
        stacks: eff.stacks || 1,
        fromTalentNode: eff.nodeId,
      });
    }
  }

  const dmgScale = levelMul * (1 + dmgTalentBonus);
  const healScale = levelMul * (1 + healTalentBonus);
  const shieldScale = levelMul * (1 + shieldTalentBonus);
  const cdDelta = Math.floor(cdReduce + 1e-6);
  const resGainDelta = Math.floor(resGainAdd + 1e-6);
  const resCostFloor = resCostDelta < 0 ? -Math.floor(-resCostDelta + 1e-6) : Math.floor(resCostDelta + 1e-6);
  const extraHits = Math.floor(extraHitsAdd + 1e-6);
  const durDelta = Math.floor(buffDurationAdd + 1e-6);
  const statusDurDelta = Math.floor(statusDurationAdd + 1e-6);
  const totalStrengthAdd = buffStrengthAdd + debuffStrengthAdd;

  const round2 = (v) => Math.round(v * 100) / 100;
  const round3 = (v) => Math.round(v * 1000) / 1000;

  const effectiveCooldownTurns =
    baseSkill.type === 'ultimate'
      ? 0
      : Math.max(1, (baseSkill.cooldownTurns ?? 1) - cdDelta);

  const effectiveResourceCost = baseSkill.resourceCost
    ? {
        ...baseSkill.resourceCost,
        amount:
          baseSkill.resourceCost.amount !== undefined
            ? Math.max(1, baseSkill.resourceCost.amount + resCostFloor)
            : undefined,
      }
    : null;

  const effectiveEffects = (baseSkill.effects || []).map((ef) => {
    const copy = { ...ef };
    if (ef.type === 'damage' || ef.type === 'multi_hit_damage' || ef.type === 'follow_up_attack' || ef.type === 'counter_attack') {
      if (copy.multiplier) copy.multiplier = round3(copy.multiplier * dmgScale);
      if (copy.defScaling) copy.defScaling = round3(copy.defScaling * dmgScale);
      if (copy.bonusPerResource) copy.bonusPerResource = round3(copy.bonusPerResource * levelMul);
      if (copy.bonusPerStatusStack) copy.bonusPerStatusStack = round3(copy.bonusPerStatusStack * levelMul);
      if (ef.type === 'multi_hit_damage' && extraHits > 0) {
        copy.hits = (copy.hits || 1) + extraHits;
      }
    } else if (ef.type === 'heal') {
      if (copy.casterMagicAtkMultiplier) copy.casterMagicAtkMultiplier = round3(copy.casterMagicAtkMultiplier * healScale);
      if (copy.targetMaxHpRatio) copy.targetMaxHpRatio = round3(copy.targetMaxHpRatio * healScale);
    } else if (ef.type === 'heal_over_time') {
      if (copy.casterMagicAtkMultiplier) copy.casterMagicAtkMultiplier = round3(copy.casterMagicAtkMultiplier * healScale);
      if (copy.targetMaxHpRatio) copy.targetMaxHpRatio = round3(copy.targetMaxHpRatio * healScale);
      if (copy.fallbackMagicAtkMultiplier) copy.fallbackMagicAtkMultiplier = round3(copy.fallbackMagicAtkMultiplier * healScale);
      if (copy.bloomRatio && buffStrengthAdd > 0) copy.bloomRatio = Math.min(1.0, round3(copy.bloomRatio + buffStrengthAdd));
      if (copy.duration && (durDelta + statusDurDelta) > 0) copy.duration += durDelta + statusDurDelta;
    } else if (ef.type === 'shield') {
      if (copy.casterMagicAtkMultiplier) copy.casterMagicAtkMultiplier = round3(copy.casterMagicAtkMultiplier * shieldScale);
      if (copy.casterMaxHpRatio) copy.casterMaxHpRatio = round3(copy.casterMaxHpRatio * shieldScale);
      if (copy.duration && durDelta > 0) copy.duration += durDelta;
    } else if (ef.type === 'stat_buff') {
      if (copy.pct && buffStrengthAdd > 0) copy.pct = round3(copy.pct + buffStrengthAdd);
      if (copy.flat && buffStrengthAdd > 0) copy.flat = round3(copy.flat + buffStrengthAdd);
      if (copy.duration && durDelta > 0) copy.duration += durDelta;
      if (copy.mode === 'extend_all' && durDelta > 0) copy.extraTurns = (copy.extraTurns || 1) + durDelta;
    } else if (ef.type === 'stat_debuff') {
      if (copy.pct && totalStrengthAdd > 0) copy.pct = round3(copy.pct + totalStrengthAdd);
      if (copy.flat && totalStrengthAdd > 0) copy.flat = round3(copy.flat + totalStrengthAdd);
      if (copy.duration && (durDelta + statusDurDelta) > 0) copy.duration += durDelta + statusDurDelta;
    } else if (ef.type === 'damage_reduction' || ef.type === 'damage_amplification') {
      if (copy.value && buffStrengthAdd > 0) copy.value = round3(copy.value + buffStrengthAdd);
      if (copy.duration && durDelta > 0) copy.duration += durDelta;
    } else if (ef.type === 'energy_gain') {
      if (copy.amount && buffStrengthAdd > 0) copy.amount = Math.round(copy.amount + buffStrengthAdd);
    } else if (ef.type === 'revive') {
      if (copy.hpRatio && buffStrengthAdd > 0) copy.hpRatio = Math.min(0.85, round3(copy.hpRatio + buffStrengthAdd));
    } else if (ef.type === 'death_prevention') {
      if (copy.duration && durDelta > 0) copy.duration += durDelta;
    } else if (ef.type === 'resource_gain' && resGainDelta > 0) {
      copy.amount = (copy.amount || 0) + resGainDelta;
    }
    return copy;
  });

  return {
    ...baseSkill,
    skillLevel,
    levelMultiplier: round2(levelMul),
    dmgScale: round2(dmgScale),
    healScale: round2(healScale),
    shieldScale: round2(shieldScale),
    cooldownTurns: effectiveCooldownTurns,
    cooldown: effectiveCooldownTurns * 2.2,
    resourceCost: effectiveResourceCost,
    resourceGain: (baseSkill.resourceGain || 0) + resGainDelta,
    hits: (baseSkill.hits || 1) + extraHits,
    damageMultiplier: baseSkill.damageMultiplier ? round2(baseSkill.damageMultiplier * dmgScale) : 0,
    defScaling: baseSkill.defScaling ? round2(baseSkill.defScaling * dmgScale) : 0,
    healAtkMultiplier: baseSkill.healAtkMultiplier ? round2(baseSkill.healAtkMultiplier * healScale) : 0,
    healMaxHpRatio: baseSkill.healMaxHpRatio ? round3(baseSkill.healMaxHpRatio * healScale) : 0,
    shieldAtkMultiplier: baseSkill.shieldAtkMultiplier ? round2(baseSkill.shieldAtkMultiplier * shieldScale) : 0,
    shieldMaxHpRatio: baseSkill.shieldMaxHpRatio ? round3(baseSkill.shieldMaxHpRatio * shieldScale) : 0,
    hotMultiplier: baseSkill.hotMultiplier ? round2(baseSkill.hotMultiplier * healScale) : 0,
    hotMaxHpRatio: baseSkill.hotMaxHpRatio ? round3(baseSkill.hotMaxHpRatio * healScale) : 0,
    effects: effectiveEffects,
    _extraEffects: extraEffects,
    _treeStatusMods: {
      chanceAdd: round3(statusChanceAdd),
      durationAdd: statusDurDelta,
      maxStacksAdd: Math.floor(statusMaxStacksAdd + 1e-6),
      stackGainAdd: Math.floor(statusStackGainAdd + 1e-6),
      statusDamageAdd: round3(statusDamageAdd),
      consumptionBonusAdd: round3(statusConsumptionBonusAdd),
      dispelCountAdd: Math.floor(statusDispelCountAdd + 1e-6),
      spreadCountAdd: Math.floor(statusSpreadCountAdd + 1e-6),
    },
  };
}

/** @deprecated V8.0 技能不再由技能树解锁 */
export function getSkillUnlockNode() {
  return null;
}

/** @deprecated V8.0 已移除旧 21 条分支共振，由核心被动与技能树机制替代 */
export function getHeroActiveBranchCombos() {
  return [];
}

/** @deprecated V8.0 保留空列表兼容旧引用 */
export function getCapstoneSkillIds() {
  return [];
}

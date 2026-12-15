import { COMBAT_STATS_REGISTRY } from './combatStats.js';
import { getPassiveTalentModifiers } from './skillTrees.js';

/**
 * 把核心被动的「常驻属性 + 触发规则」拆成具体条目，供 UI 展示，
 * 避免玩家只能看到一段描述却看不到实际数值。
 */
function pct(v) {
  return `${Math.round((v || 0) * 100)}%`;
}

function statLabel(stat) {
  return COMBAT_STATS_REGISTRY[stat]?.shortName || COMBAT_STATS_REGISTRY[stat]?.name || stat;
}

export function getPassiveFacts(passive, { mods = {}, resourceCfg = null } = {}) {
  if (!passive) return { stats: [], triggers: [], resource: '' };
  const p = passive.params || {};
  const resName = resourceCfg?.name || '职业资源';
  const resMax = resourceCfg?.max ?? 0;
  const stats = (passive.modifiers || []).map((mod) => `${statLabel(mod.stat)} +${pct(mod.value)}`);
  const triggers = [];

  switch (passive.passiveKind) {
    case 'guard_oath': {
      const cap = (p.maxPerCycle || 2) + Math.floor(mods.maxPerCycle || 0);
      triggers.push(`受击或保护队友时获得 1 点${resName}（每行动周期最多 ${cap} 点，上限 ${resMax}）`);
      const sb = resourceCfg?.stackBonuses || {};
      const stackParts = [];
      if (sb.defPct) stackParts.push(`物抗 +${pct(sb.defPct)}`);
      if (sb.magicDefPct) stackParts.push(`魔抗 +${pct(sb.magicDefPct)}`);
      if (sb.dmgReductionPct) stackParts.push(`固定减伤 +${pct(sb.dmgReductionPct)}`);
      if (sb.shieldBashDmgPct) stackParts.push(`【盾牌打击】伤害 +${pct(sb.shieldBashDmgPct)}`);
      if (sb.counterDmgPct) stackParts.push(`【盾反】伤害 +${pct(sb.counterDmgPct)}`);
      if (stackParts.length) triggers.push(`每层${resName}：${stackParts.join('、')}（上限 ${resMax} 层，消耗后加成同步下降）`);
      triggers.push(`【盾牌打击】命中回复 ${resourceCfg?.shieldBashGain ?? 2} 点${resName}（主要回能）；铁壁分支【盾反】每次消耗 ${resourceCfg?.counterCost ?? 1} 点${resName}，【坚毅意志】消耗 3 点`);
      if ((mods.counterCdReduce || 0) > 0) triggers.push(`技能树：盾反命中缩短【盾牌打击】冷却`);
      if ((mods.shieldCastGuard || 0) > 0) triggers.push(`技能树：施放护盾技能额外获得 ${Math.floor(mods.shieldCastGuard)} 点${resName}`);
      break;
    }
    case 'fury_blood': {
      const rate = (p.ragePer10PctHpLost || 15) * (1 + (mods.rageMul || 0));
      const min = (p.minRageOnHpLoss || 8) + Math.floor(mods.minRageBonus || 0);
      triggers.push(`实际损失生命时：每损失 10% 生命获得 ${Math.round(rate)} 怒气（单次至少 ${min}，护盾吸收不产怒，上限 100）`);
      break;
    }
    case 'hunting_instinct': {
      const markBonus = (p.markDamageBonus || 0.12) + (mods.markDamageBonus || 0);
      triggers.push(`攻击带【猎杀标记】目标：伤害 +${pct(markBonus)}，并额外获得 1 点${resName}`);
      triggers.push(`主动攻击命中：获得 1 点${resName}（上限 ${resMax}）`);
      if ((mods.killRefund || 0) > 0) triggers.push(`击杀返还 1 点${resName}并回复 EP`);
      break;
    }
    case 'build_momentum': {
      const gain = 1 + Math.floor((mods.basicMomentumBonus || 0) + 1e-6);
      triggers.push(`普通攻击额外获得 ${gain} 点${resName}（上限 ${resMax}）`);
      if ((mods.comboRefundChance || 0) > 0) triggers.push(`高耗连击有 ${pct(mods.comboRefundChance)} 概率返还 1 点${resName}`);
      break;
    }
    case 'frost_accum':
      triggers.push(`冰系主动攻击：获得 1 点${resName}，并为目标叠加【寒霜】（上限 3）`);
      break;
    case 'eternal_flame':
      triggers.push(`火系主动攻击：获得 1 点${resName}，并施加【灼烧】（上限 5 层）`);
      if ((mods.heatRefundChance || 0) > 0) triggers.push(`引爆灼烧有 ${pct(mods.heatRefundChance)} 概率返还 1 点${resName}`);
      break;
    case 'overload_charge':
      triggers.push(`雷系主动攻击：获得 1 点${resName}（上限 ${resMax}）`);
      break;
    case 'tide_cycle': {
      const bonus = (p.empowerBonus || 0.3) + (mods.empowerBonusAdd || 0);
      triggers.push(`水系主动技能：获得 1 点${resName}（上限 ${resMax}）`);
      triggers.push(`满 ${p.maxStacks || resMax} 层时，下一次技能效果 +${pct(bonus)} 并清零${resName}`);
      break;
    }
    case 'life_cycle': {
      const cap = (p.maxPerCycle || 2) + Math.floor(mods.maxPerCycle || 0);
      triggers.push(`有效持续治疗结算时：获得 1 点${resName}（每行动周期最多 ${cap} 点，上限 ${resMax}）`);
      break;
    }
    case 'divine_grace': {
      const thresh = (p.lowHpThreshold || 0.35) + (mods.thresholdAdd || 0);
      const bonus = (p.bonusHealPct || 0.25) + (mods.bonusAdd || 0);
      triggers.push(`主动治疗生命低于 ${pct(thresh)} 的队友时：本次治疗 +${pct(bonus)}，并获得 1 点${resName}`);
      if ((mods.midHpRadianceChance || 0) > 0) {
        triggers.push(`目标生命低于 60% 时有 ${pct(mods.midHpRadianceChance)} 概率额外获得 1 点${resName}`);
      }
      break;
    }
    case 'curse_resonance':
      triggers.push(`成功施加减益或驱散敌方增益时：获得 1 点${resName}（上限 ${resMax}）`);
      break;
    case 'melody_resonance': {
      const bonus = (p.empowerBonus || 0.25) + (mods.empowerBonusAdd || 0);
      triggers.push(`使用普通辅助技：获得 1 枚${resName}（上限 ${resMax}）`);
      triggers.push(`满 ${p.maxStacks || resMax} 层时，下一次辅助技增益强度 +${pct(bonus)} 并清零${resName}`);
      break;
    }
    default:
      triggers.push(passive.desc || '');
  }

  return {
    stats,
    triggers,
    resource: resourceCfg ? `${resName}（上限 ${resMax}）` : '',
  };
}

/** 供 UI 直接读取：把技能树里针对核心被动的强化一并带入 */
export function getPassiveFactsForHero(hero, passive, resourceCfg = null) {
  const mods = passive ? getPassiveTalentModifiers(hero, passive.id) : {};
  return getPassiveFacts(passive, { mods, resourceCfg });
}

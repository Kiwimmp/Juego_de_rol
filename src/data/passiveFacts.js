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
    case 'sk_passive':
    case 'sk_aegis_passive':
    case 'sk_aegis_core':
    case 'sk_iron_passive':
    case 'sk_iron_core':
    case 'sk_guard_passive':
    case 'sk_guard_core':
    case 'sa_bleed_passive':
    case 'sa_bleed_core':
    case 'sa_stealth_passive':
    case 'sa_stealth_core':
    case 'sa_clone_passive':
    case 'sa_clone_core':
      triggers.push(passive.desc);
      break;
    case 'hunting_instinct': {
      const markBonus = (p.markDamageBonus || 0.12) + (mods.markDamageBonus || 0);
      triggers.push(`攻击带【猎杀标记】目标：伤害 +${pct(markBonus)}，每次行动额外获得 1 点${resName}`);
      triggers.push(`普攻或不耗杀意的攻击：获得 1 点${resName}（上限 ${resMax}）`);
      if ((mods.killRefund || 0) > 0) triggers.push(`击杀返还 1 点${resName}并回复 EP`);
      break;
    }
    case 'frost_accum':
      triggers.push(`冰系主动攻击：获得 1 点${resName}，并为目标叠加【寒霜】（上限 3）`);
      break;
    case 'overload_charge':
      triggers.push(`雷系主动攻击：获得 1 点${resName}（上限 ${resMax}）`);
      break;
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

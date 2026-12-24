import { routeCore } from '../data/routes.js';
import { currentPath } from '../data/routes.js';
import { knightCore, knightPassive } from '../data/knight.js';
import { assassinPassive } from '../data/assassin.js';
import { clamp } from '../core/NumberUtils.js';
import { getCharacterById } from '../data/characters.js';
import { ATTRIBUTE_ALLOCATIONS, CLASSES, FORMATION_SLOTS } from '../data/classes.js';
import {
  clampCombatStat,
  COMBAT_STATS_REGISTRY,
  EXTENDED_COMBAT_STAT_IDS,
} from '../data/combatStats.js';
import { ENHANCE_CONFIG } from '../data/forge.js';
import { GEMS } from '../data/items.js';
import { ARTIFACTS, RELICS } from '../data/relics.js';
import {
  BALANCE_CONSTANTS,
  calcExpectedDps,
  calcStageTypicalMitigation,
  heroBaseStats,
} from '../data/formulas.js';
import { SKILLS_MAP } from '../data/skills.js';
import { getEffectiveSkillForHero, getHeroTalentEffects } from '../data/skillTrees.js';

/**
 * 小队分层属性计算系统 (九宫格 + 专精 + 自由属性点 + 技能树 + 4主2被装配版)
 */
export class StatSystem {
  constructor(partySystem, lifeSystem = null) {
    this.partySystem = partySystem;
    this.lifeSystem = lifeSystem;
    this.heroStatsMap = {};
    this.heroBreakdownMap = {};
    this.partySummary = {
      totalDps: 0,
      totalEffectiveDps: 0,
      stageMitigation: 0,
      totalPower: 0,
      avgGoldBonus: 0,
      avgExpBonus: 0,
      activeSynergies: [],
      activePartyAuras: [],
    };
  }

  recalculateAll(state) {
    const activeMembers = this.partySystem.getActiveMembers(state);
    const activeSynergies = this.partySystem.getActiveSynergies(state);

    // 收集当前出战成员【已装备】的团队光环被动 (scope === 'party')
    const partyAuraSources = [];
    const partyAuraMods = [];
    for (const m of activeMembers) {
      for (const sk of this.getEquippedPassiveSkills(m.hero)) {
        if (sk.scope === 'party') {
          partyAuraSources.push({
            heroName: m.hero.name,
            className: m.classCfg.name,
            skillName: sk.name,
            desc: sk.desc,
          });
          for (const mod of sk.modifiers || []) partyAuraMods.push(mod);
        }
      }
    }

    const synergyMods = [];
    for (const syn of activeSynergies) {
      for (const mod of syn.modifiers || []) synergyMods.push(mod);
    }
    const lifeAuraMods = this.lifeSystem ? this.lifeSystem.getLifeAuraModifiers(state) : [];

    // 试炼塔：圣遗物（当局）+ 永久神器
    const towerMods = [];
    for (const id of state.tower?.relics || []) {
      const r = RELICS[id];
      if (r) towerMods.push(...r.mods);
    }
    for (const id of state.tower?.artifacts || []) {
      const a = ARTIFACTS[id];
      if (a) towerMods.push(...a.mods);
    }

    const stage = state.stage?.current || 1;
    const nextStats = {};
    const nextBreakdowns = {};

    for (const hero of state.roster) {
      const slotIndex = state.party.slots.indexOf(hero.id);
      const isActive = slotIndex >= 0;
      const formation = isActive ? FORMATION_SLOTS[slotIndex] : null;

      const { finalStats, breakdown } = this._computeHero(
        state,
        hero,
        formation,
        stage,
        isActive ? partyAuraMods : [],
        isActive ? synergyMods : [],
        lifeAuraMods,
        towerMods
      );

      nextStats[hero.id] = finalStats;
      nextBreakdowns[hero.id] = breakdown;

      if (hero.hp > finalStats.maxHp) {
        hero.hp = finalStats.maxHp;
      }
    }

    this.heroStatsMap = nextStats;
    this.heroBreakdownMap = nextBreakdowns;

    let totalDps = 0;
    let totalEffectiveDps = 0;
    let totalPower = 0;
    let goldBonusSum = 0;
    let expBonusSum = 0;
    let avgLevelSum = 0;

    for (const m of activeMembers) {
      const st = nextStats[m.hero.id];
      if (!st) continue;
      totalDps += st.expectedDps;
      totalEffectiveDps += st.effectiveDps;
      totalPower += st.powerScore;
      goldBonusSum += st.goldBonus || 0;
      expBonusSum += st.expBonus || 0;
      avgLevelSum += m.hero.level;
    }

    const count = Math.max(1, activeMembers.length);
    const stageMitigation = calcStageTypicalMitigation(stage, Math.round(avgLevelSum / count));

    this.partySummary = {
      totalDps,
      totalEffectiveDps,
      stageMitigation,
      totalPower,
      avgGoldBonus: goldBonusSum / count,
      avgExpBonus: expBonusSum / count,
      activeSynergies,
      activePartyAuras: partyAuraSources,
    };

    return this.heroStatsMap;
  }

  getHeroStats(heroId) {
    return this.heroStatsMap[heroId] || null;
  }

  getHeroBreakdown(heroId) {
    return this.heroBreakdownMap[heroId] || null;
  }

  /** 返回角色当前【已装备】的普通主动技能（最多 4 个，已按技能等级与技能树实时修正） */
  getEquippedActiveSkills(hero) {
    return (hero.equippedActiveIds || [])
      .map((id) => SKILLS_MAP[id])
      .filter((sk) => sk && sk.type === 'active')
      .map((sk) => getEffectiveSkillForHero(hero, sk));
  }

  /** 返回角色当前【已装备】的终极技能（最多 1 个，已按技能等级与技能树实时修正） */
  getEquippedUltimateSkill(hero) {
    if (!hero?.equippedUltimateId) return null;
    const sk = SKILLS_MAP[hero.equippedUltimateId];
    if (!sk || sk.type !== 'ultimate') return null;
    return getEffectiveSkillForHero(hero, sk);
  }

  /** 返回角色固定的核心被动技能（圣盾骑士随当前流派动态返回对应流派被动） */
  getCorePassiveSkill(hero) {
    if (hero?.characterId === 'shield_knight') {
      return SKILLS_MAP[knightPassive(hero)] || null;
    }
    if (hero?.characterId === 'shadow_assassin') {
      return SKILLS_MAP[assassinPassive(hero)] || null;
    }
    const ch = getCharacterById(hero?.characterId || hero?.classId);
    if (currentPath(hero)) return SKILLS_MAP[currentPath(hero).passive];
    if (!ch?.passiveId) return null;
    return SKILLS_MAP[ch.passiveId] || null;
  }

  /** 返回角色当前生效被动（圣盾骑士为当前流派被动 + 流派核心） */
  getEquippedPassiveSkills(hero) {
    const core = this.getCorePassiveSkill(hero);
    return [core, SKILLS_MAP[routeCore(hero)]].filter(Boolean);
  }

  /** 兼容旧调用名 */
  getUnlockedActiveSkills(hero) {
    return this.getEquippedActiveSkills(hero);
  }

  getUnlockedPassiveSkills(hero) {
    return this.getEquippedPassiveSkills(hero);
  }

  _computeHero(state, hero, formation, stage, partyAuraMods, synergyMods, lifeAuraMods = [], towerMods = []) {
    const charId = hero.characterId || hero.classId;
    const classCfg = CLASSES[charId] || CLASSES.shield_knight;
    const base = heroBaseStats(hero.level, classCfg);

    const breakdown = {};
    for (const [stat, value] of Object.entries(base)) {
      breakdown[stat] = { base: value, flat: 0, pct: 0, mult: 1, final: value };
    }
    // V8.0 统一战斗属性注册表：初始化 14 项扩展战斗属性（默认值 0），供角色模板/核心被动/技能树/未来装备统一汇总
    for (const statId of EXTENDED_COMBAT_STAT_IDS) {
      if (!breakdown[statId]) {
        const defVal = COMBAT_STATS_REGISTRY[statId].defaultValue;
        breakdown[statId] = { base: defVal, flat: 0, pct: 0, mult: 1, final: defVal };
      }
    }
    // 角色静态模板可选预设扩展战斗属性（如有）
    if (classCfg.extendedStats) {
      for (const [statId, val] of Object.entries(classCfg.extendedStats)) {
        if (breakdown[statId] && Number.isFinite(val)) {
          breakdown[statId].base += val;
        }
      }
    }

    const applyMod = (mod) => {
      if (!mod) return;
      // v7.28+ 已移除攻速属性：旧存档装备若残留 atkSpeed 词条，自动转为等价暴击伤害，避免 base=0 被钳制到 0.2
      const stat = mod.stat === 'atkSpeed' ? 'critDmg' : mod.stat;
      const mode = mod.stat === 'atkSpeed' ? 'flat' : mod.mode;
      if (!breakdown[stat]) {
        breakdown[stat] = { base: 0, flat: 0, pct: 0, mult: 1, final: 0 };
      }
      const bucket = breakdown[stat];
      if (mode === 'flat') bucket.flat += mod.value;
      else if (mode === 'pct') bucket.pct += mod.value;
      else if (mode === 'mult') bucket.mult *= mod.value;
    };

    // 1. 职业专精强化侧重
    for (const mod of classCfg.specBonuses || []) applyMod(mod);

    // 2. 自由属性点分配（str / vit / end / agi / spi）
    const alloc = hero.statAlloc || {};
    for (const attr of ATTRIBUTE_ALLOCATIONS) {
      const pts = alloc[attr.id] || 0;
      if (pts <= 0) continue;
      for (const eff of attr.effects) {
        applyMod({ stat: eff.stat, mode: eff.mode, value: eff.value * pts });
      }
    }

    // 3. V8.0 独立技能树节点属性加成（talentRanks，数据驱动 stat_modifier 与扩展状态/控制属性类型）
    const TREE_STAT_TYPE_MAP = {
      control_power: 'controlPower',
      control_resist: 'controlResist',
      dot_multiplier: 'dotDamageBonus',
      hot_multiplier: 'hotPower',
      debuff_strength: 'debuffPower',
      buff_strength: 'buffPower',
    };
    for (const eff of getHeroTalentEffects(hero)) {
      if (eff.type === 'stat_modifier') {
        applyMod({ stat: eff.stat, mode: eff.mode, value: eff.totalValue });
      } else if (!eff.skillIds && TREE_STAT_TYPE_MAP[eff.type]) {
        applyMod({ stat: TREE_STAT_TYPE_MAP[eff.type], mode: 'flat', value: eff.totalValue });
      }
    }

    // 4. 英雄个人装备（含 +N 强化倍率）
    for (const item of Object.values(hero.equipment || {})) {
      if (!item || !item.modifiers) continue;
      const enhanceMul = 1 + (item.enhanceLevel || 0) * ENHANCE_CONFIG.PRIMARY_BONUS_PER_LEVEL;
      for (const mod of item.modifiers) {
        if (mod.isPrimary && enhanceMul > 1) {
          const isRate = mod.mode === 'pct' || ['cdr', 'critRate', 'critDmg', 'armorPen', 'lifesteal', 'shieldPower', 'healPower', 'hotPower', 'effectHit', 'controlPower'].includes(mod.stat);
          const scaledVal = isRate
            ? Math.round(mod.value * enhanceMul * 1000) / 1000
            : Math.round(mod.value * enhanceMul);
          applyMod({ ...mod, value: scaledVal });
        } else {
          applyMod(mod);
        }
      }
      // 镶嵌宝石
      for (const gemId of item.gems || []) {
        const gem = GEMS[gemId];
        if (gem) applyMod({ stat: gem.stat, mode: gem.mode, value: gem.perLevel });
      }
    }

    // 6. 已装备的个人被动技能 (scope === 'self')
    for (const sk of this.getEquippedPassiveSkills(hero)) {
      if (sk.scope === 'self') {
        for (const mod of sk.modifiers || []) applyMod(mod);
      }
    }

    // 7. 九宫格站位加成与削弱（中心位 modifiers 为空数组，严格 0 加成 0 削弱）
    if (formation && formation.modifiers) {
      for (const mod of formation.modifiers) applyMod(mod);
    }

    // 8. 全队光环 + 小队羁绊 + 生活设施光环 + 迷宫圣遗物/神器
    for (const mod of partyAuraMods) applyMod(mod);
    for (const mod of synergyMods) applyMod(mod);
    for (const mod of lifeAuraMods) applyMod(mod);
    for (const mod of towerMods) applyMod(mod);

    const finalStats = {};
    for (const [stat, b] of Object.entries(breakdown)) {
      let val = (b.base + b.flat) * (1 + b.pct) * b.mult;
      if (COMBAT_STATS_REGISTRY[stat]) {
        val = clampCombatStat(stat, val);
      } else if (stat === 'atkSpeed') {
        val = clamp(val, 0.2, BALANCE_CONSTANTS.MAX_ATTACK_SPEED);
      }
      b.final = val;
      finalStats[stat] = val;
    }

    const hpBonus = {wc_b_core:0.15, gd_c_core:0.10}[hero.routeCore];
    if (hpBonus && this.getEquippedPassiveSkills(hero).length) {
      finalStats.maxHp = Math.round(finalStats.maxHp*(1+hpBonus));
      breakdown.maxHp.final = finalStats.maxHp;
    }
    // 圣盾骑士 · 守护流被动【圣抗化魔】：50% 的双抗总和转换成法术攻击
    if (charId === 'shield_knight' && knightCore(hero) === 'sk_guard_core') {
      const converted = Math.round(((finalStats.def || 0) + (finalStats.magicDef || 0)) * 0.5);
      if (converted > 0) {
        finalStats.magicAtk = (finalStats.magicAtk || 0) + converted;
        if (breakdown.magicAtk) {
          breakdown.magicAtk.flat += converted;
          breakdown.magicAtk.final = finalStats.magicAtk;
        }
      }
    }

    finalStats.damageType = charId === 'shield_knight' && knightCore(hero) === 'sk_guard_core'
      ? 'magic'
      : classCfg.damageType || 'physical';

    const activeSkills = this.getEquippedActiveSkills(hero);
    const dmgDealtMul = formation ? formation.dmgDealtMul : 1.0;
    const threatMul = formation ? formation.threatMul : 1.0;
    const armorPen = finalStats.armorPen || 0;
    finalStats.armorPen = armorPen;
    const stageMit = calcStageTypicalMitigation(stage, hero.level, armorPen);

    finalStats.expectedDps = calcExpectedDps(finalStats, activeSkills, dmgDealtMul, 0, 2.2);
    finalStats.effectiveDps = calcExpectedDps(finalStats, activeSkills, dmgDealtMul, stageMit, 2.2);
    finalStats.threat = Math.round((classCfg.threatWeight || 1.0) * threatMul * 100) / 100;
    finalStats.powerScore = Math.round(
      finalStats.effectiveDps * 6 + finalStats.maxHp * 0.5 + (finalStats.def + finalStats.magicDef) * 1.4
    );

    return { finalStats, breakdown };
  }
}

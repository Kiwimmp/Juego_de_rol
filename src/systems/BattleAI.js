/**
 * ============================================================================
 * 放置 RPG V8.0 —— 12 固定角色专属自动战斗 AI 评分引擎
 * ----------------------------------------------------------------------------
 * - 与手动战斗共享同一套合法性校验 canHeroCastSkill；
 * - 为全部 12 名固定角色提供独立战术评分（绝非按技能表顺序机械释放）；
 * - 综合评估 4 个普通主动技能、1 个终极技能 (EP >= 100) 与真空期战术行动 (防御/蓄力/普攻)。
 * ============================================================================
 */

import { CHARACTERS } from '../data/characters.js';
import { EP_CONSTANTS } from '../data/formulas.js';
import {
  canConsumeEp,
  canConsumeResource,
  getEp,
  getResource,
  getResourceMax,
} from './BattleEffects.js';

/**
 * 手动战斗与自动 AI 共用的统一技能合法性校验（步骤 1~5）
 */
export function canHeroCastSkill(combat, state, member, effSkill) {
  if (!member?.hero || !member.hero.alive) return { ok: false, reason: '角色已阵亡' };
  if (!effSkill) return { ok: false, reason: '无效技能' };
  const rt = combat._ensureRuntime(member.hero.id);
  const charId = member.hero.characterId || member.hero.classId;
  if (effSkill.characterId && effSkill.characterId !== charId) {
    return { ok: false, reason: '技能不属于当前角色' };
  }

  const isUlt = effSkill.type === 'ultimate';
  if (isUlt) {
    if (member.hero.equippedUltimateId !== effSkill.id) {
      return { ok: false, reason: '该终极技能未装配' };
    }
    const epCost = effSkill.epCost ?? EP_CONSTANTS.ULTIMATE_COST;
    if (!canConsumeEp(rt, epCost)) {
      return { ok: false, reason: `终极能量不足（${getEp(rt)}/${epCost}）` };
    }
  } else {
    if (!(member.hero.equippedActiveIds || []).includes(effSkill.id)) {
      return { ok: false, reason: '该技能未装配' };
    }
    const cd = rt.skillCooldowns?.[effSkill.id] || 0;
    if (cd > 0) {
      return { ok: false, reason: `技能冷却中（剩余 ${cd} 回合）` };
    }
  }

  if (effSkill.resourceCost && !canConsumeResource(rt, effSkill.resourceCost)) {
    const resName = CHARACTERS[charId]?.resourceConfig?.name || '职业资源';
    const need = effSkill.resourceCost.consumeAll ? effSkill.resourceCost.minAmount || 1 : effSkill.resourceCost.amount || 1;
    return { ok: false, reason: `${resName}不足（${getResource(rt)}/${need}）` };
  }

  const aliveEnemies = combat.enemies.filter((e) => e.alive);
  const activeMembers = combat.party.getActiveMembers(state);
  if (effSkill.targetType === 'dead_ally') {
    const revivable = activeMembers.some((m) => !m.hero.alive && !combat.revivedOnce?.[m.hero.id]);
    if (!revivable) return { ok: false, reason: '当前没有可复活的阵亡队友' };
  } else if (effSkill.targetType === 'other_allies') {
    if (!activeMembers.some((m) => m.hero.alive && m.hero.id !== member.hero.id)) {
      return { ok: false, reason: '没有其他存活队友' };
    }
  } else if (['single_enemy', 'front_row', 'back_row_single', 'same_column', 'all_enemies', 'chain_enemies'].includes(effSkill.targetType)) {
    if (aliveEnemies.length === 0) return { ok: false, reason: '当前没有存活敌人' };
  }

  return { ok: true };
}

function buildContext(combat, state, member, heroStats, activeMembers) {
  const rt = combat._ensureRuntime(member.hero.id);
  const charId = member.hero.characterId || member.hero.classId;
  const aliveAllies = activeMembers.filter((m) => m.hero.alive);
  const deadRevivable = activeMembers.filter((m) => !m.hero.alive && !combat.revivedOnce?.[m.hero.id]);
  const aliveEnemies = combat.enemies.filter((e) => e.alive);

  const allyInfo = aliveAllies.map((m) => {
    const st = combat.statSystem.getHeroStats(m.hero.id);
    const ratio = st?.maxHp ? m.hero.hp / st.maxHp : 1;
    const art = combat._ensureRuntime(m.hero.id);
    return {
      member: m,
      stats: st,
      ratio,
      missingHp: Math.max(0, (st?.maxHp || 100) - m.hero.hp),
      shield: art.shield || 0,
      ep: getEp(art),
      hots: art.hots || [],
      buffs: art.buffs || [],
      hasCdOnActive: Object.values(art.skillCooldowns || {}).some((v) => v > 0),
    };
  });
  allyInfo.sort((a, b) => a.ratio - b.ratio);

  const lowestEnemy = [...aliveEnemies].sort((a, b) => a.hp / Math.max(1, a.maxHp) - b.hp / Math.max(1, b.maxHp))[0] || null;
  const highestThreatEnemy = [...aliveEnemies].sort((a, b) => (b.atk || 0) - (a.atk || 0))[0] || null;
  const selfHpRatio = heroStats.maxHp > 0 ? member.hero.hp / heroStats.maxHp : 1;

  return {
    rt,
    charId,
    resource: getResource(rt),
    resourceMax: getResourceMax(charId),
    ep: getEp(rt),
    selfHpRatio,
    allyInfo,
    lowestAlly: allyInfo[0] || null,
    lowestAllyRatio: allyInfo[0]?.ratio ?? 1,
    injuredCount: allyInfo.filter((a) => a.ratio < 0.85).length,
    criticalCount: allyInfo.filter((a) => a.ratio < 0.42).length,
    unshieldedCount: allyInfo.filter((a) => a.shield <= 0).length,
    deadRevivable,
    aliveEnemies,
    enemyCount: aliveEnemies.length,
    lowestEnemy,
    lowestEnemyRatio: lowestEnemy ? lowestEnemy.hp / Math.max(1, lowestEnemy.maxHp) : 1,
    highestThreatEnemy,
    hasBackRowEnemy: aliveEnemies.some((e) => e.formation?.row === 'back'),
    hasShieldedEnemy: aliveEnemies.some((e) => (e.shield || 0) > 0),
  };
}

function hasBuff(rt, buffId) {
  return (rt?.buffs || []).some((b) => b.id === buffId && (b.duration || 0) > 1);
}

function enemyHasDebuff(enemy, debuffId) {
  return (enemy?.debuffs || []).some((d) => d.id === debuffId && (d.duration || 0) > 1);
}

function scoreSkillForProfile(combat, ctx, sk) {
  const { rt, charId, resource, resourceMax, selfHpRatio, lowestAllyRatio, injuredCount, criticalCount, enemyCount, lowestEnemy, lowestEnemyRatio, highestThreatEnemy } = ctx;
  const id = sk.id;

  // ==================== 1. 圣盾骑士 ====================
  if (charId === 'shield_knight') {
    if (id === 'sk_a6') return selfHpRatio < 0.58 ? { score: 150, reason: '低血消耗守护值自疗' } : { score: -1 };
    if (id === 'sk_u1') return (ctx.unshieldedCount >= 2 || injuredCount >= 2) ? { score: 145, reason: '全队不落之城护盾' } : { score: 65, reason: '全队厚盾巩固' };
    if (id === 'sk_u2') return (criticalCount >= 1 || enemyCount >= 3) ? { score: 148, reason: '绝对守护全队分担' } : { score: 60, reason: '群体护盾分担' };
    if (id === 'sk_a4') {
      const brittle = ctx.allyInfo.find((a) => a.member.hero.id !== rt.heroId && a.ratio < 0.72);
      return brittle ? { score: 132, reason: '庇护低血队友' } : { score: -1 };
    }
    if (id === 'sk_a5') {
      const needShield = ctx.allyInfo.find((a) => a.shield <= 0 && a.ratio < 0.9);
      return needShield ? { score: 118, reason: '圣盾保护队友' } : { score: -1 };
    }
    if (id === 'sk_a2') return ((rt.tauntTimer || 0) <= 0 && enemyCount >= 2) ? { score: 125, reason: '嘲讽拉稳火力' } : { score: -1 };
    if (id === 'sk_a3') return (!hasBuff(rt, 'sk_iron_wall') && (selfHpRatio < 0.85 || enemyCount >= 2)) ? { score: 108, reason: '开启钢铁壁垒' } : { score: -1 };
    return { score: 85, reason: '盾牌打击攒守护值' };
  }

  // ==================== 2. 狂战守卫 ====================
  if (charId === 'berserker_guard') {
    if (id === 'bg_u2') return selfHpRatio < 0.45 ? { score: 170, reason: '残血浴血重生' } : { score: -1 };
    if (id === 'bg_a4') return selfHpRatio < 0.62 ? { score: 152, reason: '低血鲜血汲取' } : { score: -1 };
    if (id === 'bg_a6') return (selfHpRatio < 0.72 && (rt.shield || 0) <= 0) ? { score: 128, reason: '不屈护盾保命' } : { score: -1 };
    if (id === 'bg_u1') return { score: 135 + enemyCount * 12 + resource * 0.4, reason: '战神降临怒气爆发' };
    if (id === 'bg_a3') return (!rt.counterState || rt.counterState.charges <= 0) ? { score: 122, reason: '开启血怒反击' } : { score: -1 };
    if (id === 'bg_a5') return !hasBuff(rt, 'bg_berserk_atk') ? { score: 115, reason: '开启狂暴姿态' } : { score: -1 };
    if (id === 'bg_a2') return ((rt.tauntTimer || 0) <= 0 && enemyCount >= 2) ? { score: 112, reason: '战吼嘲讽聚怒' } : { score: -1 };
    return { score: 92, reason: '重斩攒怒' };
  }

  // ==================== 3. 影刃刺客 ====================
  if (charId === 'shadow_assassin') {
    if (id === 'sa_u1') {
      const execTarget = lowestEnemy && lowestEnemyRatio < 0.32 ? lowestEnemy : lowestEnemy;
      return { score: lowestEnemyRatio < 0.35 ? 185 : 148, targetEnemy: execTarget, reason: lowestEnemyRatio < 0.35 ? '残血死亡宣判' : '高额单体终结' };
    }
    if (id === 'sa_u2') return { score: ctx.hasBackRowEnemy ? 162 : 142, reason: '无影绝杀切后穿甲' };
    if (id === 'sa_a6') return { score: 160, targetEnemy: lowestEnemy, reason: '满杀意瞬狱杀' };
    if (id === 'sa_a3') return { score: ctx.hasBackRowEnemy ? 132 : 118, reason: '背刺切后爆发' };
    if (id === 'sa_a4') return (!hasBuff(rt, 'sa_stealth_crit') && resource < resourceMax) ? { score: 116, reason: '暗影隐匿蓄暴击' } : { score: -1 };
    if (id === 'sa_a2') return (!hasBuff(rt, 'sa_prep_amp') && resource < resourceMax) ? { score: 110, reason: '致命准备蓄爆发' } : { score: -1 };
    if (id === 'sa_a5') return { score: 108, reason: '破绽穿甲打击' };
    return { score: 95, reason: '暗影突袭攒杀意' };
  }

  // ==================== 4. 连击武者 ====================
  if (charId === 'combo_fighter') {
    if (id === 'cf_u1') return resource >= 2 ? { score: 168 + resource * 6, reason: '高蓄势百裂奥义' } : { score: 115, reason: '百裂奥义' };
    if (id === 'cf_u2') return { score: 160, reason: '武神八段乱舞' };
    if (id === 'cf_a6') return resource <= 1 ? { score: 136, reason: '极限蓄力攒满斗气' } : { score: -1 };
    if (id === 'cf_a1') return resource <= 1 ? { score: 126, reason: '蓄势积累连击点' } : { score: -1 };
    if (id === 'cf_a4') return resource >= 3 ? { score: 146, reason: '疾风六段连打' } : { score: -1 };
    if (id === 'cf_a5') return (resource >= 3 && enemyCount >= 2) ? { score: 138, reason: '同列贯穿连击' } : { score: 110, reason: '贯穿连击' };
    if (id === 'cf_a3') return (resource >= 2 && highestThreatEnemy && !enemyHasDebuff(highestThreatEnemy, 'cf_armor_break')) ? { score: 134, targetEnemy: highestThreatEnemy, reason: '四段破甲拳' } : (resource >= 2 ? { score: 118, reason: '破甲连击' } : { score: -1 });
    return resource >= 1 ? { score: 108, reason: '三连击消耗蓄势' } : { score: -1 };
  }

  // ==================== 5. 冰霜法师 ====================
  if (charId === 'frost_mage') {
    if (id === 'fm_u1') return { score: 148 + enemyCount * 10, reason: '绝对零度全体削弱' };
    if (id === 'fm_u2') return { score: 155, targetEnemy: highestThreatEnemy, reason: '永恒冰棺穿魔爆发' };
    if (id === 'fm_a5') {
      const brittle = ctx.allyInfo.find((a) => a.ratio < 0.65 && a.shield <= 0);
      return brittle ? { score: 130, reason: '冰墙保护残血队友' } : { score: -1 };
    }
    if (id === 'fm_a4') return resource >= 2 ? { score: 136 + resource * 8, reason: '高寒能冰晶爆裂' } : { score: 78, reason: '冰晶爆裂' };
    if (id === 'fm_a2') return enemyCount >= 2 ? { score: 118 + enemyCount * 6, reason: '寒霜领域群体降攻' } : { score: 65, reason: '寒霜降攻' };
    if (id === 'fm_a6') return (highestThreatEnemy && !enemyHasDebuff(highestThreatEnemy, 'fm_chain_dmg')) ? { score: 112, targetEnemy: highestThreatEnemy, reason: '极寒锁链压制敌伤' } : { score: 72, reason: '极寒锁链' };
    if (id === 'fm_a3') return { score: 106, reason: '冰晶穿魔输出' };
    return { score: 92, reason: '冰刺攒寒能' };
  }

  // ==================== 6. 烈焰法师 ====================
  if (charId === 'flame_mage') {
    if (id === 'flm_u1') return { score: 148 + enemyCount * 14, reason: '流星火雨群体清场' };
    if (id === 'flm_u2') return { score: 145 + resource * 10, targetEnemy: highestThreatEnemy, reason: '蓄热焚天爆裂' };
    if (id === 'flm_a5') return resource >= 3 ? { score: 140 + resource * 9, reason: '高热能爆炎爆发' } : { score: 60, reason: '爆炎消耗' };
    if (id === 'flm_a4') return (resource <= 3 && !hasBuff(rt, 'flm_charge_amp')) ? { score: 124, reason: '烈焰蓄积攒热增伤' } : { score: -1 };
    if (id === 'flm_a3') return enemyCount >= 2 ? { score: 116 + enemyCount * 8, reason: '火焰风暴群攻' } : { score: 58, reason: '火焰风暴' };
    if (id === 'flm_a6') return enemyCount >= 2 ? { score: 120, reason: '地狱之火横排灼烧' } : { score: 96, reason: '地狱之火' };
    if (id === 'flm_a2') return { score: 114, reason: '烈焰冲击高效攒热' };
    return { score: 94, reason: '火球术攒热' };
  }

  // ==================== 7. 雷霆法师 ====================
  if (charId === 'thunder_mage') {
    if (id === 'tm_u1') return { score: 152 + enemyCount * 10, reason: '天雷降世全体追加' };
    if (id === 'tm_u2') return { score: 155 + resource * 10, targetEnemy: lowestEnemy, reason: '审判之雷终极单体' };
    if (id === 'tm_a5') return { score: 146, reason: '满电荷超载追加' };
    if (id === 'tm_a4') return resource <= 1 ? { score: 126, reason: '电流充能快速满荷' } : { score: -1 };
    if (id === 'tm_a6') return enemyCount >= 2 ? { score: 122 + enemyCount * 6, reason: '雷暴领域全体破魔' } : { score: 78, reason: '雷暴破魔' };
    if (id === 'tm_a2') return enemyCount >= 2 ? { score: 128 + enemyCount * 5, reason: '连锁闪电弹射' } : { score: 98, reason: '连锁闪电' };
    if (id === 'tm_a3') return { score: 112, reason: '电磁冲击攒电荷' };
    return { score: 94, reason: '雷击攒电荷' };
  }

  // ==================== 8. 潮汐法师 ====================
  if (charId === 'tide_mage') {
    if (id === 'tdm_u1') return { score: 150 + enemyCount * 10, reason: '海神之怒群体易伤' };
    if (id === 'tdm_u2') return { score: 146 + (injuredCount >= 1 ? 15 : 0), reason: '无尽潮汐攻盾一体' };
    if (id === 'tdm_a4') return (injuredCount >= 2 || lowestAllyRatio < 0.65) ? { score: 126, reason: '净化之泉群疗续航' } : { score: -1 };
    if (id === 'tdm_a5') {
      const need = ctx.allyInfo.find((a) => a.ratio < 0.72 && a.shield <= 0);
      return need ? { score: 122, reason: '潮汐护盾保护队友' } : { score: -1 };
    }
    if (id === 'tdm_a6') return enemyCount >= 2 ? { score: 120, reason: '深海漩涡施加易伤' } : { score: 96, reason: '深海易伤' };
    if (id === 'tdm_a3') return enemyCount >= 2 ? { score: 116, reason: '水流贯穿同列' } : { score: 100, reason: '水流贯穿' };
    if (id === 'tdm_a2') return enemyCount >= 2 ? { score: 112 + enemyCount * 5, reason: '巨浪群攻' } : { score: 62, reason: '巨浪' };
    return { score: 92, reason: '水弹推进潮汐循环' };
  }

  // ==================== 9. 生命祭司 ====================
  if (charId === 'life_priest') {
    const anyMissingHot = ctx.allyInfo.some((a) => a.ratio < 0.92 && !a.hots.some((h) => h.id === 'lp_nature_blessing' && h.duration > 1));
    const anyHasHot = ctx.allyInfo.some((a) => a.hots.length > 0);
    if (id === 'lp_u1') return (injuredCount >= 2 || lowestAllyRatio < 0.68) ? { score: 162, reason: '生命之树全队续疗' } : { score: -1 };
    if (id === 'lp_u2') return (criticalCount >= 1 || injuredCount >= 2) ? { score: 168 + resource * 4, reason: '万物复苏群疗延展' } : { score: -1 };
    if (id === 'lp_a4') return (lowestAllyRatio < 0.45 && (ctx.lowestAlly?.hots.length || 0) > 0) ? { score: 158, reason: '生命绽放紧急结算' } : { score: -1 };
    if (id === 'lp_a6') return (anyHasHot && injuredCount >= 1) ? { score: 132, reason: '生生不息延长续疗' } : { score: -1 };
    if (id === 'lp_a3') return (anyHasHot && injuredCount >= 2) ? { score: 126, reason: '生机扩散铺满持续治疗' } : { score: -1 };
    if (id === 'lp_a2') return anyMissingHot ? { score: 138, reason: '铺设自然祝福续疗' } : { score: -1 };
    if (id === 'lp_a5') return (lowestAllyRatio < 0.72 && !hasBuff(combat._ensureRuntime(ctx.lowestAlly?.member.hero.id), 'lp_ward_dr')) ? { score: 120, reason: '自然庇护减伤增疗' } : { score: -1 };
    if (id === 'lp_a1') return lowestAllyRatio < 0.85 ? { score: 112, reason: '生命之触单体治疗' } : { score: -1 };
    return { score: -1 };
  }

  // ==================== 10. 圣光主教 ====================
  if (charId === 'holy_bishop') {
    if (id === 'hb_a6') return ctx.deadRevivable.length > 0 ? { score: 210, reason: '复活阵亡队友' } : { score: -1 };
    if (id === 'hb_u2') return lowestAllyRatio < 0.42 ? { score: 195, reason: '危急圣光奇迹免死' } : { score: -1 };
    if (id === 'hb_u1') return (criticalCount >= 1 || injuredCount >= 2) ? { score: 175, reason: '神迹降临全队大疗' } : { score: -1 };
    if (id === 'hb_a5') return lowestAllyRatio < 0.5 ? { score: 168, reason: '消耗圣辉紧急救援' } : { score: -1 };
    if (id === 'hb_a2') return lowestAllyRatio < 0.58 ? { score: 155, reason: '神圣治愈大额抬血' } : { score: -1 };
    if (id === 'hb_a3') return injuredCount >= 2 ? { score: 142, reason: '群体祷言抬全队血线' } : { score: -1 };
    if (id === 'hb_a4') return lowestAllyRatio < 0.75 ? { score: 126, reason: '圣光守护治疗减伤' } : { score: -1 };
    if (id === 'hb_a1') return lowestAllyRatio < 0.85 ? { score: 115, reason: '圣光术稳定治疗' } : { score: -1 };
    return { score: -1 };
  }

  // ==================== 11. 诅咒术士 ====================
  if (charId === 'curse_warlock') {
    const tgt = highestThreatEnemy || lowestEnemy;
    if (id === 'cw_u1') return { score: 150 + enemyCount * 10, reason: '深渊降临全体削弱' };
    if (id === 'cw_u2') return { score: 156, targetEnemy: tgt, reason: '灵魂崩解高额易伤' };
    if (id === 'cw_a6') return (enemyCount >= 2 && (tgt?.debuffs?.length || 0) >= 1) ? { score: 142, reason: '诅咒扩散铺满敌阵' } : { score: -1 };
    if (id === 'cw_a2') return (tgt && !enemyHasDebuff(tgt, 'cw_erode_def')) ? { score: 134, targetEnemy: tgt, reason: '优先双抗侵蚀' } : { score: 65, reason: '补防御侵蚀' };
    if (id === 'cw_a4') return (tgt && !enemyHasDebuff(tgt, 'cw_mark_vuln')) ? { score: 128, targetEnemy: tgt, reason: '挂破灭易伤印记' } : { score: 65, reason: '补破灭印记' };
    if (id === 'cw_a1') return (tgt && !enemyHasDebuff(tgt, 'cw_weak_atk')) ? { score: 122, targetEnemy: tgt, reason: '虚弱高危敌攻' } : { score: 60, reason: '补虚弱诅咒' };
    if (id === 'cw_a3') return (tgt && !enemyHasDebuff(tgt, 'cw_shackle_dmg')) ? { score: 118, targetEnemy: tgt, reason: '灵魂枷锁降伤' } : { score: 58, reason: '补灵魂枷锁' };
    if (id === 'cw_a5') return ctx.hasShieldedEnemy ? { score: 136, reason: '黑暗侵袭削盾' } : { score: 92, reason: '黑暗侵袭输出' };
    return { score: 85, reason: '诅咒压制' };
  }

  // ==================== 12. 战歌吟游者 ====================
  if (charId === 'war_bard') {
    const alliesWithAtkBuff = ctx.allyInfo.filter((a) => a.buffs.some((b) => b.id === 'wb_song_atk' && b.duration >= 1)).length;
    const alliesWithDefBuff = ctx.allyInfo.filter((a) => a.buffs.some((b) => b.id === 'wb_melody_def' && b.duration >= 1)).length;
    const otherAllies = ctx.allyInfo.filter((a) => a.member.hero.id !== rt.heroId);
    const bestDps = otherAllies.find((a) => CHARACTERS[a.member.hero.characterId]?.roleGroup === 'dps') || otherAllies[0] || null;

    if (id === 'wb_u1') return (otherAllies.length > 0 || !hasBuff(rt, 'wb_symphony_atk')) ? { score: 162, reason: '英雄交响曲全队爆发' } : { score: -1 };
    if (id === 'wb_u2') {
      const needEp = otherAllies.filter((a) => a.ep < 85).length;
      return needEp >= 1 ? { score: 154, reason: '永恒乐章全队充能延展' } : { score: -1 };
    }
    if (id === 'wb_a1') return alliesWithAtkBuff < Math.ceil(ctx.allyInfo.length * 0.6) ? { score: 140, reason: '激昂战歌全队增攻' } : { score: -1 };
    if (id === 'wb_a2') return (alliesWithDefBuff < Math.ceil(ctx.allyInfo.length * 0.6) && (injuredCount >= 1 || enemyCount >= 2)) ? { score: 126, reason: '守护旋律全队加防' } : { score: -1 };
    if (id === 'wb_a4') return (bestDps && bestDps.ep < 80) ? { score: 130, reason: '回响之曲为核输出充能' } : { score: -1 };
    if (id === 'wb_a5') return (bestDps && bestDps.hasCdOnActive) ? { score: 124, reason: '战斗节拍减主C冷却' } : { score: -1 };
    if (id === 'wb_a3') return (bestDps && !bestDps.buffs.some((b) => b.id === 'wb_valor_crit' && b.duration >= 1)) ? { score: 122, reason: '英勇乐章提升主C暴击' } : { score: -1 };
    if (id === 'wb_a6') return (bestDps && !bestDps.buffs.some((b) => b.id === 'wb_overture_amp')) ? { score: 118, reason: '胜利序曲增幅下击' } : { score: -1 };
    return { score: -1 };
  }

  return { score: 80, reason: '主力技能' };
}

/**
 * 为当前英雄选择本回合最优自动行动（共享 canHeroCastSkill 合法性校验）
 */
export function selectHeroAutoAction(combat, state, member, heroStats, activeMembers) {
  const ctx = buildContext(combat, state, member, heroStats, activeMembers);
  const candidates = [];

  const equippedActives = combat.statSystem.getEquippedActiveSkills(member.hero);
  for (const sk of equippedActives) {
    if (canHeroCastSkill(combat, state, member, sk).ok) candidates.push(sk);
  }
  const equippedUlt = combat.statSystem.getEquippedUltimateSkill(member.hero);
  if (equippedUlt && canHeroCastSkill(combat, state, member, equippedUlt).ok) {
    candidates.push(equippedUlt);
  }

  let best = null;
  for (const sk of candidates) {
    const evalRes = scoreSkillForProfile(combat, ctx, sk);
    if (evalRes && evalRes.score > 0 && (!best || evalRes.score > best.score)) {
      best = {
        type: 'skill',
        skill: sk,
        targetEnemy: evalRes.targetEnemy || null,
        score: evalRes.score,
        reason: evalRes.reason || sk.name,
      };
    }
  }

  if (best) return best;
  return combat._selectVacuumAction(member, heroStats, ctx.rt, equippedActives);
}

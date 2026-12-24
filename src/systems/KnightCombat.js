import { allySkills, knightCore, otherOnly } from '../data/knight.js';
import { BALANCE_CONSTANTS, calcMitigation } from '../data/formulas.js';
import { clamp } from '../core/NumberUtils.js';
import { getMovableCells, collectUnits, manhattan, isEnemyStealthed, ALLY_FACING, getHeroPosition, shapeCells } from './BattleGrid.js';
import { computeEnemyDebuffModifiers } from './BattleEffects.js';

const isKnight = (m) => m?.hero?.characterId === 'shield_knight';
const stats = (c, m) => c.statSystem.getHeroStats(m.hero.id);
const runtime = (c, m) => c._ensureRuntime(m.hero.id);
const fraction = (c, m) => m.hero.hp / Math.max(1, stats(c, m)?.maxHp || 1);
const alive = (members) => members.filter((m) => m.hero.alive);

function note(c, m, text, amount = 0, kind = 'buff') {
  c._turnActions?.push({ kind, targetSide: 'hero', targetId: m.hero.id, targetName: m.hero.name, note: text, amount });
}

function skillLvScale(hero, skillId) {
  const lv = Math.max(1, hero?.skillLevels?.[skillId] || 1);
  return 1 + 0.06 * (lv - 1);
}

/** 守护流实时法术攻击（基础 + 被动 50% 双抗转化已汇总在 st.magicAtk 中，再叠加战意每层 +10%） */
export function getKnightEffectiveMagicAtk(st, rt) {
  const stacks = Math.max(0, Math.min(7, rt?.warIntent || 0));
  return (st?.magicAtk || 0) * (1 + 0.10 * stacks);
}

function dealKnightFormulaDamage(c, state, m, st, enemy, { rawBase, damageType = 'physical', skillName = '技能', sourceType = 'action' }) {
  if (!enemy?.alive || !Number.isFinite(rawBase) || rawBase <= 0) return 0;
  const enemyDebuffs = computeEnemyDebuffModifiers(enemy, c.statusSystem);
  const armorPen = clamp(st?.armorPen || 0, 0, 0.85);
  const rawDef = damageType === 'magic'
    ? (enemy.magicDef ?? enemy.def ?? 0) * (1 - (enemyDebuffs.magicDefDownPct || 0))
    : (enemy.def || 0) * (1 - (enemyDebuffs.defDownPct || 0));
  const effDef = Math.max(0, rawDef * (1 - armorPen));
  // 与 calcDamage 对齐：contentLevel = min(目标等级, 施法者等级)；并应用目标固定减伤
  const contentLevel = Math.min(Math.max(1, enemy.level || 1), Math.max(1, m.hero.level || 1));
  const mit = calcMitigation(effDef, contentLevel);
  const dmgReduction = clamp(enemy.dmgReduction || 0, 0, BALANCE_CONSTANTS.MAX_DMG_REDUCTION);
  const takenMul = (enemy.formation?.dmgTakenMul || 1) * (1 + (enemyDebuffs.dmgTakenUpPct || 0));
  const isCrit = sourceType !== 'aura' && c.rng.chance(clamp(st?.critRate || 0, 0, BALANCE_CONSTANTS.MAX_CRIT_RATE));
  const critMul = isCrit ? clamp(st?.critDmg || 1.5, 1.2, 5.0) : 1.0;
  let dmg = Math.max(1, Math.round(rawBase * (1 - mit) * (1 - dmgReduction) * takenMul * critMul));

  const {actual,absorbed,overkill} = c._applyEnemyDamage(state,enemy,dmg,m.hero.id);
  c._turnActions?.push({
    kind: 'damage',
    targetSide: 'enemy',
    targetId: enemy.uid,
    targetName: enemy.name,
    amount: actual,
    absorbed, overkill,
    isCrit,
    note: skillName,
  });
  if (enemy.hp <= 0 && enemy.alive) {
    c._handleEnemyKilled(state, enemy);
  }
  return actual + absorbed;
}

function healUnit(c, m, target, amount, label) {
  if (!target?.hero.alive || amount <= 0) return 0;
  const mods = c.statusSystem.getEffectiveModifiers(target.hero.id);
  const casterHealPower = stats(c, m)?.healPower || 0;
  const recMul = Math.max(0, 1 + (mods.healingReceivedPct || 0) - (mods.healingReceivedDownPct || 0));
  const raw = Math.round(amount * (1 + casterHealPower) * recMul);
  const gain = Math.max(0, Math.min((stats(c, target)?.maxHp || 1) - target.hero.hp, raw));
  target.hero.hp += gain;
  if (c.heroMeters?.[m.hero.id]) c.heroMeters[m.hero.id].healing += gain;
  if (gain > 0) note(c, target, label, gain, 'heal');
  return gain;
}

function enemiesInCells(c, cells) {
  const set = new Set(cells.map((p) => `${p.row},${p.col}`));
  return (c.enemies || []).filter((e) => e.alive && set.has(`${e.gridRow},${e.gridCol}`));
}

function applyStatus(c, m, enemy, statusId, duration, extra = {}) {
  if (!enemy?.alive) return false;
  if (statusId === 'stun' && enemy.isBoss) return false;
  return c.statusSystem.applyStatus(enemy, statusId, {
    sourceUnitId: m.hero.id,
    casterStats: stats(c, m),
    targetStats: enemy,
    duration,
    baseChance: 1.0,
    guaranteed: true,
    ...extra,
  }).ok;
}

function triggerAegisCoreCdr(c, m) {
  if (!m?.hero?.alive || knightCore(m.hero) !== 'sk_aegis_core') return false;
  const rt = runtime(c, m);
  if (rt.aegisCdrRound === c.round) return false;
  rt.aegisCdrRound = c.round;
  let reduced = 0;
  for (const sid of Object.keys(rt.skillCooldowns || {})) {
    if ((rt.skillCooldowns[sid] || 0) > 0) {
      rt.skillCooldowns[sid] = Math.max(0, rt.skillCooldowns[sid] - 1);
      reduced++;
    }
  }
  if (reduced > 0) note(c, m, '圣盾共振·全技能CD-1');
  return true;
}

function triggerIronCoreCdr(c, m, excludeSkillId = 'sk_i1') {
  if (!m?.hero?.alive || knightCore(m.hero) !== 'sk_iron_core') return false;
  const rt = runtime(c, m);
  let reduced = 0;
  for (const sid of Object.keys(rt.skillCooldowns || {})) {
    if (sid !== excludeSkillId && (rt.skillCooldowns[sid] || 0) > 0) {
      rt.skillCooldowns[sid] = Math.max(0, rt.skillCooldowns[sid] - 1);
      reduced++;
    }
  }
  if (reduced > 0) note(c, m, '反守为攻·其他技能CD-1');
  return true;
}

function gainWarIntent(c, m, amount = 1) {
  if (!m?.hero?.alive || knightCore(m.hero) !== 'sk_guard_core') return 0;
  const rt = runtime(c, m);
  const next = Math.min(7, (rt.warIntent || 0) + amount);
  const gained = next - (rt.warIntent || 0);
  rt.warIntent = next;
  rt.resource = next;
  if (gained > 0) note(c, m, `战意 ${next}/7`);
  return gained;
}

export function startKnights(c, members) {
  for (const m of members.filter(isKnight)) {
    const rt = runtime(c, m);
    if (rt.knightReady) continue;
    rt.knightReady = true;
    rt.aegisTurnCount = 0;
    rt.aegisCdrRound = -1;
    rt.chargeAuraTurns = 0;
    rt.chargeAuraRatio = 0.05;
    rt.ironSkillCount = 0;
    rt.ironEmpowered = false;
    rt.guardCounter = null;
    rt.frontBarrier = null;
    rt.warIntent = 0;
    rt.warIntentDecayCount = 0;
    rt.guardLink = null;
    rt.resource = 0;
  }
}

export function tickKnight(rt, c = null, state = null, m = null) {
  if (!rt) return;
  // 铁壁流临时守备/举盾屏障倒计时
  if (rt.guardCounter) {
    rt.guardCounter.turns -= 1;
    if (rt.guardCounter.turns <= 0 || rt.guardCounter.used) rt.guardCounter = null;
  }
  if (rt.frontBarrier) {
    rt.frontBarrier.turns -= 1;
    if (rt.frontBarrier.turns <= 0) rt.frontBarrier = null;
  }

  if (!c || !state || !m || !isKnight(m) || !m.hero.alive) return;
  const core = knightCore(m.hero);
  const st = stats(c, m);

  if (core === 'sk_aegis_core') {
    // 圣盾流被动：每 3 回合获得自身最大生命 10% 护盾，生命低于 30% 翻倍（20%）
    rt.aegisTurnCount = (rt.aegisTurnCount || 0) + 1;
    const step = rt.aegisTurnCount % 3;
    rt.resource = step === 0 ? 3 : step;
    if (step === 0 && st) {
      const lowHp = m.hero.hp / Math.max(1, st.maxHp) < 0.30;
      const ratio = lowHp ? 0.20 : 0.10;
      c._applyHeroShieldValue(m, m, st.maxHp * ratio, 3, lowHp ? '圣盾庇佑(残血翻倍)' : '圣盾庇佑');
    }
    // 圣盾流技能四：充能气场每回合对周围一圈敌人造成 5% 最大生命法术伤害，持续 3 回合
    if ((rt.chargeAuraTurns || 0) > 0 && st) {
      rt.chargeAuraTurns -= 1;
      const pos = getHeroPosition(c, m);
      const around = enemiesInCells(c, shapeCells('square', pos));
      const rawBase = st.maxHp * (rt.chargeAuraRatio || 0.05);
      for (const e of around) {
        dealKnightFormulaDamage(c, state, m, st, e, { rawBase, damageType: 'magic', skillName: '充能气场', sourceType: 'aura' });
      }
    }
  } else if (core === 'sk_iron_core') {
    rt.resource = rt.ironEmpowered ? 2 : (rt.ironSkillCount || 0);
  } else if (core === 'sk_guard_core') {
    // 守护流核心：战意每 3 回合衰减 1 层
    if ((rt.warIntent || 0) > 0) {
      rt.warIntentDecayCount = (rt.warIntentDecayCount || 0) + 1;
      if (rt.warIntentDecayCount >= 3) {
        rt.warIntentDecayCount = 0;
        rt.warIntent = Math.max(0, rt.warIntent - 1);
      }
    } else {
      rt.warIntentDecayCount = 0;
    }
    rt.resource = rt.warIntent || 0;
  }
}

export function flushKnightPostCast(c, m, rt) {
  if (!m || !rt) return;
  if (rt._pendingAegisCdr) {
    rt._pendingAegisCdr = false;
    triggerAegisCoreCdr(c, m);
  }
}

export function knightTargets(c, members, m, id) {
  if (!allySkills.includes(id)) return [];
  let targets = alive(members).filter((a) => !otherOnly.includes(id) || a.hero.id !== m.hero.id);
  if (id === 'sk_s3') {
    // 圣光爆破：必须选择身上有护盾的友方（含自己），优先选十字范围内有敌人的目标
    return targets
      .filter((a) => (runtime(c, a).shield || 0) > 0)
      .sort((a, b) => {
        const hitsA = enemiesInCells(c, shapeCells('cross', getHeroPosition(c, a))).length;
        const hitsB = enemiesInCells(c, shapeCells('cross', getHeroPosition(c, b))).length;
        return hitsB - hitsA || (runtime(c, b).shield || 0) - (runtime(c, a).shield || 0);
      });
  }
  return targets.sort((a, b) => fraction(c, a) - fraction(c, b));
}

// 按施加顺序记录圣盾骑士施加的护盾层
export function recordShield(rt, previous, owner, turns) {
  const added = rt.shield - previous;
  if (added <= 0) return;
  const layers = (rt.knightLayers ||= []);
  const missing = previous - layers.reduce((n, x) => n + x.left, 0);
  if (missing > 0) layers.push({ left: missing, turns: rt.shieldTimer || 1 });
  layers.push({ left: added, initial: added, owner, turns });
}

export function tickShields(rt) {
  const layers = rt.knightLayers;
  if (!layers?.some((l) => l.owner)) return false;
  rt.knightLayers = layers.filter((l) => --l.turns > 0);
  rt.shield = rt.knightLayers.reduce((n, l) => n + l.left, 0);
  rt.shieldTimer = Math.max(0, ...rt.knightLayers.map((l) => l.turns));
  return true;
}

/** 圣盾流核心：自身施加的护盾被击破时，全技能 CD -1（每回合最多触发 1 次） */
export function absorbLight(c, state, rt, amount) {
  while (amount > 0 && rt.knightLayers?.length) {
    const layer = rt.knightLayers[0];
    const used = Math.min(amount, layer.left);
    amount -= used;
    layer.left -= used;
    if (layer.left <= 0) {
      rt.knightLayers.shift();
      if (!layer.owner) continue;
      const members = c.party.getActiveMembers(state);
      const ownerMember = members.find((a) => a.hero.id === layer.owner && a.hero.alive);
      if (ownerMember && knightCore(ownerMember.hero) === 'sk_aegis_core') {
        triggerAegisCoreCdr(c, ownerMember);
      }
    }
  }
}

/** 铁壁流技能一【防守反击】：守备期间受到攻击免疫本次伤害并反击减伤前 220% 法伤（强化+50%并眩晕），触发铁壁核心其他技能 CD-1 */
export function blockHit(c, state, m, enemy, preMitigationDamage = 0) {
  if (!isKnight(m) || !m.hero.alive) return false;
  const rt = runtime(c, m);
  if (!rt.guardCounter || rt.guardCounter.turns <= 0 || rt.guardCounter.used) return false;

  const counter = rt.guardCounter;
  counter.used = true;
  counter.turns = 0;
  rt.guardCounter = null;

  note(c, m, counter.empowered ? '强化防守反击·免疫' : '防守反击·免疫');
  if (enemy?.alive) {
    const st = stats(c, m);
    const alreadyImbalanced = c.statusSystem.hasStatus(enemy.uid, 'imbalance');
    const upgraded = Boolean(counter.empowered);
    const dmgMul = upgraded ? 1.5 : 1.0;
    const rawBase = Math.max(1, preMitigationDamage) * 2.20 * dmgMul * (counter.lvScale || 1);
    dealKnightFormulaDamage(c, state, m, st, enemy, {
      rawBase,
      damageType: 'magic',
      skillName: upgraded ? '强化防守反击' : '防守反击',
      sourceType: 'counter',
    });
    if (enemy.alive) {
      if (upgraded || (counter.empowered && alreadyImbalanced)) {
        applyStatus(c, m, enemy, 'stun', 1);
      } else {
        applyStatus(c, m, enemy, 'imbalance', 2);
      }
    }
  }
  // 铁壁流核心：成功触发防守反击后，使其他技能冷却时间减少 1 回合
  triggerIronCoreCdr(c, m, 'sk_i1');
  return true;
}

/** 铁壁流【举盾】正面屏障 30% 减伤 + 守护流【挺身而出】无限代受伤害（上限 50% 最大生命，替伤叠战意） */
export function redirectKnight(c, state, target, enemy, damage, label) {
  if (!damage || damage <= 0) return damage;
  const activeMembers = c.party.getActiveMembers(state);
  const k = activeMembers.find((m) => isKnight(m) && m.hero.alive);
  if (!k) return damage;
  const rt = runtime(c, k);
  let remainingDmg = damage;

  // 1. 铁壁流【举盾】：正面屏障减免来自正面的伤害 30%（强化时对攻击者施加 2 回合失衡）
  if (rt.frontBarrier && rt.frontBarrier.turns > 0 && enemy) {
    const kPos = getHeroPosition(c, k);
    const fromFront = Number.isInteger(enemy.gridRow) ? enemy.gridRow < kPos.row : true;
    if (fromFront) {
      remainingDmg = Math.max(1, Math.round(remainingDmg * (1 - (rt.frontBarrier.reduction || 0.30))));
      note(c, target, '举盾屏障-30%');
      if (rt.frontBarrier.empowered && enemy.alive) {
        applyStatus(c, k, enemy, 'imbalance', 2);
      }
    }
  }

  // 2. 守护流【挺身而出】：无限时长代受指定队友伤害，最高累计圣盾骑士 50% 最大生命
  if (k.hero.id !== target.hero.id && rt.guardLink && rt.guardLink.allyId === target.hero.id) {
    const budget = Math.max(0, (rt.guardLink.cap || 0) - (rt.guardLink.absorbed || 0));
    const part = Math.min(remainingDmg, budget);
    if (part > 0) {
      rt.guardLink.absorbed = (rt.guardLink.absorbed || 0) + part;
      c._applyFinalHeroDamage(state, k, stats(c, k), part, label, true);
      gainWarIntent(c, k, 1);
      if (rt.guardLink.absorbed >= rt.guardLink.cap || !k.hero.alive) {
        rt.guardLink = null;
      }
      return remainingDmg - part;
    }
  }

  return remainingDmg;
}

// 冲锋只要求落点可用，不挤走单位，也不产生额外碰撞伤害。
export function centerCharge(c, members, m) {
  const pos = getHeroPosition(c, m);
  const from = {row:pos.row, col:pos.col};
  const occupied = collectUnits(c,members).filter(u => u.side !== 'hero' || u.id !== m.hero.id);
  occupied.push(...(c.shadowUnits || []).filter(s => s.kind === 'clone' && s.alive));
  const to = [{row:2,col:2},{row:3,col:2}]
    .filter(p=>!occupied.some(u=>u.row===p.row && u.col===p.col))
    .sort((a,b)=>manhattan(from,a)-manhattan(from,b))[0] || from;
  const steps = manhattan(from,to);
  const displaced = {side:'hero', id:m.hero.id, from, to, steps};
  return {mode:'charge', displaced, moved:steps?[displaced]:[], path:steps?[from,to]:[], collided:null};
}

export function castKnight(c, state, ctx, enemies) {
  const { member: m, rt, skill: s, heroStats: st, activeMembers } = ctx;
  const core = knightCore(m.hero);
  const lvScale = skillLvScale(m.hero, s.id);
  const targets = knightTargets(c, activeMembers, m, s.id);
  const target = targets.find((a) => a.hero.id === s.allyId) || targets[0];
  const shield = (a, value) => c._applyHeroShieldValue(a, m, value, 3, s.name);

  // 铁壁流被动：每释放 2 个技能后，下一次技能获得【强化】
  let empowered = false;
  if (core === 'sk_iron_core') {
    empowered = Boolean(rt.ironEmpowered);
    if (empowered) {
      rt.ironEmpowered = false;
      rt.ironSkillCount = 0;
      rt.resource = 0;
    } else {
      rt.ironSkillCount = (rt.ironSkillCount || 0) + 1;
      if (rt.ironSkillCount >= 2) {
        rt.ironEmpowered = true;
        rt.resource = 2;
      } else {
        rt.resource = rt.ironSkillCount;
      }
    }
  }

  let didAttack = false;
  let appliedDebuff = false;

  switch (s.id) {
    // ==================== 圣盾流 4 技能 ====================
    case 'sk_s1': {
      // 盾牌猛击：造成 5% 最大生命 + 140% 物理防御伤害，一半转化为护盾
      const e = enemies[0];
      if (e?.alive) {
        const rawBase = (st.maxHp * 0.05 + st.def * 1.40) * lvScale;
        const dealt = dealKnightFormulaDamage(c, state, m, st, e, { rawBase, damageType: 'physical', skillName: s.name });
        didAttack = true;
        if (dealt > 0) shield(m, dealt * 0.5);
      }
      break;
    }
    case 'sk_s2': {
      // 圣盾守护：给予友方（含自己）骑士最大生命 20% 护盾，并驱散所有异常状态
      const ally = target || m;
      shield(ally, st.maxHp * 0.20 * lvScale);
      c.statusSystem.dispelStatuses(ally.hero.id, { maxCount: 99, harmfulOnly: true, sourceUnitId: m.hero.id });
      note(c, ally, '驱散全部异常');
      break;
    }
    case 'sk_s3': {
      // 圣光爆破：引爆友方（含自己）护盾，对十字范围敌人造成护盾值 220% 法术伤害，触发核心减CD
      const ally = target;
      if (ally) {
        const art = runtime(c, ally);
        const detonated = art.shield || 0;
        if (detonated > 0) {
          art.shield = 0;
          art.shieldTimer = 0;
          art.knightLayers = [];
          const pos = getHeroPosition(c, ally);
          const crossEnemies = enemiesInCells(c, shapeCells('cross', pos));
          const rawBase = detonated * 2.20 * lvScale;
          for (const e of crossEnemies) {
            dealKnightFormulaDamage(c, state, m, st, e, { rawBase, damageType: 'magic', skillName: s.name });
            didAttack = true;
          }
          note(c, ally, `圣光爆破(${Math.round(detonated)}盾)`);
          rt._pendingAegisCdr = true;
        }
      }
      break;
    }
    case 'sk_s4': {
      // 充能气场：立刻获得最大生命 10% 护盾，并对周围一圈敌人每回合造成 5% 最大生命法术伤害，持续 3 回合
      shield(m, st.maxHp * 0.10 * lvScale);
      rt.chargeAuraTurns = 3;
      rt.chargeAuraRatio = 0.05 * lvScale;
      note(c, m, '充能气场 3回合');
      break;
    }

    // ==================== 铁壁流 4 技能 ====================
    case 'sk_i1': {
      // 防守反击：守备 1 回合（tickKnight 在自身下回合开始时执行，turns: 1 刚好覆盖敌方 1 整轮行动）
      rt.guardCounter = { turns: 1, used: false, empowered, lvScale };
      note(c, m, empowered ? '强化防守反击' : '防守反击');
      break;
    }
    case 'sk_i2': {
      // 举盾：身前一格正面屏障，减免正面伤害 30% 持续 2 回合；强化：攻击屏障者陷入失衡 2 回合
      const pos = getHeroPosition(c, m);
      rt.frontBarrier = {
        turns: 2,
        reduction: 0.30,
        empowered,
        row: Math.max(0, pos.row + ALLY_FACING),
        col: pos.col,
      };
      note(c, m, empowered ? '强化举盾屏障 2回合' : '举盾屏障 2回合');
      break;
    }
    case 'sk_i3': {
      // 强制嘲讽：嘲讽目标 2 回合 + 自身防御 +50% 3 回合；强化：额外失衡 2 回合（若已失衡升级为眩晕 1 回合）
      const e = enemies[0];
      if (e?.alive) {
        applyStatus(c, m, e, 'taunt', 2);
        appliedDebuff = true;
        if (empowered) {
          const alreadyImbalanced = c.statusSystem.hasStatus(e.uid, 'imbalance');
          applyStatus(c, m, e, alreadyImbalanced ? 'stun' : 'imbalance', alreadyImbalanced ? 1 : 2);
        }
      }
      c.statusSystem.applyStatus(m.hero, 'def_up', {
        sourceUnitId: m.hero.id,
        casterStats: st,
        targetStats: st,
        duration: 3,
        value: 0.50,
        guaranteed: true,
      });
      note(c, m, empowered ? '强化嘲讽·防御+50%' : '强制嘲讽·防御+50%');
      break;
    }
    case 'sk_i4': {
      const dash = centerCharge(c, activeMembers, m);
      const {to, steps} = dash.displaced;
      rt.gridRow = to.row;
      rt.gridCol = to.col;
      if (rt.frontBarrier) Object.assign(rt.frontBarrier, {row: Math.max(0,to.row + ALLY_FACING), col:to.col});
      if (steps) {
        rt.movedThisTurn = true;
        c._recordGridEvent({kind:'charge', skillId:s.id, ...dash});
      }
      // 着装冲击：全体敌方 100% 防御伤害 + 失衡 2 回合；强化：伤害+50% 且直接眩晕 1 回合
      const dmgMul = empowered ? 1.5 : 1.0;
      const rawBase = st.def * 1.00 * dmgMul * lvScale;
      const allAlive = (c.enemies || []).filter((e) => e.alive);
      for (const e of allAlive) {
        dealKnightFormulaDamage(c, state, m, st, e, {
          rawBase,
          damageType: 'physical',
          skillName: empowered ? '强化着装冲击' : s.name,
        });
        didAttack = true;
        if (e.alive) {
          applyStatus(c, m, e, empowered ? 'stun' : 'imbalance', empowered ? 1 : 2);
          appliedDebuff = true;
        }
      }
      break;
    }

    // ==================== 守护流 4 技能 ====================
    case 'sk_g1': {
      // 圣光冲击：身前 1×3 格 120% 法术攻击法伤 + 1 层战意
      const pos = getHeroPosition(c, m);
      const hitEnemies = enemiesInCells(c, shapeCells('front_1x3', pos, { facing: ALLY_FACING }));
      const effMagic = getKnightEffectiveMagicAtk(st, rt);
      const rawBase = effMagic * 1.20 * lvScale;
      for (const e of hitEnemies) {
        dealKnightFormulaDamage(c, state, m, st, e, { rawBase, damageType: 'magic', skillName: s.name });
        didAttack = true;
      }
      gainWarIntent(c, m, 1);
      break;
    }
    case 'sk_g2': {
      // 虚弱光环：自身周围八格（3×3）敌人虚弱（减少 35% + 2% × 战意 伤害），持续 2 回合
      const pos = getHeroPosition(c, m);
      const around = enemiesInCells(c, shapeCells('square', pos));
      const weakPct = Math.min(0.55, 0.35 + 0.02 * (rt.warIntent || 0));
      for (const e of around) {
        applyStatus(c, m, e, 'weakness', 2, { value: weakPct });
        appliedDebuff = true;
      }
      note(c, m, `虚弱光环 -${Math.round(weakPct * 100)}%伤`);
      break;
    }
    case 'sk_g3': {
      // 挺身而出：自身 30% 免伤 2 回合 + 指定队友无限代受伤害（上限骑士 50% 最大生命）
      c.statusSystem.applyStatus(m.hero, 'dmg_reduction_up', {
        sourceUnitId: m.hero.id,
        casterStats: st,
        targetStats: st,
        duration: 2,
        value: 0.30,
        guaranteed: true,
      });
      if (target && target.hero.id !== m.hero.id) {
        rt.guardLink = {
          allyId: target.hero.id,
          cap: Math.max(1, Math.round(st.maxHp * 0.50)),
          absorbed: 0,
        };
        note(c, target, `挺身而出(上限${rt.guardLink.cap})`);
      }
      break;
    }
    case 'sk_g4': {
      // 生命共享：与生命值最低的其他友军均分生命值百分比，并额外恢复骑士 70% 法术攻击的生命值
      const others = alive(activeMembers).filter((a) => a.hero.id !== m.hero.id);
      const lowestAlly = others.sort((a, b) => a.hero.hp - b.hero.hp)[0];
      const effMagic = getKnightEffectiveMagicAtk(st, rt);
      const extraHeal = effMagic * 0.70 * lvScale;
      if (lowestAlly) {
        const allyMax = Math.max(1, stats(c, lowestAlly)?.maxHp || 1);
        const kMax = Math.max(1, st.maxHp || 1);
        const avgPct = (m.hero.hp / kMax + lowestAlly.hero.hp / allyMax) / 2;
        m.hero.hp = Math.max(1, Math.min(kMax, Math.round(kMax * avgPct)));
        lowestAlly.hero.hp = Math.max(1, Math.min(allyMax, Math.round(allyMax * avgPct)));
        note(c, lowestAlly, `生命共享 ${Math.round(avgPct * 100)}%`);
        healUnit(c, m, m, extraHeal, '生命共享·恢复');
        healUnit(c, m, lowestAlly, extraHeal, '生命共享·恢复');
      } else {
        healUnit(c, m, m, extraHeal, '生命共享·恢复');
      }
      break;
    }
  }

  return { didAttack, appliedDebuff, totalStatusConsumed: 0, hasTargets: true };
}

function guardHits(c,pos) {
  return enemiesInCells(c, shapeCells('front_1x3', pos, { facing: ALLY_FACING })).length;
}

export function guardAttackPosition(c, members, m) {
  const pos = getHeroPosition(c,m);
  const candidates = [pos, ...getMovableCells(c,members,'hero',m.hero.id)]
    .filter(p=>!c.shadowUnits?.some(sh=>sh.targetable && sh.alive && sh.row===p.row && sh.col===p.col));
  // 同一命中数时保留当前位置。
  const best = candidates.sort((a,b)=>guardHits(c,b)-guardHits(c,a))[0];
  return best && guardHits(c,best) ? best : null;
}

export function knightAuto(c, state, m, members, legal) {
  const available = c.statSystem.getEquippedActiveSkills(m.hero).filter((s) => legal(c, state, m, s).ok);
  const rt = runtime(c, m);
  const core = knightCore(m.hero);
  const pos = getHeroPosition(c, m);
  const enemies = (c.enemies || []).filter((e) => e.alive);
  const lowestOther = alive(members).filter((a) => a.hero.id !== m.hero.id).sort((a, b) => a.hero.hp - b.hero.hp)[0];
  const anyLowAlly = alive(members).find((a) => fraction(c, a) < 0.55);

  let priority = [];
  let charging = false;
  if (core === 'sk_aegis_core') {
    const burstTarget = knightTargets(c, members, m, 'sk_s3')[0];
    const burstHits = burstTarget ? enemiesInCells(c, shapeCells('cross', getHeroPosition(c, burstTarget))).length : 0;
    priority = [
      anyLowAlly && 'sk_s2',
      burstHits > 0 && 'sk_s3',
      !rt.chargeAuraTurns && 'sk_s4',
      'sk_s1',
      'sk_s2',
      'sk_s4',
    ];
  } else if (core === 'sk_iron_core') {
    priority = [
      rt.ironEmpowered && 'sk_i4',
      !rt.guardCounter && 'sk_i1',
      !rt.frontBarrier && 'sk_i2',
      'sk_i3',
      'sk_i4',
      'sk_i1',
    ];
  } else {
    const frontHits = guardHits(c,pos);
    const auraHits = enemiesInCells(c, shapeCells('square', pos)).length;
    const wounded = fraction(c,m) < 1 || (lowestOther && fraction(c,lowestOther)<1);
    charging = !frontHits && !auraHits && (rt.warIntent || 0) < 7;
    priority = [
      lowestOther && fraction(c,lowestOther)<0.5 && 'sk_g4',
      frontHits && 'sk_g1',
      !rt.guardLink && lowestOther && 'sk_g3',
      auraHits && 'sk_g2',
      wounded && 'sk_g4',
      charging && 'sk_g1',
    ];
  }

  for (const id of priority) {
    if (!id) continue;
    const s = available.find((x) => x.id === id);
    if (!s) continue;
    const allyTarget = knightTargets(c, members, m, id)[0];
    return { type: 'skill', skill: { ...s, allyId: allyTarget?.hero.id }, targetEnemy: enemies.find(e=>!isEnemyStealthed(c,e)), reason: id==='sk_g1' && charging ? '主动蓄势·战意' : '骑士流派战术' };
  }
  return { type: 'basic', reason: '等待冷却或靠近目标' };
}

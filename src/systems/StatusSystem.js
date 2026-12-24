/**
 * ============================================================================
 * 放置 RPG V8.0 —— 数据驱动通用异常状态系统 (StatusSystem)
 * ----------------------------------------------------------------------------
 * - 统一管理我方英雄与敌方单位的全部运行时状态实例（增益、减益、硬控、软控、DoT、HoT、元素附着、特殊状态）；
 * - 运行时状态实例与静态配置 (STATUS_EFFECTS) 完全分离，绝不修改静态配置；
 * - 支持 5 种叠加策略：refresh / stack / replace / strongest / independent；
 * - 完整实现等速 CTB 目标回合生命周期、控制保护、Boss 硬控免疫、离散控制回合时长公式、
 *   以及面向 V9.0 装备系统的 10 项状态/控制/护盾标准事件广播。
 * ============================================================================
 */

import { Events } from '../core/EventBus.js';
import { clamp } from '../core/NumberUtils.js';
import { DAMAGE_SCALE } from '../data/formulas.js';
import {
  CONTROL_CONFIG,
  getStatusConfig,
  STACK_POLICIES,
  STATUS_CATEGORIES,
} from '../data/statusEffects.js';

export function getUnitId(unit) {
  if (!unit) return null;
  if (typeof unit === 'string') return unit;
  return unit.uid || unit.hero?.id || unit.id || null;
}

export function isControlStatusConfig(cfg) {
  if (!cfg) return false;
  return (
    cfg.category === STATUS_CATEGORIES.HARD_CONTROL ||
    cfg.category === STATUS_CATEGORIES.SOFT_CONTROL ||
    cfg.tags?.includes('control')
  );
}

/**
 * 统一状态施加概率计算（集中公式，区分普通异常与控制状态）
 */
export function calcStatusApplyChance(cfg, casterStats = {}, targetStats = {}, opts = {}) {
  const baseChance = clamp(opts.baseChance ?? cfg.baseChance ?? 1.0, 0, 1.5);
  const effectHit = Math.max(0, (casterStats.effectHit || 0) + (opts.effectHitBonus || 0));
  const effectResist = clamp(
    (targetStats.effectResist || 0) + (opts.targetEffectResistBonus || 0),
    0,
    CONTROL_CONFIG.MAX_EFFECT_RESIST
  );
  const isControl = Boolean(cfg.affectedByControlPower || cfg.affectedByControlResist || isControlStatusConfig(cfg));
  const controlPower = isControl
    ? Math.max(0, (casterStats.controlPower || 0) + (opts.controlPowerBonus || 0))
    : 0;
  const controlResist = isControl
    ? clamp(
        (targetStats.controlResist || 0) + (opts.targetControlResistBonus || 0),
        0,
        CONTROL_CONFIG.MAX_CONTROL_RESIST
      )
    : 0;

  let rawNoResist = baseChance;
  if (cfg.affectedByEffectHit) rawNoResist *= 1 + effectHit;
  if (cfg.affectedByControlPower) rawNoResist *= 1 + controlPower;

  let finalChance = rawNoResist;
  if (cfg.affectedByEffectResist) finalChance *= 1 - effectResist;
  if (cfg.affectedByControlResist) finalChance *= 1 - controlResist;

  return {
    baseChance,
    rawNoResist: clamp(rawNoResist, 0, 1),
    finalChance: clamp(finalChance, 0, 1),
    isControl,
    effectHit,
    effectResist,
    controlPower,
    controlResist,
  };
}

/**
 * 离散整数回合控制持续时间公式（防止少量加成直接将 1 回合控场翻倍为 2 回合）
 * duration = clamp(max(1, floor(base * (1 + controlDurationBonus) * (1 - controlDurationReduction) + 1e-6)), 1, cap)
 */
export function calcControlDuration(baseDuration, casterStats = {}, targetStats = {}, isHardControl = false) {
  const base = Math.max(1, Math.round(baseDuration || 1));
  const bonus = Math.max(0, casterStats.controlDurationBonus || 0);
  const reduction = clamp(targetStats.controlDurationReduction || 0, 0, 0.75);
  const raw = base * (1 + bonus) * (1 - reduction);
  const cap = isHardControl ? CONTROL_CONFIG.MAX_HARD_CONTROL_DURATION : CONTROL_CONFIG.MAX_SOFT_CONTROL_DURATION;
  return clamp(Math.max(1, Math.floor(raw + 1e-6)), 1, cap);
}

export function calcEffectiveDebuffValue(baseValue, casterStats = {}, targetStats = {}) {
  const base = Math.max(0, baseValue || 0);
  const power = Math.max(0, casterStats.debuffPower || 0);
  const resist = clamp(targetStats.debuffResist || 0, 0, 0.75);
  return base * (1 + power) * (1 - resist);
}

export function calcEffectiveBuffValue(baseValue, casterStats = {}) {
  const base = Math.max(0, baseValue || 0);
  const power = Math.max(0, casterStats.buffPower || 0);
  return base * (1 + power);
}

export function calcEffectiveBuffDuration(baseDuration, casterStats = {}) {
  const base = Math.max(1, Math.round(baseDuration || 1));
  const bonus = Math.max(0, casterStats.buffDurationBonus || 0);
  const raw = base * (1 + bonus);
  return clamp(Math.max(1, Math.floor(raw + 1e-6)), 1, CONTROL_CONFIG.MAX_BUFF_DURATION);
}

export class StatusSystem {
  constructor(bus, rng) {
    this.bus = bus;
    this.rng = rng;
    /** @type {Map<string, Array<object>>} */
    this._unitStatuses = new Map();
    this._seq = 0;
    this._orderSeq = 0;
    this._currentActionIndex = 0;
    this._activeTurnUnitId = null;
  }

  setActionContext(actionIndex, activeTurnUnitId = null) {
    this._currentActionIndex = actionIndex || 0;
    this._activeTurnUnitId = activeTurnUnitId || null;
  }

  _getList(unitId) {
    if (!unitId) return [];
    let list = this._unitStatuses.get(unitId);
    if (!list) {
      list = [];
      this._unitStatuses.set(unitId, list);
    }
    return list;
  }

  _getTargetRuntimeResists(targetUnitId, targetStats = {}) {
    const mods = this.getEffectiveModifiers(targetUnitId);
    return {
      ...targetStats,
      effectResist: clamp((targetStats.effectResist || 0) + (mods.effectResistAdd || 0), 0, CONTROL_CONFIG.MAX_EFFECT_RESIST),
      controlResist: clamp((targetStats.controlResist || 0) + (mods.controlResistAdd || 0), 0, CONTROL_CONFIG.MAX_CONTROL_RESIST),
    };
  }

  /**
   * 检查目标是否对指定状态免疫（Boss 配置免疫、硬控保护期等）
   */
  isTargetImmune(targetUnit, statusId) {
    const cfg = getStatusConfig(statusId);
    const targetId = getUnitId(targetUnit);
    if (!cfg || !targetId) return { immune: false, reason: null };

    // 1. 单位静态/运行时免疫表（如 Boss 默认免疫 freeze / stun）
    const immunities = targetUnit?.statusImmunities || targetUnit?.hero?.statusImmunities || [];
    if (Array.isArray(immunities) && (immunities.includes(statusId) || immunities.includes(cfg.category))) {
      return { immune: true, reason: 'unit_immunity' };
    }

    // 2. 硬控保护期免疫一切 hard_control
    if (cfg.category === STATUS_CATEGORIES.HARD_CONTROL) {
      const list = this._unitStatuses.get(targetId) || [];
      for (const inst of list) {
        if (inst.remainingTurns <= 0) continue;
        const icfg = getStatusConfig(inst.statusId);
        if (icfg?.effects?.some((e) => e.type === 'immune_category' && e.category === STATUS_CATEGORIES.HARD_CONTROL)) {
          return { immune: true, reason: 'hard_control_protection' };
        }
      }
    }

    return { immune: false, reason: null };
  }

  /**
   * 向目标施加状态（统一处理合法性、免疫、命中/抵抗判定、叠加策略与事件广播）
   */
  applyStatus(targetUnit, statusId, options = {}) {
    const cfg = getStatusConfig(statusId);
    const targetUnitId = getUnitId(targetUnit);
    const sourceUnitId = options.sourceUnitId ?? getUnitId(options.sourceUnit) ?? null;

    if (!cfg || !targetUnitId) {
      return { ok: false, outcome: 'invalid_target', instance: null, chance: 0, reason: 'invalid_config_or_target' };
    }
    const alive = targetUnit?.alive ?? targetUnit?.hero?.alive ?? true;
    if (!alive) {
      return { ok: false, outcome: 'invalid_target', instance: null, chance: 0, reason: 'target_dead' };
    }

    const isControl = isControlStatusConfig(cfg);
    const isHardControl = cfg.category === STATUS_CATEGORIES.HARD_CONTROL;

    // 1. 免疫判定（优先于概率掷骰）
    const imm = this.fieldImmune?.(targetUnitId,statusId,isHardControl)
      ? {immune:true,reason:'霸体'} : this.isTargetImmune(targetUnit, statusId);
    if (imm.immune) {
      const payload = {
        statusId,
        statusName: cfg.name,
        category: cfg.category,
        element: cfg.element,
        sourceUnitId,
        targetUnitId,
        skillId: options.skillId || null,
        outcome: 'immune',
        reason: imm.reason,
        chance: 0,
      };
      this.bus?.emit(Events.STATUS_RESIST, payload);
      if (isControl) this.bus?.emit(Events.CONTROL_RESISTED, payload);
      return { ok: false, outcome: 'immune', instance: null, chance: 0, reason: imm.reason };
    }

    const casterStats = options.casterStats || {};
    const targetStats = this._getTargetRuntimeResists(targetUnitId, options.targetStats || targetUnit || {});

    // 2. 命中与抵抗判定（友方确定性增益/护盾/治疗与明确 guaranteed 的状态不走敌对抵抗判定）
    let chanceInfo = { finalChance: 1.0, rawNoResist: 1.0, isControl };
    const needsRoll =
      !options.guaranteed &&
      !cfg.isBeneficial &&
      (cfg.affectedByEffectHit ||
        cfg.affectedByEffectResist ||
        cfg.affectedByControlPower ||
        cfg.affectedByControlResist ||
        (options.baseChance ?? cfg.baseChance ?? 1) < 1);

    if (needsRoll) {
      chanceInfo = calcStatusApplyChance(cfg, casterStats, targetStats, options);
      const roll = this.rng?.float
        ? this.rng.float()
        : this.rng?.next
          ? this.rng.next()
          : Math.random();
      if (roll >= chanceInfo.finalChance) {
        const outcome = roll < chanceInfo.rawNoResist ? 'resisted' : 'failed_roll';
        const payload = {
          statusId,
          statusName: cfg.name,
          category: cfg.category,
          element: cfg.element,
          sourceUnitId,
          targetUnitId,
          skillId: options.skillId || null,
          outcome,
          chance: chanceInfo.finalChance,
          rawNoResist: chanceInfo.rawNoResist,
          roll,
        };
        this.bus?.emit(Events.STATUS_RESIST, payload);
        if (isControl) this.bus?.emit(Events.CONTROL_RESISTED, payload);
        return {
          ok: false,
          outcome,
          instance: null,
          chance: chanceInfo.finalChance,
          reason: outcome,
        };
      }
    }

    // 3. 计算有效持续回合数
    const baseDur = Math.max(1, Math.round((options.duration ?? cfg.duration ?? 2) + (options.durationBonus || 0)));
    let duration = baseDur;
    if (isControl) {
      duration = calcControlDuration(baseDur, casterStats, targetStats, isHardControl);
    } else if (cfg.isBeneficial && cfg.category === STATUS_CATEGORIES.BUFF) {
      duration = calcEffectiveBuffDuration(baseDur, casterStats);
    } else if (cfg.category === STATUS_CATEGORIES.DEBUFF || cfg.category === STATUS_CATEGORIES.DOT) {
      duration = clamp(baseDur, 1, CONTROL_CONFIG.MAX_DEBUFF_DURATION);
    }

    // 4. 计算有效数值强度（区分增益强度、减益强度、DoT/HoT 快照）
    const rawValue = options.value ?? cfg.effects?.[0]?.value ?? 0;
    let effectiveValue = rawValue;
    if (cfg.category === STATUS_CATEGORIES.BUFF && rawValue > 0 && !options.skipPowerScaling) {
      effectiveValue = calcEffectiveBuffValue(rawValue, casterStats);
    } else if (
      (cfg.category === STATUS_CATEGORIES.DEBUFF || cfg.category === STATUS_CATEGORIES.SOFT_CONTROL) &&
      rawValue > 0 &&
      !options.skipPowerScaling
    ) {
      effectiveValue = calcEffectiveDebuffValue(rawValue, casterStats, targetStats);
    }

    const stacksToAdd = Math.max(1, Math.round(options.stacks || 1));
    const maxStacks = Math.max(1, (options.maxStacks ?? cfg.maxStacks ?? 1) + (options.maxStacksBonus || 0));
    const policy = options.stackPolicy || cfg.stackPolicy || STACK_POLICIES.REFRESH;
    const strength = options.strength ?? effectiveValue ?? stacksToAdd;

    // 若是在目标自己的当前行动回合内施加给目标（例如英雄给自己上增益/减伤），标记 justApplied 避免同回合末尾提前掉 1 回合
    const justApplied = Boolean(
      options.justApplied ?? (this._activeTurnUnitId && this._activeTurnUnitId === targetUnitId)
    );

    const snapshot = {
      ...(options.snapshot || {}),
      value: effectiveValue,
      stat: options.stat ?? cfg.effects?.[0]?.stat ?? null,
      casterAtk: casterStats.atk || options.snapshot?.casterAtk || 0,
      casterMagicAtk: casterStats.magicAtk || casterStats.atk || options.snapshot?.casterMagicAtk || 0,
      dotDamageBonus: (casterStats.dotDamageBonus || 0) + (options.dotMultiplierBonus || 0),
      hotPower: (casterStats.hotPower || 0) + (options.hotMultiplierBonus || 0),
      healPower: casterStats.healPower || 0,
      casterMagicAtkMultiplier: options.casterMagicAtkMultiplier ?? options.snapshot?.casterMagicAtkMultiplier ?? 0,
      targetMaxHpRatio: options.targetMaxHpRatio ?? options.snapshot?.targetMaxHpRatio ?? 0,
      dotMultiplier: options.dotMultiplier ?? cfg.effects?.[0]?.baseMultiplier ?? 0,
      dotDamageType: options.dotDamageType ?? cfg.effects?.[0]?.damageType ?? 'magic',
      skillName: options.skillName || cfg.name,
      consumeOnAttack: Boolean(options.consumeOnAttack),
      effectResistAdd: options.effectResistAdd ?? cfg.effects?.[0]?.effectResist ?? 0,
      controlResistAdd: options.controlResistAdd ?? cfg.effects?.[0]?.controlResist ?? 0,
      restriction: options.restriction ?? cfg.effects?.[0]?.restriction ?? null,
      customKey: options.customKey || null,
    };

    const list = this._getList(targetUnitId);
    let existing = null;
    if (policy === STACK_POLICIES.INDEPENDENT) {
      existing = null;
    } else if (options.matchBySource || cfg.category === STATUS_CATEGORIES.HOT) {
      existing = list.find(
        (inst) =>
          inst.statusId === statusId &&
          inst.sourceUnitId === sourceUnitId &&
          (options.customKey ? inst.snapshot?.customKey === options.customKey : true)
      );
    } else {
      existing = list.find(
        (inst) =>
          inst.statusId === statusId &&
          (options.customKey ? inst.snapshot?.customKey === options.customKey : true)
      );
    }

    let finalInstance = null;
    if (existing) {
      switch (policy) {
        case STACK_POLICIES.STACK: {
          existing.stacks = Math.min(maxStacks, (existing.stacks || 1) + stacksToAdd);
          existing.remainingTurns = Math.max(existing.remainingTurns, duration);
          existing.snapshot = { ...existing.snapshot, ...snapshot };
          existing.sourceUnitId = sourceUnitId || existing.sourceUnitId;
          existing.skillId = options.skillId || existing.skillId;
          existing.appliedAtAction = this._currentActionIndex;
          existing.justApplied = existing.justApplied || justApplied;
          finalInstance = existing;
          break;
        }
        case STACK_POLICIES.REPLACE: {
          const idx = list.indexOf(existing);
          if (idx >= 0) list.splice(idx, 1);
          finalInstance = this._createInstance(cfg, {
            sourceUnitId,
            targetUnitId,
            stacks: Math.min(maxStacks, stacksToAdd),
            remainingTurns: duration,
            skillId: options.skillId || null,
            strength,
            dispellable: options.dispellable ?? cfg.dispellable,
            justApplied,
            snapshot,
          });
          list.push(finalInstance);
          break;
        }
        case STACK_POLICIES.STRONGEST: {
          if (strength >= (existing.strength || 0)) {
            existing.strength = strength;
            existing.snapshot = { ...existing.snapshot, ...snapshot };
            existing.sourceUnitId = sourceUnitId || existing.sourceUnitId;
            existing.skillId = options.skillId || existing.skillId;
          }
          existing.remainingTurns = Math.max(existing.remainingTurns, duration);
          existing.appliedAtAction = this._currentActionIndex;
          existing.justApplied = existing.justApplied || justApplied;
          finalInstance = existing;
          break;
        }
        case STACK_POLICIES.REFRESH:
        default: {
          existing.remainingTurns = Math.max(existing.remainingTurns, duration);
          existing.snapshot = { ...existing.snapshot, ...snapshot };
          existing.strength = Math.max(existing.strength || 0, strength);
          existing.appliedAtAction = this._currentActionIndex;
          existing.justApplied = existing.justApplied || justApplied;
          finalInstance = existing;
          break;
        }
      }
    } else {
      finalInstance = this._createInstance(cfg, {
        sourceUnitId,
        targetUnitId,
        stacks: Math.min(maxStacks, stacksToAdd),
        remainingTurns: duration,
        skillId: options.skillId || null,
        strength,
        dispellable: options.dispellable ?? cfg.dispellable,
        justApplied,
        snapshot,
      });
      list.push(finalInstance);
    }

    const applyPayload = {
      instanceId: finalInstance.instanceId,
      statusId,
      statusName: cfg.name,
      category: cfg.category,
      element: cfg.element,
      sourceUnitId,
      targetUnitId,
      skillId: finalInstance.skillId,
      stacks: finalInstance.stacks,
      remainingTurns: finalInstance.remainingTurns,
      chance: chanceInfo.finalChance,
      outcome: 'applied',
    };
    this.bus?.emit(Events.STATUS_APPLY, applyPayload);
    if (isControl) this.bus?.emit(Events.CONTROL_APPLIED, applyPayload);

    return {
      ok: true,
      outcome: 'applied',
      instance: finalInstance,
      chance: chanceInfo.finalChance,
      reason: null,
    };
  }

  _createInstance(cfg, data) {
    return {
      instanceId: `status_${String(++this._seq).padStart(4, '0')}`,
      statusId: cfg.id,
      sourceUnitId: data.sourceUnitId,
      targetUnitId: data.targetUnitId,
      stacks: data.stacks,
      remainingTurns: data.remainingTurns,
      appliedAtAction: this._currentActionIndex,
      skillId: data.skillId,
      strength: data.strength,
      tickCount: 0,
      order: ++this._orderSeq,
      dispellable: Boolean(data.dispellable),
      justApplied: Boolean(data.justApplied),
      triggeredSpecial: false,
      snapshot: data.snapshot || {},
    };
  }

  removeStatus(unitOrId, statusIdOrInstanceId, opts = {}) {
    const unitId = getUnitId(unitOrId);
    if (!unitId) return [];
    const list = this._unitStatuses.get(unitId);
    if (!list || list.length === 0) return [];

    const removed = [];
    const kept = [];
    for (const inst of list) {
      const match =
        inst.instanceId === statusIdOrInstanceId ||
        inst.statusId === statusIdOrInstanceId;
      if (match && (!opts.sourceUnitId || inst.sourceUnitId === opts.sourceUnitId)) {
        removed.push(inst);
      } else {
        kept.push(inst);
      }
    }
    this._unitStatuses.set(unitId, kept);
    for (const inst of removed) {
      const cfg = getStatusConfig(inst.statusId);
      this.bus?.emit(Events.STATUS_REMOVE, {
        instanceId: inst.instanceId,
        statusId: inst.statusId,
        statusName: cfg?.name || inst.statusId,
        category: cfg?.category || null,
        targetUnitId: unitId,
        sourceUnitId: inst.sourceUnitId,
        reason: opts.reason || 'removed',
      });
    }
    return removed;
  }

  hasStatus(unitOrId, statusIdOrTag) {
    const unitId = getUnitId(unitOrId);
    if (!unitId) return false;
    const list = this._unitStatuses.get(unitId);
    if (!list || list.length === 0) return false;
    return list.some((inst) => {
      if (inst.remainingTurns <= 0) return false;
      if (inst.statusId === statusIdOrTag) return true;
      const cfg = getStatusConfig(inst.statusId);
      return Boolean(cfg && (cfg.category === statusIdOrTag || cfg.tags?.includes(statusIdOrTag)));
    });
  }

  getStatus(unitOrId, statusId, sourceUnitId = null) {
    const unitId = getUnitId(unitOrId);
    if (!unitId) return null;
    const list = this._unitStatuses.get(unitId) || [];
    return (
      list.find(
        (inst) =>
          inst.statusId === statusId &&
          inst.remainingTurns > 0 &&
          (!sourceUnitId || inst.sourceUnitId === sourceUnitId)
      ) || null
    );
  }

  getStatuses(unitOrId, filter = null) {
    const unitId = getUnitId(unitOrId);
    if (!unitId) return [];
    const list = (this._unitStatuses.get(unitId) || []).filter((inst) => inst.remainingTurns > 0);
    if (!filter) return [...list];
    return list.filter((inst) => {
      const cfg = getStatusConfig(inst.statusId);
      if (!cfg) return false;
      if (filter.statusId && inst.statusId !== filter.statusId) return false;
      if (filter.category && cfg.category !== filter.category) return false;
      if (filter.categories && !filter.categories.includes(cfg.category)) return false;
      if (filter.tag && !cfg.tags?.includes(filter.tag)) return false;
      if (filter.dispellableOnly && !inst.dispellable) return false;
      if (filter.beneficialOnly && !cfg.isBeneficial) return false;
      if (filter.harmfulOnly && cfg.isBeneficial) return false;
      if (filter.sourceUnitId && inst.sourceUnitId !== filter.sourceUnitId) return false;
      return true;
    });
  }

  getStatusStacks(unitOrId, statusId) {
    const unitId = getUnitId(unitOrId);
    if (!unitId) return 0;
    const list = this._unitStatuses.get(unitId) || [];
    return list
      .filter((inst) => inst.statusId === statusId && inst.remainingTurns > 0)
      .reduce((sum, inst) => sum + (inst.stacks || 1), 0);
  }

  consumeStatusStacks(unitOrId, statusId, amount = Infinity, opts = {}) {
    const unitId = getUnitId(unitOrId);
    if (!unitId) return { consumed: 0, remaining: 0, removed: [] };
    const list = this._unitStatuses.get(unitId);
    if (!list || list.length === 0) return { consumed: 0, remaining: 0, removed: [] };

    let need = amount === undefined || amount === null ? Infinity : Math.max(0, amount);
    let consumed = 0;
    const removed = [];
    const kept = [];

    for (const inst of list) {
      if (inst.statusId !== statusId || inst.remainingTurns <= 0 || need <= 0) {
        kept.push(inst);
        continue;
      }
      const avail = Math.max(1, inst.stacks || 1);
      const take = Math.min(avail, need);
      consumed += take;
      need -= take;
      const left = avail - take;
      if (left <= 0) {
        removed.push(inst);
      } else {
        inst.stacks = left;
        kept.push(inst);
      }
    }

    this._unitStatuses.set(unitId, kept);
    for (const inst of removed) {
      const cfg = getStatusConfig(inst.statusId);
      this.bus?.emit(Events.STATUS_REMOVE, {
        instanceId: inst.instanceId,
        statusId: inst.statusId,
        statusName: cfg?.name || inst.statusId,
        category: cfg?.category || null,
        targetUnitId: unitId,
        sourceUnitId: inst.sourceUnitId,
        reason: opts.reason || 'consumed',
      });
    }
    return {
      consumed,
      remaining: this.getStatusStacks(unitId, statusId),
      removed,
    };
  }

  refreshStatus(unitOrId, statusId, newDuration, sourceUnitId = null) {
    const unitId = getUnitId(unitOrId);
    if (!unitId) return 0;
    const list = this._unitStatuses.get(unitId) || [];
    let count = 0;
    for (const inst of list) {
      if (inst.statusId !== statusId) continue;
      if (sourceUnitId && inst.sourceUnitId !== sourceUnitId) continue;
      inst.remainingTurns = Math.max(inst.remainingTurns, Math.max(1, Math.round(newDuration || 1)));
      count++;
    }
    return count;
  }

  /**
   * 驱散状态（严格遵守 dispellable 配置，绝不驱散不可驱散状态）
   */
  dispelStatuses(unitOrId, opts = {}) {
    const unitId = getUnitId(unitOrId);
    if (!unitId) return [];
    const list = this._unitStatuses.get(unitId);
    if (!list || list.length === 0) return [];

    const maxCount = Math.max(1, opts.maxCount ?? 1);
    const categories = opts.categories || null;
    const beneficialOnly = Boolean(opts.beneficialOnly);
    const harmfulOnly = Boolean(opts.harmfulOnly);

    const dispelled = [];
    const kept = [];
    // 优先驱散威胁更高的控制/DoT/减益（按施加顺序或类别筛选）
    const priorityScore = (cfg) => {
      if (!cfg) return 0;
      if (cfg.category === STATUS_CATEGORIES.HARD_CONTROL) return 5;
      if (cfg.category === STATUS_CATEGORIES.SOFT_CONTROL) return 4;
      if (cfg.category === STATUS_CATEGORIES.DOT) return 3;
      if (cfg.category === STATUS_CATEGORIES.DEBUFF) return 2;
      if (cfg.category === STATUS_CATEGORIES.BUFF) return 2;
      return 1;
    };

    const candidates = list
      .filter((inst) => {
        if (!inst.dispellable || inst.remainingTurns <= 0) return false;
        const cfg = getStatusConfig(inst.statusId);
        if (!cfg) return false;
        if (beneficialOnly && !cfg.isBeneficial) return false;
        if (harmfulOnly && cfg.isBeneficial) return false;
        if (categories && !categories.includes(cfg.category)) return false;
        if (opts.statusIds && !opts.statusIds.includes(inst.statusId)) return false;
        return true;
      })
      .sort((a, b) => priorityScore(getStatusConfig(b.statusId)) - priorityScore(getStatusConfig(a.statusId)));

    const toRemoveIds = new Set(candidates.slice(0, maxCount).map((c) => c.instanceId));
    for (const inst of list) {
      if (toRemoveIds.has(inst.instanceId)) {
        dispelled.push(inst);
      } else {
        kept.push(inst);
      }
    }
    this._unitStatuses.set(unitId, kept);

    for (const inst of dispelled) {
      const cfg = getStatusConfig(inst.statusId);
      const payload = {
        instanceId: inst.instanceId,
        statusId: inst.statusId,
        statusName: cfg?.name || inst.statusId,
        category: cfg?.category || null,
        targetUnitId: unitId,
        sourceUnitId: opts.sourceUnitId || null,
        skillId: opts.skillId || null,
        reason: 'dispelled',
      };
      this.bus?.emit(Events.STATUS_DISPEL, payload);
      this.bus?.emit(Events.STATUS_REMOVE, payload);
    }

    return dispelled;
  }

  /**
   * 非递归状态扩散（用于燃烧蔓延、诅咒扩散、生机扩散）
   */
  spreadStatuses(fromUnitOrId, toUnits = [], opts = {}) {
    const fromId = getUnitId(fromUnitOrId);
    if (!fromId || !Array.isArray(toUnits) || toUnits.length === 0) return [];
    const sourceStatuses = this.getStatuses(fromId, {
      categories: opts.categories || null,
      harmfulOnly: opts.harmfulOnly || false,
      beneficialOnly: opts.beneficialOnly || false,
    }).filter((inst) => {
      if (opts.statusIds && !opts.statusIds.includes(inst.statusId)) return false;
      return true;
    });

    if (sourceStatuses.length === 0) return [];
    const maxStatuses = Math.max(1, opts.maxStatuses ?? 2);
    const chosen = sourceStatuses.slice(0, maxStatuses);
    const results = [];

    for (const target of toUnits) {
      const tid = getUnitId(target);
      if (!tid || tid === fromId) continue;
      for (const inst of chosen) {
        const stacksToCopy = Math.max(
          1,
          Math.min(inst.stacks || 1, opts.maxStacksToCopy ?? inst.stacks ?? 1)
        );
        const duration = Math.max(
          1,
          Math.min(inst.remainingTurns || 1, opts.durationCap ?? inst.remainingTurns ?? 2)
        );
        const res = this.applyStatus(target, inst.statusId, {
          sourceUnitId: opts.sourceUnitId || inst.sourceUnitId,
          casterStats: opts.casterStats || {},
          targetStats: target,
          skillId: opts.skillId || inst.skillId,
          skillName: opts.skillName || inst.snapshot?.skillName,
          stacks: stacksToCopy,
          duration,
          value: inst.snapshot?.value,
          stat: inst.snapshot?.stat,
          casterMagicAtkMultiplier: inst.snapshot?.casterMagicAtkMultiplier,
          targetMaxHpRatio: inst.snapshot?.targetMaxHpRatio,
          dotMultiplier: inst.snapshot?.dotMultiplier,
          snapshot: { ...inst.snapshot },
          guaranteed: Boolean(opts.guaranteed),
          skipPowerScaling: true,
        });
        results.push({ targetUnitId: tid, statusId: inst.statusId, ...res });
      }
    }
    return results;
  }

  /**
   * 移除带有 consumeOnAttack 标记的单次攻击增益（普攻或攻击技能后消耗）
   */
  consumeAttackTriggeredStatuses(unitOrId) {
    const unitId = getUnitId(unitOrId);
    if (!unitId) return 0;
    const list = this._unitStatuses.get(unitId);
    if (!list || list.length === 0) return 0;
    const before = list.length;
    const kept = [];
    for (const inst of list) {
      if (inst.snapshot?.consumeOnAttack) {
        const cfg = getStatusConfig(inst.statusId);
        this.bus?.emit(Events.STATUS_REMOVE, {
          instanceId: inst.instanceId,
          statusId: inst.statusId,
          statusName: cfg?.name || inst.statusId,
          category: cfg?.category || null,
          targetUnitId: unitId,
          reason: 'consumed_on_attack',
        });
      } else {
        kept.push(inst);
      }
    }
    this._unitStatuses.set(unitId, kept);
    return before - kept.length;
  }

  /**
   * 步骤 2：目标回合开始时处理持续伤害 (DoT) 与持续治疗 (HoT) 周期结算
   * 注意：不在此处递减剩余回合（回合递减统一发生在步骤 8 processTurnEnd，确保硬控不会在行动前提前失效）
   */
  processTurnStart(unit, context = {}) {
    const unitId = getUnitId(unit);
    if (!unitId) return { dotDamageTotal: 0, hotHealTotal: 0, tickEvents: [] };
    const list = this._unitStatuses.get(unitId);
    if (!list || list.length === 0) return { dotDamageTotal: 0, hotHealTotal: 0, tickEvents: [] };

    let dotDamageTotal = 0;
    let hotHealTotal = 0;
    const tickEvents = [];
    const targetStats = context.targetStats || unit || {};
    const dotReduction = clamp(targetStats.dotDamageReduction || 0, 0, 0.75);

    for (const inst of [...list]) {
      if (inst.remainingTurns <= 0) continue;
      const alive = context.isAlive ? context.isAlive() : (unit?.alive ?? unit?.hero?.alive ?? true);
      if (!alive) break;
      const cfg = getStatusConfig(inst.statusId);
      if (!cfg) continue;

      if (cfg.category === STATUS_CATEGORIES.DOT) {
        const snap = inst.snapshot || {};
        const eff0 = cfg.effects?.[0] || {};
        const stacks = Math.max(1, inst.stacks || 1);
        const dotBonus = Math.max(0, snap.dotDamageBonus || 0);
        const mods = this.getEffectiveModifiers(unitId);
        let rawDmg = 1;
        if (eff0.mode === 'current_hp_pct' || snap.currentHpPctPerStack) {
          const curHp = Math.max(0, unit?.hp ?? unit?.hero?.hp ?? 0);
          const pctPerStack = snap.currentHpPctPerStack ?? eff0.pctPerStack ?? 0.05;
          rawDmg = Math.max(
            1,
            Math.round(
              curHp *
                pctPerStack *
                stacks *
                (1 + dotBonus) *
                (1 - dotReduction) *
                (1 + (mods.dmgTakenUpPct || 0))
            )
          );
        } else {
          const dmgType = snap.dotDamageType || eff0.damageType || 'magic';
          const baseAtk = dmgType === 'physical'
            ? Math.max(1, snap.casterAtk || 10)
            : Math.max(1, snap.casterMagicAtk || snap.casterAtk || 10);
          const perStackMul = snap.dotMultiplier || eff0.baseMultiplier || 0.3;
          rawDmg = Math.max(
            1,
            Math.round(
              baseAtk *
                perStackMul *
                stacks *
                DAMAGE_SCALE *
                (1 + dotBonus) *
                (1 - dotReduction) *
                (1 + (mods.dmgTakenUpPct || 0))
            )
          );
        }
        const dealt = context.onDotDamage
          ? context.onDotDamage(rawDmg, inst, cfg)
          : rawDmg;
        inst.tickCount = (inst.tickCount || 0) + 1;
        dotDamageTotal += dealt;
        const evt = {
          kind: 'dot',
          instanceId: inst.instanceId,
          statusId: inst.statusId,
          statusName: cfg.name,
          element: cfg.element,
          sourceUnitId: inst.sourceUnitId,
          targetUnitId: unitId,
          stacks,
          amount: dealt,
          tickCount: inst.tickCount,
        };
        tickEvents.push(evt);
        this.bus?.emit(Events.STATUS_TICK, evt);
      } else if (cfg.category === STATUS_CATEGORIES.HOT) {
        const actualHeal = context.onHotHeal
          ? context.onHotHeal(inst, cfg)
          : 0;
        inst.tickCount = (inst.tickCount || 0) + 1;
        hotHealTotal += actualHeal;
        const evt = {
          kind: 'hot',
          instanceId: inst.instanceId,
          statusId: inst.statusId,
          statusName: cfg.name,
          element: cfg.element,
          sourceUnitId: inst.sourceUnitId,
          targetUnitId: unitId,
          stacks: inst.stacks || 1,
          amount: actualHeal,
          tickCount: inst.tickCount,
        };
        tickEvents.push(evt);
        this.bus?.emit(Events.STATUS_TICK, evt);
      }
    }

    return { dotDamageTotal, hotHealTotal, tickEvents };
  }

  /**
   * 步骤 8-9：目标回合结束时更新状态持续时间并移除到期状态
   * - 带 justApplied 标记的新施加状态仅清除标记，不在同回合损耗持续时间；
   * - 到期状态广播 STATUS_EXPIRE 与 STATUS_REMOVE。
   */
  processTurnEnd(unit, context = {}) {
    const unitId = getUnitId(unit);
    if (!unitId) return { expired: [] };
    const list = this._unitStatuses.get(unitId);
    if (!list || list.length === 0) return { expired: [] };

    const kept = [];
    const expired = [];
    for (const inst of list) {
      if (inst.justApplied) {
        inst.justApplied = false;
        kept.push(inst);
        continue;
      }
      inst.remainingTurns -= 1;
      if (inst.remainingTurns <= 0) {
        expired.push(inst);
      } else {
        kept.push(inst);
      }
    }
    this._unitStatuses.set(unitId, kept);

    for (const inst of expired) {
      const cfg = getStatusConfig(inst.statusId);
      const payload = {
        instanceId: inst.instanceId,
        statusId: inst.statusId,
        statusName: cfg?.name || inst.statusId,
        category: cfg?.category || null,
        targetUnitId: unitId,
        sourceUnitId: inst.sourceUnitId,
        reason: 'expired',
      };
      this.bus?.emit(Events.STATUS_EXPIRE, payload);
      this.bus?.emit(Events.STATUS_REMOVE, payload);
    }

    return { expired };
  }

  clearUnitStatuses(unitOrId, reason = 'unit_cleared') {
    const unitId = getUnitId(unitOrId);
    if (!unitId) return 0;
    const list = this._unitStatuses.get(unitId) || [];
    const count = list.length;
    this._unitStatuses.delete(unitId);
    for (const inst of list) {
      const cfg = getStatusConfig(inst.statusId);
      this.bus?.emit(Events.STATUS_REMOVE, {
        instanceId: inst.instanceId,
        statusId: inst.statusId,
        statusName: cfg?.name || inst.statusId,
        category: cfg?.category || null,
        targetUnitId: unitId,
        sourceUnitId: inst.sourceUnitId,
        reason,
      });
    }
    return count;
  }

  clearBattleStatuses(reason = 'battle_cleared') {
    const total = [...this._unitStatuses.values()].reduce((s, arr) => s + arr.length, 0);
    this._unitStatuses.clear();
    this._activeTurnUnitId = null;
    return total;
  }

  /**
   * 汇总单位当前全部有效状态修正（集中上限钳制，供 CombatSystem / BattleAI / UI 读取）
   */
  getEffectiveModifiers(unitOrId) {
    const res = {
      // 增益
      atkPct: 0,
      magicAtkPct: 0,
      defPct: 0,
      magicDefPct: 0,
      critRateFlat: 0,
      dmgReductionFlat: 0,
      dmgAmp: 0,
      healingReceivedPct: 0,
      effectResistAdd: 0,
      controlResistAdd: 0,
      // 减益
      atkDownPct: 0,
      defDownPct: 0,
      magicDefDownPct: 0,
      dmgDealtDownPct: 0,
      dmgTakenUpPct: 0,
      healingReceivedDownPct: 0,
      // 控制与特殊状态
      skipAction: false,
      hardControlId: null,
      hardControlName: null,
      isSilenced: false,
      isDisarmed: false,
      tauntSourceId: null,
      hasHuntingMark: false,
      frostStacks: 0,
      burnStacks: 0,
      wetStacks: 0,
      activeDebuffCount: 0,
      activeBuffCount: 0,
      activeDotCount: 0,
      activeHotCount: 0,
    };

    const unitId = getUnitId(unitOrId);
    if (!unitId) return res;
    const list = this._unitStatuses.get(unitId);
    if (!list || list.length === 0) return res;

    for (const inst of list) {
      if (inst.remainingTurns <= 0) continue;
      const cfg = getStatusConfig(inst.statusId);
      if (!cfg) continue;

      if (cfg.category === STATUS_CATEGORIES.BUFF) res.activeBuffCount += 1;
      else if (cfg.category === STATUS_CATEGORIES.DEBUFF) res.activeDebuffCount += 1;
      else if (cfg.category === STATUS_CATEGORIES.DOT) {
        res.activeDotCount += 1;
        res.activeDebuffCount += 1;
      } else if (cfg.category === STATUS_CATEGORIES.HOT) res.activeHotCount += 1;
      else if (cfg.category === STATUS_CATEGORIES.SOFT_CONTROL || cfg.category === STATUS_CATEGORIES.HARD_CONTROL) {
        res.activeDebuffCount += 1;
      }

      if (inst.statusId === 'frost') res.frostStacks += inst.stacks || 1;
      if (inst.statusId === 'burn') res.burnStacks += inst.stacks || 1;
      if (inst.statusId === 'wet') res.wetStacks += inst.stacks || 1;
      if (inst.statusId === 'hunting_mark') res.hasHuntingMark = true;

      const snap = inst.snapshot || {};
      const val = snap.value ?? cfg.effects?.[0]?.value ?? 0;

      for (const eff of cfg.effects || []) {
        switch (eff.type) {
          case 'skip_action':
            res.skipAction = true;
            if (!res.hardControlId) {
              res.hardControlId = inst.statusId;
              res.hardControlName = cfg.name;
            }
            break;
          case 'restrict_skill': {
            const r = snap.restriction || eff.restriction;
            if (r === 'silence') res.isSilenced = true;
            if (r === 'disarm') res.isDisarmed = true;
            break;
          }
          case 'force_target_source':
            if (inst.sourceUnitId) res.tauntSourceId = inst.sourceUnitId;
            break;
          case 'stat_buff': {
            const stat = snap.stat || eff.stat;
            if (stat === 'atk') res.atkPct += val;
            else if (stat === 'magicAtk') res.magicAtkPct += val;
            else if (stat === 'atk_both') {
              res.atkPct += val;
              res.magicAtkPct += val;
            } else if (stat === 'def') res.defPct += val;
            else if (stat === 'magicDef') res.magicDefPct += val;
            else if (stat === 'def_both') {
              res.defPct += val;
              res.magicDefPct += val;
            } else if (stat === 'critRate') res.critRateFlat += val;
            else if (stat === 'healingReceived') res.healingReceivedPct += val;
            break;
          }
          case 'damage_reduction':
            res.dmgReductionFlat += val;
            break;
          case 'damage_amplification':
            res.dmgAmp += val;
            break;
          case 'resist_buff':
            res.effectResistAdd += snap.effectResistAdd ?? eff.effectResist ?? 0;
            res.controlResistAdd += snap.controlResistAdd ?? eff.controlResist ?? 0;
            break;
          case 'stat_debuff': {
            const stat = snap.stat || eff.stat;
            if (stat === 'atk') res.atkDownPct += val;
            else if (stat === 'def') res.defDownPct += val;
            else if (stat === 'magicDef') res.magicDefDownPct += val;
            else if (stat === 'def_both') {
              res.defDownPct += val;
              res.magicDefDownPct += val;
            }
            break;
          }
          case 'dmg_dealt_down':
            res.dmgDealtDownPct += val;
            break;
          case 'dmg_taken_up':
            res.dmgTakenUpPct += val;
            break;
          case 'healing_received_down':
            res.healingReceivedDownPct += val;
            break;
          default:
            break;
        }
      }
    }

    res.atkPct = clamp(res.atkPct, 0, CONTROL_CONFIG.MAX_STAT_BUFF_PCT);
    res.magicAtkPct = clamp(res.magicAtkPct, 0, CONTROL_CONFIG.MAX_STAT_BUFF_PCT);
    res.defPct = clamp(res.defPct, 0, CONTROL_CONFIG.MAX_STAT_BUFF_PCT);
    res.magicDefPct = clamp(res.magicDefPct, 0, CONTROL_CONFIG.MAX_STAT_BUFF_PCT);
    res.dmgReductionFlat = clamp(res.dmgReductionFlat, 0, CONTROL_CONFIG.MAX_DMG_REDUCTION_BUFF);
    res.dmgAmp = clamp(res.dmgAmp, 0, CONTROL_CONFIG.MAX_DMG_AMP_BUFF);
    res.healingReceivedPct = clamp(res.healingReceivedPct, 0, CONTROL_CONFIG.MAX_HEAL_RECEIVED_BUFF);

    res.atkDownPct = clamp(res.atkDownPct, 0, CONTROL_CONFIG.MAX_ATK_DOWN_PCT);
    res.defDownPct = clamp(res.defDownPct, 0, CONTROL_CONFIG.MAX_DEF_DOWN_PCT);
    res.magicDefDownPct = clamp(res.magicDefDownPct, 0, CONTROL_CONFIG.MAX_MAGIC_DEF_DOWN_PCT);
    res.dmgDealtDownPct = clamp(res.dmgDealtDownPct, 0, CONTROL_CONFIG.MAX_DMG_DEALT_DOWN_PCT);
    res.dmgTakenUpPct = clamp(res.dmgTakenUpPct, 0, CONTROL_CONFIG.MAX_DMG_TAKEN_UP_PCT);
    res.healingReceivedDownPct = clamp(res.healingReceivedDownPct, 0, CONTROL_CONFIG.MAX_HEAL_REDUCTION_PCT);

    return res;
  }

  /**
   * 导出只读状态快照（供 UI 展示，防止 UI 直接修改内部状态实例）
   */
  getUnitStatusSnapshots(unitOrId) {
    const unitId = getUnitId(unitOrId);
    if (!unitId) return [];
    const list = this._unitStatuses.get(unitId) || [];
    return list
      .filter((inst) => inst.remainingTurns > 0)
      .map((inst) => {
        const cfg = getStatusConfig(inst.statusId);
        return {
          instanceId: inst.instanceId,
          statusId: inst.statusId,
          name: inst.snapshot?.skillName && cfg?.category === STATUS_CATEGORIES.HOT ? inst.snapshot.skillName : (cfg?.name || inst.statusId),
          shortLabel: cfg?.shortLabel || inst.statusId.slice(0, 2),
          icon: cfg?.icon || '✦',
          color: cfg?.color || '#94a3b8',
          category: cfg?.category || 'special',
          element: cfg?.element || 'none',
          isBeneficial: Boolean(cfg?.isBeneficial),
          dispellable: Boolean(inst.dispellable),
          stacks: inst.stacks || 1,
          remainingTurns: inst.remainingTurns,
          sourceUnitId: inst.sourceUnitId,
        };
      });
  }
}

/**
 * ============================================================================
 * LibreOffice Calc (.ods) 详尽可读查阅表导出脚本（英雄 · 技能 · 装备全解）
 * ----------------------------------------------------------------------------
 * 用法：node scripts/export-calc.js
 * 输出：exports/英雄技能与装备总览.ods
 *
 * 包含 7 张详尽且简易可读的工作表：
 *   1. 英雄总览         — 12 固定角色定位、Lv.1/Lv.20/Lv.50 属性成长、核心被动与流派武器
 *   2. 英雄技能详解     — 108 技能完整拆解：Lv.1/5/10 倍率、状态/机制明细、技能树联动与完整介绍
 *   3. 技能树流派       — 12 角色 × 3 分支 × 5 阶（180 节点），含分支定位、前置、满阶数值与配套武器
 *   4. 武器详解         — 36 把专属武器：Lv.1/Lv.20/Lv.50/+20 数值、固有词条、词条区间、流派配装说明与打造方式
 *   5. 防具与饰品详解   — 12 件防具 + 8 件饰品：穿戴名单、Lv.1/Lv.20/Lv.50 数值、甲系抗性配比、词条池与打造材料
 *   6. 异常状态与机制   — 全部 26 种状态/控制/附着/增益规则、关联技能及 Boss 免疫与上限规则
 *   7. 装备系统与锻造   — 品质/掉落/词条分档/强化/洗练/融合/三合一/钻孔镶嵌/11词条池/28副词条/6宝石全解
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

import { CHARACTER_LIST, INITIAL_CHARACTER_IDS } from '../src/data/characters.js';
import { COMBAT_STATS_REGISTRY } from '../src/data/combatStats.js';
import { calcSkillLevelMultiplier, EP_CONSTANTS } from '../src/data/formulas.js';
import { CRAFT_TIERS, ENHANCE_CONFIG, MERGE_CONFIG, SLOT_CRAFT_MATERIALS } from '../src/data/forge.js';
import { candidates, canWear, fixedValue, gearAffixes, pools, templates } from '../src/data/gear.js';
import {
  EQUIPMENT_SLOTS,
  GEM_LIST,
  ITEM_RARITIES,
  LOOT_CONFIG,
  SOCKET_COUNT_BY_RARITY,
} from '../src/data/items.js';
import { MATERIAL_LIST } from '../src/data/lifeSkills.js';
import { SKILLS, SKILLS_MAP } from '../src/data/skills.js';
import { SPECIALIZATION_TREES } from '../src/data/skillTrees.js';
import { CONTROL_CONFIG, STATUS_EFFECT_LIST, STATUS_EFFECTS } from '../src/data/statusEffects.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'exports');
const OUT_FILE = path.join(OUT_DIR, '英雄技能与装备总览.ods');

const MATERIAL_MAP = Object.fromEntries(MATERIAL_LIST.map((m) => [m.id, m]));
const SLOT_MAP = Object.fromEntries(EQUIPMENT_SLOTS.map((s) => [s.id, s]));

// ============================================================================
// 中文文案映射与格式化工具
// ============================================================================

const ROW_LABEL = { front: '前排', mid: '中排', back: '后排' };
const ATTR_LABEL = {
  str: '力量',
  vit: '体质',
  end: '坚韧',
  agi: '敏捷',
  per: '感知',
  spi: '精神',
};
const ELEMENT_LABEL = {
  none: '无',
  ice: '冰',
  fire: '火',
  lightning: '雷',
  water: '水',
};
const DMG_TYPE_LABEL = {
  physical: '物理',
  magic: '法术',
};
const SLOT_LABEL = Object.fromEntries(EQUIPMENT_SLOTS.map((s) => [s.id, s.name]));
const TARGET_LABEL = {
  single_enemy: '敌方单体',
  all_enemies: '敌方全体',
  front_row: '敌方前排',
  back_row_single: '敌方后排单体',
  same_column: '敌方同列',
  chain_enemies: '敌方连锁多体',
  self: '自身',
  single_ally: '友方单体',
  lowest_ally: '血量最低友方',
  debuffed_ally: '带异常友方',
  dead_ally: '阵亡队友',
  all_allies: '友方全体',
  other_allies: '其他队友',
};
const SKILL_TYPE_LABEL = {
  passive: '核心被动',
  active: '主动技能',
  ultimate: '终极技能',
};
const STATUS_CAT_LABEL = {
  buff: '友方增益',
  debuff: '属性减益',
  hard_control: '硬控制',
  soft_control: '软控制',
  dot: '持续伤害',
  hot: '持续治疗',
  elemental_aura: '元素附着',
  special: '特殊机制',
};
const STACK_POLICY_LABEL = {
  refresh: '刷新持续时间',
  stack: '叠加层数并刷新',
  replace: '新效果直接覆盖',
  strongest: '保留最强效果',
  independent: '不同来源独立结算',
};

const POOL_DESC = {
  坚守: '偏重最大生命、双抗、效抗/控抗与冷却，适合坦克与前排承伤流派',
  武斗: '兼顾物理攻击、生命、冷却、暴击与吸血穿透，适合半肉反击与连击节奏',
  强袭: '极致物攻、暴击、暴伤与穿甲，适合高爆发刺杀与多段倾泻',
  秘法: '高法伤、暴击、暴伤与穿透，适合火/雷/冰法系核心爆发',
  术控: '偏重效果命中、控制强度与冷却缩减，适合冻结控场与高频施加异常',
  侵蚀: '偏重法伤、持续伤害加成与效果命中，适合灼烧叠层与 DoT 消耗',
  庇护: '偏重最大生命、护盾强度、双抗与冷却，适合护盾保护与全队减伤',
  复苏: '偏重持续治疗、治疗加成与冷却缩减，适合生命祭司/功能回复流派',
  急救: '偏重高额治疗加成、法伤与冷却抗控，适合圣光主教残血抬血急救',
  咒术: '偏重效果命中、减益强度与冷却缩减，适合诅咒术士全面破防削弱',
  战歌: '偏重增益强度、增益时长与冷却缩减，适合战歌吟游者拉满团队覆盖率',
};

const ARMOR_FAMILY_DESC = {
  重甲: '80% 物抗 + 20% 魔抗配比；主打极限物抗与护盾/控场/DoT 抗性，是前排坦克首选甲系',
  战甲: '60% 物抗 + 40% 魔抗均衡配比；兼顾前中排硬度与回血/控抗/冷却循环，适配斗士与半肉辅助',
  轻甲: '40% 物抗 + 60% 魔抗配比；主打减益抵抗、效果抵抗与受控时长缩减，保障刺客/脆皮稳定出手',
  法袍: '20% 物抗 + 80% 魔抗配比；主打高魔抗、治疗加成与冷却缩减，专为后排法师/治疗/辅助设计',
};

const SLOT_DEFENSE_DESC = {
  armor: '胸甲主属性固定为 100% 最大生命；部位专属防御池含：护盾强度、伤害减免、生命恢复、减益抵抗',
  helm: '头盔主属性按甲系比例分配物抗/魔抗；部位专属防御池含：治疗加成、控制强度、冷却缩减、减益抵抗',
  pants: '腿甲主属性按甲系比例分配物抗/魔抗；部位专属防御池含：受控时长缩减、生命恢复、冷却缩减、减益抵抗',
};

const ACCESSORY_DESC = {
  ring_fire: '物攻型通用戒指（主属性物攻），绑定【强袭】词条池，物理主 C 毕业首选',
  ring_gem: '法伤型通用戒指（主属性法伤），绑定【秘法】词条池，法系主 C 毕业首选',
  ring_plain: '生存型通用戒指（主属性生命），绑定【坚守】词条池，前排坦克/防暴毙首选',
  ring_eternal: '增益辅助戒指（主属性生命），绑定【战歌】词条池，吟游者与团队辅助首选',
  amulet_soul: '爆发输出护符（主属性生命），绑定【强袭】词条池，补足物攻/暴击/暴伤/穿透',
  amulet_pendant: '护盾防守护符（主属性生命），绑定【庇护】词条池，强化生命、护盾强度与双抗',
  amulet_oracle: '控场命中护符（主属性生命），绑定【术控】词条池，强化效命、控强与冷却',
  amulet_necklace: '治疗续航护符（主属性生命），绑定【急救】词条池，强化治疗加成、法伤与抗控',
};

function statName(statId) {
  if (statId === 'healingReceived') return '受疗加成';
  const fromGear = gearAffixes.find((a) => a.stat === statId);
  if (fromGear) return fromGear.label;
  const fromReg = COMBAT_STATS_REGISTRY[statId];
  if (fromReg) return fromReg.shortName || fromReg.name;
  return statId;
}

function statusName(statusId) {
  return STATUS_EFFECTS[statusId]?.name || statusId;
}

function fmtPct(v, decimals = 0) {
  if (!Number.isFinite(v)) return '0%';
  const pct = v * 100;
  const rounded = Number(pct.toFixed(decimals));
  return `${rounded}%`;
}

function fmtInt(v) {
  return Math.round(v).toLocaleString('en-US');
}

function fmtFixedAffix(stat) {
  const val = fixedValue(stat);
  return `${statName(stat)} +${fmtPct(val, 1)}`;
}

function fmtTarget(skill) {
  if (skill.type === 'passive') return '自身常驻';
  return TARGET_LABEL[skill.targetType] || skill.targetType || '-';
}

function fmtDamageElement(skill) {
  if (skill.type === 'passive') {
    const el = ELEMENT_LABEL[skill.element] || '无';
    return el !== '无' ? `被动 · ${el}` : '被动';
  }
  const hasDmg = (skill.damageMultiplier || 0) > 0;
  const hasHeal = (skill.healAtkMultiplier || 0) > 0 || (skill.healMaxHpRatio || 0) > 0 || (skill.hotMultiplier || 0) > 0;
  const hasShield = (skill.shieldAtkMultiplier || 0) > 0 || (skill.shieldMaxHpRatio || 0) > 0;
  const el = skill.element && skill.element !== 'none' ? ` · ${ELEMENT_LABEL[skill.element]}` : '';
  if (hasDmg) return `${DMG_TYPE_LABEL[skill.damageType] || '伤害'}${el}`;
  if (hasHeal) return `治疗${el}`;
  if (hasShield) return `护盾${el}`;
  return `战术辅助${el}`;
}

function fmtSkillCost(skill, ch) {
  if (skill.type === 'passive') return '常驻无消耗';
  const parts = [];
  if (skill.epCost > 0) parts.push(`${skill.epCost} EP`);
  if (skill.resourceCost) {
    const resName = ch?.resourceConfig?.name || '资源';
    if (skill.resourceCost.consumeAll) {
      parts.push(`消耗全部${resName}`);
    } else if (skill.resourceCost.amount > 0) {
      parts.push(`${skill.resourceCost.amount} 点${resName}`);
    }
  }
  return parts.length > 0 ? parts.join(' + ') : '无资源消耗';
}

function fmtSkillGain(skill, ch) {
  if (skill.type === 'passive') return '触发型产资源';
  const parts = [];
  if (skill.epGain > 0) parts.push(`EP +${skill.epGain}`);
  const resName = ch?.resourceConfig?.name || '资源';
  const directGain = skill.resourceGain || 0;
  const effectGains = (skill.effects || [])
    .filter((e) => e.type === 'resource_gain' && e.amount > 0)
    .reduce((sum, e) => sum + e.amount, 0);
  const totalRes = Math.max(directGain, effectGains);
  if (totalRes > 0) parts.push(`${resName} +${totalRes}`);
  return parts.length > 0 ? parts.join(' / ') : '无产出';
}

// ---------- 技能倍率成长（Lv.1 / Lv.5 / Lv.10） ----------
function fmtSkillScaling(skill) {
  if (skill.type === 'passive') {
    const mods = (skill.modifiers || []).map((m) => {
      const val = m.mode === 'pct' || m.value < 1 ? `+${fmtPct(m.value, 1)}` : `+${m.value}`;
      return `${statName(m.stat)} ${val}`;
    });
    return mods.length > 0 ? `常驻属性：${mods.join('、')}` : '纯触发机制（不随技能等级缩放）';
  }

  const m5 = calcSkillLevelMultiplier(5); // 1.24
  const m10 = calcSkillLevelMultiplier(10); // 1.54
  const atkLabel = skill.damageType === 'magic' ? '法伤' : '物攻';
  const lines = [];

  if (skill.damageMultiplier > 0) {
    const base = skill.damageMultiplier;
    if (skill.hits > 1) {
      lines.push(
        `单段：${fmtPct(base)} / ${fmtPct(base * m5)} / ${fmtPct(base * m10)} ${atkLabel} (×${skill.hits}段)`
      );
      lines.push(
        `总倍率：${fmtPct(base * skill.hits)} / ${fmtPct(base * skill.hits * m5)} / ${fmtPct(base * skill.hits * m10)}`
      );
    } else {
      lines.push(
        `直接伤害：${fmtPct(base)} / ${fmtPct(base * m5)} / ${fmtPct(base * m10)} ${atkLabel}`
      );
    }
  }
  if (skill.defScaling > 0) {
    const d = skill.defScaling;
    lines.push(`物抗附加：+${fmtPct(d)} / ${fmtPct(d * m5)} / ${fmtPct(d * m10)} 物抗`);
  }
  if (skill.healAtkMultiplier > 0 || skill.healMaxHpRatio > 0) {
    const p1 = [];
    const p5 = [];
    const p10 = [];
    if (skill.healAtkMultiplier > 0) {
      p1.push(`${fmtPct(skill.healAtkMultiplier)}法伤`);
      p5.push(`${fmtPct(skill.healAtkMultiplier * m5)}法伤`);
      p10.push(`${fmtPct(skill.healAtkMultiplier * m10)}法伤`);
    }
    if (skill.healMaxHpRatio > 0) {
      p1.push(`${fmtPct(skill.healMaxHpRatio, 1)}生命`);
      p5.push(`${fmtPct(skill.healMaxHpRatio * m5, 1)}生命`);
      p10.push(`${fmtPct(skill.healMaxHpRatio * m10, 1)}生命`);
    }
    lines.push(`即时治疗：${p1.join('+')} → ${p5.join('+')} → ${p10.join('+')}`);
  }
  if (skill.hotMultiplier > 0) {
    const h = skill.hotMultiplier;
    const turns = skill.hotTurns || 3;
    const hpExtra = skill.hotMaxHpRatio > 0 ? `+${fmtPct(skill.hotMaxHpRatio, 1)}目标生命` : '';
    lines.push(`持续治疗(${turns}回)：每回 ${fmtPct(h)} / ${fmtPct(h * m5)} / ${fmtPct(h * m10)} 法伤${hpExtra}`);
  }
  if (skill.shieldAtkMultiplier > 0 || skill.shieldMaxHpRatio > 0) {
    const s1 = [];
    const s5 = [];
    const s10 = [];
    if (skill.shieldAtkMultiplier > 0) {
      s1.push(`${fmtPct(skill.shieldAtkMultiplier)}法伤`);
      s5.push(`${fmtPct(skill.shieldAtkMultiplier * m5)}法伤`);
      s10.push(`${fmtPct(skill.shieldAtkMultiplier * m10)}法伤`);
    }
    if (skill.shieldMaxHpRatio > 0) {
      s1.push(`${fmtPct(skill.shieldMaxHpRatio, 1)}生命`);
      s5.push(`${fmtPct(skill.shieldMaxHpRatio * m5, 1)}生命`);
      s10.push(`${fmtPct(skill.shieldMaxHpRatio * m10, 1)}生命`);
    }
    lines.push(`护盾量：${s1.join('+')} → ${s5.join('+')} → ${s10.join('+')}`);
  }

  if (lines.length === 0) {
    return '固定机制技能（升级主要提升关联数值或保持基础强度）';
  }
  return lines.join('\n');
}

// ---------- 技能附带状态与机制完整拆解 ----------
function fmtSkillMechanics(skill, ch) {
  const resName = ch?.resourceConfig?.name || '资源';
  if (skill.type === 'passive') {
    const triggerMap = {
      OnDamageTaken: '受击时触发',
      OnActionStart: '行动开始时触发',
      OnActionEnd: '行动结束时触发',
      OnHit: '命中目标时触发',
      OnHeal: '造成治疗时触发',
      OnStatusApply: '施加状态时触发',
      OnStatusTick: '状态结算时触发',
    };
    const lines = [`• 触发时机：${triggerMap[skill.triggerEvent] || skill.triggerEvent || '常驻生效'}`];
    if (ch?.resourceConfig) {
      lines.push(`• 专属资源：${ch.resourceConfig.name}（上限 ${ch.resourceConfig.max}）— ${ch.resourceConfig.desc}`);
    }
    return lines.join('\n');
  }

  const lines = [];
  for (const e of skill.effects || []) {
    if (e.type === 'damage') {
      const sub = [];
      if (e.armorPen > 0) sub.push(`无视 ${fmtPct(e.armorPen)} 防御/魔抗`);
      if (e.bonusPerResource > 0) sub.push(`每消耗 1 点${resName}额外 +${fmtPct(e.bonusPerResource, 1)} 倍率`);
      if (e.scaleByStatusId && e.bonusPerStatusStack > 0) {
        const sLabel = statusName(e.scaleByStatusId);
        const action = e.consumeStatusOnHit ? '引爆并消耗' : '依据目标层数';
        sub.push(`${action}【${sLabel}】，每层额外 +${fmtPct(e.bonusPerStatusStack)} 倍率`);
      }
      if (e.scaleWithDotBonus) sub.push('享受「持续伤害加成」属性增幅');
      if (e.executeThreshold > 0 && e.executeExtraMul > 0) {
        sub.push(`斩杀判定：目标生命 < ${fmtPct(e.executeThreshold)} 时额外 +${fmtPct(e.executeExtraMul)} 倍率`);
      }
      if (e.chainTargets > 0) {
        sub.push(`连锁弹射：额外弹射最多 ${e.chainTargets} 个目标，每次衰减 ${fmtPct(e.chainDecay || 0.15)}`);
      }
      if (e.shieldBreakRatio > 0) {
        sub.push(`破盾特效：直接削减目标当前护盾 ${fmtPct(e.shieldBreakRatio)}`);
      }
      if (sub.length > 0) lines.push(`• 伤害特性：${sub.join('；')}`);
    } else if (e.type === 'multi_hit_damage') {
      const sub = [`基础 ${e.hits} 段独立判定伤害与暴击`];
      if (e.extraHitsPerResource > 0) sub.push(`每消耗 1 点${resName}增加 ${e.extraHitsPerResource} 段攻击`);
      if (e.lastHitArmorPen > 0) sub.push(`终段附带 ${fmtPct(e.lastHitArmorPen)} 穿透`);
      if (e.lastHitMulBonus > 0) sub.push(`终段额外 +${fmtPct(e.lastHitMulBonus)} 倍率`);
      lines.push(`• 多段连击：${sub.join('；')}`);
    } else if (e.type === 'apply_status') {
      const cfg = STATUS_EFFECTS[e.statusId];
      const sLabel = cfg?.name || e.statusId;
      const chanceText = e.guaranteed
        ? '必定生效'
        : `基础概率 ${fmtPct(e.baseChance ?? cfg?.baseChance ?? 1)}`;
      const stacksText = e.stacks > 1 ? ` ×${e.stacks}层` : '';
      const durText = `${e.duration ?? cfg?.duration ?? 2}回合`;
      const extra = [];
      if (e.consumeStatusId) {
        extra.push(
          `消耗最多 ${e.consumeMaxStacks || 3} 层【${statusName(e.consumeStatusId)}】，每层概率 +${fmtPct(e.bonusChancePerConsumedStack || 0)}`
        );
      }
      if (e.value > 0) extra.push(`幅度 ${fmtPct(e.value)}`);
      if (e.effectResistAdd > 0 || e.controlResistAdd > 0) {
        extra.push(`效抗 +${fmtPct(e.effectResistAdd || 0)}、控抗 +${fmtPct(e.controlResistAdd || 0)}`);
      }
      const extraStr = extra.length > 0 ? `（${extra.join('，')}）` : '';
      lines.push(`• 施加状态：【${sLabel}】${stacksText}，${chanceText}，持续 ${durText}${extraStr}`);
    } else if (e.type === 'spread_status') {
      const sLabel = e.statusId ? `【${statusName(e.statusId)}】` : '已有负面减益';
      const capStr = e.maxStacksToCopy ? `最多复制 ${e.maxStacksToCopy} 层，` : '';
      const durStr = e.durationCap ? `持续上限 ${e.durationCap} 回合` : e.duration ? `持续 ${e.duration} 回合` : '';
      const fbStr = e.fallbackStacks ? `（无层数时保底施加 ${e.fallbackStacks} 层）` : '';
      lines.push(`• 状态扩散：将${sLabel}扩散至最多 ${e.maxTargets || 2} 名其他敌方，${capStr}${durStr}${fbStr}`);
    } else if (e.type === 'dispel_status') {
      const sideText = e.targetScope === 'self' ? '自身' : e.side === 'enemy' ? '敌方增益' : '友方负面状态';
      lines.push(`• 状态驱散：驱散${sideText}，最多 ${e.maxCount || 1} 个可驱散状态`);
    } else if (e.type === 'taunt') {
      lines.push(`• 强制嘲讽：强制目标锁定自身 ${e.duration || 2} 回合（受控强/控抗影响）`);
    } else if (e.type === 'damage_redirect') {
      const scope = e.targetScope === 'all_allies' ? '全队' : '受庇护队友';
      lines.push(`• 伤害分担：为${scope}分担 ${fmtPct(e.ratio || 0.5)} 可分担伤害，持续 ${e.duration || 2} 回合（不递归）`);
    } else if (e.type === 'damage_reduction') {
      const who = e.selfOnly ? '自身' : '目标';
      lines.push(`• 伤害减免：${who}受到伤害降低 ${fmtPct(e.value || 0)}，持续 ${e.duration || 2} 回合`);
    } else if (e.type === 'damage_amplification') {
      const once = e.consumeOnAttack ? '（下次主动攻击触发后消耗）' : '';
      lines.push(`• 增伤强化：伤害提高 +${fmtPct(e.value || 0)}，持续 ${e.duration || 2} 回合${once}`);
    } else if (e.type === 'stat_buff') {
      if (e.mode === 'extend_all') {
        lines.push(`• 延长增益：延长目标所有普通增益持续时间 +${e.extraTurns || 1} 回合`);
      } else {
        const val = e.pct ?? e.flat ?? e.value ?? 0;
        const once = e.consumeOnAttack ? '（下次攻击后消耗）' : '';
        lines.push(`• 属性增益：${statName(e.stat)} +${fmtPct(val, 1)}，持续 ${e.duration || 2} 回合${once}`);
      }
    } else if (e.type === 'stat_debuff') {
      if (e.mode === 'spread_all') {
        lines.push('• 减益扩散：将目标身上已有的全部基础属性削弱扩散至其他存活敌方（不递归）');
      } else {
        const val = Math.abs(e.pct ?? e.flat ?? e.value ?? 0);
        lines.push(`• 属性削弱：目标 ${statName(e.stat)} -${fmtPct(val, 1)}，持续 ${e.duration || 2} 回合`);
      }
    } else if (e.type === 'counter_attack') {
      lines.push(`• 反击姿态：${e.duration || 2} 回合内反击最多 ${e.charges || 2} 次直击，造成 ${fmtPct(e.multiplier || 1)} 物攻（不递归）`);
    } else if (e.type === 'follow_up_attack') {
      const scope = e.primaryTargetOnly ? '对主目标' : '对受击目标';
      lines.push(`• 追加攻击：${scope}追加 1 次 ${fmtPct(e.multiplier || 0.8)} 倍率攻击（每次行动限 1 次）`);
    } else if (e.type === 'heal') {
      const sub = [];
      if (e.bonusPerResource > 0) sub.push(`每点${resName}额外 +${fmtPct(e.bonusPerResource)} 治疗`);
      if (e.bonusMaxHpRatioPerResource > 0) sub.push(`每点${resName}额外回复 ${fmtPct(e.bonusMaxHpRatioPerResource, 2)} 最大生命`);
      if (sub.length > 0) lines.push(`• 治疗加成：${sub.join('；')}`);
    } else if (e.type === 'heal_over_time') {
      if (e.mode === 'spread') {
        lines.push(`• 持续治疗扩散：将持续治疗复制给另一名队友（无源时施加 ${fmtPct(e.casterMagicAtkMultiplier || 0.7)} 法伤 × ${e.duration || 3} 回）`);
      } else if (e.mode === 'bloom') {
        lines.push(`• 提前绽放：立即结算目标剩余持续治疗总量的 ${fmtPct(e.bloomRatio || 0.7)} 并移除该持续治疗`);
      } else if (e.mode === 'extend') {
        lines.push(`• 续疗延长：全队现有持续治疗持续时间 +${e.extraTurns || 1} 回合（无续疗时补发基础治疗）`);
      }
    } else if (e.type === 'shield') {
      const scope = e.targetScope === 'all_allies' ? '全队' : '目标';
      lines.push(`• 护盾持续：为${scope}提供持续 ${e.duration || 3} 回合的吸收护盾（受「护盾强度」加成）`);
    } else if (e.type === 'revive') {
      lines.push(`• 战地复活：复活 1 名阵亡队友并恢复 ${fmtPct(e.hpRatio || 0.25)} 最大生命（每场战斗限 1 次）`);
    } else if (e.type === 'death_prevention') {
      lines.push(`• 免死庇护：持续 ${e.duration || 2} 回合，抵挡 1 次致命伤害并保底留血（每场战斗每名角色限 1 次）`);
    } else if (e.type === 'energy_gain') {
      lines.push(`• 终极充能：使目标立即获得 +${e.amount || 0} 点终极能量 EP`);
    } else if (e.type === 'cooldown_reduce') {
      lines.push(`• 冷却缩减：减少目标 ${e.maxSkills || 1} 个普通技能剩余冷却 -${e.turns || 1} 回合`);
    }
  }

  return lines.length > 0 ? lines.join('\n') : '• 基础直接效果（无附加异常或复杂状态）';
}

// ---------- 自动反查：每个技能对应的技能树强化节点 ----------
function buildSkillToTreeMap() {
  const map = new Map();
  for (const [charId, nodes] of Object.entries(SPECIALIZATION_TREES)) {
    for (const n of nodes) {
      const linkedIds = new Set();
      for (const eff of n.effects || []) {
        if (Array.isArray(eff.skillIds)) eff.skillIds.forEach((id) => linkedIds.add(id));
        if (eff.passiveId) linkedIds.add(eff.passiveId);
      }
      for (const sid of linkedIds) {
        if (!map.has(sid)) map.set(sid, []);
        map.get(sid).push(`【${n.branchLabel}·T${n.tier} ${n.name}】${n.desc}`);
      }
    }
  }
  return map;
}

const SKILL_TREE_LINK_MAP = buildSkillToTreeMap();

// ---------- 技能树节点 1~3 阶结构化效果拆解 ----------
const TREE_EFFECT_LABEL = {
  stat_modifier: '常驻属性',
  skill_multiplier: '技能伤害倍率',
  skill_cooldown: '技能冷却缩减',
  resource_gain: '职业资源获取',
  resource_cost: '职业资源消耗',
  extra_hits: '追加攻击段数',
  heal_multiplier: '治疗倍率',
  shield_multiplier: '护盾倍率',
  buff_strength: '增益幅度',
  buff_duration: '增益持续回合',
  debuff_strength: '减益幅度',
  passive_modifier: '核心被动机制',
  status_apply_chance: '状态基础命中率',
  status_duration: '状态持续回合',
  status_max_stacks: '状态叠加上限',
  status_stack_gain: '状态叠加层数',
  status_damage: '持续伤害倍率',
  status_consumption_bonus: '引爆/消耗增伤',
  status_dispel_count: '驱散数量',
  status_spread_count: '扩散目标/层数',
  control_power: '控制强度',
  control_resist: '控制抵抗',
  dot_multiplier: '持续伤害总倍率',
  hot_multiplier: '持续治疗总倍率',
  status_trigger_modifier: '状态触发特效',
};

function fmtTreeNodeEffects(node) {
  const maxRank = node.maxRank || 3;
  const lines = [];
  for (const e of node.effects || []) {
    const targetSkills = Array.isArray(e.skillIds)
      ? e.skillIds.map((id) => SKILLS_MAP[id]?.name || id).join('/')
      : '';
    const prefix = targetSkills ? `【${targetSkills}】` : '';
    const v1 = e.valuePerRank ?? 0;
    const vMax = v1 * maxRank;

    if (e.type === 'stat_modifier') {
      const unit = e.mode === 'pct' || Math.abs(v1) < 1 ? fmtPct(v1, 1) : String(v1);
      const unitMax = e.mode === 'pct' || Math.abs(v1) < 1 ? fmtPct(vMax, 1) : String(vMax);
      lines.push(`• ${statName(e.stat)}：每阶 +${unit}（满阶 +${unitMax}）`);
    } else if (['skill_cooldown', 'buff_duration', 'status_duration', 'status_max_stacks', 'status_stack_gain', 'status_dispel_count', 'status_spread_count', 'extra_hits', 'resource_gain', 'resource_cost'].includes(e.type)) {
      const label = TREE_EFFECT_LABEL[e.type] || e.type;
      const sign = v1 < 0 ? '' : '+';
      const maxRounded = Math.round(vMax);
      lines.push(`• ${prefix}${label}：每阶 ${sign}${v1}（满阶 ${maxRounded >= 0 ? '+' : ''}${maxRounded}）`);
    } else if (e.type === 'passive_modifier' || e.type === 'status_trigger_modifier') {
      const label = TREE_EFFECT_LABEL[e.type];
      const valText = Math.abs(v1) < 1 && v1 !== 0 ? `${fmtPct(v1, 1)} → 满阶 ${fmtPct(vMax, 1)}` : `${v1} → 满阶 ${Math.round(vMax)}`;
      lines.push(`• ${prefix}${label}（${valText}）`);
    } else {
      const label = TREE_EFFECT_LABEL[e.type] || e.type;
      lines.push(`• ${prefix}${label}：每阶 +${fmtPct(v1, 1)}（满阶 +${fmtPct(vMax, 1)}）`);
    }
  }
  return lines.join('\n') || '-';
}

// ---------- 装备数值预览计算（严格复用 mainMods 逻辑） ----------
function calcTemplatePrimaryPreview(t, itemLevel, rarityIdx, enhanceLv = 0) {
  const slotCfg = SLOT_MAP[t.slot];
  const rarity = ITEM_RARITIES[rarityIdx];
  const scale = Math.pow(slotCfg.scalePerLevel, Math.max(0, itemLevel - 1)) * rarity.statMul;
  const enhanceMul = 1 + enhanceLv * ENHANCE_CONFIG.PRIMARY_BONUS_PER_LEVEL;
  return Object.entries(t.shares)
    .map(([stat, share]) => {
      const raw = Math.max(1, Math.round((t.base ?? slotCfg.baseValue) * share * scale));
      const finalVal = Math.round(raw * enhanceMul);
      return `${statName(stat)} ${fmtInt(finalVal)}`;
    })
    .join(' + ');
}

function fmtPoolWithRanges(affixList) {
  return affixList
    .map((a) => `${a.label}(${fmtPct(a.min * 0.97, 1)}~${fmtPct(a.max * 1.33, 1)})`)
    .join('、');
}

function getArmorFamiliesForHero(ch) {
  const families = new Set();
  for (const t of templates) {
    if (t.family && canWear({ templateId: t.id }, ch)) families.add(t.family);
  }
  return [...families].join(' / ');
}

function getHeroWeapons(characterId) {
  return templates.filter((t) => t.slot === 'weapon' && t.owner === characterId);
}

// ============================================================================
// 构建 7 张详尽且简易可读的工作表
// ============================================================================

const todayStr = new Date().toISOString().slice(0, 10);

function cell(v, style = 'c_text', type = 'string') {
  return { v, style, type };
}
function numCell(v, style = 'c_num') {
  return { v: Number(v), style, type: 'float' };
}

function roleStyle(role) {
  if (role === 'tank') return 'b_tank';
  if (role === 'physical_dps') return 'b_phys';
  if (role === 'magic_dps') return 'b_magic';
  if (role === 'healer') return 'b_heal';
  return 'b_supp';
}

function skillTypeStyle(type) {
  if (type === 'passive') return 'b_passive';
  if (type === 'ultimate') return 'b_ult';
  return 'b_active';
}

function statusCatStyle(cat) {
  if (cat === 'hard_control') return 'b_phys';
  if (cat === 'soft_control') return 'b_ult';
  if (cat === 'dot') return 'b_fixed';
  if (cat === 'debuff') return 'b_acc';
  if (cat === 'elemental_aura') return 'b_tank';
  if (cat === 'hot' || cat === 'buff') return 'b_heal';
  return 'b_passive';
}

function rarityStyle(rarityId) {
  return {
    common: 'r_common',
    uncommon: 'r_uncommon',
    rare: 'r_rare',
    epic: 'r_epic',
    legendary: 'r_legendary',
  }[rarityId] || 'c_center';
}

// ---------- Sheet 1: 英雄总览 ----------
function buildHeroesSheet() {
  const headers = [
    '英雄名称',
    '职业定位',
    '伤害 / 元素',
    '推荐站位',
    '获取方式',
    '专属资源',
    '可穿护甲',
    '推荐加点',
    'Lv.1 初始属性',
    'Lv.20 裸装参考',
    'Lv.50 裸装参考',
    '角色定位与核心机制',
    '核心被动详解',
    '三条流派 & 专属武器',
  ];
  const colWidths = [2.9, 2.5, 2.5, 1.9, 2.3, 3.2, 2.5, 3.3, 5.5, 5.5, 5.7, 6.8, 7.6, 7.2];

  const fmtLvStats = (ch, lv) => {
    const k = lv - 1;
    const hp = Math.round(ch.baseStats.maxHp + ch.growth.maxHp * k);
    const atk = Math.round(ch.baseStats.atk + ch.growth.atk * k);
    const matk = Math.round(ch.baseStats.magicAtk + ch.growth.magicAtk * k);
    const def = Math.round(ch.baseStats.def + ch.growth.def * k);
    const mdef = Math.round(ch.baseStats.magicDef + ch.growth.magicDef * k);
    const extra = lv === 1 ? `\n暴击 ${fmtPct(ch.baseStats.critRate)} / 暴伤 ${fmtPct(ch.baseStats.critDmg)}` : '';
    return `生命 ${fmtInt(hp)}｜物攻 ${fmtInt(atk)}｜法伤 ${fmtInt(matk)}\n物抗 ${fmtInt(def)}｜魔抗 ${fmtInt(mdef)}${extra}`;
  };

  const rows = CHARACTER_LIST.map((ch, idx) => {
    const z = idx % 2 === 1 ? '_alt' : '';
    const passiveSkill = SKILLS_MAP[ch.passiveId];
    const isStarter = INITIAL_CHARACTER_IDS.includes(ch.id);
    const dmgEl = `${DMG_TYPE_LABEL[ch.damageType] || ''}${ch.element && ch.element !== 'none' ? ` · ${ELEMENT_LABEL[ch.element]}` : ''}`;
    const resStr = ch.resourceConfig ? `${ch.resourceConfig.name} (上限${ch.resourceConfig.max})` : '无';
    const statPrio = (ch.statPriority || []).map((k) => ATTR_LABEL[k] || k).join(' > ');
    const weaponsStr = getHeroWeapons(ch.id)
      .map((w) => `• ${w.branch}：${w.name}（${fmtFixedAffix(w.fixed)}）`)
      .join('\n');

    return [
      cell(ch.name, `c_bold${z}`),
      cell(ch.roleLabel, roleStyle(ch.role)),
      cell(dmgEl, `c_center${z}`),
      cell(ROW_LABEL[ch.preferredRow] || ch.preferredRow, `c_center${z}`),
      cell(isStarter ? '开局自带' : '招募 / 抽卡', isStarter ? 'b_starter' : `c_center${z}`),
      cell(resStr, `c_center${z}`),
      cell(getArmorFamiliesForHero(ch), `c_center${z}`),
      cell(statPrio, `c_center${z}`),
      cell(fmtLvStats(ch, 1), `c_text${z}`),
      cell(fmtLvStats(ch, 20), `c_text${z}`),
      cell(fmtLvStats(ch, 50), `c_text${z}`),
      cell(`${ch.description}\n${ch.mechanicSummary}`, `c_text${z}`),
      cell(`【${passiveSkill?.name || ''}】\n${passiveSkill?.desc || ''}`, `c_text${z}`),
      cell(weaponsStr, `c_text${z}`),
    ];
  });

  return {
    name: '英雄总览',
    title: '放置 RPG V8.0 — 12 固定英雄总览与成长参考',
    subtitle: `更新日期：${todayStr} ｜ 含 Lv.1/20/50 裸装属性参考（未含自由加点/装备/技能树）、核心被动与 3 条流派专属武器`,
    headers,
    colWidths,
    rows,
    freezeCols: 1,
    freezeRows: 3,
    autoFilter: true,
  };
}

// ---------- Sheet 2: 英雄技能详解 ----------
function buildSkillsSheet() {
  const headers = [
    '英雄',
    '技能类别',
    '技能名称',
    '解锁等级',
    '目标范围',
    '伤害 / 元素',
    '冷却(回)',
    '资源 / EP 消耗',
    '能量 / 资源产出',
    '倍率成长 (Lv.1 / Lv.5 / Lv.10)',
    '状态与特殊机制明细',
    '技能树联动强化',
    '完整技能介绍',
  ];
  const colWidths = [2.8, 2.3, 3.2, 2.0, 2.8, 2.5, 2.0, 3.2, 3.3, 6.2, 8.8, 8.2, 8.4];

  const rows = [];
  CHARACTER_LIST.forEach((ch, heroIdx) => {
    const z = heroIdx % 2 === 1 ? '_alt' : '';
    const orderedIds = [ch.passiveId, ...ch.activeSkillIds, ...ch.ultimateSkillIds];
    for (const sid of orderedIds) {
      const s = SKILLS_MAP[sid];
      if (!s) continue;
      const cdCell =
        s.type === 'passive'
          ? cell('-', `c_center${z}`)
          : s.type === 'ultimate'
            ? cell('无(耗100EP)', `c_center${z}`)
            : numCell(s.cooldownTurns ?? 0, `c_num${z}`);

      const treeLinks = SKILL_TREE_LINK_MAP.get(s.id);
      const treeText = treeLinks && treeLinks.length > 0 ? treeLinks.join('\n') : '无特定技能节点（受通用属性/流派加成）';

      rows.push([
        cell(ch.name, `c_bold${z}`),
        cell(SKILL_TYPE_LABEL[s.type] || s.type, skillTypeStyle(s.type)),
        cell(s.name, `c_bold${z}`),
        numCell(s.unlockLevel ?? 1, `c_num${z}`),
        cell(fmtTarget(s), `c_center${z}`),
        cell(fmtDamageElement(s), `c_center${z}`),
        cdCell,
        cell(fmtSkillCost(s, ch), `c_center${z}`),
        cell(fmtSkillGain(s, ch), `c_center${z}`),
        cell(fmtSkillScaling(s), `c_text${z}`),
        cell(fmtSkillMechanics(s, ch), `c_text${z}`),
        cell(treeText, `c_text${z}`),
        cell(s.desc || '', `c_text${z}`),
      ]);
    }
  });

  return {
    name: '英雄技能详解',
    title: '全英雄 108 技能完整拆解（倍率成长 · 状态机制 · 技能树联动）',
    subtitle: `说明：技能等级 Lv.1~10 每级基础倍率 +6%（Lv.5 = 124%，Lv.10 = 154%）；普攻 +${EP_CONSTANTS.GAIN_BASIC} EP，主动技能 +${EP_CONSTANTS.GAIN_SKILL} EP，防御 +${EP_CONSTANTS.GAIN_DEFEND} EP，终极技消耗 ${EP_CONSTANTS.ULTIMATE_COST} EP`,
    headers,
    colWidths,
    rows,
    freezeCols: 3,
    freezeRows: 3,
    autoFilter: true,
  };
}

// ---------- Sheet 3: 技能树流派 ----------
function buildSkillTreesSheet() {
  const headers = [
    '英雄',
    '流派分支',
    '分支定位说明',
    '配套专属武器',
    '层级',
    '解锁等级',
    '前置节点',
    '节点名称',
    '每阶 → 满阶(3阶) 数值拆解',
    '节点完整效果说明',
  ];
  const colWidths = [2.8, 2.2, 6.2, 3.0, 2.2, 2.0, 2.8, 3.0, 7.6, 8.6];

  const rows = [];
  CHARACTER_LIST.forEach((ch, heroIdx) => {
    const z = heroIdx % 2 === 1 ? '_alt' : '';
    const nodes = SPECIALIZATION_TREES[ch.id] || [];
    const nodeById = Object.fromEntries(nodes.map((n) => [n.id, n]));
    const weaponByBranch = Object.fromEntries(getHeroWeapons(ch.id).map((w) => [w.branch, w.name]));

    for (const n of nodes) {
      const tierLabel = n.isCapstone ? `T${n.tier} 核心` : `T${n.tier}`;
      const prereqNames = (n.prerequisites || [])
        .map((pid) => `${nodeById[pid]?.name || pid}(3/3)`)
        .join('、') || '无';

      rows.push([
        cell(ch.name, `c_bold${z}`),
        cell(n.branchLabel || n.branchId, `c_center${z}`),
        cell(n.branchDesc || '', `c_text${z}`),
        cell(weaponByBranch[n.branchLabel] || '-', `c_center${z}`),
        cell(tierLabel, n.isCapstone ? 'b_ult' : `c_center${z}`),
        numCell(n.requiredLevel ?? n.unlockLevel ?? 10, `c_num${z}`),
        cell(prereqNames, `c_center${z}`),
        cell(n.name, `c_bold${z}`),
        cell(fmtTreeNodeEffects(n), `c_text${z}`),
        cell(n.desc || '', `c_text${z}`),
      ]);
    }
  });

  return {
    name: '技能树流派',
    title: '全英雄职业技能树详解（12 英雄 × 3 流派 × 5 阶 = 180 节点）',
    subtitle: '规则：Lv.10 解锁并获得 5 点，之后每 +2 级 +1 点，上限 30 点（单分支满点 15 点，完整树 45 点空间，强制流派构筑取舍）',
    headers,
    colWidths,
    rows,
    freezeCols: 2,
    freezeRows: 3,
    autoFilter: true,
  };
}

// ---------- Sheet 4: 武器详解 ----------
function buildWeaponsSheet() {
  const headers = [
    '专属英雄',
    '职业定位',
    '对应流派',
    '武器名称',
    '主属性参考（普通Lv.1 / 精良Lv.20 / 传说Lv.50 / 传说Lv.50+20）',
    '固有词条（必带且洗练保留）',
    '副词条池',
    '高权重副词条 (×3，首条保底) 及优秀~传说区间',
    '普通权重副词条 (×1) 及优秀~传说区间',
    '流派契合与配装建议',
    '打造材料与获取方式',
  ];
  const colWidths = [2.8, 2.4, 2.2, 2.9, 7.6, 4.0, 2.1, 7.4, 7.0, 8.0, 5.8];

  const rows = [];
  const wpnMats = SLOT_CRAFT_MATERIALS.weapon;
  const matStr = `基础：${MATERIAL_MAP[wpnMats.basic]?.name}｜高阶：${MATERIAL_MAP[wpnMats.advanced]?.name}\n高阶配方额外需精炼晶石 / 深海晶核；大关精英掉落（队内可穿戴偏好 70%）或工坊指定模板打造`;

  CHARACTER_LIST.forEach((ch, heroIdx) => {
    const z = heroIdx % 2 === 1 ? '_alt' : '';
    const heroWeapons = getHeroWeapons(ch.id);
    const treeNodes = SPECIALIZATION_TREES[ch.id] || [];

    for (const w of heroWeapons) {
      const cands = candidates(w);
      const high = cands.filter((c) => c.weight === 3);
      const normal = cands.filter((c) => c.weight !== 3);
      const branchNode = treeNodes.find((n) => n.branchLabel === w.branch);

      const mainPreview = [
        `• 普通 Lv.1：${calcTemplatePrimaryPreview(w, 1, 0, 0)}`,
        `• 精良 Lv.20：${calcTemplatePrimaryPreview(w, 20, 2, 0)}`,
        `• 传说 Lv.50：${calcTemplatePrimaryPreview(w, 50, 4, 0)}`,
        `• 传说 Lv.50 (+20)：${calcTemplatePrimaryPreview(w, 50, 4, 20)}`,
      ].join('\n');

      const synergyText = [
        `• 专属适配【${w.branch}】流派：${branchNode?.branchDesc || ''}`,
        `• 固有词条「${fmtFixedAffix(w.fixed)}」直接补足该流派核心属性，洗练与融合均永久保留`,
        `• 词条池【${w.pool}】：${POOL_DESC[w.pool] || ''}`,
      ].join('\n');

      rows.push([
        cell(ch.name, `c_bold${z}`),
        cell(ch.roleLabel, roleStyle(ch.role)),
        cell(w.branch, `c_center${z}`),
        cell(w.name, `c_bold${z}`),
        cell(mainPreview, `c_text${z}`),
        cell(fmtFixedAffix(w.fixed), 'b_fixed'),
        cell(w.pool, `c_center${z}`),
        cell(fmtPoolWithRanges(high) || '-', `c_text${z}`),
        cell(fmtPoolWithRanges(normal) || '-', `c_text${z}`),
        cell(synergyText, `c_text${z}`),
        cell(matStr, `c_text${z}`),
      ]);
    }
  });

  return {
    name: '武器详解',
    title: '全英雄 36 把专属武器详解（成长数值 · 固有词条 · 副词条区间 · 流派配装）',
    subtitle: '说明：武器每装等 ×1.13 成长，掉落含 0.90~1.12 浮动（锻造 0.95~1.14），强化每级主属性 +12%（+20 为 3.4 倍）；仅限专属英雄穿戴',
    headers,
    colWidths,
    rows,
    freezeCols: 4,
    freezeRows: 3,
    autoFilter: true,
  };
}

// ---------- Sheet 5: 防具与饰品详解 ----------
function buildArmorAndAccessoriesSheet() {
  const headers = [
    '大类 / 甲系',
    '部位',
    '装备名称',
    '可穿戴英雄',
    '主属性构成与参考数值（普通Lv.1 / 精良Lv.20 / 传说Lv.50）',
    '特色偏好 / 词条池',
    '高权重副词条 (×3) 及区间',
    '全部可随机副词条',
    '部位特色与配装说明',
    '打造所需材料',
  ];
  const colWidths = [2.8, 2.0, 2.9, 6.2, 7.6, 3.6, 6.8, 7.6, 8.2, 4.6];

  const nonWeapons = templates.filter((t) => t.slot !== 'weapon');
  const rows = nonWeapons.map((t, idx) => {
    const z = idx % 2 === 1 ? '_alt' : '';
    const slotCfg = SLOT_MAP[t.slot];
    const categoryLabel = t.family ? `防具 · ${t.family}` : `饰品 · ${SLOT_LABEL[t.slot]}`;
    const wearableHeroes = CHARACTER_LIST.filter((ch) => canWear({ templateId: t.id }, ch));
    const wearableText =
      wearableHeroes.length === CHARACTER_LIST.length
        ? '全英雄通用（全部 12 名英雄均可穿戴）'
        : `${wearableHeroes.map((ch) => ch.name).join('、')}（共 ${wearableHeroes.length} 人）`;

    const shareSummary = Object.entries(t.shares)
      .map(([st, sh]) => `${statName(st)}${sh < 1 ? fmtPct(sh, 0) : ''}`)
      .join(' + ');
    const mainPreview = [
      `构成：${shareSummary}（成长 ×${slotCfg.scalePerLevel}/级）`,
      `• 普通 Lv.1：${calcTemplatePrimaryPreview(t, 1, 0, 0)}`,
      `• 精良 Lv.20：${calcTemplatePrimaryPreview(t, 20, 2, 0)}`,
      `• 传说 Lv.50：${calcTemplatePrimaryPreview(t, 50, 4, 0)}`,
    ].join('\n');

    const cands = candidates(t);
    const high = cands.filter((c) => c.weight === 3);
    const allCands = cands.map((c) => c.label).join('、');
    const prefText = t.extra
      ? `偏好词条(×3)\n${statName(t.extra)}`
      : t.pool
        ? `词条池\n${t.pool}`
        : '-';

    let detailDesc = '';
    if (t.family) {
      detailDesc = [
        `• 甲系特点：${ARMOR_FAMILY_DESC[t.family] || ''}`,
        `• 部位机制：${SLOT_DEFENSE_DESC[t.slot] || ''}`,
        `• 本件特色：随机副词条时【${statName(t.extra)}】拥有 3 倍抽取权重（不强制保底，便于追求极限词条）`,
      ].join('\n');
    } else {
      detailDesc = [
        `• 定位说明：${ACCESSORY_DESC[t.id] || ''}`,
        `• 词条池【${t.pool}】：${POOL_DESC[t.pool] || ''}`,
        `• 抽取规则：首条战斗副词条必出高权重(×3)词条，且全英雄通用可灵活跨职业调配`,
      ].join('\n');
    }

    const matCfg = SLOT_CRAFT_MATERIALS[t.slot];
    const matText = matCfg
      ? `基础：${MATERIAL_MAP[matCfg.basic]?.name}\n高阶：${MATERIAL_MAP[matCfg.advanced]?.name}\n高阶档另需精炼晶石/深海晶核`
      : '-';

    return [
      cell(categoryLabel, t.family ? 'b_armor' : 'b_acc'),
      cell(SLOT_LABEL[t.slot] || t.slot, `c_center${z}`),
      cell(t.name, `c_bold${z}`),
      cell(wearableText, `c_text${z}`),
      cell(mainPreview, `c_text${z}`),
      cell(prefText, `c_center${z}`),
      cell(fmtPoolWithRanges(high) || '-', `c_text${z}`),
      cell(allCands, `c_text${z}`),
      cell(detailDesc, `c_text${z}`),
      cell(matText, `c_text${z}`),
    ];
  });

  return {
    name: '防具与饰品详解',
    title: '防具（4 大甲系 × 3 部位 = 12 件）与饰品（4 戒指 + 4 护符 = 8 件）详解',
    subtitle: '说明：防具副词条统一取自「通用防御 6 项 + 部位专属 4 项」，本件偏好词条权重 ×3；饰品首条战斗词条保底高权重',
    headers,
    colWidths,
    rows,
    freezeCols: 3,
    freezeRows: 3,
    autoFilter: true,
  };
}

// ---------- Sheet 6: 异常状态与机制字典 ----------
function buildStatusDictionarySheet() {
  const headers = [
    '状态名称',
    '分类',
    '所属元素',
    '基础概率',
    '默认持续',
    '上限 / 叠加策略',
    '可驱散',
    '效命 / 控强判定',
    '状态效果与数值说明',
    '关联英雄与技能',
  ];
  const colWidths = [2.8, 2.4, 2.0, 2.2, 2.2, 4.0, 1.9, 4.2, 8.6, 8.0];

  // 反查哪些技能直接施加/消耗/扩散该状态
  const statusUsageMap = new Map();
  const addUsage = (statusId, label) => {
    if (!statusId) return;
    if (!statusUsageMap.has(statusId)) statusUsageMap.set(statusId, new Set());
    statusUsageMap.get(statusId).add(label);
  };
  for (const ch of CHARACTER_LIST) {
    const sids = [ch.passiveId, ...ch.activeSkillIds, ...ch.ultimateSkillIds];
    for (const sid of sids) {
      const s = SKILLS_MAP[sid];
      if (!s) continue;
      for (const e of s.effects || []) {
        if (e.statusId) addUsage(e.statusId, `${ch.name}·${s.name}`);
        if (e.consumeStatusId) addUsage(e.consumeStatusId, `${ch.name}·${s.name}(消耗)`);
        if (e.scaleByStatusId) addUsage(e.scaleByStatusId, `${ch.name}·${s.name}(联动)`);
        if (e.type === 'taunt') addUsage('taunt', `${ch.name}·${s.name}`);
        if (e.type === 'heal_over_time') addUsage('heal_over_time', `${ch.name}·${s.name}`);
      }
    }
  }

  const rows = STATUS_EFFECT_LIST.map((st, idx) => {
    const z = idx % 2 === 1 ? '_alt' : '';
    const checkFlags = [];
    if (st.affectedByEffectHit) checkFlags.push('效命');
    if (st.affectedByEffectResist) checkFlags.push('效抗');
    if (st.affectedByControlPower) checkFlags.push('控强');
    if (st.affectedByControlResist) checkFlags.push('控抗');
    const checkStr = checkFlags.length > 0 ? `受 ${checkFlags.join(' / ')} 影响` : '必中（不吃抵抗）';

    const effDetail = (st.effects || [])
      .map((e) => {
        if (e.type === 'skip_action') return '跳过目标下一次正常行动';
        if (e.type === 'dot') return `每回合开始造成 ${fmtPct(e.baseMultiplier)} ${DMG_TYPE_LABEL[e.damageType] || ''}伤害 × 层数`;
        if (e.type === 'dmg_dealt_down') return `造成伤害降低 ${fmtPct(e.value)}`;
        if (e.type === 'dmg_taken_up') return `受到伤害提高 ${fmtPct(e.value)}`;
        if (e.type === 'healing_received_down') return `受到治疗降低 ${fmtPct(e.value)}`;
        if (e.type === 'stat_debuff') return `${statName(e.stat)} 降低 ${fmtPct(e.value)}`;
        if (e.type === 'stat_buff') return `${statName(e.stat)} 提高 ${fmtPct(e.value)}`;
        if (e.type === 'damage_reduction') return `受到伤害降低 ${fmtPct(e.value)}`;
        if (e.type === 'damage_amplification') return `造成伤害提高 ${fmtPct(e.value)}`;
        if (e.type === 'resist_buff') return `效抗 +${fmtPct(e.effectResist)}、控抗 +${fmtPct(e.controlResist)}`;
        if (e.type === 'restrict_skill') return e.restriction === 'silence' ? '禁用主动法术/功能技能' : '禁用物理攻击类主动技能';
        if (e.type === 'force_target_source') return '单体攻击强制锁定嘲讽施放者';
        if (e.type === 'immune_category') return '期间免疫硬控制（冻结/眩晕）';
        if (e.type === 'elemental_aura') return `附加 ${ELEMENT_LABEL[e.element] || ''} 元素附着（V8.0 元素反应开关暂关闭）`;
        return '';
      })
      .filter(Boolean)
      .join('；');

    const usedBy = statusUsageMap.has(st.id)
      ? [...statusUsageMap.get(st.id)].join('、')
      : '底层通用 / 技能树或敌人机制';

    return [
      cell(st.name, `c_bold${z}`),
      cell(STATUS_CAT_LABEL[st.category] || st.category, statusCatStyle(st.category)),
      cell(ELEMENT_LABEL[st.element] || '无', `c_center${z}`),
      cell(fmtPct(st.baseChance), `c_center${z}`),
      cell(`${st.duration} 回合`, `c_center${z}`),
      cell(`上限 ${st.maxStacks} 层｜${STACK_POLICY_LABEL[st.stackPolicy] || st.stackPolicy}`, `c_center${z}`),
      cell(st.dispellable ? '可驱散' : '不可驱散', st.dispellable ? `c_center${z}` : 'b_fixed'),
      cell(checkStr, `c_center${z}`),
      cell(`${st.desc}${effDetail ? `\n机制：${effDetail}` : ''}`, `c_text${z}`),
      cell(usedBy, `c_text${z}`),
    ];
  });

  // 底部补充全局控场保护与上限规则行
  rows.push([
    cell('【全局控场保护】', 'b_fixed'),
    cell('系统规则', 'b_passive'),
    cell('-', 'c_center'),
    cell('-', 'c_center'),
    cell(`保护 ${CONTROL_CONFIG.HARD_CONTROL_PROTECTION_TURNS} 回`, 'c_center'),
    cell('防无限控场', 'c_center'),
    cell('不可驱散', 'b_fixed'),
    cell(`效抗/控抗上限 ${fmtPct(CONTROL_CONFIG.MAX_EFFECT_RESIST)}`, 'c_center'),
    cell(
      `• 普通怪被硬控跳过行动后自动获 ${CONTROL_CONFIG.HARD_CONTROL_PROTECTION_TURNS} 回合【控场保护】\n• 精英怪默认效抗 ${fmtPct(CONTROL_CONFIG.ELITE_DEFAULT_EFFECT_RESIST)} / 控抗 ${fmtPct(CONTROL_CONFIG.ELITE_DEFAULT_CONTROL_RESIST)}\n• Boss 默认效抗 ${fmtPct(CONTROL_CONFIG.BOSS_DEFAULT_EFFECT_RESIST)} / 控抗 ${fmtPct(CONTROL_CONFIG.BOSS_DEFAULT_CONTROL_RESIST)}，且免疫：${CONTROL_CONFIG.BOSS_DEFAULT_IMMUNITIES.map(statusName).join('、')}（仍可吃减益/附着/DoT）`,
      'c_text'
    ),
    cell(
      `全局上下限：攻/防/魔抗削弱上限 ${fmtPct(CONTROL_CONFIG.MAX_ATK_DOWN_PCT)}｜易伤上限 ${fmtPct(CONTROL_CONFIG.MAX_DMG_TAKEN_UP_PCT)}｜重伤上限 ${fmtPct(CONTROL_CONFIG.MAX_HEAL_REDUCTION_PCT)}｜属性增益上限 ${fmtPct(CONTROL_CONFIG.MAX_STAT_BUFF_PCT)}｜减伤/增伤增益上限 ${fmtPct(CONTROL_CONFIG.MAX_DMG_REDUCTION_BUFF)}`,
      'c_text'
    ),
  ]);

  return {
    name: '异常状态与机制',
    title: 'V8.0 全状态与控场规则字典（命中公式 · 叠加策略 · Boss 免疫 · 数值上限）',
    subtitle: '状态命中公式：普通 = 基础×(1+效命)×(1-效抗)；控制 = 基础×(1+效命)×(1+控强)×(1-效抗)×(1-控抗)，范围限制 0%~100%',
    headers,
    colWidths,
    rows,
    freezeCols: 2,
    freezeRows: 3,
    autoFilter: true,
  };
}

// ---------- Sheet 7: 装备系统与锻造规则 ----------
function buildReferenceSheet() {
  const colWidths = [3.2, 2.8, 2.8, 2.8, 3.0, 4.4, 9.2];
  const rows = [];

  const sectionRow = (title) => [
    cell(title, 'sec_bar'),
    cell('', 'sec_bar'),
    cell('', 'sec_bar'),
    cell('', 'sec_bar'),
    cell('', 'sec_bar'),
    cell('', 'sec_bar'),
    cell('', 'sec_bar'),
  ];
  const subHeader = (cols) => cols.map((c) => cell(c, 'sub_hdr'));
  const blankRow = () => Array(7).fill(cell('', 'c_blank'));

  // 一、装备品质
  rows.push(sectionRow('一、装备品质体系（掉落权重 / 主属性倍率 / 副词条数与强度系数 / 宝石孔数）'));
  rows.push(subHeader(['品质名称', '掉落权重', '主属性倍率', '随机副词条数', '词条数值系数', '默认孔数 / 分解基价', '品质定位说明']));
  ITEM_RARITIES.forEach((r, idx) => {
    const z = idx % 2 === 1 ? '_alt' : '';
    const coef = (0.85 + idx * 0.12).toFixed(2);
    rows.push([
      cell(r.name, rarityStyle(r.id)),
      cell(`${r.weight}%`, `c_center${z}`),
      cell(`${r.statMul}x`, `c_center${z}`),
      numCell(r.affixCount, `c_num${z}`),
      cell(`×${coef}（锻造+0.04 / 洗练+0.06）`, `c_center${z}`),
      cell(`${SOCKET_COUNT_BY_RARITY[idx] ?? 0} 孔 ｜ ${r.salvageGold} 金`, `c_center${z}`),
      cell(
        idx === 0
          ? '无副词条、无孔，仅用于前期过渡或三合一升品/分解'
          : idx === 1
            ? '大关精英保底最低品质，开始出现 1 条随机副词条与 1 孔'
            : idx === 2
              ? '「精良锻造」保底起步，2 条随机副词条，过渡主力'
              : idx === 3
                ? '「史诗精铸」保底起步，3 条随机副词条 + 2 孔，中后期核心'
                : '最高品质，「传说秘铸」100% 必出，4 条满编副词条 + 3 满孔',
        `c_text${z}`
      ),
    ]);
  });

  rows.push(blankRow());

  // 二、获取、掉落与词条机制
  rows.push(sectionRow('二、装备掉落、装等、词条分档与穿戴规则'));
  rows.push(subHeader(['规则项', '核心数值', '适用范围', '触发条件', '保底 / 偏向', '影响属性', '详细机制说明']));
  const mechanicsRows = [
    ['3+1 关卡掉落', `小关 0% / 精英 ${fmtPct(LOOT_CONFIG.MAJOR_MEMBER_DROP_CHANCE)} / 队长 100%`, '战役 / 主线', '大关 (X-4) 精英小队', '大关保底「优秀」及以上', '装等 = 关数（Boss +1）', '小关专注金币、经验与推关材料；大关精英成员 65% 掉率，队长必掉 + 通关额外装备宝箱'],
    ['队列模板偏好', '70% 队内可穿戴', '掉落 & 随机打造', '抽选装备模板时', '优先匹配当前上阵英雄', '武器/甲系匹配度', '掉落抽中槽位后，70% 概率优先从当前上阵队伍「能穿戴」的模板中抽取，减少废件'],
    ['武器固有词条', '永久绑定 1 条', '全部 36 把专属武器', '生成时自带', '洗练/融合永久保留', '不占随机副词条上限', '每把专属武器按流派固定附带 1 条固有词条，不与随机副词条重复，洗练或作为主胚融合均保留'],
    ['副词条抽取规则', '高权重 ×3 / 普通 ×1', '武器 / 饰品 / 防具', '生成 / 洗练 / 补齐', '武器/饰品首条必出高权重', '同装备词条不重复', '经济词条（金币/经验掉落）按原池独立概率抽取；防具的部位特色词条享 3 倍权重但不强制保底'],
    ['副词条 1~5 档评级', '1~5 档等分', '全部非主/非固有词条', '生成/洗练后展示', '横跨 0.97×min ~ 1.39×max', '仅用于品质评估', '依据词条数值在理论可达到全区间中的位置自动划分 1~5 档，方便直观判断词条 Roll 点高低'],
    ['主属性成长与浮动', '1.13^(Lv-1) / 1.12^(Lv-1)', '全 6 部位', '生成时结算', '掉落 0.90~1.12 / 锻造 0.95~1.14', '武器/护甲1.13，其余1.12', '手工锻造与三合一的主属性随机下限（0.95x）与副词条系数（+0.35 档）均高于普通野外掉落'],
    ['自动换装 & 背包', `背包上限 ${LOOT_CONFIG.INVENTORY_CAPACITY} 件`, '野外掉落 vs 工坊', '获得新装备时', '工坊产出绝不自动分解', '按职业实时边际评分', '开启自动换装时根据角色实时 ΔDPS/ΔEHP 边际收益比对穿戴；超出背包自动分解低分未锁定装备'],
  ];
  mechanicsRows.forEach((r, idx) => {
    const z = idx % 2 === 1 ? '_alt' : '';
    rows.push([
      cell(r[0], `c_bold${z}`),
      cell(r[1], `c_center${z}`),
      cell(r[2], `c_center${z}`),
      cell(r[3], `c_center${z}`),
      cell(r[4], `c_center${z}`),
      cell(r[5], `c_center${z}`),
      cell(r[6], `c_text${z}`),
    ]);
  });

  rows.push(blankRow());

  // 三、工坊养成全解（强化、定向打造、三合一、洗练、融合、钻孔镶嵌）
  rows.push(sectionRow('三、工坊系统全解（强化 · 定向打造 · 三合一升品 · 洗练 · 融合 · 钻孔与镶嵌）'));
  rows.push(subHeader(['功能 / 配方', '品质 / 上限', '消耗材料', '成功率 / 保底', '金币公式 / 基价', '保留 / 产出特性', '详细操作规则']));
  CRAFT_TIERS.forEach((t, idx) => {
    const z = idx % 2 === 1 ? '_alt' : '';
    const rarity = ITEM_RARITIES[t.minRarityIndex]?.name || '';
    const matParts = [];
    if (t.basicQty > 0) matParts.push(`基础材料×${t.basicQty}`);
    if (t.advancedQty > 0) matParts.push(`高阶材料×${t.advancedQty}`);
    if (t.crystalQty > 0) matParts.push(`精炼晶石×${t.crystalQty}`);
    if (t.coreQty > 0) matParts.push(`深海晶核×${t.coreQty}`);
    rows.push([
      cell(`定向打造·${t.name}`, `c_bold${z}`),
      cell(`保底 ${rarity}`, rarityStyle(ITEM_RARITIES[t.minRarityIndex]?.id)),
      cell(matParts.join(' + '), `c_center${z}`),
      cell(idx === 2 ? '100% 传说' : `保底${rarity}可暴击高品`, `c_center${z}`),
      cell(`${t.goldBase} × 1.13^(最高关-1)`, `c_center${z}`),
      cell('可指定 56 款任意模板', `c_center${z}`),
      cell(`${t.desc} 装等 = 当前最高解锁关卡，主属性与副词条 Roll 点高于掉落。`, `c_text${z}`),
    ]);
  });

  const forgeOps = [
    ['装备强化', `+1 ~ +${ENHANCE_CONFIG.MAX_LEVEL}`, '强化石 (1+Lv×1.2+⌊Lv/4⌋×2)', '+1~5:100% / +6~10:85%\n+11~15:72% / +16~20:60%', '25×1.13^(装等-1)×1.22^强化级', '每级主属性 +12%（+20 为 3.4x）', `强化失败不降级，且每次失败叠加 +${fmtPct(ENHANCE_CONFIG.PITY_BONUS_PER_FAIL)} 保底祝福直至成功`],
    ['词条洗练（重铸）', '优秀 ~ 传说', '仅消耗金币', '100% 重随全部副词条', '随装等与品质递增', '保留主属性、固有词条与装等', '仅重随随机副词条，且副词条系数额外 +0.5 档（传说可达 1.39x 最高档位）'],
    ['三合一升品', '普通→优秀→精良→史诗→传说', '3 件同品质未锁定装备', '100% 必升一阶品质', `${MERGE_CONFIG.GOLD_MULTIPLIER}×1.13^(均装等-1)×目标品阶`, '继承第 1 件材料款式；装等=均等+1', '消耗 3 件同品质背包装备，按第 1 件装备决定成品部位与模板，装等不超过最高解锁关+1'],
    ['装备融合', '两件同部位未锁定装备', '消耗副材料装备 + 金币', '基础 60%，每差 1 品质 -10%\n（钳制 30% ~ 85%）', '120 × 1.12^(较高装等-1)', '继承主胚模板/主属性/固有词条', '可手动从两件装备中挑选保留的副词条（须符合主胚词条池且不重复），取两者最高品质、装等与孔数；失败消耗副材料'],
    ['钻孔 & 宝石镶嵌', '单件上限 3 孔', '钻孔：3+2×当前孔数 强化石\n镶嵌：对应宝石×1', '100% 成功（宝石可免费拆下）', '钻孔：80 × 1.12^(装等-1)', '同件装备不可镶嵌重复宝石', '拆下宝石原样返还背包；传说默认满 3 孔，低品质可通过钻孔补至 3 孔'],
  ];
  forgeOps.forEach((r, idx) => {
    const z = idx % 2 === 1 ? '_alt' : '';
    rows.push([
      cell(r[0], `c_bold${z}`),
      cell(r[1], `c_center${z}`),
      cell(r[2], `c_center${z}`),
      cell(r[3], `c_center${z}`),
      cell(r[4], `c_center${z}`),
      cell(r[5], `c_center${z}`),
      cell(r[6], `c_text${z}`),
    ]);
  });

  rows.push(blankRow());

  // 四、11 种词条池
  rows.push(sectionRow('四、武器 & 饰品 11 种副词条池速查'));
  rows.push(subHeader(['词条池名', '高权重词条 (×3)', '普通权重词条 (×1)', '池内词条总数', '首条规则', '代表装备', '适用流派与配装说明']));
  Object.entries(pools).forEach(([poolName, stats], idx) => {
    const z = idx % 2 === 1 ? '_alt' : '';
    const hi = stats.slice(0, 3).map(statName).join('、');
    const lo = stats.slice(3).map(statName).join('、');
    const sampleGear = templates
      .filter((t) => t.pool === poolName)
      .slice(0, 3)
      .map((t) => t.name)
      .join('、');
    rows.push([
      cell(poolName, `c_bold${z}`),
      cell(hi, `c_text${z}`),
      cell(lo, `c_text${z}`),
      numCell(stats.length, `c_num${z}`),
      cell('首条必出高权重', `c_center${z}`),
      cell(sampleGear || '-', `c_text${z}`),
      cell(POOL_DESC[poolName] || '', `c_text${z}`),
    ]);
  });

  rows.push(blankRow());

  // 五、全部 28 种副词条区间
  rows.push(sectionRow('五、全部 28 种装备副词条数值区间（含各品质实际 Roll 点范围）'));
  rows.push(subHeader(['词条名称', '加成方式', '基础区间', '优秀 (0.97x)', '精良 (1.09x)', '传说 (1.33x) / 洗练 (1.39x)', '属性说明与类别']));
  const catMap = {
    offense: '进攻输出',
    defense: '生存防御',
    sustain: '治疗护盾',
    status: '异常状态',
    control: '控制抗控',
    buff_debuff: '增益减益',
    economy: '经济收益',
  };
  gearAffixes.forEach((a, idx) => {
    const z = idx % 2 === 1 ? '_alt' : '';
    const reg = COMBAT_STATS_REGISTRY[a.stat];
    const cat = catMap[reg?.category] || '战斗属性';
    const desc = reg?.desc ? `${cat}｜${reg.desc}` : cat;
    rows.push([
      cell(a.label, `c_bold${z}`),
      cell(a.mode === 'pct' ? '百分比乘区' : '直接加算(%)', `c_center${z}`),
      cell(`${fmtPct(a.min, 1)} ~ ${fmtPct(a.max, 1)}`, `c_center${z}`),
      cell(`${fmtPct(a.min * 0.97, 1)} ~ ${fmtPct(a.max * 0.97, 1)}`, `c_center${z}`),
      cell(`${fmtPct(a.min * 1.09, 1)} ~ ${fmtPct(a.max * 1.09, 1)}`, `c_center${z}`),
      cell(`${fmtPct(a.min * 1.33, 1)}~${fmtPct(a.max * 1.33, 1)} / 洗练最高 ${fmtPct(a.max * 1.39, 1)}`, `c_center${z}`),
      cell(desc, `c_text${z}`),
    ]);
  });

  rows.push(blankRow());

  // 六、6 种宝石
  rows.push(sectionRow('六、镶嵌宝石一览（共 6 种，单件装备不重复镶嵌同种，可无损拆卸）'));
  rows.push(subHeader(['宝石名称', '加成属性', '加成方式', '每级数值', '适用职业', '获取途径', '效果说明']));
  const gemFit = {
    ruby: '物理输出 / 反击坦克',
    sapphire: '坦克 / 护盾流 / 防暴毙',
    emerald: '刺客 / 武者 / 暴击法师',
    topaz: '高暴击爆发输出',
    amethyst: '物理破甲 / 高防 Boss 攻坚',
    diamond: '辅助 / 治疗 / 控场 / 技能循环流',
  };
  GEM_LIST.forEach((g, idx) => {
    const z = idx % 2 === 1 ? '_alt' : '';
    rows.push([
      cell(g.name, `c_bold${z}`),
      cell(statName(g.stat), `c_center${z}`),
      cell(g.mode === 'pct' ? '百分比乘区' : '直接加算(%)', `c_center${z}`),
      cell(`+${fmtPct(g.perLevel, 1)}`, `c_center${z}`),
      cell(gemFit[g.id] || '通用', `c_center${z}`),
      cell('商店兑换 / 关卡与迷宫奖励', `c_center${z}`),
      cell(g.desc, `c_text${z}`),
    ]);
  });

  return {
    name: '装备系统与锻造',
    title: '装备系统与锻造全规则手册（品质 · 掉落 · 强化洗练融合 · 11词条池 · 28副词条 · 6宝石）',
    subtitle: `更新日期：${todayStr} ｜ 所有公式与倍率直接同步自 gear.js / items.js / forge.js / LootSystem.js / ForgeSystem.js`,
    headers: null,
    colWidths,
    rows,
    freezeCols: 0,
    freezeRows: 2,
    autoFilter: false,
    spanSectionRows: true,
  };
}

// ============================================================================
// 原生 OpenDocument Spreadsheet (.ods) 构造器（零外部依赖）
// ============================================================================

function xmlEsc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(zeroIdx) {
  let n = zeroIdx + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function buildCellStyleXml(name, opts) {
  const {
    bg = null,
    color = '#1E293B',
    bold = false,
    italic = false,
    size = '9.5pt',
    align = 'left',
    valign = 'middle',
    wrap = true,
    border = '0.5pt solid #CBD5E1',
    borderBottom = null,
    pad = '0.12cm',
  } = opts;

  const cellProps = [
    `style:vertical-align="${valign}"`,
    wrap ? `fo:wrap-option="wrap"` : `fo:wrap-option="no-wrap"`,
    border ? `fo:border="${border}"` : `fo:border="none"`,
    borderBottom ? `fo:border-bottom="${borderBottom}"` : '',
    `fo:padding="${pad}"`,
    bg ? `fo:background-color="${bg}"` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const textProps = [
    `fo:font-size="${size}"`,
    `style:font-size-asian="${size}"`,
    `fo:color="${color}"`,
    `style:font-name="Microsoft YaHei"`,
    `style:font-name-asian="Microsoft YaHei"`,
    bold ? `fo:font-weight="bold" style:font-weight-asian="bold"` : '',
    italic ? `fo:font-style="italic" style:font-style-asian="italic"` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const paraProps = align ? `fo:text-align="${align}"` : '';

  return `<style:style style:name="${name}" style:family="table-cell"><style:table-cell-properties ${cellProps}/><style:paragraph-properties ${paraProps}/><style:text-properties ${textProps}/></style:style>`;
}

const CELL_STYLES = {
  s_title: { bg: '#0F172A', color: '#FFFFFF', bold: true, size: '13pt', align: 'left', border: 'none', pad: '0.18cm' },
  s_sub: { bg: '#E2E8F0', color: '#334155', italic: true, size: '9pt', align: 'left', border: 'none', borderBottom: '1pt solid #94A3B8', pad: '0.12cm' },
  s_hdr: { bg: '#1E293B', color: '#F8FAFC', bold: true, size: '9.5pt', align: 'center', border: '0.5pt solid #475569', borderBottom: '1.5pt solid #0F172A', pad: '0.14cm' },
  sec_bar: { bg: '#1E3A5F', color: '#FFFFFF', bold: true, size: '10.5pt', align: 'left', border: '0.5pt solid #1E3A5F', pad: '0.14cm' },
  sub_hdr: { bg: '#334155', color: '#FFFFFF', bold: true, size: '9.5pt', align: 'center', border: '0.5pt solid #475569', pad: '0.12cm' },

  c_text: { bg: '#FFFFFF', color: '#1E293B', align: 'left' },
  c_text_alt: { bg: '#F8FAFC', color: '#1E293B', align: 'left' },
  c_bold: { bg: '#FFFFFF', color: '#0F172A', bold: true, align: 'center' },
  c_bold_alt: { bg: '#F8FAFC', color: '#0F172A', bold: true, align: 'center' },
  c_center: { bg: '#FFFFFF', color: '#334155', align: 'center' },
  c_center_alt: { bg: '#F8FAFC', color: '#334155', align: 'center' },
  c_num: { bg: '#FFFFFF', color: '#0F172A', align: 'right' },
  c_num_alt: { bg: '#F8FAFC', color: '#0F172A', align: 'right' },
  c_blank: { bg: '#FFFFFF', color: '#FFFFFF', border: 'none', pad: '0.04cm' },

  // 语义色标
  b_tank: { bg: '#DBEAFE', color: '#1E40AF', bold: true, align: 'center' },
  b_phys: { bg: '#FEE2E2', color: '#991B1B', bold: true, align: 'center' },
  b_magic: { bg: '#EDE9FE', color: '#5B21B6', bold: true, align: 'center' },
  b_heal: { bg: '#DCFCE7', color: '#166534', bold: true, align: 'center' },
  b_supp: { bg: '#FEF9C3', color: '#854D0E', bold: true, align: 'center' },
  b_starter: { bg: '#DCFCE7', color: '#15803D', bold: true, align: 'center' },

  b_passive: { bg: '#F3E8FF', color: '#6B21A8', bold: true, align: 'center' },
  b_active: { bg: '#DBEAFE', color: '#1D4ED8', bold: true, align: 'center' },
  b_ult: { bg: '#FEF3C7', color: '#B45309', bold: true, align: 'center' },

  b_fixed: { bg: '#FEF3C7', color: '#92400E', bold: true, align: 'center' },
  b_armor: { bg: '#E0F2FE', color: '#075985', bold: true, align: 'center' },
  b_acc: { bg: '#FCE7F3', color: '#9D174D', bold: true, align: 'center' },

  r_common: { bg: '#F3F4F6', color: '#374151', bold: true, align: 'center' },
  r_uncommon: { bg: '#DCFCE7', color: '#166534', bold: true, align: 'center' },
  r_rare: { bg: '#DBEAFE', color: '#1D4ED8', bold: true, align: 'center' },
  r_epic: { bg: '#F3E8FF', color: '#6B21A8', bold: true, align: 'center' },
  r_legendary: { bg: '#FEF3C7', color: '#B45309', bold: true, align: 'center' },
};

function renderCellXml(c, colSpan = 1) {
  const spanAttr = colSpan > 1 ? ` table:number-columns-spanned="${colSpan}"` : '';
  let content = '';
  let valAttr = '';
  if (c.type === 'float' && Number.isFinite(c.v)) {
    valAttr = ` office:value-type="float" office:value="${c.v}"`;
    content = `<text:p>${xmlEsc(c.v)}</text:p>`;
  } else {
    valAttr = ` office:value-type="string"`;
    const text = String(c.v ?? '');
    content = text
      .split('\n')
      .map((line) => `<text:p>${xmlEsc(line)}</text:p>`)
      .join('');
  }
  let xml = `<table:table-cell table:style-name="${c.style}"${valAttr}${spanAttr}>${content}</table:table-cell>`;
  if (colSpan > 1) {
    xml += `<table:covered-table-cell table:number-columns-repeated="${colSpan - 1}"/>`;
  }
  return xml;
}

function buildOdsXmlFiles(sheets) {
  const autoStyles = [
    `<style:style style:name="ro_title" style:family="table-row"><style:table-row-properties style:row-height="0.82cm" fo:break-before="auto"/></style:style>`,
    `<style:style style:name="ro_sub" style:family="table-row"><style:table-row-properties style:row-height="0.60cm" fo:break-before="auto"/></style:style>`,
    `<style:style style:name="ro_hdr" style:family="table-row"><style:table-row-properties style:row-height="0.78cm" fo:break-before="auto"/></style:style>`,
    `<style:style style:name="ro_auto" style:family="table-row"><style:table-row-properties style:use-optimal-row-height="true" fo:break-before="auto"/></style:style>`,
    `<style:style style:name="ro_blank" style:family="table-row"><style:table-row-properties style:row-height="0.34cm" fo:break-before="auto"/></style:style>`,
    `<style:style style:name="ta_land" style:family="table" style:master-page-name="MP_Land"><style:table-properties table:display="true" style:writing-mode="lr-tb"/></style:style>`,
  ];

  sheets.forEach((sh, sIdx) => {
    sh.colWidths.forEach((w, cIdx) => {
      autoStyles.push(
        `<style:style style:name="co_${sIdx}_${cIdx}" style:family="table-column"><style:table-column-properties fo:break-before="auto" style:column-width="${w.toFixed(2)}cm"/></style:style>`
      );
    });
  });

  for (const [name, opts] of Object.entries(CELL_STYLES)) {
    autoStyles.push(buildCellStyleXml(name, opts));
  }

  const dbRanges = [];
  const tablesXml = sheets
    .map((sh, sIdx) => {
      const colCount = sh.colWidths.length;
      const colsXml = sh.colWidths
        .map((_, cIdx) => `<table:table-column table:style-name="co_${sIdx}_${cIdx}" table:default-cell-style-name="c_text"/>`)
        .join('');

      const rowXmls = [];
      rowXmls.push(
        `<table:table-row table:style-name="ro_title">${renderCellXml(cell(sh.title, 's_title'), colCount)}</table:table-row>`
      );
      rowXmls.push(
        `<table:table-row table:style-name="ro_sub">${renderCellXml(cell(sh.subtitle, 's_sub'), colCount)}</table:table-row>`
      );
      if (sh.headers) {
        rowXmls.push(
          `<table:table-row table:style-name="ro_hdr">${sh.headers
            .map((h) => renderCellXml(cell(h, 's_hdr')))
            .join('')}</table:table-row>`
        );
      }

      for (const row of sh.rows) {
        if (sh.spanSectionRows && row[0]?.style === 'sec_bar') {
          rowXmls.push(
            `<table:table-row table:style-name="ro_hdr">${renderCellXml(row[0], colCount)}</table:table-row>`
          );
        } else if (row[0]?.style === 'c_blank') {
          rowXmls.push(
            `<table:table-row table:style-name="ro_blank">${renderCellXml(row[0], colCount)}</table:table-row>`
          );
        } else {
          rowXmls.push(
            `<table:table-row table:style-name="ro_auto">${row.map((c) => renderCellXml(c)).join('')}</table:table-row>`
          );
        }
      }

      if (sh.autoFilter && sh.headers) {
        const lastCol = colLetter(colCount - 1);
        const lastRow = 3 + sh.rows.length;
        const safeName = sh.name.replace(/'/g, "''");
        dbRanges.push(
          `<table:database-range table:name="__Anonymous_Sheet_DB__${sIdx}" table:target-range-address="'${xmlEsc(safeName)}'.A3:${lastCol}${lastRow}" table:display-filter-buttons="true"/>`
        );
      }

      return `<table:table table:name="${xmlEsc(sh.name)}" table:style-name="ta_land">${colsXml}${rowXmls.join('')}</table:table>`;
    })
    .join('');

  const dbRangesXml = dbRanges.length > 0 ? `<table:database-ranges>${dbRanges.join('')}</table:database-ranges>` : '';

  const contentXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content
  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
  xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"
  xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
  xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
  office:version="1.2">
  <office:font-face-decls>
    <style:font-face style:name="Microsoft YaHei" svg:font-family="&apos;Microsoft YaHei&apos;, &apos;Noto Sans CJK SC&apos;, sans-serif"/>
  </office:font-face-decls>
  <office:automatic-styles>${autoStyles.join('')}</office:automatic-styles>
  <office:body>
    <office:spreadsheet>${tablesXml}${dbRangesXml}</office:spreadsheet>
  </office:body>
</office:document-content>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles
  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"
  xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0"
  xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0"
  office:version="1.2">
  <office:font-face-decls>
    <style:font-face style:name="Microsoft YaHei" svg:font-family="&apos;Microsoft YaHei&apos;, &apos;Noto Sans CJK SC&apos;, sans-serif"/>
  </office:font-face-decls>
  <office:automatic-styles>
    <style:page-layout style:name="PL_Land">
      <style:page-layout-properties fo:page-width="29.7cm" fo:page-height="21.0cm" style:print-orientation="landscape" fo:margin-top="0.8cm" fo:margin-bottom="0.8cm" fo:margin-left="0.8cm" fo:margin-right="0.8cm" style:scale-to-X="1" style:scale-to-Y="0"/>
    </style:page-layout>
  </office:automatic-styles>
  <office:master-styles>
    <style:master-page style:name="MP_Land" style:page-layout-name="PL_Land"/>
  </office:master-styles>
</office:document-styles>`;

  const tableViewEntries = sheets
    .map((sh) => {
      const hasColFreeze = (sh.freezeCols || 0) > 0;
      const hasRowFreeze = (sh.freezeRows || 0) > 0;
      const activeRange = hasColFreeze && hasRowFreeze ? 3 : hasRowFreeze ? 2 : 0;
      return `<config:config-item-map-entry config:name="${xmlEsc(sh.name)}">
        <config:config-item config:name="CursorPositionX" config:type="int">0</config:config-item>
        <config:config-item config:name="CursorPositionY" config:type="int">${sh.freezeRows || 0}</config:config-item>
        <config:config-item config:name="HorizontalSplitMode" config:type="short">${hasColFreeze ? 2 : 0}</config:config-item>
        <config:config-item config:name="VerticalSplitMode" config:type="short">${hasRowFreeze ? 2 : 0}</config:config-item>
        <config:config-item config:name="HorizontalSplitPosition" config:type="int">${sh.freezeCols || 0}</config:config-item>
        <config:config-item config:name="VerticalSplitPosition" config:type="int">${sh.freezeRows || 0}</config:config-item>
        <config:config-item config:name="ActiveSplitRange" config:type="short">${activeRange}</config:config-item>
        <config:config-item config:name="PositionLeft" config:type="int">0</config:config-item>
        <config:config-item config:name="PositionRight" config:type="int">${sh.freezeCols || 0}</config:config-item>
        <config:config-item config:name="PositionTop" config:type="int">0</config:config-item>
        <config:config-item config:name="PositionBottom" config:type="int">${sh.freezeRows || 0}</config:config-item>
        <config:config-item config:name="ZoomValue" config:type="int">100</config:config-item>
      </config:config-item-map-entry>`;
    })
    .join('');

  const settingsXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-settings
  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0"
  office:version="1.2">
  <office:settings>
    <config:config-item-set config:name="ooo:view-settings">
      <config:config-item-map-indexed config:name="Views">
        <config:config-item-map-entry>
          <config:config-item config:name="ViewId" config:type="string">view1</config:config-item>
          <config:config-item-map-named config:name="Tables">${tableViewEntries}</config:config-item-map-named>
          <config:config-item config:name="ActiveTable" config:type="string">${xmlEsc(sheets[0].name)}</config:config-item>
          <config:config-item config:name="ShowGrid" config:type="boolean">true</config:config-item>
        </config:config-item-map-entry>
      </config:config-item-map-indexed>
    </config:config-item-set>
  </office:settings>
</office:document-settings>`;

  const metaXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta
  xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
  xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0"
  office:version="1.2">
  <office:meta>
    <dc:title>放置 RPG V8.0 — 英雄技能与装备详尽总览</dc:title>
    <dc:date>${new Date().toISOString()}</dc:date>
    <meta:generator>idle-rpg-framework/export-calc.js</meta:generator>
  </office:meta>
</office:document-meta>`;

  const manifestXml = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
  <manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.spreadsheet"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="settings.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`;

  return [
    { name: 'mimetype', data: Buffer.from('application/vnd.oasis.opendocument.spreadsheet', 'utf8'), store: true },
    { name: 'content.xml', data: Buffer.from(contentXml, 'utf8') },
    { name: 'styles.xml', data: Buffer.from(stylesXml, 'utf8') },
    { name: 'meta.xml', data: Buffer.from(metaXml, 'utf8') },
    { name: 'settings.xml', data: Buffer.from(settingsXml, 'utf8') },
    { name: 'META-INF/manifest.xml', data: Buffer.from(manifestXml, 'utf8') },
  ];
}

// ============================================================================
// 零依赖标准 ZIP 打包器（ODS 要求 mimetype 位于首位且不压缩）
// ============================================================================

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    tbl[i] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const raw = entry.data;
    const method = entry.store ? 0 : 8;
    const comp = entry.store ? raw : zlib.deflateRawSync(raw, { level: 6 });
    const crc = crc32(raw);

    const localHdr = Buffer.alloc(30);
    localHdr.writeUInt32LE(0x04034b50, 0);
    localHdr.writeUInt16LE(20, 4);
    localHdr.writeUInt16LE(0x0800, 6);
    localHdr.writeUInt16LE(method, 8);
    localHdr.writeUInt16LE(0, 10);
    localHdr.writeUInt16LE(0, 12);
    localHdr.writeUInt32LE(crc, 14);
    localHdr.writeUInt32LE(comp.length, 18);
    localHdr.writeUInt32LE(raw.length, 22);
    localHdr.writeUInt16LE(nameBuf.length, 26);
    localHdr.writeUInt16LE(0, 28);

    localParts.push(localHdr, nameBuf, comp);

    const centralHdr = Buffer.alloc(46);
    centralHdr.writeUInt32LE(0x02014b50, 0);
    centralHdr.writeUInt16LE(20, 4);
    centralHdr.writeUInt16LE(20, 6);
    centralHdr.writeUInt16LE(0x0800, 8);
    centralHdr.writeUInt16LE(method, 10);
    centralHdr.writeUInt16LE(0, 12);
    centralHdr.writeUInt16LE(0, 14);
    centralHdr.writeUInt32LE(crc, 16);
    centralHdr.writeUInt32LE(comp.length, 20);
    centralHdr.writeUInt32LE(raw.length, 24);
    centralHdr.writeUInt16LE(nameBuf.length, 28);
    centralHdr.writeUInt16LE(0, 30);
    centralHdr.writeUInt16LE(0, 32);
    centralHdr.writeUInt16LE(0, 34);
    centralHdr.writeUInt16LE(0, 36);
    centralHdr.writeUInt32LE(0, 38);
    centralHdr.writeUInt32LE(offset, 42);

    centralParts.push(centralHdr, nameBuf);
    offset += localHdr.length + nameBuf.length + comp.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

// ============================================================================
// 执行导出
// ============================================================================

const sheets = [
  buildHeroesSheet(),
  buildSkillsSheet(),
  buildSkillTreesSheet(),
  buildWeaponsSheet(),
  buildArmorAndAccessoriesSheet(),
  buildStatusDictionarySheet(),
  buildReferenceSheet(),
];

fs.mkdirSync(OUT_DIR, { recursive: true });
const entries = buildOdsXmlFiles(sheets);
fs.writeFileSync(OUT_FILE, buildZipBuffer(entries));

console.log(`Calc 详尽表格导出成功：${OUT_FILE}`);
console.table(
  sheets.map((s) => ({
    工作表: s.name,
    数据行数: s.rows.length,
    列数: s.colWidths.length,
    自动筛选: s.autoFilter ? '是' : '否',
  }))
);

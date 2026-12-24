/**
 * ============================================================================
 * 全量数值表导出脚本 (CSV for Excel + JSON)
 * ----------------------------------------------------------------------------
 * 用法：npm run export  或  node scripts/export-data.js
 * 输出目录：
 *   - exports/csv/   (23 张 UTF-8 BOM + CRLF 表格，Windows Excel 双击直开不乱码)
 *   - exports/json/  (23 张分表 JSON + 1 份汇总 all_data.json)
 * ============================================================================
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ATTRIBUTE_ALLOCATIONS,
  CLASSES,
  FORMATION_SLOTS,
  GRID_SIZE,
  MAX_EQUIPPED_ACTIVES,
  MAX_EQUIPPED_PASSIVES,
  MAX_PARTY_DEPLOY,
  PARTY_SYNERGIES,
  RECRUIT_CONFIG,
  SPECIALIZATION_UNLOCK_LEVEL,
} from '../src/data/classes.js';
import {
  ELITE_AFFIXES,
  ENEMY_CLASSES,
  ENEMY_SKILLS_MAP,
  ENEMY_SYNERGIES,
} from '../src/data/enemyClasses.js';
import { CRAFT_TIERS, ENHANCE_CONFIG, MERGE_CONFIG, SLOT_CRAFT_MATERIALS } from '../src/data/forge.js';
import { COMBAT_STAT_LIST } from '../src/data/combatStats.js';
import { CONSUMABLE_LIST } from '../src/data/consumables.js';
import { STATUS_EFFECT_LIST } from '../src/data/statusEffects.js';
import { GEM_LIST } from '../src/data/items.js';
import { ARTIFACT_LIST, RELIC_LIST, TOWER_CURSE_PER_STACK } from '../src/data/relics.js';
import { UNLOCK_LIST } from '../src/data/unlocks.js';
import {
  BALANCE_CONSTANTS,
  calcBaseSkillCooldownTurns,
  DAMAGE_SCALE,
  enemyUnitBaseStats,
  expToNextLevel,
} from '../src/data/formulas.js';
import { HERO_DEFAULT_NAMES } from '../src/data/heroes.js';
import { JOB_ADVANCEMENTS, JOB_UNLOCK_LEVEL } from '../src/data/jobs.js';
import {
  AFFIX_POOL,
  EQUIPMENT_SLOTS,
  ITEM_NAME_PREFIXES,
  ITEM_RARITIES,
  LOOT_CONFIG,
} from '../src/data/items.js';
import { LIFE_ACTIVITY_LIST, MATERIAL_LIST } from '../src/data/lifeSkills.js';
import { STAGE_STRUCTURE, STAGES, ZONES } from '../src/data/monsters.js';
import { SHOP_EXCHANGES, SHOP_GOLD_GOODS } from '../src/data/shop.js';
import { routes } from '../src/data/routes.js';
import { SKILLS } from '../src/data/skills.js';
import { NOVICE_TREE_NODES, SPECIALIZATION_TREES } from '../src/data/skillTrees.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_CSV = path.join(ROOT, 'exports', 'csv');
const OUT_JSON = path.join(ROOT, 'exports', 'json');

fs.mkdirSync(OUT_CSV, { recursive: true });
fs.mkdirSync(OUT_JSON, { recursive: true });

// 清理历史已废弃的预设导出文件
for (const oldFile of ['06_party_presets.csv', '06_party_presets.json']) {
  const pCsv = path.join(OUT_CSV, oldFile);
  const pJson = path.join(OUT_JSON, oldFile);
  if (fs.existsSync(pCsv)) fs.unlinkSync(pCsv);
  if (fs.existsSync(pJson)) fs.unlinkSync(pJson);
}

/**
 * 将对象数组转为 Excel 友好型 CSV（UTF-8 BOM + CRLF + RFC-4180 转义）
 * @param {Array<Record<string, any>>} rows
 * @param {Set<string>} [excelTextCols] 防止 Excel 自动转成日期的列（如 "1-1" -> ="1-1"）
 */
function toExcelCsv(rows, excelTextCols = new Set()) {
  if (!rows || rows.length === 0) return '\uFEFF';
  const headers = Object.keys(rows[0]);

  const escapeCell = (raw, colName) => {
    if (raw === null || raw === undefined) return '';
    let str = typeof raw === 'object' ? JSON.stringify(raw) : String(raw);
    if (excelTextCols.has(colName) && /^\d+-\d+$/.test(str)) {
      str = `="${str}"`;
    }
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map((h) => escapeCell(h, '')).join(','),
    ...rows.map((row) => headers.map((h) => escapeCell(row[h], h)).join(',')),
  ];
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

function formatModifiers(mods) {
  if (!mods || mods.length === 0) return '';
  return mods.map((m) => `${m.stat}:${m.mode}:${m.value}`).join(' | ');
}

// ============================================================================
// 构建 23 张标准扁平数据表
// ============================================================================

const tables = [
  {
    file: '01_balance_constants',
    rows: [
      { key: 'DAMAGE_SCALE', value: DAMAGE_SCALE, category: 'combat', desc: '显式全局伤害与法强治疗缩放系数' },
      { key: 'GRID_SIZE', value: GRID_SIZE, category: 'party', desc: '九宫格站位格数 (3x3)' },
      { key: 'MAX_PARTY_DEPLOY', value: MAX_PARTY_DEPLOY, category: 'party', desc: '最大同时上阵人数' },
      { key: 'SPECIALIZATION_UNLOCK_LEVEL', value: SPECIALIZATION_UNLOCK_LEVEL, category: 'class', desc: '20级职业专精解锁等级' },
      { key: 'MAX_EQUIPPED_ACTIVES', value: MAX_EQUIPPED_ACTIVES, category: 'skill', desc: '单角色最多装配主动技能数' },
      { key: 'MAX_EQUIPPED_ULTIMATES', value: 1, category: 'skill', desc: '单角色最多装配终极技能数' },
      { key: 'STAT_POINTS_FORMULA', value: '(lv-1)*2 + floor(lv/10)*5', category: 'growth', desc: '每级+2属性点，每10级额外+5点' },
      { key: 'TALENT_POINTS_FORMULA', value: 'lv<10?0:min(30,5+floor((lv-10)/2))', category: 'growth', desc: 'V8.0: Lv.10解锁5点，每+2级+1点，上限30点' },
      ...Object.entries(BALANCE_CONSTANTS).map(([k, v]) => ({
        key: k,
        value: v,
        category: 'balance',
        desc: '',
      })),
      ...Object.entries(RECRUIT_CONFIG).map(([k, v]) => ({
        key: `RECRUIT_${k}`,
        value: v,
        category: 'recruit',
        desc: '',
      })),
      ...Object.entries(STAGE_STRUCTURE).map(([k, v]) => ({
        key: `STAGE_${k}`,
        value: v,
        category: 'stage',
        desc: '',
      })),
    ],
  },

  {
    file: '02_formation_slots',
    rows: FORMATION_SLOTS.map((f) => ({
      slotIndex: f.index,
      row: f.row,
      col: f.col,
      lane: f.lane,
      label: f.label,
      threatMul: f.threatMul,
      dmgTakenMul: f.dmgTakenMul,
      dmgDealtMul: f.dmgDealtMul,
      modifiers: formatModifiers(f.modifiers),
      buffDesc: f.buffDesc,
    })),
  },

  {
    file: '03_hero_classes',
    rows: Object.values(CLASSES).map((c) => {
      const classSkills = SKILLS.filter((s) => s.characterId === c.id);
      return {
        id: c.id,
        name: c.name,
        role: c.role,
        roleGroup: c.roleGroup,
        subRole: c.subRole,
        roleLabel: c.roleLabel,
        damageType: c.damageType,
        preferredRow: c.preferredRow,
        threatWeight: c.threatWeight,
        resourceName: c.resourceConfig?.name || '',
        resourceMax: c.resourceConfig?.max || 0,
        baseMaxHp: c.base.maxHp,
        baseAtk: c.base.atk,
        baseMagicAtk: c.base.magicAtk,
        baseDef: c.base.def,
        baseMagicDef: c.base.magicDef,
        baseCritRate: c.base.critRate,
        baseCritDmg: c.base.critDmg,
        baseLifesteal: c.base.lifesteal,
        baseHpRegen: c.base.hpRegen,
        baseHealPower: c.base.healPower,
        baseDmgReduction: c.base.dmgReduction,
        perLvMaxHp: c.perLevel.maxHp,
        perLvAtk: c.perLevel.atk,
        perLvMagicAtk: c.perLevel.magicAtk,
        perLvDef: c.perLevel.def,
        perLvMagicDef: c.perLevel.magicDef,
        perLvHpRegen: c.perLevel.hpRegen,
        activeSkillCount: classSkills.filter((s) => s.type === 'active').length,
        ultimateSkillCount: classSkills.filter((s) => s.type === 'ultimate').length,
        passiveSkillCount: classSkills.filter((s) => s.type === 'passive').length,
        skillIds: classSkills.map((s) => s.id).join(' | '),
        desc: c.desc,
      };
    }),
  },

  {
    file: '04_hero_skills',
    rows: SKILLS.map((s) => ({
      id: s.id,
      characterId: s.characterId,
      path: routes[s.characterId]?.find(p=>[p.passive,p.core,...p.skills].includes(s.id))?.name||'',
      gridShape:s.gridShape||'',
      gridRange:Number.isFinite(s.gridRange)?s.gridRange:'',
      freeAction:Boolean(s.freeAction),
      name: s.name,
      type: s.type,
      unlockLevel: s.unlockLevel ?? 1,
      damageType: s.damageType || '',
      targetType: s.targetType || '',
      cooldownTurns: s.cooldownTurns ?? '',
      epCost: s.epCost ?? 0,
      epGain: s.epGain ?? 0,
      resourceCost: s.resourceCost ? JSON.stringify(s.resourceCost) : '',
      resourceGain: s.resourceGain ?? 0,
      damageMultiplier: s.damageMultiplier ?? '',
      hits: s.hits ?? '',
      armorPen: s.armorPen ?? '',
      healAtkMultiplier: s.healAtkMultiplier ?? '',
      healMaxHpRatio: s.healMaxHpRatio ?? '',
      shieldAtkMultiplier: s.shieldAtkMultiplier ?? '',
      shieldMaxHpRatio: s.shieldMaxHpRatio ?? '',
      hotMultiplier: s.hotMultiplier ?? '',
      desc: s.desc || '',
    })),
  },

  {
    file: '05_party_synergies',
    rows: PARTY_SYNERGIES.map((s) => ({
      id: s.id,
      name: s.name,
      modifiers: formatModifiers(s.modifiers),
      desc: s.desc,
    })),
  },

  {
    file: '06_attribute_allocations',
    rows: ATTRIBUTE_ALLOCATIONS.map((a) => ({
      id: a.id,
      name: a.name,
      radarAxis: a.axis || a.name,
      effectsPerPoint: formatModifiers(a.effects),
      desc: a.desc,
    })),
  },

  {
    file: '08_equipment_slots',
    rows: EQUIPMENT_SLOTS.map((s) => ({
      id: s.id,
      name: s.name,
      primaryStat: s.primaryStat,
      baseValue: s.baseValue,
      scalePerLevel: s.scalePerLevel,
      nameTier1_common: ITEM_NAME_PREFIXES[s.id]?.[0] || '',
      nameTier2_uncommon: ITEM_NAME_PREFIXES[s.id]?.[1] || '',
      nameTier3_rare: ITEM_NAME_PREFIXES[s.id]?.[2] || '',
      nameTier4_epic: ITEM_NAME_PREFIXES[s.id]?.[3] || '',
      nameTier5_legendary: ITEM_NAME_PREFIXES[s.id]?.[4] || '',
    })),
  },

  {
    file: '09_item_rarities',
    rows: ITEM_RARITIES.map((r, idx) => ({
      tierIndex: idx,
      id: r.id,
      name: r.name,
      color: r.color,
      weight: r.weight,
      statMul: r.statMul,
      affixCount: r.affixCount,
      salvageGoldBase: r.salvageGold,
    })),
  },

  {
    file: '10_affix_pool',
    rows: AFFIX_POOL.map((a) => ({
      id: a.id,
      label: a.label,
      stat: a.stat,
      mode: a.mode,
      min: a.min,
      max: a.max,
      weight: a.weight,
    })),
  },

  {
    file: '11_loot_config',
    rows: Object.entries(LOOT_CONFIG).map(([k, v]) => ({
      key: k,
      value: v,
    })),
  },

  {
    file: '12_enemy_classes',
    rows: Object.values(ENEMY_CLASSES).map((c) => ({
      id: c.id,
      name: c.name,
      role: c.role,
      roleLabel: c.roleLabel,
      preferredRow: c.preferredRow,
      threatWeight: c.threatWeight,
      preferBackRow: c.preferBackRow,
      hpMul: c.hpMul,
      atkMul: c.atkMul,
      defMul: c.defMul,
      atkSpeed: c.atkSpeed,
      critRate: c.critRate,
      critDmg: c.critDmg,
      lifesteal: c.lifesteal,
      hpRegenRatio: c.hpRegenRatio,
      healPower: c.healPower ?? 0,
      dmgReduction: c.dmgReduction,
      skillIds: c.skillIds.join(' | '),
    })),
  },

  {
    file: '13_enemy_skills',
    rows: Object.values(ENEMY_SKILLS_MAP).map((s) => ({
      id: s.id,
      name: s.name,
      type: s.type,
      scope: s.scope || '',
      targetType: s.targetType || '',
      cooldown: s.cooldown ?? '',
      baseCooldownTurns: s.type === 'active' && s.cooldown ? calcBaseSkillCooldownTurns(s) : '',
      damageMultiplier: s.damageMultiplier ?? '',
      defScaling: s.defScaling ?? '',
      armorPen: s.armorPen ?? '',
      healRatio: s.healRatio ?? '',
      healAtkMultiplier: s.healAtkMultiplier ?? '',
      healMaxHpRatio: s.healMaxHpRatio ?? '',
      modifiers: formatModifiers(s.modifiers),
      desc: s.desc || '',
    })),
  },

  {
    file: '14_elite_affixes',
    rows: ELITE_AFFIXES.map((a) => ({
      id: a.id,
      name: a.name,
      modifiers: formatModifiers(a.modifiers),
      desc: a.desc,
    })),
  },

  {
    file: '15_enemy_synergies',
    rows: ENEMY_SYNERGIES.map((s) => ({
      id: s.id,
      name: s.name,
      modifiers: formatModifiers(s.modifiers),
      desc: s.desc,
    })),
  },

  {
    file: '16_zones',
    rows: ZONES.map((z, idx) => ({
      zoneIndex: idx + 1,
      id: z.id,
      name: z.name,
      factionName: z.factionName,
      minStage: z.minStage,
      maxStage: z.minStage + STAGE_STRUCTURE.CHAPTERS_PER_ZONE * STAGE_STRUCTURE.NODES_PER_CHAPTER - 1,
      patrolCount: z.patrolSquads.length,
      eliteCount: z.eliteSquads.length,
    })),
  },

  {
    file: '17_enemy_squads',
    rows: ZONES.flatMap((z) => [
      ...z.patrolSquads.map((sq, idx) => ({
        zoneId: z.id,
        zoneName: z.name,
        factionName: z.factionName,
        squadType: 'patrol',
        squadId: `${z.id}_patrol_${idx + 1}`,
        squadName: sq.name,
        memberCount: sq.members.length,
        members: sq.members
          .map((m) => `位${m.slotIndex + 1}:${m.name}(${ENEMY_CLASSES[m.classId]?.name || m.classId})`)
          .join(' | '),
        desc: '',
      })),
      ...STAGES.filter(st => st.zoneId === z.id && st.isMajor).map(({ eliteSquad: sq, factionName }) => ({
        zoneId: z.id,
        zoneName: z.name,
        factionName,
        squadType: 'elite',
        squadId: sq.id,
        squadName: sq.name,
        memberCount: sq.members.length,
        members: sq.members
          .map(
            (m) =>
              `位${m.slotIndex + 1}:${m.isCaptain ? '[队长]' : ''}${m.name}(${ENEMY_CLASSES[m.classId]?.name || m.classId})`
          )
          .join(' | '),
        desc: sq.desc || '',
      })),
    ]),
  },

  {
    file: '18_stages_3plus1',
    excelTextCols: new Set(['stageCode']),
    rows: STAGES.map((st) => {
      const mobSample = enemyUnitBaseStats(st.stage, 'bruiser', { isEliteSquad: false, slotIndex: 0 });
      const capTpl = st.eliteSquad.members.find((m) => m.isCaptain) || st.eliteSquad.members[0];
      const capSample = enemyUnitBaseStats(st.stage, capTpl.classId, {
        isEliteSquad: true,
        isCaptain: true,
        slotIndex: capTpl.slotIndex,
      });
      return {
        stageIndex: st.stage,
        stageCode: st.code,
        chapter: st.chapter,
        subStage: st.subStage,
        nodeType: st.nodeType,
        focusLabel: st.rewardProfile.focusLabel,
        zoneName: st.zoneName,
        factionName: st.factionName,
        waves: st.waves,
        expMul: st.rewardProfile.expMul,
        goldMul: Number(st.rewardProfile.goldMul.toFixed(4)),
        allowLoot: st.rewardProfile.allowLoot,
        clearBonusDrops: st.rewardProfile.clearBonusDrops,
        eliteSquadName: st.isMajor ? st.eliteSquad.name : '',
        eliteAffix: st.eliteAffix ? st.eliteAffix.name : '',
        sampleMobHp: mobSample.maxHp,
        sampleMobAtk: mobSample.atk,
        sampleMobDef: mobSample.def,
        sampleCaptainHp: st.isMajor ? capSample.maxHp : '',
        sampleCaptainAtk: st.isMajor ? capSample.atk : '',
        sampleMobExp: Math.round(mobSample.expReward * st.rewardProfile.expMul),
        sampleMobGold: Math.round(mobSample.goldReward * st.rewardProfile.goldMul),
        refHeroExpToNextAtLv: expToNextLevel(st.stage),
      };
    }),
  },

  {
    file: '19_materials',
    rows: MATERIAL_LIST.map((m) => ({
      id: m.id,
      name: m.name,
      category: m.category,
      baseSellPrice: m.sellPrice,
      desc: m.desc,
    })),
  },

  {
    file: '20_life_activities',
    rows: LIFE_ACTIVITY_LIST.flatMap((act) =>
      act.tasks.map((t) => ({
        activityId: act.id,
        activityName: act.name,
        primaryOutputLabel: act.primaryOutputLabel,
        upgradeBaseCost: act.upgradeBaseCost,
        upgradeCostGrowth: act.upgradeCostGrowth,
        maxLevel: act.maxLevel,
        speedPerLevel: act.speedPerLevel,
        doubleChancePerLevel: act.doubleChancePerLevel,
        auraStat: act.auraStat,
        auraPerLevel: act.auraPerLevel,
        taskId: t.id,
        taskName: t.name,
        unlockLevel: t.unlockLevel,
        durationSec: t.duration,
        expWaves: t.expWaves,
        goldWaves: t.goldWaves,
        stoneRange: t.stoneMax > 0 ? `${t.stoneMin}~${t.stoneMax}` : '',
      }))
    ),
  },

  {
    file: '21_forge_recipes',
    rows: [
      ...CRAFT_TIERS.map((t) => ({
        category: 'craft_tier',
        id: t.id,
        name: t.name,
        minRarityIndex: t.minRarityIndex,
        basicQty: t.basicQty,
        advancedQty: t.advancedQty,
        crystalQty: t.crystalQty,
        coreQty: t.coreQty,
        goldBase: t.goldBase,
        extra: JSON.stringify(SLOT_CRAFT_MATERIALS),
        desc: t.desc,
      })),
      {
        category: 'enhance_config',
        id: 'enhance_rules',
        name: '装备强化规则',
        minRarityIndex: '',
        basicQty: '',
        advancedQty: '',
        crystalQty: '',
        coreQty: '',
        goldBase: '',
        extra: JSON.stringify({ ...ENHANCE_CONFIG, ...MERGE_CONFIG }),
        desc: '主属性每级+12%，失败不降级叠加保底祝福，三合一升品',
      },
    ],
  },

  {
    file: '22_shop_catalog',
    rows: [
      ...SHOP_EXCHANGES.map((ex) => ({
        shopType: 'exchange',
        id: ex.id,
        name: ex.name,
        cost: JSON.stringify(ex.give),
        reward: ex.receive ? JSON.stringify(ex.receive) : JSON.stringify(ex.specialReward),
        stageScale: '',
        desc: ex.desc,
      })),
      ...SHOP_GOLD_GOODS.map((g) => ({
        shopType: 'gold_buy',
        id: g.id,
        name: g.name,
        cost: `gold:${g.baseGold}`,
        reward: JSON.stringify(g.reward),
        stageScale: g.stageScale,
        desc: g.desc,
      })),
    ],
  },

  {
    file: '23_skill_trees',
    rows: Object.entries(SPECIALIZATION_TREES).flatMap(([characterId, nodes]) =>
      nodes.map((n) => ({
        characterId,
        branchId: n.branchId || n.branch,
        branchLabel: n.branchLabel || '',
        tier: n.tier || '',
        isCapstone: n.isCapstone ? 'Y' : '',
        nodeId: n.id,
        name: n.name,
        maxRank: n.maxRank,
        costPerRank: n.costPerRank || 1,
        requiredLevel: n.requiredLevel ?? n.unlockLevel,
        prerequisites: (n.prerequisites || []).join(' | '),
        effects: JSON.stringify(n.effects || []),
        desc: n.desc,
      }))
    ),
  },

  {
    file: '24_job_advancements',
    rows: JOB_ADVANCEMENTS.map((j) => ({
      jobId: j.id,
      name: j.name,
      fromSpec: j.fromSpec,
      branch: j.branch,
      unlockLevel: JOB_UNLOCK_LEVEL,
      modifiers: formatModifiers(j.modifiers),
      desc: j.desc,
    })),
  },

  {
    file: '25_unlocks',
    rows: UNLOCK_LIST.map((u) => ({
      id: u.id,
      name: u.name,
      unlockStage: u.stage,
      desc: u.desc,
    })),
  },

  {
    file: '26_consumables',
    rows: CONSUMABLE_LIST.map((c) => ({
      id: c.id,
      name: c.name,
      price: c.price,
      sellPrice: c.sellPrice,
      desc: c.desc,
    })),
  },

  {
    file: '27_gems',
    rows: GEM_LIST.map((g) => ({
      id: g.id,
      name: g.name,
      stat: g.stat,
      mode: g.mode,
      valuePerLevel: g.perLevel,
      desc: g.desc,
    })),
  },

  {
    file: '28_relics',
    rows: RELIC_LIST.map((r) => ({
      id: r.id,
      name: r.name,
      rarity: r.rarity,
      desc: r.desc,
      modifiers: formatModifiers(r.mods),
    })),
  },

  {
    file: '29_artifacts',
    rows: ARTIFACT_LIST.map((a) => ({
      id: a.id,
      name: a.name,
      desc: a.desc,
      modifiers: formatModifiers(a.mods),
    })),
  },

  {
    file: '30_tower_config',
    rows: [{ cursePerStack: TOWER_CURSE_PER_STACK, floorsPerRelic: 1, floorsPerCurse: 1, floorsPerArtifact: 3, boardRows: 6, boardNodes: 13 }],
  },

  {
    file: '31_combat_stats',
    rows: COMBAT_STAT_LIST.map((s) => ({
      id: s.id,
      name: s.name,
      category: s.category,
      isExtended: s.isExtended,
      defaultValue: s.defaultValue,
      valueType: s.valueType,
      min: s.min,
      max: Number.isFinite(s.max) ? s.max : 'Infinity',
      stackMode: s.stackMode,
      displayFormat: s.displayFormat,
      desc: s.desc,
    })),
  },

  {
    file: '32_status_effects',
    rows: STATUS_EFFECT_LIST.map((s) => ({
      id: s.id,
      name: s.name,
      category: s.category,
      element: s.element,
      tags: (s.tags || []).join('|'),
      isBeneficial: s.isBeneficial,
      baseChance: s.baseChance,
      duration: s.duration,
      durationUnit: s.durationUnit,
      maxStacks: s.maxStacks,
      stackPolicy: s.stackPolicy,
      dispellable: s.dispellable,
      affectedByEffectHit: s.affectedByEffectHit,
      affectedByEffectResist: s.affectedByEffectResist,
      affectedByControlPower: s.affectedByControlPower,
      affectedByControlResist: s.affectedByControlResist,
      desc: s.desc,
    })),
  },
];

// 写入所有分表 CSV & JSON
const masterJson = {
  exportedAt: new Date().toISOString(),
  tableCount: tables.length,
  tables: {},
};

for (const tbl of tables) {
  const csvPath = path.join(OUT_CSV, `${tbl.file}.csv`);
  const jsonPath = path.join(OUT_JSON, `${tbl.file}.json`);

  fs.writeFileSync(csvPath, toExcelCsv(tbl.rows, tbl.excelTextCols), 'utf8');
  fs.writeFileSync(jsonPath, JSON.stringify(tbl.rows, null, 2) + '\n', 'utf8');
  masterJson.tables[tbl.file] = tbl.rows;
}

// 写入单文件全量汇总 JSON
const masterPath = path.join(OUT_JSON, 'all_data.json');
fs.writeFileSync(masterPath, JSON.stringify(masterJson, null, 2) + '\n', 'utf8');

console.log(`导出完成！共生成 ${tables.length} 张数据表：`);
console.log(`  CSV (Excel UTF-8 BOM): ${OUT_CSV}`);
console.log(`  JSON (分表 + all_data): ${OUT_JSON}`);
console.table(tables.map((t) => ({ 表名: t.file, 行数: t.rows.length })));

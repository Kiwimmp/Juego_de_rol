/**
 * Combat Lab —— 隔离测试状态工厂
 * 所有测试实例均为独立 GameEngine，不读写正式存档、不启动正式循环。
 */
import { GameEngine } from '../../src/GameEngine.js';
import {
  clampCombatStat,
  COMBAT_STAT_LIST,
  createDefaultExtendedStats,
} from '../../src/data/combatStats.js';
import { CHARACTER_LIST, getCharacterById } from '../../src/data/characters.js';
import { enemyUnitBaseStats } from '../../src/data/formulas.js';
import { getCharacterSkills, SKILLS_MAP } from '../../src/data/skills.js';
import { getHeroSkillTreeNodes } from '../../src/data/skillTrees.js';
import { getStatusConfig } from '../../src/data/statusEffects.js';

export function createEngine(seed = 20261211) {
  const engine = new GameEngine({ enablePersistence: false, seed });
  engine.init();
  return engine;
}

/**
 * 用指定真实角色构建隔离引擎；角色放在中心位（无阵型增减），便于公平测试。
 */
export function createCharacterEngine(characterId = 'shield_knight', level = 30, seed = 20261211) {
  const engine = createEngine(seed);
  engine.state.roster = [];
  engine.state.party.slots = new Array(9).fill(null);
  const hero = engine.party.createHero(engine.state, characterId, level);
  engine.state.roster.push(hero);
  engine.state.party.slots[4] = hero.id;
  engine.stats.recalculateAll(engine.state);
  hero.hp = engine.stats.getHeroStats(hero.id)?.maxHp || hero.hp;
  return { engine, hero };
}

export function getCharacterOptions() {
  return CHARACTER_LIST.map((c) => ({
    id: c.id,
    name: c.name,
    role: c.roleLabel || c.role,
    damageType: c.damageType,
    element: c.element || 'none',
    resource: c.resourceConfig?.name || '',
  }));
}

export function getCharacterSkillOptions(characterId) {
  const ch = getCharacterById(characterId);
  if (!ch) return { active: [], ultimate: [], passive: null };
  const all = getCharacterSkills(characterId);
  const active = all.filter((s) => s.type === 'active');
  const ultimate = all.filter((s) => s.type === 'ultimate');
  const passive = all.find((s) => s.type === 'passive') || null;
  return { active, ultimate, passive, all };
}

export function buildCustomStats(overrides = {}) {
  const defaults = {
    level: 30,
    damageType: 'physical',
    ...createDefaultExtendedStats(),
  };
  for (const cfg of COMBAT_STAT_LIST) {
    if (defaults[cfg.id] === undefined) defaults[cfg.id] = cfg.defaultValue;
  }
  for (const [k, v] of Object.entries(overrides)) {
    if (typeof v === 'number' && Number.isFinite(v)) {
      defaults[k] = clampCombatStat(k, v);
    } else {
      defaults[k] = v;
    }
  }
  if (!defaults.level || defaults.level < 1) defaults.level = 1;
  return defaults;
}

export function buildTargetStats(preset = 'dummy', opts = {}) {
  if (preset === 'character') {
    const { engine, hero } = createCharacterEngine(opts.characterId || 'shield_knight', opts.level || 30, opts.seed || 1);
    return { ...engine.stats.getHeroStats(hero.id), level: hero.level, damageType: 'physical' };
  }
  if (preset === 'enemy' || preset === 'boss') {
    const stats = enemyUnitBaseStats(opts.stage || 30, opts.enemyClass || 'bruiser', {
      isEliteSquad: preset === 'boss',
      isCaptain: preset === 'boss',
      slotIndex: 0,
    });
    return { ...stats };
  }
  return buildCustomStats({
    maxHp: 100000,
    atk: 800,
    magicAtk: 800,
    def: 500,
    magicDef: 500,
    critRate: 0,
    critDmg: 1.5,
    dmgReduction: 0,
    ...opts,
  });
}

export function getSkill(skillId) {
  return SKILLS_MAP[skillId] || null;
}

export function getTreeNodes(characterId) {
  return getHeroSkillTreeNodes(characterId);
}

export function getStatusOptions() {
  // 仅列出状态注册表中真实存在的条目
  const out = [];
  for (const id of [
    'freeze', 'stun', 'paralysis', 'silence', 'disarm', 'taunt',
    'burn', 'poison', 'bleed', 'frost', 'wet', 'wound', 'vulnerable',
    'hunting_mark', 'hard_control_protection',
    'atk_up', 'def_up', 'crit_up', 'haste', 'regen', 'shield',
    'atk_down', 'def_down', 'heal_over_time',
  ]) {
    const cfg = getStatusConfig(id);
    if (cfg) out.push(cfg);
  }
  return out;
}

export function updateHeroLevel(engine, hero, level) {
  const lv = Math.max(1, Math.min(999, Math.floor(level || 1)));
  hero.level = lv;
  if (hero.expToNext !== undefined) {
    // 保持与真实升级一致的 expToNext 字段，不参与经验结算
    hero.expToNext = Math.max(1, Math.round(85 * Math.pow(lv, 1.45) * Math.pow(1.06, lv - 1)));
  }
  engine.stats.recalculateAll(engine.state);
  hero.hp = Math.min(hero.hp || 1e9, engine.stats.getHeroStats(hero.id)?.maxHp || hero.hp);
  return engine.stats.getHeroStats(hero.id);
}

export function updateSkillLevel(engine, hero, skillId, level) {
  if (!hero.skillLevels) hero.skillLevels = {};
  hero.skillLevels[skillId] = Math.max(1, Math.min(10, Math.floor(level || 1)));
  engine.stats.recalculateAll(engine.state);
}

export function setTalentRank(engine, hero, nodeId, rank) {
  if (!hero.talentRanks) hero.talentRanks = {};
  hero.talentRanks[nodeId] = Math.max(0, Math.floor(rank || 0));
  engine.stats.recalculateAll(engine.state);
}

export function resetTalentRanks(engine, hero) {
  hero.talentRanks = {};
  engine.stats.recalculateAll(engine.state);
}

export function heroSnapshot(engine, hero) {
  const stats = engine.stats.getHeroStats(hero.id) || {};
  const ch = getCharacterById(hero.characterId || hero.classId);
  const skills = getCharacterSkills(hero.characterId || hero.classId);
  return {
    hero,
    character: ch,
    stats,
    skills,
    activeSkills: engine.stats.getEquippedActiveSkills(hero),
    ultimate: engine.stats.getEquippedUltimateSkill(hero),
    passive: engine.stats.getCorePassiveSkill(hero),
    tree: getHeroSkillTreeNodes(hero.characterId || hero.classId),
  };
}

export function deepClone(value) {
  if (typeof structuredClone === 'function') {
    try { return structuredClone(value); } catch { /* fall through */ }
  }
  return JSON.parse(JSON.stringify(value));
}

export { COMBAT_STAT_LIST };

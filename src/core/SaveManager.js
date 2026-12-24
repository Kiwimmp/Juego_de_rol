import { gearById } from '../data/gear.js';
import { FIELD_ACTIVES } from '../data/fieldPaths.js';
import { initRoutes, routeLevel, hasRoutes } from '../data/routes.js';

// 在版本校验前迁移。保留英雄实例、槽位及每件装备的 UID、等级、词条、宝石。
const retired = { berserker_guard:'wild_colossus', combo_fighter:'gunblade_dancer' };
const oldNames = { '狂战守卫':'莽荒巨像', '连击武者':'铳刃舞者' };
const previousWeaponNames = {
  wild_colossus:['赤血斧','坚忍锤','倒刺长枪'],gunblade_dancer:['沉铁拳套','疾风拳刃','破阵臂铠'],
  flame_mage:['余烬书','熔核杖','焚天宝珠'],tide_mage:['深海杖','环潮珠','清泉瓶'],
};
export function migrateFieldRoster(data) {
  function visit(o) {
    if (!o || typeof o !== 'object') return;
    for (const [key,v] of Object.entries(o)) {
      if (typeof v === 'string' && ['owner','ownerId','characterId','classId','templateId','artId','weaponId','portraitId','spriteId'].includes(key))
        o[key] = v.replace(/^(berserker_guard|combo_fighter)(?=_|$)/, id=>retired[id]);
      else if (typeof v==='object') visit(v);
    }
    const template=gearById[o.templateId];
    if(template && previousWeaponNames[template.owner] && typeof o.name==='string' && !o.name.includes(template.name)){
      const old=previousWeaponNames[template.owner][Number(template.id.at(-1))-1];
      o.name=o.name.replace(old,template.name);
    }
    if (!o.characterId && FIELD_ACTIVES[o.classId] && (o.equipment||o.equippedActiveIds)) o.characterId=o.classId;
    if (FIELD_ACTIVES[o.characterId] && (o.equipment || o.equippedActiveIds)) {
      if (Object.hasOwn(oldNames,o.name)) o.name = oldNames[o.name];
      const levels = o.skillLevels ||= {};
      for (const key of Object.keys(levels)) {
        const match = /^(bg|cf|flm|tdm)_([au])([1-6])$/.exec(key);
        if (!match) continue;
        const id = FIELD_ACTIVES[o.characterId][Number(match[3])-1+(match[2]==='u'?6:0)];
        levels[id] = Math.max(levels[id] || 1, levels[key]);
        delete levels[key];
      }
      initRoutes(o);
    }
  }
  visit(data);
  return data;
}
/**
 * ============================================================================
 * 存档管理器 (V8.0)
 * ----------------------------------------------------------------------------
 * - SAVE_VERSION = 8，新存储键 idle_rpg_party_save_v8；
 * - 兼容读取 V7 (idle_rpg_party_save_v7) 及更早版本存档；
 * - 迁移前自动保留原始 V7 存档备份至 idle_rpg_party_save_v7_backup；
 * - 迁移完全幂等：重复加载绝不重复转换角色或重复发放经验补偿；
 * - 去重 & 超容 (>12) 严格核算可追溯升级经验并完整返还全部装备（满仓进 overflow）。
 * ============================================================================
 */

import {
  CHARACTERS,
  CHARACTER_LIST,
  INITIAL_CHARACTER_IDS,
  isValidCharacterId,
} from '../data/characters.js';
import { createEmptyStatAlloc, GRID_SIZE, MAX_EQUIPPED_ACTIVES, migrateStatAlloc } from '../data/classes.js';
import { expToNextLevel } from '../data/formulas.js';

export const SAVE_VERSION = 8;
export const V8_STORAGE_KEY = 'idle_rpg_party_save_v8';
export const V7_STORAGE_KEY = 'idle_rpg_party_save_v7';
export const V7_BACKUP_KEY = 'idle_rpg_party_save_v7_backup';

const LEGACY_CLASS_MAP = {
  guardian: 'tank',
  berserker: 'warrior',
  ranger: 'archer',
  bard: 'support',
};

/** 优先依据旧 jobId（来自 src/data/jobs.js 21 进阶职业）精准映射到 12 名新固定角色 */
const JOB_TO_CHARACTER_MAP = {
  paladin: 'shield_knight',
  warlord: 'shield_knight',
  sunder_lord: 'wild_colossus',
  sword_saint: 'wild_colossus',
  blood_reaver: 'wild_colossus',
  army_breaker: 'wild_colossus',
  shadow_king: 'shadow_assassin',
  plague_king: 'shadow_assassin',
  gale_blade: 'shadow_assassin',
  deadeye: 'gunblade_dancer',
  rain_lord: 'gunblade_dancer',
  ranger_lord: 'gunblade_dancer',
  pyromancer: 'flame_mage',
  arcane_master: 'thunder_mage',
  frost_queen: 'frost_mage',
  saint: 'holy_bishop',
  wishgranter: 'life_priest',
  inquisitor: 'holy_bishop',
  war_commander: 'war_bard',
  warden: 'curse_warlock',
  harvest_king: 'life_priest',
};

/** 旧 classId 默认主映射 */
const CLASS_TO_CHARACTER_MAP = {
  tank: 'shield_knight',
  warrior: 'wild_colossus',
  assassin: 'shadow_assassin',
  archer: 'gunblade_dancer',
  mage: 'flame_mage',
  priest: 'holy_bishop',
  support: 'war_bard',
};

/** 冲突重分配时的同定位/相近定位候选顺位 */
const FALLBACK_POOL_BY_GROUP = {
  tank: ['shield_knight', 'wild_colossus', 'gunblade_dancer', 'tide_mage'],
  physical_dps: ['shadow_assassin', 'gunblade_dancer', 'wild_colossus', 'flame_mage'],
  magic_dps: ['flame_mage', 'frost_mage', 'thunder_mage', 'tide_mage', 'curse_warlock'],
  healer: ['holy_bishop', 'life_priest', 'tide_mage', 'war_bard'],
  support: ['war_bard', 'curse_warlock', 'tide_mage', 'life_priest'],
};

const ACTIVE_UNLOCK_LEVELS = [1, 1, 10, 20, 30, 40];
const ULT_UNLOCK_LEVELS = [15, 40];

function calcTraceableHeroExpSpent(level, curExp = 0) {
  const lv = Math.max(1, Math.floor(level || 1));
  let total = Math.max(0, Math.floor(curExp || 0));
  for (let l = 1; l < lv; l++) {
    total += expToNextLevel(l);
  }
  return total;
}

function inferCharacterForNovice(hero, usedSet) {
  const alloc = migrateStatAlloc(hero.statAlloc);
  const skills = new Set(hero.equippedActiveIds || []);
  let preferred = 'shield_knight';
  if (skills.has('nov_taunt_guard') || (alloc.vit || 0) + (alloc.end || 0) >= Math.max(alloc.str || 0, alloc.spi || 0) + 4) {
    preferred = 'shield_knight';
  } else if (skills.has('nov_battle_hymn') || (alloc.spi || 0) > (alloc.str || 0) + 2) {
    preferred = !usedSet.has('holy_bishop') ? 'holy_bishop' : 'flame_mage';
  } else if (skills.has('nov_ember_bolt')) {
    preferred = 'flame_mage';
  } else if (skills.has('nov_pierce_shot') || (alloc.agi || 0) + (alloc.per || 0) > (alloc.vit || 0)) {
    preferred = 'shadow_assassin';
  } else {
    preferred = INITIAL_CHARACTER_IDS.find((id) => !usedSet.has(id)) || 'shield_knight';
  }
  return preferred;
}

function resolveTargetCharacter(hero, usedSet) {
  const rawCharId = hero.characterId || hero.classId;
  if (isValidCharacterId(rawCharId)) {
    if (!usedSet.has(rawCharId)) return { charId: rawCharId, reassigned: false };
    const role = CHARACTERS[rawCharId].role;
    const pool = FALLBACK_POOL_BY_GROUP[role] || [];
    const alt = pool.find((id) => !usedSet.has(id)) || CHARACTER_LIST.find((c) => !usedSet.has(c.id))?.id;
    return alt ? { charId: alt, reassigned: true } : { charId: null, reassigned: true };
  }

  let primary = null;
  if (hero.jobId && JOB_TO_CHARACTER_MAP[hero.jobId]) {
    primary = JOB_TO_CHARACTER_MAP[hero.jobId];
  } else if (hero.classId && CLASS_TO_CHARACTER_MAP[hero.classId]) {
    primary = CLASS_TO_CHARACTER_MAP[hero.classId];
  } else {
    primary = inferCharacterForNovice(hero, usedSet);
  }

  if (primary && !usedSet.has(primary)) {
    return { charId: primary, reassigned: false };
  }
  const role = primary ? CHARACTERS[primary]?.role : 'physical_dps';
  const pool = FALLBACK_POOL_BY_GROUP[role] || [];
  const alt = pool.find((id) => !usedSet.has(id)) || CHARACTER_LIST.find((c) => !usedSet.has(c.id))?.id;
  return alt ? { charId: alt, reassigned: true } : { charId: null, reassigned: true };
}

function sanitizeLegacyItem(item) {
  if (!item || !Array.isArray(item.modifiers)) return;
  for (const m of item.modifiers) {
    if (m && m.stat === 'atkSpeed') {
      m.stat = 'critDmg';
      m.mode = 'flat';
      if (m.label === '攻击速度') m.label = '暴击伤害';
    }
  }
}

export class SaveManager {
  /**
   * @param {string} [storageKey='idle_rpg_party_save_v8']
   */
  constructor(storageKey = V8_STORAGE_KEY) {
    this.storageKey = storageKey;
  }

  get _hasLocalStorage() {
    return typeof globalThis !== 'undefined' && typeof globalThis.localStorage !== 'undefined';
  }

  save(state) {
    const payload = {
      version: SAVE_VERSION,
      savedAt: Date.now(),
      data: state,
    };
    const json = JSON.stringify(payload);
    if (this._hasLocalStorage) {
      globalThis.localStorage.setItem(this.storageKey, json);
    }
    return payload;
  }

  load() {
    if (!this._hasLocalStorage) return null;
    const v8Raw = globalThis.localStorage.getItem(this.storageKey);
    if (v8Raw) {
      try {
        return this.migrate(JSON.parse(v8Raw));
      } catch (err) {
        console.warn('[SaveManager] V8 存档解析失败，尝试回退 V7:', err);
      }
    }

    const legacyKeys = [
      V7_STORAGE_KEY,
      'idle_rpg_party_save_v6',
      'idle_rpg_party_save_v5',
      'idle_rpg_party_save_v4',
      'idle_rpg_party_save_v3',
      'idle_rpg_party_save_v2',
      'idle_rpg_save_v1',
    ];
    let raw = null;
    let sourceKey = null;
    for (const k of legacyKeys) {
      const val = globalThis.localStorage.getItem(k);
      if (val) {
        raw = val;
        sourceKey = k;
        break;
      }
    }
    if (!raw) return null;

    try {
      // 迁移前保留原始 V7 存档备份（若备份尚不存在则写入，不覆盖）
      if (!globalThis.localStorage.getItem(V7_BACKUP_KEY)) {
        globalThis.localStorage.setItem(V7_BACKUP_KEY, raw);
      }
      const parsed = JSON.parse(raw);
      const migrated = this.migrate(parsed, { sourceKey });
      if (migrated?.data) {
        this.save(migrated.data);
      }
      return migrated;
    } catch (err) {
      console.warn('[SaveManager] 旧存档解析失败，将使用新档:', err);
      return null;
    }
  }

  getLegacyBackup() {
    if (!this._hasLocalStorage) return null;
    return globalThis.localStorage.getItem(V7_BACKUP_KEY);
  }

  clear() {
    if (this._hasLocalStorage) {
      globalThis.localStorage.removeItem(this.storageKey);
      globalThis.localStorage.removeItem(V7_STORAGE_KEY);
      globalThis.localStorage.removeItem('idle_rpg_party_save_v6');
      globalThis.localStorage.removeItem('idle_rpg_party_save_v5');
      globalThis.localStorage.removeItem('idle_rpg_party_save_v4');
      globalThis.localStorage.removeItem('idle_rpg_party_save_v3');
      globalThis.localStorage.removeItem('idle_rpg_party_save_v2');
      globalThis.localStorage.removeItem('idle_rpg_save_v1');
    }
  }

  exportString(state) {
    const payload = {
      version: SAVE_VERSION,
      savedAt: Date.now(),
      data: state,
    };
    const json = JSON.stringify(payload);
    if (typeof btoa === 'function') {
      return btoa(unescape(encodeURIComponent(json)));
    }
    return Buffer.from(json, 'utf8').toString('base64');
  }

  importString(str) {
    const clean = (str || '').trim();
    if (!clean) throw new Error('存档字符串为空');
    const decodedJson =
      typeof atob === 'function'
        ? decodeURIComponent(escape(atob(clean)))
        : Buffer.from(clean, 'base64').toString('utf8');
    const parsed = JSON.parse(decodedJson);
    if (!parsed || typeof parsed !== 'object' || !parsed.data) {
      throw new Error('无效的存档格式');
    }
    return this.migrate(parsed);
  }

  /**
   * 完整幂等迁移链：v1 -> v2 -> v4 -> v5 -> v6 -> v7 -> v8（固定 12 角色 + 独立技能等级/技能树）
   */
  migrate(payload, opts = {}) {
    if (!payload || !payload.data) return null;
    const version = payload.version ?? 1;

    // 清理已移除旧系统残留字段
    if (payload.data.training) delete payload.data.training;
    if (payload.data.options && 'autoTrain' in payload.data.options) delete payload.data.options.autoTrain;
    if ('rooms' in payload.data) delete payload.data.rooms;
    if ('farmGrid' in payload.data) delete payload.data.farmGrid;
    if ('riverId' in payload.data) delete payload.data.riverId;
    if ('specialMaterials' in payload.data) delete payload.data.specialMaterials;

    // v1 -> v2
    if (version < 2 && payload.data.hero && !Array.isArray(payload.data.roster)) {
      const oldHero = payload.data.hero;
      const leader = {
        id: 'hero_1',
        name: oldHero.name || '老牌剑士',
        classId: 'berserker',
        level: oldHero.level || 1,
        exp: oldHero.exp || 0,
        expToNext: oldHero.expToNext || 85,
        hp: oldHero.hp || 150,
        alive: true,
        equipment: payload.data.equipment || {
          weapon: null,
          armor: null,
          helm: null,
          pants: null,
          ring: null,
          amulet: null,
        },
      };
      payload.data.roster = [leader];
      payload.data.party = { slots: [leader.id, null, null, null] };
      payload.data.counters = {
        itemUid: payload.data.counters?.itemUid || 0,
        heroUid: 1,
      };
      if (payload.data.stage && payload.data.stage.stageWaves === undefined) {
        payload.data.stage.stageWaves = 0;
      }
      if (payload.data.statsTracker && payload.data.statsTracker.partyWipes === undefined) {
        payload.data.statsTracker.partyWipes = 0;
      }
      delete payload.data.hero;
      delete payload.data.equipment;
      payload.version = 2;
    }

    // v2/v3 -> v4
    if ((payload.version ?? version) < 4) {
      const oldSlots = payload.data.party?.slots;
      if (Array.isArray(oldSlots) && oldSlots.length === 4) {
        const grid = new Array(GRID_SIZE).fill(null);
        grid[0] = oldSlots[0] || null;
        grid[1] = oldSlots[1] || null;
        grid[6] = oldSlots[2] || null;
        grid[7] = oldSlots[3] || null;
        payload.data.party = { slots: grid };
      }
      if (Array.isArray(payload.data.roster)) {
        for (const h of payload.data.roster) {
          if (LEGACY_CLASS_MAP[h.classId]) {
            h.classId = h.level >= 20 ? LEGACY_CLASS_MAP[h.classId] : 'novice';
          }
          h.statAlloc = migrateStatAlloc(h.statAlloc);
          h.skillRanks = h.skillRanks || {};
        }
      }
      payload.version = 4;
    }

    // v4 -> v5 -> v6
    if ((payload.version ?? version) < 6) {
      payload.data.options = payload.data.options || {};
      if (payload.data.options.autoBattle === undefined) {
        payload.data.options.autoBattle = true;
      }
      payload.version = 6;
    }

    // 清理旧装备 atkSpeed 词条 -> critDmg
    if (Array.isArray(payload.data.inventory)) {
      for (const item of payload.data.inventory) sanitizeLegacyItem(item);
    }
    if (Array.isArray(payload.data.overflow)) {
      for (const item of payload.data.overflow) sanitizeLegacyItem(item);
    }
    if (Array.isArray(payload.data.roster)) {
      for (const h of payload.data.roster) {
        if (h?.equipment) {
          for (const item of Object.values(h.equipment)) sanitizeLegacyItem(item);
        }
      }
    }

    migrateFieldRoster(payload.data);
    // v7 -> v8（幂等执行：若已迁移过且为合法 V8 角色结构，仅做轻量不变量校验，绝不重复补偿）
    const alreadyV8 =
      (payload.version ?? version) >= 8 &&
      Array.isArray(payload.data.roster) &&
      payload.data.roster.every((h) => h.isMercenary || isValidCharacterId(h.characterId));

    if (!alreadyV8) {
      this._migrateV7ToV8(payload.data, version, opts);
    } else {
      // 确保已迁移的 V8 存档字段完整合法
      this._ensureV8Invariants(payload.data);
    }

    migrateFieldRoster(payload.data);
    payload.version = SAVE_VERSION;
    return payload;
  }

  _migrateV7ToV8(data, fromVersion, opts = {}) {
    data.meta = data.meta || { createdAt: Date.now(), playTimeSeconds: 0 };
    data.currencies = data.currencies || { gold: 0, expPool: 0, shards: 0 };
    data.inventory = Array.isArray(data.inventory) ? data.inventory : [];
    data.overflow = Array.isArray(data.overflow) ? data.overflow : [];
    data.warehouseCap = Math.max(120, Number(data.warehouseCap) || 120);
    data.party = data.party || { slots: new Array(GRID_SIZE).fill(null) };
    if (!Array.isArray(data.party.slots) || data.party.slots.length !== GRID_SIZE) {
      const next = new Array(GRID_SIZE).fill(null);
      (data.party.slots || []).slice(0, GRID_SIZE).forEach((id, i) => {
        next[i] = id || null;
      });
      data.party.slots = next;
    }

    const oldRoster = Array.isArray(data.roster) ? data.roster : [];
    const deployedSet = new Set(data.party.slots.filter(Boolean));
    const permanentOld = oldRoster.filter((h) => h && !h.isMercenary);
    const mercenariesOld = oldRoster.filter((h) => h && h.isMercenary);

    // 排序：已上阵优先 -> 等级降序 -> 已装备数量降序 -> 原始顺序
    const scored = permanentOld.map((h, idx) => {
      const equipCount = Object.values(h.equipment || {}).filter(Boolean).length;
      return { hero: h, idx, deployed: deployedSet.has(h.id) ? 0 : 1, level: h.level || 1, equipCount };
    });
    scored.sort((a, b) => {
      if (a.deployed !== b.deployed) return a.deployed - b.deployed;
      if (b.level !== a.level) return b.level - a.level;
      if (b.equipCount !== a.equipCount) return b.equipCount - a.equipCount;
      return a.idx - b.idx;
    });

    const usedChars = new Set();
    const keptRoster = [];
    const removedHeroIds = new Set();
    const mappings = [];
    let expRefunded = 0;
    let itemsReturned = 0;
    let overflowCount = 0;

    for (const entry of scored) {
      const h = entry.hero;
      const { charId, reassigned } = resolveTargetCharacter(h, usedChars);

      if (!charId) {
        // 超出 12 名固定角色上限：返还可追溯经验至经验池，完整卸下并返还所有装备
        removedHeroIds.add(h.id);
        const refund = calcTraceableHeroExpSpent(h.level, h.exp);
        expRefunded += refund;
        data.currencies.expPool = (data.currencies.expPool || 0) + refund;

        for (const item of Object.values(h.equipment || {})) {
          if (!item) continue;
          sanitizeLegacyItem(item);
          if (data.inventory.length < data.warehouseCap) {
            data.inventory.push(item);
          } else {
            data.overflow.push(item);
            overflowCount++;
          }
          itemsReturned++;
        }
        mappings.push({
          oldHeroId: h.id,
          oldName: h.name,
          oldClassId: h.classId,
          oldJobId: h.jobId || null,
          action: 'overflow_refunded',
          expRefunded: refund,
        });
        continue;
      }

      usedChars.add(charId);
      const ch = CHARACTERS[charId];
      const lv = Math.max(1, Math.floor(h.level || 1));
      const equip = {
        weapon: h.equipment?.weapon || null,
        armor: h.equipment?.armor || null,
        helm: h.equipment?.helm || null,
        pants: h.equipment?.pants || null,
        ring: h.equipment?.ring || null,
        amulet: h.equipment?.amulet || null,
      };
      for (const item of Object.values(equip)) sanitizeLegacyItem(item);

      const unlockedActives = ch.activeSkillIds.filter((id,i)=>lv>=(hasRoutes(ch.id)?routeLevel(ch.id,id):ACTIVE_UNLOCK_LEVELS[i]??1));
      const unlockedUlts = ch.ultimateSkillIds.filter((_, i) => lv >= (ULT_UNLOCK_LEVELS[i] ?? 15));
      const skillLevels = {};
      for (const sid of [...unlockedActives, ...unlockedUlts]) skillLevels[sid] = 1;

      const migratedHero = {
        id: h.id,
        characterId: ch.id,
        classId: ch.id,
        name: ch.name,
        level: lv,
        exp: Math.max(0, Math.floor(h.exp || 0)),
        expToNext: expToNextLevel(lv),
        hp: Math.max(1, Math.floor(h.hp || 100)),
        alive: h.alive !== false,
        statAlloc: migrateStatAlloc(h.statAlloc),
        skillLevels,
        talentRanks: {},
        equippedActiveIds: unlockedActives.slice(0, MAX_EQUIPPED_ACTIVES),
        equippedUltimateId: unlockedUlts[0] || null,
        equippedPassiveIds: [],
        equipment: equip,
      };

      keptRoster.push(migratedHero);
      mappings.push({
        oldHeroId: h.id,
        oldName: h.name,
        oldClassId: h.classId,
        oldJobId: h.jobId || null,
        newCharacterId: ch.id,
        newName: ch.name,
        reassigned,
        action: reassigned ? 'reassigned' : 'mapped',
      });
    }

    // 临时迷宫佣兵若存在，也迁移至合法固定角色模板（不占永久拥有集合）
    for (const m of mercenariesOld) {
      const targetId = isValidCharacterId(m.characterId || m.classId)
        ? m.characterId || m.classId
        : CLASS_TO_CHARACTER_MAP[m.classId] || 'shield_knight';
      const ch = CHARACTERS[targetId];
      const lv = Math.max(1, Math.floor(m.level || 20));
      const unlockedActives = ch.activeSkillIds.filter((id,i)=>lv>=(hasRoutes(ch.id)?routeLevel(ch.id,id):ACTIVE_UNLOCK_LEVELS[i]??1));
      const unlockedUlts = ch.ultimateSkillIds.filter((_, i) => lv >= (ULT_UNLOCK_LEVELS[i] ?? 15));
      keptRoster.push({
        ...m,
        characterId: ch.id,
        classId: ch.id,
        isMercenary: true,
        statAlloc: migrateStatAlloc(m.statAlloc),
        skillLevels: Object.fromEntries([...unlockedActives, ...unlockedUlts].map((id) => [id, 1])),
        talentRanks: {},
        equippedActiveIds: unlockedActives.slice(0, MAX_EQUIPPED_ACTIVES),
        equippedUltimateId: unlockedUlts[0] || null,
        equippedPassiveIds: [],
      });
    }

    data.roster = keptRoster;
    const validIds = new Set(keptRoster.map((h) => h.id));
    data.party.slots = data.party.slots.map((id) => (id && validIds.has(id) && !removedHeroIds.has(id) ? id : null));
    if (!data.party.slots.some(Boolean) && keptRoster.length > 0) {
      data.party.slots[1] = keptRoster[0].id;
    }

    // 同步重建 heroUid 计数器
    let maxHeroUid = data.counters?.heroUid || 0;
    for (const h of keptRoster) {
      const m = String(h.id || '').match(/(\d+)$/);
      if (m) maxHeroUid = Math.max(maxHeroUid, Number(m[1]));
    }
    data.counters = { itemUid: data.counters?.itemUid || 0, heroUid: maxHeroUid };

    data.meta.v8Migrated = true;
    data.meta.v8MigrationReport = {
      migratedAt: Date.now(),
      fromVersion,
      sourceKey: opts.sourceKey || null,
      keptCount: keptRoster.filter((h) => !h.isMercenary).length,
      overflowHeroCount: removedHeroIds.size,
      expRefunded,
      itemsReturned,
      overflowItemsCount: overflowCount,
      note: '旧技能树点数与转职已清空，请按 V8.0 新公式重新分配技能树点数（Lv.10 起 5 点，上限 30 点）；所有已解锁技能初始化为 Lv.1。',
      mappings,
    };
  }

  _ensureV8Invariants(data) {
    if (!Array.isArray(data.roster)) return;
    const seen = new Set();
    for (const h of data.roster) {
      const chId = isValidCharacterId(h.characterId) ? h.characterId : isValidCharacterId(h.classId) ? h.classId : 'shield_knight';
      h.characterId = chId;
      h.classId = chId;
      h.statAlloc = migrateStatAlloc(h.statAlloc || createEmptyStatAlloc());
      h.skillLevels = h.skillLevels || {};
      h.talentRanks = h.talentRanks || {};
      h.equippedPassiveIds = [];
      if ('jobId' in h) delete h.jobId;
      if ('skillRanks' in h) delete h.skillRanks;
      if (!h.isMercenary) seen.add(chId);
    }
  }
}

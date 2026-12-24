import { currentPath, routes, routeCores, routeLevel, hasRoutes, setRouteCore, initRoutes } from '../data/routes.js';
import { knightPassives } from '../data/knight.js';
import { assassinPassives } from '../data/assassin.js';
import { Events } from '../core/EventBus.js';
import {
  CHARACTERS,
  CHARACTER_LIST,
  getCharacterById,
  INITIAL_CHARACTER_IDS,
  INITIAL_FORMATION_SLOTS,
  isValidCharacterId,
} from '../data/characters.js';
import {
  ATTRIBUTE_ALLOCATIONS,
  calcTotalStatPoints,
  calcTotalTalentPoints,
  CLASSES,
  createEmptyStatAlloc,
  FORMATION_SLOTS,
  GRID_SIZE,
  MAX_EQUIPPED_ACTIVES,
  MAX_PARTY_DEPLOY,
  PARTY_SYNERGIES,
} from '../data/classes.js';
import {
  calcRecruitCost,
  calcSkillUpgradeCost,
  expToNextLevel,
  heroBaseStats,
  SKILL_LEVEL_REQUIREMENTS,
  SKILL_MAX_LEVEL,
} from '../data/formulas.js';
import { SKILLS_MAP } from '../data/skills.js';
import { getHeroSkillTreeNodes, getSpecBranches } from '../data/skillTrees.js';

/** 技能解锁等级门槛（对应每角色的 6 个主动技能与 2 个终极技能顺序） */
export const ACTIVE_SKILL_UNLOCK_LEVELS = Object.freeze([1, 1, 10, 20, 30, 40]);
export const ULTIMATE_SKILL_UNLOCK_LEVELS = Object.freeze([15, 40]);

/**
 * V8.0 固定角色小队、九宫格站位（最多 6 人）、六维属性点、独立技能等级与 36 分支技能树管理系统
 */
export class PartySystem {
  constructor(bus) {
    this.bus = bus;
  }

  // ==================== 永久角色库与唯一性检查 ====================

  getPermanentRoster(state) {
    return (state.roster || []).filter((h) => !h.isMercenary);
  }

  getMaxRosterSize() {
    return CHARACTER_LIST.length;
  }

  hasCharacter(state, characterId) {
    if (!characterId) return false;
    return this.getPermanentRoster(state).some((h) => (h.characterId || h.classId) === characterId);
  }

  getHeroByCharacterId(state, characterId) {
    if (!characterId) return null;
    return this.getPermanentRoster(state).find((h) => (h.characterId || h.classId) === characterId) || null;
  }

  getUnownedCharacters(state) {
    const owned = new Set(this.getPermanentRoster(state).map((h) => h.characterId || h.classId));
    return CHARACTER_LIST.filter((ch) => !owned.has(ch.id));
  }

  getNextRecruitCost(state) {
    return calcRecruitCost(this.getPermanentRoster(state).length);
  }

  /**
   * 角色图鉴与招募列表（返回全部 12 名固定角色的拥有/上阵/等级/费用状态）
   */
  getCharacterCatalog(state) {
    const nextCost = this.getNextRecruitCost(state);
    return CHARACTER_LIST.map((ch) => {
      const hero = this.getHeroByCharacterId(state, ch.id);
      const slotIndex = hero ? state.party.slots.indexOf(hero.id) : -1;
      return {
        character: ch,
        owned: Boolean(hero),
        hero,
        deployed: slotIndex >= 0,
        slotIndex,
        level: hero?.level || 0,
        recruitCost: hero ? 0 : nextCost,
      };
    });
  }

  // ==================== 固定角色创建与开局初始化 ====================

  /**
   * 创建一名固定角色实例（支持临时迷宫佣兵传入自定义名称与等级）
   * 兼容调用签名：
   * - createHero(state, 'shadow_assassin', 1)
   * - createHero(state, '霜刃·维克', 25, 'frost_mage') // 迷宫临时佣兵
   */
  createHero(state, characterIdOrName = 'shield_knight', initialLevel = 1, explicitClassId = null) {
    let charId = null;
    let customName = null;
    if (isValidCharacterId(characterIdOrName)) {
      charId = characterIdOrName;
    } else if (isValidCharacterId(explicitClassId)) {
      charId = explicitClassId;
      customName = typeof characterIdOrName === 'string' && characterIdOrName.trim() ? characterIdOrName.trim() : null;
    } else {
      charId = 'shield_knight';
      customName = typeof characterIdOrName === 'string' && characterIdOrName.trim() ? characterIdOrName.trim() : null;
    }

    const ch = getCharacterById(charId) || CHARACTERS.shield_knight;
    const uid = ++state.counters.heroUid;
    const lv = Math.max(1, Math.floor(initialLevel || 1));
    const base = heroBaseStats(lv, CLASSES[ch.id]);

    const hero = {
      id: `hero_${uid}`,
      characterId: ch.id,
      classId: ch.id,
      name: customName || ch.name,
      level: lv,
      exp: 0,
      expToNext: expToNextLevel(lv),
      hp: base.maxHp,
      alive: true,
      statAlloc: createEmptyStatAlloc(),
      skillLevels: {},
      talentRanks: {},
      equippedActiveIds: [],
      equippedUltimateId: null,
      equippedPassiveIds: [],
      equipment: {
        weapon: null,
        armor: null,
        helm: null,
        pants: null,
        ring: null,
        amulet: null,
      },
    };

    this._initUnlockedSkillDefaults(hero);
    return hero;
  }

  /**
   * 开局初始化：默认拥有 4 名固定角色（圣盾骑士、暗影刺客、烈焰法师、圣光主教）并按定位入列九宫格
   */
  initDefaultParty(state) {
    state.roster = [];
    state.party.slots = new Array(GRID_SIZE).fill(null);

    for (const charId of INITIAL_CHARACTER_IDS) {
      const hero = this.createHero(state, charId, 1);
      state.roster.push(hero);
      const slotIdx = INITIAL_FORMATION_SLOTS[charId];
      if (typeof slotIdx === 'number' && !state.party.slots[slotIdx]) {
        state.party.slots[slotIdx] = hero.id;
      }
    }
  }

  getHeroById(state, heroId) {
    if (!heroId) return null;
    return state.roster.find((h) => h.id === heroId) || null;
  }

  getActiveCount(state) {
    return state.party.slots.filter(Boolean).length;
  }

  getActiveMembers(state) {
    const members = [];
    for (let i = 0; i < GRID_SIZE; i++) {
      const heroId = state.party.slots[i];
      if (!heroId) continue;
      const hero = this.getHeroById(state, heroId);
      if (hero) {
        const ch = getCharacterById(hero.characterId || hero.classId);
        members.push({
          hero,
          slotIndex: i,
          formation: FORMATION_SLOTS[i],
          classCfg: CLASSES[hero.classId] || CLASSES.shield_knight,
          characterCfg: ch || CHARACTERS.shield_knight,
        });
      }
    }
    return members;
  }

  getBenchMembers(state) {
    const activeIds = new Set(state.party.slots.filter(Boolean));
    return state.roster.filter((h) => !activeIds.has(h.id));
  }

  getActiveSynergies(state) {
    const slotMap = state.party.slots.map((id) => this.getHeroById(state, id));
    const activeHeroes = slotMap.filter(Boolean);
    return PARTY_SYNERGIES.filter((syn) => syn.check(activeHeroes, slotMap));
  }

  // ==================== 指定角色招募与九宫格编队 ====================

  /**
   * 指定角色招募（金币招募或由抽卡系统以 free=true 调用）
   * @param {object} state
   * @param {string|null} characterId 指定招募的固定角色 ID（缺省时取首个未拥有角色）
   * @param {boolean} [free=false]
   */
  recruitHero(state, characterId = null, free = false) {
    const unowned = this.getUnownedCharacters(state);
    if (unowned.length === 0) {
      return { ok: false, reason: `全部 ${CHARACTER_LIST.length} 名角色已集齐` };
    }

    let targetChar = null;
    if (characterId && isValidCharacterId(characterId)) {
      if (this.hasCharacter(state, characterId)) {
        return { ok: false, reason: `已拥有【${CHARACTERS[characterId].name}】，无法重复招募` };
      }
      targetChar = CHARACTERS[characterId];
    } else if (characterId) {
      return { ok: false, reason: '无效的角色配置 ID' };
    } else {
      targetChar = unowned[0];
    }

    const cost = free ? 0 : this.getNextRecruitCost(state);
    if (state.currencies.gold < cost) {
      return { ok: false, reason: '金币不足', cost };
    }

    state.currencies.gold -= cost;
    const hero = this.createHero(state, targetChar.id, 1);
    state.roster.push(hero);

    // 若当前上场人数 < 6，按角色前后排偏好自动放入九宫格空位
    let deployedSlot = -1;
    if (this.getActiveCount(state) < MAX_PARTY_DEPLOY) {
      const prefByRow = {
        front: [1, 0, 2, 4, 3, 5, 7, 6, 8],
        mid: [4, 3, 5, 7, 6, 8, 0, 2, 1],
        back: [7, 6, 8, 4, 3, 5, 2, 0, 1],
      };
      const order = prefByRow[targetChar.preferredRow] || prefByRow.mid;
      const emptySlot = order.find((idx) => !state.party.slots[idx]);
      if (emptySlot !== undefined) {
        state.party.slots[emptySlot] = hero.id;
        deployedSlot = emptySlot;
      }
    }

    this.bus.emit(Events.HERO_RECRUITED, { hero, character: targetChar, cost, deployedSlot });
    this.bus.emit(Events.PARTY_CHANGED, { reason: 'recruit', heroId: hero.id, characterId: targetChar.id });
    return { ok: true, hero, character: targetChar, cost, deployedSlot };
  }

  assignToSlot(state, slotIndex, heroId) {
    if (slotIndex < 0 || slotIndex >= GRID_SIZE) return { ok: false, reason: '无效格位' };
    const hero = this.getHeroById(state, heroId);
    if (!hero) return { ok: false, reason: '无效英雄' };

    const oldSlot = state.party.slots.indexOf(heroId);
    const previousOccupant = state.party.slots[slotIndex];

    if (oldSlot === slotIndex) return { ok: true };

    if (oldSlot < 0 && !previousOccupant && this.getActiveCount(state) >= MAX_PARTY_DEPLOY) {
      return { ok: false, reason: `九宫格最多同时上场 ${MAX_PARTY_DEPLOY} 名角色` };
    }

    if (oldSlot >= 0) {
      state.party.slots[oldSlot] = previousOccupant;
    }
    state.party.slots[slotIndex] = heroId;

    this.bus.emit(Events.PARTY_CHANGED, { reason: 'assign', slotIndex, heroId });
    return { ok: true };
  }

  removeFromSlot(state, slotIndex) {
    if (slotIndex < 0 || slotIndex >= GRID_SIZE) return false;
    if (!state.party.slots[slotIndex]) return false;
    if (this.getActiveCount(state) <= 1) return false;

    const removedId = state.party.slots[slotIndex];
    state.party.slots[slotIndex] = null;
    this.bus.emit(Events.PARTY_CHANGED, { reason: 'remove', slotIndex, heroId: removedId });
    return true;
  }

  swapSlots(state, slotA, slotB) {
    if (slotA < 0 || slotA >= GRID_SIZE || slotB < 0 || slotB >= GRID_SIZE || slotA === slotB) {
      return false;
    }
    const tmp = state.party.slots[slotA];
    state.party.slots[slotA] = state.party.slots[slotB];
    state.party.slots[slotB] = tmp;
    this.bus.emit(Events.PARTY_CHANGED, { reason: 'swap', slotA, slotB });
    return true;
  }

  /**
   * 固定角色唯一且不可遣散；仅允许清理临时迷宫佣兵
   */
  dismissHero(state, heroId) {
    if (state.party.slots.includes(heroId)) return false;
    const idx = state.roster.findIndex((h) => h.id === heroId);
    if (idx < 0) return false;
    const target = state.roster[idx];
    if (!target.isMercenary) return false;
    const [removed] = state.roster.splice(idx, 1);
    for (const item of Object.values(removed.equipment || {})) {
      if (item) state.inventory.unshift(item);
    }
    this.bus.emit(Events.PARTY_CHANGED, { reason: 'dismiss', heroId });
    return true;
  }

  // ==================== 六维属性点分配与免费洗点 ====================

  getStatPointsInfo(hero) {
    const total = calcTotalStatPoints(hero.level);
    const alloc = hero.statAlloc || {};
    const spent = Object.values(alloc).reduce((s, n) => s + (n || 0), 0);
    return { total, spent, available: Math.max(0, total - spent) };
  }

  allocateStatPoint(state, heroId, attrId, points = 1) {
    const hero = this.getHeroById(state, heroId);
    if (!hero) return { ok: false, reason: '无效英雄' };
    if (!ATTRIBUTE_ALLOCATIONS.some((a) => a.id === attrId)) return { ok: false, reason: '无效属性维度' };

    const info = this.getStatPointsInfo(hero);
    const n = Math.floor(points);

    if (n < 0) {
      const cur = hero.statAlloc?.[attrId] || 0;
      const remove = Math.min(cur, -n);
      if (remove <= 0) return { ok: false, reason: '该属性没有可退回的点数' };
      hero.statAlloc[attrId] = cur - remove;
      return { ok: true, added: -remove, remaining: info.available + remove };
    }

    const add = Math.min(info.available, Math.max(1, n));
    if (add <= 0) return { ok: false, reason: '可用属性点不足' };

    hero.statAlloc = hero.statAlloc || createEmptyStatAlloc();
    hero.statAlloc[attrId] = (hero.statAlloc[attrId] || 0) + add;
    return { ok: true, added: add, remaining: info.available - add };
  }

  resetStatPoints(state, heroId) {
    const hero = this.getHeroById(state, heroId);
    if (!hero) return false;
    hero.statAlloc = createEmptyStatAlloc();
    return true;
  }

  // ==================== 废弃旧转职/专精入口（固定职业保护） ====================

  /** @deprecated V8.0 固定职业不可更改 */
  chooseSpecialization() {
    return { ok: false, reason: 'V8.0 已改为固定角色体系，角色职业不可更改' };
  }

  /** @deprecated V8.0 已移除进阶转职 */
  canAdvanceJob() {
    return { available: [], all: [], level: 0, current: null, reason: 'V8.0 已移除进阶转职' };
  }

  /** @deprecated V8.0 已移除进阶转职 */
  advanceJob() {
    return { ok: false, reason: 'V8.0 已移除进阶转职，角色职业不可更改' };
  }

  // ==================== 角色专属技能解锁、独立等级与装配 ====================

  getSkillUnlockLevel(characterId, skillId) {
    const ch = getCharacterById(characterId);
    if (!ch) return 999;
    if (hasRoutes(ch.id)) return routeLevel(ch.id,skillId);
    if (ch.passiveId === skillId) return 1;
    const aIdx = ch.activeSkillIds.indexOf(skillId);
    if (aIdx >= 0) return ACTIVE_SKILL_UNLOCK_LEVELS[aIdx] ?? 1;
    const uIdx = ch.ultimateSkillIds.indexOf(skillId);
    if (uIdx >= 0) return ULTIMATE_SKILL_UNLOCK_LEVELS[uIdx] ?? 15;
    return 999;
  }

  isSkillOwnedByHero(hero, skillId) {
    const ch = getCharacterById(hero?.characterId || hero?.classId);
    if (!ch) return false;
    return (
      (hasRoutes(ch.id) &&
        (routes[ch.id].some(p=>p.passive===skillId) || routeCores(ch.id).includes(skillId) ||
          (ch.id === 'shield_knight' && knightPassives.includes(skillId)) ||
          (ch.id === 'shadow_assassin' && assassinPassives.includes(skillId)))) ||
      ch.passiveId === skillId ||
      ch.activeSkillIds.includes(skillId) ||
      ch.ultimateSkillIds.includes(skillId)
    );
  }

  getUnlockedActiveSkillIds(hero) {
    const ch = getCharacterById(hero?.characterId || hero?.classId);
    if (!ch) return [];
    const lv = hero.level || 1;
    if (hasRoutes(ch.id)) return ch.activeSkillIds.filter(id=>lv>=routeLevel(ch.id,id));
    return ch.activeSkillIds.filter((_, idx) => lv >= (ACTIVE_SKILL_UNLOCK_LEVELS[idx] ?? 1));
  }

  getUnlockedUltimateSkillIds(hero) {
    const ch = getCharacterById(hero?.characterId || hero?.classId);
    if (!ch) return [];
    const lv = hero.level || 1;
    return ch.ultimateSkillIds.filter((_, idx) => lv >= (ULTIMATE_SKILL_UNLOCK_LEVELS[idx] ?? 15));
  }

  getUnlockedSkillIds(hero) {
    const ch = getCharacterById(hero?.characterId || hero?.classId);
    if (!ch) return [];
    if (ch.id === 'shield_knight') return [...knightPassives, ...routeCores(ch.id), ...this.getUnlockedActiveSkillIds(hero)];
    if (ch.id === 'shadow_assassin') return [...assassinPassives, ...routeCores(ch.id), ...this.getUnlockedActiveSkillIds(hero)];
    if (hasRoutes(ch.id)) return routes[ch.id].flatMap(p=>[p.passive,p.core,...p.skills]);
    return [ch.passiveId, ...this.getUnlockedActiveSkillIds(hero), ...this.getUnlockedUltimateSkillIds(hero)];
  }

  getSkillLevel(hero, skillId) {
    if (!hero || !skillId) return 1;
    return Math.max(1, Math.min(SKILL_MAX_LEVEL, Math.floor(hero.skillLevels?.[skillId] || 1)));
  }

  getSkillUpgradeCost(hero, skillId) {
    const curLv = this.getSkillLevel(hero, skillId);
    if (curLv >= SKILL_MAX_LEVEL) return 0;
    const ch = getCharacterById(hero?.characterId || hero?.classId);
    const isUlt = Boolean(ch && ch.ultimateSkillIds.includes(skillId));
    return calcSkillUpgradeCost(curLv + 1, isUlt);
  }

  canUpgradeSkill(state, heroId, skillId) {
    const hero = this.getHeroById(state, heroId);
    if (!hero) return { ok: false, reason: '无效英雄' };
    const ch = getCharacterById(hero.characterId || hero.classId);
    if (!ch) return { ok: false, reason: '无效角色配置' };
    if (ch.passiveId === skillId) return { ok: false, reason: '核心被动无需手动升级' };
    const isActive = ch.activeSkillIds.includes(skillId);
    const isUlt = ch.ultimateSkillIds.includes(skillId);
    if (!isActive && !isUlt) return { ok: false, reason: '该技能不属于当前角色' };

    const unlockLv = this.getSkillUnlockLevel(ch.id, skillId);
    if (hero.level < unlockLv) {
      return { ok: false, reason: `需要角色达到 Lv.${unlockLv} 解锁该技能` };
    }
    if (hasRoutes(ch.id) && !SKILLS_MAP[skillId].damageMultiplier && !SKILLS_MAP[skillId].shieldMaxHpRatio && !SKILLS_MAP[skillId].healAtkMultiplier)
      return { ok: false, reason: '此技能随战术生效，无需升级' };
    const curLv = this.getSkillLevel(hero, skillId);
    if (curLv >= SKILL_MAX_LEVEL) {
      return { ok: false, reason: `技能已达上限 Lv.${SKILL_MAX_LEVEL}` };
    }
    const nextLv = curLv + 1;
    const reqHeroLv = Math.max(unlockLv, SKILL_LEVEL_REQUIREMENTS[nextLv] || 1);
    if (hero.level < reqHeroLv) {
      return { ok: false, reason: `升级至 Lv.${nextLv} 需要角色达到 Lv.${reqHeroLv}`, reqHeroLv };
    }
    const cost = calcSkillUpgradeCost(nextLv, isUlt);
    if ((state.currencies.gold || 0) < cost) {
      return { ok: false, reason: `金币不足（需要 ${cost} 金币）`, cost };
    }
    return { ok: true, curLv, nextLv, cost, reqHeroLv, isUlt };
  }

  upgradeSkill(state, heroId, skillId) {
    const check = this.canUpgradeSkill(state, heroId, skillId);
    if (!check.ok) return check;
    const hero = this.getHeroById(state, heroId);
    state.currencies.gold -= check.cost;
    hero.skillLevels = hero.skillLevels || {};
    hero.skillLevels[skillId] = check.nextLv;
    this.bus.emit(Events.SKILL_UPGRADED, {
      heroId: hero.id,
      characterId: hero.characterId,
      skillId,
      level: check.nextLv,
      cost: check.cost,
    });
    return { ok: true, hero, skillId, level: check.nextLv, cost: check.cost };
  }

  /**
   * 装配/卸下角色专属技能（最多 4 主动 + 1 终极；禁止跨角色装配与卸下核心被动）
   */
  toggleEquipSkill(state, heroId, skillId) {
    const hero = this.getHeroById(state, heroId);
    if (!hero) return { ok: false, reason: '无效英雄' };
    const ch = getCharacterById(hero.characterId || hero.classId);
    if (!ch) return { ok: false, reason: '无效角色配置' };

    if (ch.passiveId === skillId) {
      return { ok: false, reason: '职业核心被动始终生效，无需装配或卸下' };
    }
    const isRouteCore = hasRoutes(ch.id) && routeCores(ch.id).includes(skillId);
    const isActive = ch.activeSkillIds.includes(skillId);
    const isUlt = ch.ultimateSkillIds.includes(skillId);
    if (isActive && hero.routeCore && currentPath(hero)) return {ok:false,reason:'请通过流派切换整套技能'};
    if (!isActive && !isUlt && !isRouteCore) {
      return { ok: false, reason: '禁止跨角色装配技能' };
    }

    const unlockLv = this.getSkillUnlockLevel(ch.id, skillId);
    if (hero.level < unlockLv) {
      return { ok: false, reason: `需要角色达到 Lv.${unlockLv} 解锁该技能` };
    }

    const sk = SKILLS_MAP[skillId] || { id: skillId, name: skillId, type: isUlt ? 'ultimate' : isRouteCore ? 'passive' : 'active' };

    if (isRouteCore) {
      setRouteCore(hero,skillId);
      return { ok: true, equipped: true, skill: sk, isRouteCore: true };
    }

    if (isUlt) {
      if (hero.equippedUltimateId === skillId) {
        hero.equippedUltimateId = null;
        return { ok: true, equipped: false, skill: sk };
      }
      hero.equippedUltimateId = skillId;
      return { ok: true, equipped: true, skill: sk };
    }

    hero.equippedActiveIds = Array.isArray(hero.equippedActiveIds) ? hero.equippedActiveIds : [];
    const idx = hero.equippedActiveIds.indexOf(skillId);
    if (idx >= 0) {
      hero.equippedActiveIds.splice(idx, 1);
      return { ok: true, equipped: false, skill: sk };
    }
    if (hero.equippedActiveIds.length >= MAX_EQUIPPED_ACTIVES) {
      return { ok: false, reason: `最多同时装备 ${MAX_EQUIPPED_ACTIVES} 个普通主动技能，请先卸下一个` };
    }
    hero.equippedActiveIds.push(skillId);
    return { ok: true, equipped: true, skill: sk };
  }

  _initUnlockedSkillDefaults(hero) {
    hero.skillLevels = hero.skillLevels || {};
    hero.equippedActiveIds = [];
    hero.equippedUltimateId = null;
    hero.equippedPassiveIds = [];
    this.onHeroLevelUp(hero);
  }

  /**
   * 角色升级后仅在存在空槽时自动填入新解锁技能，绝不覆盖玩家已有装配
   */
  onHeroLevelUp(hero) {
    if (!hero) return;
    hero.skillLevels = hero.skillLevels || {};
    initRoutes(hero);
    hero.equippedActiveIds = Array.isArray(hero.equippedActiveIds) ? hero.equippedActiveIds : [];
    const unlockedActives = this.getUnlockedActiveSkillIds(hero);
    for (const sid of unlockedActives) {
      if (!hero.skillLevels[sid]) hero.skillLevels[sid] = 1;
      if (!hero.equippedActiveIds.includes(sid) && hero.equippedActiveIds.length < MAX_EQUIPPED_ACTIVES) {
        hero.equippedActiveIds.push(sid);
      }
    }
    const unlockedUlts = this.getUnlockedUltimateSkillIds(hero);
    for (const uid of unlockedUlts) {
      if (!hero.skillLevels[uid]) hero.skillLevels[uid] = 1;
    }
    if (!hero.equippedUltimateId && unlockedUlts.length > 0) {
      hero.equippedUltimateId = unlockedUlts[0];
    }
  }

  _sanitizeAndAutoFillEquippedSkills(hero) {
    if (!hero) return;
    const ch = getCharacterById(hero.characterId || hero.classId);
    if (!ch) return;
    const unlockedActives = new Set(this.getUnlockedActiveSkillIds(hero));
    const unlockedUlts = new Set(this.getUnlockedUltimateSkillIds(hero));
    hero.equippedActiveIds = (hero.equippedActiveIds || [])
      .filter((id) => unlockedActives.has(id))
      .slice(0, MAX_EQUIPPED_ACTIVES);
    if (hero.equippedUltimateId && !unlockedUlts.has(hero.equippedUltimateId)) {
      hero.equippedUltimateId = null;
    }
    hero.equippedPassiveIds = [];
    this.onHeroLevelUp(hero);
  }

  // ==================== 独立职业技能树（talentRanks，与 skillLevels 完全解耦） ====================

  getTalentRanks(hero) {
    return hero?.talentRanks || {};
  }

  applyRecommendedBuildSkills(state, heroId, activeIds = [], coreOrUltId = null) {
    const hero = this.getHeroById(state, heroId);
    if (!hero) return { ok: false, reason: '无效英雄' };
    const ch = getCharacterById(hero.characterId || hero.classId);
    if (!ch) return { ok: false, reason: '无效角色配置' };

    const unlockedActives = this.getUnlockedActiveSkillIds(hero);
    const unlockedActiveSet = new Set(unlockedActives);
    const picked = [];
    for (const id of activeIds || []) {
      if (unlockedActiveSet.has(id) && !picked.includes(id) && picked.length < MAX_EQUIPPED_ACTIVES) {
        picked.push(id);
      }
    }
    for (const id of hero.equippedActiveIds || []) {
      if (unlockedActiveSet.has(id) && !picked.includes(id) && picked.length < MAX_EQUIPPED_ACTIVES) {
        picked.push(id);
      }
    }
    for (const id of unlockedActives) {
      if (!picked.includes(id) && picked.length < MAX_EQUIPPED_ACTIVES) {
        picked.push(id);
      }
    }
    hero.equippedActiveIds = picked;

    let appliedCoreOrUlt = false;
    if (coreOrUltId) {
      if (hasRoutes(ch.id) && routeCores(ch.id).includes(coreOrUltId)) {
        if (hero.level >= routeLevel(ch.id,coreOrUltId)) {
          setRouteCore(hero,coreOrUltId);
          appliedCoreOrUlt = true;
        }
      } else if (this.getUnlockedUltimateSkillIds(hero).includes(coreOrUltId)) {
        hero.equippedUltimateId = coreOrUltId;
        appliedCoreOrUlt = true;
      }
    }

    const matchedCount = (activeIds || []).filter((id) => picked.includes(id)).length;
    return {
      ok: true,
      equippedActiveIds: [...hero.equippedActiveIds],
      appliedCoreOrUlt,
      matchedCount,
      totalRecommended: (activeIds || []).length,
    };
  }

  getTalentPointsInfo() {
    return { total: 0, spent: 0, available: 0 };
  }

  getBranchPoints(hero, branchId) {
    const charId = hero.characterId || hero.classId;
    const nodes = getHeroSkillTreeNodes(charId).filter((n) => (n.branchId || n.branch) === branchId);
    const ranks = this.getTalentRanks(hero);
    let pts = 0;
    for (const n of nodes) pts += (ranks[n.id] || 0) * (n.costPerRank || 1);
    return pts;
  }

  areNodePrereqsMet(hero, node, nodeMap = null) {
    if (!node) return false;
    const ranks = this.getTalentRanks(hero);
    const prereqs = node.prerequisites || [];
    if (prereqs.length === 0) return true;
    const map = nodeMap || new Map(getHeroSkillTreeNodes(hero.characterId || hero.classId).map((n) => [n.id, n]));
    return prereqs.every((pid) => {
      const pNode = map.get(pid);
      if (!pNode) return true;
      return (ranks[pid] || 0) >= (pNode.maxRank || 3);
    });
  }

  getBranchProgress(hero) {
    const charId = hero.characterId || hero.classId;
    const branches = getSpecBranches(charId);
    const all = getHeroSkillTreeNodes(charId);
    const nodeMap = new Map(all.map((n) => [n.id, n]));
    const ranks = this.getTalentRanks(hero);
    const tp = this.getTalentPointsInfo(hero);

    return branches.map((b) => {
      const nodes = all
        .filter((n) => (n.branchId || n.branch) === b.id)
        .sort((a, x) => (a.tier || 0) - (x.tier || 0))
        .map((n) => {
          const rank = ranks[n.id] || 0;
          const reqLevel = n.requiredLevel ?? n.unlockLevel ?? 10;
          const levelOk = hero.level >= reqLevel;
          const prereqOk = this.areNodePrereqsMet(hero, n, nodeMap);
          const cost = n.costPerRank || 1;
          return {
            ...n,
            unlockLevel: reqLevel,
            requiredLevel: reqLevel,
            rank,
            levelOk,
            prereqOk,
            branchOk: prereqOk,
            canUp: rank < (n.maxRank || 3) && levelOk && prereqOk && tp.available >= cost,
          };
        });
      const points = this.getBranchPoints(hero, b.id);
      const capstone = nodes[nodes.length - 1];
      return {
        ...b,
        points,
        max: nodes.reduce((s, n) => s + (n.maxRank || 3) * (n.costPerRank || 1), 0),
        capstoneReady: Boolean(capstone && capstone.rank > 0),
        nodes,
      };
    });
  }

  pruneOrphanRanks(hero) {
    if (hasRoutes(hero.characterId)) {
      hero.skillLevels ||= {};
      initRoutes(hero);
    }
    const prevCount = Object.keys(hero.talentRanks || {}).length;
    hero.talentRanks = {};
    if ('jobId' in hero) delete hero.jobId;
    if ('skillRanks' in hero) delete hero.skillRanks;
    return prevCount;
  }

  upgradeTalentNode() {
    return { ok: false, reason: '已移除技能点数，角色达到等级即可自动学会技能' };
  }

  /** 兼容旧方法名 */
  upgradeSkillNode(state, heroId, nodeId) {
    return this.upgradeTalentNode(state, heroId, nodeId);
  }

  /**
   * 免费重置技能树（仅清空 talentRanks，绝不影响 skillLevels 或已装配技能）
   */
  resetSkillTree(state, heroId) {
    const hero = this.getHeroById(state, heroId);
    if (!hero) return false;
    hero.talentRanks = {};
    this.bus.emit(Events.TALENT_UPDATED, {
      heroId: hero.id,
      characterId: hero.characterId || hero.classId,
      reset: true,
    });
    return true;
  }
}

import { Events } from '../core/EventBus.js';
import {
  ATTRIBUTE_ALLOCATIONS,
  calcTotalStatPoints,
  calcTotalTalentPoints,
  CLASSES,
  createEmptyStatAlloc,
  FORMATION_SLOTS,
  GRID_SIZE,
  MAX_EQUIPPED_ACTIVES,
  MAX_EQUIPPED_PASSIVES,
  MAX_PARTY_DEPLOY,
  PARTY_SYNERGIES,
  RECRUIT_CONFIG,
  SPECIALIZATION_UNLOCK_LEVEL,
} from '../data/classes.js';
import { calcRecruitCost, expToNextLevel, heroBaseStats } from '../data/formulas.js';
import { HERO_DEFAULT_NAMES } from '../data/heroes.js';
import { SKILLS_MAP } from '../data/skills.js';
import { JOB_UNLOCK_LEVEL, getJobsForSpec, getJobById } from '../data/jobs.js';
import {
  getHeroSkillTreeNodes,
  getSpecBranches,
  getCapstoneSkillIds,
  SPECIALIZATION_TREES,
} from '../data/skillTrees.js';

/** 开局 Lv.1 即免费解锁的多流派差异化初始技能池（5 主动 + 2 被动，可自由装配切换） */
export const INITIAL_UNLOCKED_SKILL_IDS = [
  'nov_slash',
  'nov_taunt_guard',
  'nov_pierce_shot',
  'nov_ember_bolt',
  'nov_battle_hymn',
  'nov_p_resolve',
  'nov_p_swift',
];

/**
 * 小队、九宫格站位（最多 6 人）、属性点、技能树与 20 级职业专精管理系统
 */
export class PartySystem {
  constructor(bus) {
    this.bus = bus;
  }

  /**
   * 创建一名新的「勇者」角色（1 级起步，Lv.20 可选 7 大专精）
   */
  createHero(state, customName = null, initialLevel = 1, classId = 'novice') {
    const classCfg = CLASSES[classId] || CLASSES.novice;
    const uid = ++state.counters.heroUid;
    const namePool = HERO_DEFAULT_NAMES[classCfg.id] || HERO_DEFAULT_NAMES.novice;
    const defaultName = namePool[(uid - 1) % namePool.length];
    const base = heroBaseStats(initialLevel, classCfg);

    const hero = {
      id: `hero_${uid}`,
      name: (customName || defaultName).trim() || defaultName,
      classId: classCfg.id,
      level: initialLevel,
      exp: 0,
      expToNext: expToNextLevel(initialLevel),
      hp: base.maxHp,
      alive: true,
      statAlloc: createEmptyStatAlloc(),
      skillRanks: {},
      jobId: null,
      equippedActiveIds: ['nov_slash'],
      equippedPassiveIds: ['nov_p_resolve'],
      equipment: {
        weapon: null,
        armor: null,
        helm: null,
        ring: null,
        amulet: null,
        pants: null,
      },
    };
    return hero;
  }

  /**
   * 开局初始化：4 名「勇者」分别站入九宫格前排上(0)、前排中(1)、中心位(4)、后排中(7)
   */
  initDefaultParty(state) {
    state.roster = [];
    state.party.slots = new Array(GRID_SIZE).fill(null);
    const startSlots = [0, 1, 4, 7];
    const startLoadouts = [
      { active: ['nov_taunt_guard', 'nov_slash'], passive: ['nov_p_resolve'] },
      { active: ['nov_slash', 'nov_ember_bolt'], passive: ['nov_p_resolve'] },
      { active: ['nov_pierce_shot', 'nov_slash'], passive: ['nov_p_swift'] },
      { active: ['nov_battle_hymn', 'nov_ember_bolt'], passive: ['nov_p_swift'] },
    ];

    startSlots.forEach((slotIdx, idx) => {
      const hero = this.createHero(state, null, 1, 'novice');
      const load = startLoadouts[idx];
      if (load) {
        hero.equippedActiveIds = [...load.active];
        hero.equippedPassiveIds = [...load.passive];
      }
      state.roster.push(hero);
      state.party.slots[slotIdx] = hero.id;
    });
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
        members.push({
          hero,
          slotIndex: i,
          formation: FORMATION_SLOTS[i],
          classCfg: CLASSES[hero.classId] || CLASSES.novice,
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

  // ==================== 招募与九宫格编队 ====================

  recruitHero(state, customName = null, free = false) {
    if (state.roster.length >= RECRUIT_CONFIG.MAX_ROSTER_SIZE) {
      return { ok: false, reason: `角色库已达上限 (${RECRUIT_CONFIG.MAX_ROSTER_SIZE})` };
    }

    const cost = free ? 0 : calcRecruitCost(state.roster.length);
    if (state.currencies.gold < cost) {
      return { ok: false, reason: '金币不足', cost };
    }

    state.currencies.gold -= cost;
    // 新招募角色统一为 1 级勇者（玩家可直接从共享经验池为其灌级并选专精）
    const hero = this.createHero(state, customName, 1, 'novice');
    state.roster.push(hero);

    // 若当前上场人数 < 6，自动放入九宫格一个空位
    let deployedSlot = -1;
    if (this.getActiveCount(state) < MAX_PARTY_DEPLOY) {
      const preferredOrder = [4, 2, 3, 5, 6, 8, 0, 1, 7];
      const emptySlot = preferredOrder.find((idx) => !state.party.slots[idx]);
      if (emptySlot !== undefined) {
        state.party.slots[emptySlot] = hero.id;
        deployedSlot = emptySlot;
      }
    }

    this.bus.emit(Events.HERO_RECRUITED, { hero, cost, deployedSlot });
    this.bus.emit(Events.PARTY_CHANGED, { reason: 'recruit', heroId: hero.id });
    return { ok: true, hero, cost, deployedSlot };
  }

  assignToSlot(state, slotIndex, heroId) {
    if (slotIndex < 0 || slotIndex >= GRID_SIZE) return { ok: false, reason: '无效格位' };
    const hero = this.getHeroById(state, heroId);
    if (!hero) return { ok: false, reason: '无效英雄' };

    const oldSlot = state.party.slots.indexOf(heroId);
    const previousOccupant = state.party.slots[slotIndex];

    if (oldSlot === slotIndex) return { ok: true };

    // 新上阵（原本在替补席）且目标格为空：校验 6 人上限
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

  dismissHero(state, heroId) {
    if (state.party.slots.includes(heroId)) return false;
    const idx = state.roster.findIndex((h) => h.id === heroId);
    if (idx < 0) return false;
    const [removed] = state.roster.splice(idx, 1);

    for (const item of Object.values(removed.equipment || {})) {
      if (item) state.inventory.unshift(item);
    }
    this.bus.emit(Events.PARTY_CHANGED, { reason: 'dismiss', heroId });
    return true;
  }

  // ==================== 属性点分配与洗点 ====================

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

    // 负数 = 退回该属性的点数（配合 UI 的 − 按钮）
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

  // ==================== 20 级职业专精选择 ====================

  chooseSpecialization(state, heroId, specId) {
    const hero = this.getHeroById(state, heroId);
    const specCfg = CLASSES[specId];
    if (!hero) return { ok: false, reason: '无效英雄' };
    if (!specCfg || !specCfg.isSpecialization) return { ok: false, reason: '无效职业专精' };
    if (hero.level < SPECIALIZATION_UNLOCK_LEVEL) {
      return { ok: false, reason: `需要角色达到 Lv.${SPECIALIZATION_UNLOCK_LEVEL} 才能选择职业专精` };
    }
    if (hero.classId === specId) return { ok: false, reason: '当前已是该专精' };

    const prevClassId = hero.classId;
    hero.classId = specId;
    // 转修其他专精时同步清空原专精对应的进阶职业，避免跨职业保留加成或锁死新专精转职
    hero.jobId = null;

    // 清理旧专精的技能树投入（保留 Lv.5/10/15 勇者通用根基节点投入！）
    const nextRanks = {};
    for (const [nodeId, rk] of Object.entries(hero.skillRanks || {})) {
      if (nodeId.startsWith('nov_')) nextRanks[nodeId] = rk;
    }
    hero.skillRanks = nextRanks;

    // 旧版线性树：转职后自动点亮起始节点；分支树（v5）不预设分支，由玩家自己选流派
    const specBranch = SPECIALIZATION_TREES[specId] || [];
    const starterNode = specBranch[0];
    if (starterNode && !starterNode.branch) {
      const starterCost = starterNode.costPerRank || 1;
      if (this.getTalentPointsInfo(hero).available >= starterCost) {
        hero.skillRanks[starterNode.id] = 1;
      }
    }

    // 重整已装备技能：移除不属于当前职业/未解锁的旧专精技能，自动补齐新专精基础技能
    this._sanitizeAndAutoFillEquippedSkills(hero);

    this.bus.emit(Events.HERO_CLASS_CHANGED, { hero, prevClassId, newClassId: specId });
    this.bus.emit(Events.PARTY_CHANGED, { reason: 'specialize', heroId });
    return { ok: true, hero, specCfg };
  }

  // ==================== 天赋点、技能树与 4 主 2 被技能装配 ====================

  /** 该角色在指定分支上已投入的天赋点 */
  getBranchPoints(hero, branchId) {
    const nodes = getHeroSkillTreeNodes(hero.classId).filter((n) => n.branch === branchId);
    let pts = 0;
    for (const n of nodes) pts += (hero.skillRanks?.[n.id] || 0) * (n.costPerRank || 1);
    return pts;
  }

  /** 分支进度（UI 分列 / 转职前置共用） */
  getBranchProgress(hero) {
    const branches = getSpecBranches(hero.classId);
    const all = getHeroSkillTreeNodes(hero.classId);
    return branches.map((b) => {
      const nodes = all
        .filter((n) => n.branch === b.id)
        .map((n) => {
          const rank = hero.skillRanks?.[n.id] || 0;
          const invested = this.getBranchPoints(hero, b.id);
          return {
            ...n,
            rank,
            levelOk: hero.level >= n.unlockLevel,
            branchOk: invested >= (n.branchReq || 0),
            canUp:
              rank < n.maxRank &&
              hero.level >= n.unlockLevel &&
              invested >= (n.branchReq || 0) &&
              this.getTalentPointsInfo(hero).available >= (n.costPerRank || 1),
          };
        });
      const points = this.getBranchPoints(hero, b.id);
      const capstone = nodes[nodes.length - 1];
      return {
        ...b,
        points,
        max: nodes.reduce((s, n) => s + n.maxRank * (n.costPerRank || 1), 0),
        capstoneReady: Boolean(capstone && capstone.rank > 0),
        nodes,
      };
    });
  }

  getTalentPointsInfo(hero) {
    const total = calcTotalTalentPoints(hero.level);
    const costMap = new Map(getHeroSkillTreeNodes(hero.classId).map((n) => [n.id, n]));
    let spent = 0;
    for (const [id, rk] of Object.entries(hero.skillRanks || {})) {
      const node = costMap.get(id);
      if (!node) continue; // 旧版/孤儿节点不计入 → 点数自动返还
      spent += (rk || 0) * (node.costPerRank || 1);
    }
    return { total, spent, available: Math.max(0, total - spent) };
  }

  /**
   * 清理不属于当前技能树的孤儿节点（旧版线性树迁移用），点数随之返还
   */
  pruneOrphanRanks(hero) {
    const valid = new Set(getHeroSkillTreeNodes(hero.classId).map((n) => n.id));
    let removed = 0;
    for (const id of Object.keys(hero.skillRanks || {})) {
      if (!valid.has(id)) {
        delete hero.skillRanks[id];
        removed++;
      }
    }
    if (hero.jobId) {
      const job = getJobById(hero.jobId);
      if (!job || job.fromSpec !== hero.classId) {
        hero.jobId = null;
      }
    }
    return removed;
  }

  upgradeSkillNode(state, heroId, nodeId) {
    const hero = this.getHeroById(state, heroId);
    if (!hero) return { ok: false, reason: '无效英雄' };

    const nodes = getHeroSkillTreeNodes(hero.classId);
    const node = nodes.find((n) => n.id === nodeId);
    if (!node) return { ok: false, reason: '无效技能树节点' };
    if (hero.level < node.unlockLevel) {
      return { ok: false, reason: `需要角色达到 Lv.${node.unlockLevel} 解锁该节点` };
    }

    const cost = node.costPerRank || 1;
    const branchPoints = this.getBranchPoints(hero, node.branch);
    if (node.branchReq && branchPoints < node.branchReq) {
      return {
        ok: false,
        reason: `需要【${node.branchLabel || '本分支'}】已投入 ${node.branchReq} 点（当前 ${branchPoints} 点）`,
      };
    }

    const curRank = hero.skillRanks?.[nodeId] || 0;
    if (curRank >= node.maxRank) {
      return { ok: false, reason: '该节点已升至满阶' };
    }
    const tp = this.getTalentPointsInfo(hero);
    if (tp.available < cost) {
      return { ok: false, reason: `可用天赋点不足（需要 ${cost} 点）` };
    }

    hero.skillRanks = hero.skillRanks || {};
    hero.skillRanks[nodeId] = curRank + 1;

    // 首次点亮该节点时，若主动/被动槽位尚有空位，自动装配新解锁技能
    if (curRank === 0 && node.unlockSkills?.length > 0) {
      this._autoFillSkills(hero, node.unlockSkills);
    }

    return { ok: true, node, newRank: hero.skillRanks[nodeId], unlockedSkills: curRank === 0 ? node.unlockSkills : [] };
  }

  resetSkillTree(state, heroId) {
    const hero = this.getHeroById(state, heroId);
    if (!hero) return false;
    hero.skillRanks = {};
    this._sanitizeAndAutoFillEquippedSkills(hero);
    return true;
  }

  // ==================== 进阶职业（转职） ====================

  /**
   * 检查某角色可转职的进阶职业：
   * 前置 = 角色等级 ≥ JOB_UNLOCK_LEVEL，且该分支 capstone（第 5 阶）已点亮
   */
  canAdvanceJob(hero) {
    if (!hero) return { available: [], all: [], level: JOB_UNLOCK_LEVEL, reason: '无效角色' };
    if (hero.jobId) {
      return { available: [], all: [], level: JOB_UNLOCK_LEVEL, current: getJobById(hero.jobId), reason: '已转职' };
    }
    const all = getJobsForSpec(hero.classId).map((job) => {
      const nodes = getHeroSkillTreeNodes(hero.classId).filter((n) => n.branch === job.branch);
      const capstone = nodes[nodes.length - 1];
      const capstoneRank = capstone ? hero.skillRanks?.[capstone.id] || 0 : 0;
      const branchPoints = this.getBranchPoints(hero, job.branch);
      const tierOk = capstoneRank > 0;
      const levelOk = hero.level >= JOB_UNLOCK_LEVEL;
      return { job, capstoneRank, branchPoints, tierOk, levelOk, eligible: tierOk && levelOk };
    });
    return {
      available: all.filter((x) => x.eligible).map((x) => x.job),
      all,
      level: JOB_UNLOCK_LEVEL,
      current: null,
    };
  }

  advanceJob(state, heroId, jobId) {
    const hero = this.getHeroById(state, heroId);
    if (!hero) return { ok: false, reason: '无效角色' };
    const info = this.canAdvanceJob(hero);
    const job = info.available.find((j) => j.id === jobId);
    if (!job) {
      const detail = info.all?.find((x) => x.job.id === jobId);
      if (detail) {
        const branchLabel =
          getSpecBranches(hero.classId).find((b) => b.id === detail.job.branch)?.name || detail.job.branch;
        return {
          ok: false,
          reason: !detail.levelOk
            ? `需要角色达到 Lv.${JOB_UNLOCK_LEVEL}`
            : `需要【${branchLabel}】分支点满 5 阶（当前未点亮）`,
        };
      }
      return { ok: false, reason: info.reason || '不满足转职条件' };
    }
    hero.jobId = job.id;
    this.bus.emit(Events.HERO_CLASS_CHANGED, { hero, prevClassId: hero.classId, newClassId: hero.classId });
    this.bus.emit(Events.PARTY_CHANGED, { reason: 'advance_job', heroId, jobId });
    return { ok: true, hero, job };
  }

  /**
   * 获取该角色当前已解锁的全部技能 ID（勇者多流派初始技能池 + 已点亮技能树节点解锁的技能）
   */
  getUnlockedSkillIds(hero) {
    const unlocked = new Set(INITIAL_UNLOCKED_SKILL_IDS);
    const nodes = getHeroSkillTreeNodes(hero.classId);
    for (const node of nodes) {
      const rank = hero.skillRanks?.[node.id] || 0;
      if (rank >= 1) {
        for (const sid of node.unlockSkills || []) unlocked.add(sid);
      }
    }
    return [...unlocked];
  }

  /**
   * 装配或卸下指定技能（严格限制：最多 4 个主动 + 2 个被动）
   */
  toggleEquipSkill(state, heroId, skillId) {
    const hero = this.getHeroById(state, heroId);
    const sk = SKILLS_MAP[skillId];
    if (!hero || !sk) return { ok: false, reason: '无效技能' };

    const unlocked = new Set(this.getUnlockedSkillIds(hero));
    if (!unlocked.has(skillId)) {
      return { ok: false, reason: '请先在技能树中投入至少 1 点天赋解锁该技能' };
    }

    if (sk.type === 'active') {
      hero.equippedActiveIds = hero.equippedActiveIds || [];
      const idx = hero.equippedActiveIds.indexOf(skillId);
      if (idx >= 0) {
        hero.equippedActiveIds.splice(idx, 1);
        return { ok: true, equipped: false, skill: sk };
      }
      if (hero.equippedActiveIds.length >= MAX_EQUIPPED_ACTIVES) {
        return { ok: false, reason: `最多同时装备 ${MAX_EQUIPPED_ACTIVES} 个主动技能，请先卸下一个` };
      }
      const capstoneSet = new Set(getCapstoneSkillIds(hero.classId));
      if (capstoneSet.has(skillId) && hero.equippedActiveIds.some((id) => capstoneSet.has(id))) {
        return { ok: false, reason: '每个角色只能装备 1 个分支招牌技能' };
      }
      hero.equippedActiveIds.push(skillId);
      return { ok: true, equipped: true, skill: sk };
    }

    hero.equippedPassiveIds = hero.equippedPassiveIds || [];
    const idx = hero.equippedPassiveIds.indexOf(skillId);
    if (idx >= 0) {
      hero.equippedPassiveIds.splice(idx, 1);
      return { ok: true, equipped: false, skill: sk };
    }
    if (hero.equippedPassiveIds.length >= MAX_EQUIPPED_PASSIVES) {
      return { ok: false, reason: `最多同时装备 ${MAX_EQUIPPED_PASSIVES} 个被动技能，请先卸下一个` };
    }
    hero.equippedPassiveIds.push(skillId);
    return { ok: true, equipped: true, skill: sk };
  }

  _autoFillSkills(hero, skillIds) {
    hero.equippedActiveIds = hero.equippedActiveIds || [];
    hero.equippedPassiveIds = hero.equippedPassiveIds || [];
    const capstoneSet = new Set(getCapstoneSkillIds(hero.classId));
    const hasCapstone = () =>
      [...hero.equippedActiveIds, ...hero.equippedPassiveIds].some((id) => capstoneSet.has(id));

    for (const sid of skillIds) {
      const sk = SKILLS_MAP[sid];
      if (!sk) continue;
      if (sk.type === 'active') {
        if (capstoneSet.has(sid) && hasCapstone()) continue; // 每人只能带 1 个招牌技能
        if (!hero.equippedActiveIds.includes(sid) && hero.equippedActiveIds.length < MAX_EQUIPPED_ACTIVES) {
          hero.equippedActiveIds.push(sid);
        }
      } else if (sk.type === 'passive') {
        if (!hero.equippedPassiveIds.includes(sid) && hero.equippedPassiveIds.length < MAX_EQUIPPED_PASSIVES) {
          hero.equippedPassiveIds.push(sid);
        }
      }
    }
  }

  _sanitizeAndAutoFillEquippedSkills(hero) {
    const unlocked = new Set(this.getUnlockedSkillIds(hero));
    hero.equippedActiveIds = (hero.equippedActiveIds || [])
      .filter((id) => unlocked.has(id) && SKILLS_MAP[id]?.type === 'active')
      .slice(0, MAX_EQUIPPED_ACTIVES);
    hero.equippedPassiveIds = (hero.equippedPassiveIds || [])
      .filter((id) => unlocked.has(id) && SKILLS_MAP[id]?.type === 'passive')
      .slice(0, MAX_EQUIPPED_PASSIVES);

    // 优先补齐当前专精的已解锁技能，再补勇者基础技能
    const ordered = [...unlocked].sort((a, b) => {
      const aSpec = SKILLS_MAP[a]?.classId === hero.classId ? 0 : 1;
      const bSpec = SKILLS_MAP[b]?.classId === hero.classId ? 0 : 1;
      return aSpec - bSpec;
    });
    this._autoFillSkills(hero, ordered);
  }
}

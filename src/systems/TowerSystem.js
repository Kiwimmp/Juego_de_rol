import { Events } from '../core/EventBus.js';
import { CLASSES, MAX_PARTY_DEPLOY, SPECIALIZATION_LIST } from '../data/classes.js';
import { getStageConfig } from '../data/monsters.js';
import {
  ARTIFACTS,
  artifactForFloor,
  RELIC_LIST,
  RELICS,
  TOWER_CURSE_PER_STACK,
} from '../data/relics.js';
import { isUnlocked } from '../data/unlocks.js';

/**
 * 异界迷宫棋盘节点元数据（剑与远征式走格迷宫）
 */
export const LABYRINTH_NODE_META = Object.freeze({
  battle: { id: 'battle', name: '守卫营地', icon: '⚔️', desc: '击败迷宫守卫，获取碎片与三选一圣遗物', combat: true },
  elite: { id: 'elite', name: '精英首领', icon: '💀', desc: '高危精英小队，必出稀有/史诗圣遗物与双倍碎片', combat: true },
  boss: { id: 'boss', name: '迷宫首领', icon: '👑', desc: '本层最终守门人，击败后开启下一层迷宫通道', combat: true },
  fountain: { id: 'fountain', name: '治愈温泉', icon: '♨️', desc: '全体存活英雄恢复 50% 最大生命', combat: false },
  revive: { id: 'revive', name: '神秘圣坛', icon: '👼', desc: '复活 1 名阵亡英雄至 80% 血量；全员存活则全队+40%血并获药水', combat: false },
  wagon: { id: 'wagon', name: '灵魂马车', icon: '🛒', desc: '三选一招募强力临时佣兵，协助通关本次迷宫', combat: false },
});

const ROW_SIZES = [2, 3, 2, 3, 2, 1];

const WAGON_NAMES = [
  '苍狼·凯撒', '星陨·莉雅', '霜刃·维克', '圣盾·罗兰',
  '绯月·希尔', '雷鸣·索尔', '影舞·艾琳', '神谕·赛拉',
  '破晓·加文', '疾风·莱恩', '炽焰·伊芙', '暮光·诺亚',
];

const MERC_STAT_PREFS = {
  tank: ['vit', 'end', 'wil'],
  warrior: ['str', 'vit', 'agi'],
  assassin: ['agi', 'dex', 'per'],
  archer: ['dex', 'agi', 'per'],
  mage: ['str', 'per', 'spi'],
  priest: ['spi', 'vit', 'wil'],
  support: ['spi', 'agi', 'vit'],
};

/**
 * 异界迷宫系统（原试炼塔升级版 · 剑与远征式 Roguelike 棋盘迷宫）
 * - 每层为 6 行菱形六角分支棋盘（2-3-2-3-2-1 共 13 格），只能向相邻前沿格推进；
 * - 战损血量与阵亡状态跨格继承，靠沿途「治愈温泉」「神秘圣坛」「灵魂马车」续航补员；
 * - 击败战斗/精英/首领格触发「三选一圣遗物」强力流派构筑；
 * - 击败第 6 行首领格后可进入下一层迷宫，每通 3 层解锁 1 件永久神器。
 */
export class TowerSystem {
  constructor(bus, rng, party, stats, gacha) {
    this.bus = bus;
    this.rng = rng;
    this.party = party;
    this.stats = stats;
    this.gacha = gacha;
    this.combat = null;
  }

  setCombat(combat) {
    this.combat = combat;
    combat.tower = this;
  }

  isActive(state) {
    return Boolean(state.tower?.active);
  }

  getFloorStage(state) {
    // 第 1 层锚定当前最高推关进度（至少 21），每层递增 3 关难度
    const base = Math.max(21, state.stage?.maxUnlocked || 21);
    return base + 3 * Math.max(0, (state.tower?.floor || 1) - 1);
  }

  getCurseMultiplier(state) {
    return 1 + TOWER_CURSE_PER_STACK * (state.tower?.curses || 0);
  }

  /**
   * 生成一层 6 行菱形棋盘（2-3-2-3-2-1）
   */
  _generateBoard(state, floor) {
    const baseStage = Math.max(21, state.stage?.maxUnlocked || 21) + 3 * Math.max(0, floor - 1);
    const rowBlueprints = [
      ['battle', 'battle'],
      ['battle', 'elite', 'wagon'],
      ['fountain', 'elite'],
      ['battle', 'revive', 'elite'],
      ['fountain', 'wagon'],
      ['boss'],
    ];

    const shuffle = (arr) => {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) {
        const j = this.rng.int(0, i);
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };

    const board = ROW_SIZES.map((cols, row) => {
      const types = cols > 1 ? shuffle(rowBlueprints[row]) : [...rowBlueprints[row]];
      return types.map((type, col) => {
        const meta = LABYRINTH_NODE_META[type];
        const stageOffset = row >= 5 ? 2 : row >= 3 ? 1 : 0;
        const enemyMul = type === 'boss' ? 1.24 : type === 'elite' ? 1.12 : 0.94;
        return {
          id: `f${floor}_r${row}_c${col}`,
          row,
          col,
          type,
          name: meta.name,
          icon: meta.icon,
          stage: baseStage + stageOffset,
          enemyMul,
          visited: false,
          cleared: false,
          next: [],
        };
      });
    });

    // 构建相邻六角连线（2↔3、3↔2、2↔1）
    for (let r = 0; r < board.length - 1; r++) {
      const curRow = board[r];
      const nxtRow = board[r + 1];
      for (let c = 0; c < curRow.length; c++) {
        let targets = [];
        if (curRow.length === 2 && nxtRow.length === 3) {
          targets = c === 0 ? [0, 1] : [1, 2];
        } else if (curRow.length === 3 && nxtRow.length === 2) {
          targets = c === 0 ? [0] : c === 1 ? [0, 1] : [1];
        } else {
          targets = [0];
        }
        curRow[c].next = targets.map((tc) => nxtRow[tc].id);
      }
    }
    return board;
  }

  _findNode(board, nodeId) {
    if (!Array.isArray(board) || !nodeId) return null;
    for (const row of board) {
      for (const node of row) {
        if (node.id === nodeId) return node;
      }
    }
    return null;
  }

  getReachableNodeIds(state) {
    const t = state.tower;
    if (!t?.active || !Array.isArray(t.board) || t.inBattle || t.floorCleared) return [];
    if ((t.pendingRelics && t.pendingRelics.length > 0) || (t.pendingWagon && t.pendingWagon.length > 0)) {
      return [];
    }
    if ((t.currentRow ?? -1) < 0) {
      return t.board[0].map((n) => n.id);
    }
    const curNode = t.board[t.currentRow]?.[t.currentCol];
    if (!curNode || !curNode.cleared) return [];
    return [...(curNode.next || [])];
  }

  /** 进入异界迷宫（开启全新 1 层棋盘） */
  enter(state) {
    if (!isUnlocked(state, 'tower')) return { ok: false, reason: '推关至第 6 章 (6-1) 解锁异界迷宫' };
    if (state.roster.length === 0) return { ok: false, reason: '没有可出战的英雄' };

    // 清理可能残留的旧佣兵
    this._cleanupMercenaries(state);

    const t = state.tower;
    t.active = true;
    t.floor = 1;
    t.best = Math.max(1, t.best || 1);
    t.relics = [];
    t.curses = 0;
    t.pendingRelics = null;
    t.pendingWagon = null;
    t.board = this._generateBoard(state, 1);
    t.currentRow = -1;
    t.currentCol = -1;
    t.activeNodeId = null;
    t.inBattle = false;
    t.floorCleared = false;
    t.nodesCleared = 0;
    t.savedSlots = [...state.party.slots];
    t.mercenaryIds = [];

    // 进迷宫初始满血满状态，停在棋盘等待玩家选择第 1 格
    this.combat._reviveAndHealParty(state, 1.0);
    this.combat.towerStage = this.getFloorStage(state);
    this.combat.towerEnemyMul = 1.0;
    this.combat.towerWaitingMap = true;
    this.combat.enemies = [];
    this.combat.enemySquadInfo = null;
    this.combat.awaitingPlayerAction = false;
    this.combat.activeTurnActor = null;

    this.bus.emit(Events.TOWER_ENTERED, { floor: t.floor, board: t.board });
    return { ok: true, floor: t.floor, board: t.board };
  }

  /** 在棋盘上点击并踏入一个可达格子 */
  selectNode(state, nodeId) {
    const t = state.tower;
    if (!t?.active) return { ok: false, reason: '当前不在异界迷宫中' };
    if (t.inBattle) return { ok: false, reason: '当前格子战斗尚未结束' };
    if (t.pendingRelics?.length) return { ok: false, reason: '请先完成圣遗物三选一' };
    if (t.pendingWagon?.length) return { ok: false, reason: '请先在灵魂马车中选择佣兵' };
    if (t.floorCleared) return { ok: false, reason: '本层已通关，请点击进入下一层' };

    const reachable = this.getReachableNodeIds(state);
    if (!reachable.includes(nodeId)) {
      return { ok: false, reason: '只能前往与当前位置相连的下一行格子' };
    }
    const node = this._findNode(t.board, nodeId);
    if (!node) return { ok: false, reason: '找不到该迷宫格子' };

    t.currentRow = node.row;
    t.currentCol = node.col;
    node.visited = true;

    // 1. 治愈温泉：全体存活英雄回血 50%
    if (node.type === 'fountain') {
      let healedTotal = 0;
      let count = 0;
      for (const m of this.party.getActiveMembers(state)) {
        if (!m.hero.alive) continue;
        const st = this.stats.getHeroStats(m.hero.id);
        if (!st) continue;
        const before = m.hero.hp;
        m.hero.hp = Math.min(st.maxHp, m.hero.hp + Math.round(st.maxHp * 0.5));
        healedTotal += Math.max(0, Math.round(m.hero.hp - before));
        count++;
      }
      node.cleared = true;
      t.nodesCleared = (t.nodesCleared || 0) + 1;
      const summary = `♨️ 治愈温泉：${count} 名存活英雄恢复 50% 生命 (共 +${healedTotal})`;
      this.bus.emit(Events.TOWER_NODE_ENTERED, { node, kind: 'fountain', healedTotal, summary });
      return { ok: true, kind: 'fountain', node, healedTotal, summary };
    }

    // 2. 神秘圣坛：复活阵亡英雄至 80% 血；若全员存活则回血 40% + 治疗药水 ×1
    if (node.type === 'revive') {
      const deadActive = this.party
        .getActiveMembers(state)
        .filter((m) => !m.hero.alive)
        .sort((a, b) => b.hero.level - a.hero.level);
      let summary = '';
      let revivedHero = null;
      let bonusPotion = false;

      if (deadActive.length > 0) {
        const target = deadActive[0].hero;
        const st = this.stats.getHeroStats(target.id);
        target.alive = true;
        target.hp = Math.max(1, Math.round((st?.maxHp || 100) * 0.8));
        revivedHero = target;
        summary = `👼 神秘圣坛：成功复活【${target.name}】并恢复 80% 生命！`;
      } else {
        for (const m of this.party.getActiveMembers(state)) {
          const st = this.stats.getHeroStats(m.hero.id);
          if (!st || !m.hero.alive) continue;
          m.hero.hp = Math.min(st.maxHp, m.hero.hp + Math.round(st.maxHp * 0.4));
        }
        state.consumables.potion = (state.consumables.potion || 0) + 1;
        bonusPotion = true;
        summary = '👼 神秘圣坛：全员存活！全队回复 40% 生命，并获赠【治疗药水 ×1】';
      }
      node.cleared = true;
      t.nodesCleared = (t.nodesCleared || 0) + 1;
      this.bus.emit(Events.TOWER_NODE_ENTERED, { node, kind: 'revive', revivedHero, bonusPotion, summary });
      return { ok: true, kind: 'revive', node, revivedHero, bonusPotion, summary };
    }

    // 3. 灵魂马车：生成 3 名同级专精临时佣兵供三选一
    if (node.type === 'wagon') {
      t.activeNodeId = node.id;
      t.pendingWagon = this._rollWagonChoices(state);
      const summary = '🛒 抵达灵魂马车：请三选一招募临时佣兵协助本次迷宫！';
      this.bus.emit(Events.TOWER_NODE_ENTERED, { node, kind: 'wagon', choices: t.pendingWagon, summary });
      return { ok: true, kind: 'wagon', node, choices: t.pendingWagon, summary };
    }

    // 4. 战斗 / 精英 / 首领格：开启该格小队战斗
    t.activeNodeId = node.id;
    t.inBattle = true;
    this.combat.towerStage = node.stage;
    this.combat.towerEnemyMul = node.enemyMul || 1.0;
    this.combat.towerWaitingMap = false;
    this.combat.spawnWave(state, true);
    const summary = `${node.icon} 踏入【${node.name}】展开迷宫小队战斗！`;
    this.bus.emit(Events.TOWER_NODE_ENTERED, { node, kind: 'combat', summary });
    return { ok: true, kind: 'combat', node, summary };
  }

  /** 灵魂马车三选一招募临时佣兵（choiceIndex = -1 可跳过） */
  chooseWagonHero(state, choiceIndex) {
    const t = state.tower;
    if (!t?.active || !Array.isArray(t.pendingWagon) || t.pendingWagon.length === 0) {
      return { ok: false, reason: '当前没有灵魂马车候选佣兵' };
    }
    const node = this._findNode(t.board, t.activeNodeId);

    if (choiceIndex === -1) {
      t.pendingWagon = null;
      t.activeNodeId = null;
      if (node) node.cleared = true;
      t.nodesCleared = (t.nodesCleared || 0) + 1;
      return { ok: true, skipped: true };
    }

    const pick = t.pendingWagon[choiceIndex];
    if (!pick) return { ok: false, reason: '无效的佣兵选择' };

    const merc = this.party.createHero(state, pick.name, pick.level, pick.classId);
    merc.isMercenary = true;
    // 自动按职业偏好分配全部自由属性点，让马车佣兵即招即战
    const sp = this.party.getStatPointsInfo(merc);
    const prefs = MERC_STAT_PREFS[pick.classId] || ['str', 'vit', 'agi'];
    if (sp.available > 0) {
      const share = Math.floor(sp.available / prefs.length);
      let rem = sp.available;
      prefs.forEach((attr, idx) => {
        const pts = idx === prefs.length - 1 ? rem : share;
        merc.statAlloc[attr] = (merc.statAlloc[attr] || 0) + pts;
        rem -= pts;
      });
    }
    this.party._sanitizeAndAutoFillEquippedSkills(merc);

    state.roster.push(merc);
    t.mercenaryIds = [...(t.mercenaryIds || []), merc.id];

    // 优先补入九宫格空位（上限 6 人）；若满 6 人则尝试顶替阵亡英雄的位置
    const deployedCount = state.party.slots.filter(Boolean).length;
    let deployedSlot = -1;
    if (deployedCount < MAX_PARTY_DEPLOY) {
      const emptyIdx = state.party.slots.indexOf(null);
      if (emptyIdx >= 0) {
        state.party.slots[emptyIdx] = merc.id;
        deployedSlot = emptyIdx;
      }
    } else {
      const deadSlotIdx = state.party.slots.findIndex((hid) => {
        if (!hid) return false;
        const h = this.party.getHeroById(state, hid);
        return h && !h.alive;
      });
      if (deadSlotIdx >= 0) {
        state.party.slots[deadSlotIdx] = merc.id;
        deployedSlot = deadSlotIdx;
      }
    }

    this.stats.recalculateAll(state);
    const st = this.stats.getHeroStats(merc.id);
    if (st) merc.hp = st.maxHp;

    t.pendingWagon = null;
    t.activeNodeId = null;
    if (node) node.cleared = true;
    t.nodesCleared = (t.nodesCleared || 0) + 1;

    this.bus.emit(Events.TOWER_WAGON_CHOSEN, { hero: merc, deployedSlot });
    return { ok: true, hero: merc, deployedSlot };
  }

  /** 当前迷宫战斗格胜利结算 */
  onFloorCleared(state) {
    const t = state.tower;
    const node = this._findNode(t.board, t.activeNodeId);
    const nodeType = node?.type || 'battle';
    if (node) node.cleared = true;
    t.inBattle = false;
    t.activeNodeId = null;
    t.nodesCleared = (t.nodesCleared || 0) + 1;

    // 暂停刷怪，回到迷宫棋盘选圣遗物与下一步格子
    this.combat.towerWaitingMap = true;
    this.combat.enemies = [];
    this.combat.awaitingPlayerAction = false;
    this.combat.activeTurnActor = null;

    const shardQty = nodeType === 'boss' ? 3 : nodeType === 'elite' ? 2 : 1;
    const shards = this.gacha ? this.gacha.addShards(state, shardQty) : 0;

    // 每场战斗胜利均触发三选一圣遗物强化（精英/首领偏向稀有与史诗）
    const minRarity = nodeType === 'boss' ? 'rare' : nodeType === 'elite' ? 'rare' : 'common';
    t.pendingRelics = this._rollRelics(3, minRarity);

    let artifact = null;
    if (nodeType === 'boss') {
      t.floorCleared = true;
      t.best = Math.max(t.best || 1, t.floor + 1);
      if (t.floor % 3 === 0 || t.floor % 10 === 0) {
        const candidate = artifactForFloor(Math.max(1, (t.artifacts?.length || 0) * 10 + 1));
        if (candidate && !(t.artifacts || []).includes(candidate.id)) {
          t.artifacts = [...(t.artifacts || []), candidate.id];
          artifact = candidate;
        }
      }
    }

    this.bus.emit(Events.TOWER_FLOOR_CLEARED, {
      floor: t.floor,
      nodeType,
      nodeName: node?.name || '迷宫守卫',
      floorCleared: Boolean(t.floorCleared),
      shards,
      pendingRelics: t.pendingRelics,
      curses: t.curses,
      artifact,
    });
    return {
      spawnBossNext: false,
      stageAdvanced: false,
      towerClear: t.floor,
      nodeType,
      floorCleared: Boolean(t.floorCleared),
      pendingRelics: t.pendingRelics,
      curses: t.curses,
      artifact,
      shards,
    };
  }

  /** 通关本层 Boss 且选完圣遗物后，踏入下一层迷宫 */
  advanceFloor(state) {
    const t = state.tower;
    if (!t?.active) return { ok: false, reason: '当前不在异界迷宫中' };
    if (!t.floorCleared) return { ok: false, reason: '尚未击败本层迷宫首领' };
    if (t.pendingRelics?.length) return { ok: false, reason: '请先选择本层首领掉落的圣遗物' };

    t.floor += 1;
    t.best = Math.max(t.best || 1, t.floor);
    t.curses = (t.curses || 0) + 1;
    t.board = this._generateBoard(state, t.floor);
    t.currentRow = -1;
    t.currentCol = -1;
    t.activeNodeId = null;
    t.inBattle = false;
    t.floorCleared = false;

    // 跨层休整：存活英雄回复 25% 生命
    for (const m of this.party.getActiveMembers(state)) {
      const st = this.stats.getHeroStats(m.hero.id);
      if (st && m.hero.alive) {
        m.hero.hp = Math.min(st.maxHp, m.hero.hp + Math.round(st.maxHp * 0.25));
      }
    }

    this.combat.towerStage = this.getFloorStage(state);
    this.combat.towerWaitingMap = true;
    this.combat.enemies = [];

    this.bus.emit(Events.TOWER_ENTERED, { floor: t.floor, board: t.board });
    return { ok: true, floor: t.floor, curses: t.curses };
  }

  chooseRelic(state, relicId) {
    const t = state.tower;
    if (!t.pendingRelics || t.pendingRelics.length === 0) {
      return { ok: false, reason: '当前没有可选的圣遗物' };
    }
    if (!t.pendingRelics.includes(relicId)) return { ok: false, reason: '该圣遗物不在本次候选中' };
    t.relics = [...(t.relics || []), relicId];
    t.pendingRelics = null;
    this.bus.emit(Events.TOWER_RELIC_CHOSEN, { relicId });
    return { ok: true, relicId, relics: [...t.relics] };
  }

  exit(state) {
    const t = state.tower;
    if (!t.active) return { ok: false, reason: '当前不在异界迷宫中' };
    this._cleanupMercenaries(state);
    const floor = t.floor;
    t.active = false;
    t.inBattle = false;
    t.floorCleared = false;
    t.activeNodeId = null;
    t.pendingRelics = null;
    t.pendingWagon = null;
    t.board = null;
    t.currentRow = -1;
    t.currentCol = -1;
    this.combat.towerStage = null;
    this.combat.towerWaitingMap = false;
    this.combat.towerEnemyMul = 1.0;
    this.stats.recalculateAll(state);
    this.combat.resetEncounter(state, false, true);
    this.bus.emit(Events.TOWER_EXITED, { floor, best: t.best });
    return { ok: true, floor, best: t.best };
  }

  /** 迷宫内团灭自动结算退出 */
  onPartyWipe(state) {
    return this.exit(state);
  }

  /** 清理所有马车临时佣兵并恢复进入迷宫前的原阵型 */
  _cleanupMercenaries(state) {
    const t = state.tower;
    const mercIds = new Set([
      ...(t?.mercenaryIds || []),
      ...state.roster.filter((h) => h.isMercenary).map((h) => h.id),
    ]);
    if (mercIds.size > 0) {
      state.roster = state.roster.filter((h) => !mercIds.has(h.id));
      state.party.slots = state.party.slots.map((id) => (id && mercIds.has(id) ? null : id));
    }
    if (Array.isArray(t?.savedSlots) && t.savedSlots.length === state.party.slots.length) {
      const validIds = new Set(state.roster.map((h) => h.id));
      const restored = t.savedSlots.map((id) => (id && validIds.has(id) ? id : null));
      if (restored.some(Boolean)) {
        state.party.slots = restored;
      }
    }
    if (!state.party.slots.some(Boolean) && state.roster.length > 0) {
      state.party.slots[0] = state.roster[0].id;
    }
    if (t) {
      t.mercenaryIds = [];
      t.savedSlots = null;
    }
  }

  /** 当前迷宫增益（本局圣遗物 + 永久神器） */
  getModifiers(state) {
    const mods = [];
    for (const id of state.tower?.relics || []) {
      if (RELICS[id]) mods.push(...RELICS[id].mods);
    }
    for (const id of state.tower?.artifacts || []) {
      if (ARTIFACTS[id]) mods.push(...ARTIFACTS[id].mods);
    }
    return mods;
  }

  _rollRelics(n, minRarity = 'common') {
    const rank = { common: 0, rare: 1, epic: 2 };
    const minRank = rank[minRarity] || 0;
    const eligible = RELIC_LIST.filter((r) => (rank[r.rarity] || 0) >= minRank);
    const pool = eligible.length >= n ? [...eligible] : [...RELIC_LIST];
    const picked = [];
    while (picked.length < n && pool.length > 0) {
      const idx = this.rng.int(0, pool.length - 1);
      picked.push(pool.splice(idx, 1)[0].id);
    }
    return picked;
  }

  _rollWagonChoices(state) {
    const realHeroes = state.roster.filter((h) => !h.isMercenary);
    const avgLv =
      realHeroes.length > 0
        ? Math.round(realHeroes.reduce((s, h) => s + h.level, 0) / realHeroes.length)
        : 20;
    const mercLevel = Math.max(20, avgLv);

    const specPool = [...SPECIALIZATION_LIST];
    const namePool = [...WAGON_NAMES];
    const choices = [];
    for (let i = 0; i < 3 && specPool.length > 0; i++) {
      const spec = specPool.splice(this.rng.int(0, specPool.length - 1), 1)[0];
      const name =
        namePool.length > 0
          ? namePool.splice(this.rng.int(0, namePool.length - 1), 1)[0]
          : `佣兵·${spec.name}`;
      choices.push({
        name,
        classId: spec.id,
        className: spec.name,
        roleLabel: spec.roleLabel,
        specFocus: spec.specFocus,
        level: mercLevel,
        desc: spec.desc,
      });
    }
    return choices;
  }

  /** 迷宫视图快照（供 UI 渲染棋盘/事件/遗物/马车） */
  describe(state) {
    const t = state.tower || {};
    const stage = this.getFloorStage(state);
    const cfg = getStageConfig(stage);
    const board = Array.isArray(t.board) ? t.board : null;
    const reachableIds = this.getReachableNodeIds(state);
    const activeNode = this._findNode(board, t.activeNodeId);
    const mercCount = state.roster.filter((h) => h.isMercenary).length;

    return {
      active: Boolean(t.active),
      inBattle: Boolean(t.inBattle),
      floorCleared: Boolean(t.floorCleared),
      floor: t.floor || 1,
      best: t.best || 1,
      nodesCleared: t.nodesCleared || 0,
      stage,
      stageCode: cfg.code,
      curses: t.curses || 0,
      curseMul: this.getCurseMultiplier(state),
      relics: [...(t.relics || [])],
      artifacts: [...(t.artifacts || [])],
      pendingRelics: [...(t.pendingRelics || [])],
      pendingWagon: Array.isArray(t.pendingWagon) ? [...t.pendingWagon] : [],
      board,
      currentRow: t.currentRow ?? -1,
      currentCol: t.currentCol ?? -1,
      activeNodeId: t.activeNodeId || null,
      activeNode,
      reachableIds,
      mercenaryCount: mercCount,
    };
  }
}

import { Events } from '../core/EventBus.js';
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
 * 试炼塔（主动推关玩法）
 * - 每层为一场 4 人精英战，敌方等级随层数增长（虚拟关卡 96 + 2×层）；
 * - 每 3 层三选一圣遗物（当局增益），每 5 层 +1 层诅咒（敌方生命/攻击 +8%/层）；
 * - 每 10 层获得永久神器；
 * - 团灭/超时即退出，保留历史最高层。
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
    // 塔的难度锚定在玩家当前推关进度：第 1 层 ≈ 当前最高关，每层 +2
    const base = Math.max(21, state.stage?.maxUnlocked || 21);
    return base + 2 * Math.max(0, (state.tower.floor || 1) - 1);
  }

  getCurseMultiplier(state) {
    return 1 + TOWER_CURSE_PER_STACK * (state.tower?.curses || 0);
  }

  enter(state) {
    if (!isUnlocked(state, 'tower')) return { ok: false, reason: '推关至第 6 章解锁试炼塔' };
    if (state.roster.length === 0) return { ok: false, reason: '没有可出战的英雄' };
    const t = state.tower;
    t.active = true;
    t.floor = Math.max(1, t.best || 1);
    t.relics = [];
    t.curses = 0;
    t.pendingRelics = null;
    this.combat.towerStage = this.getFloorStage(state);
    this.combat.resetEncounter(state, true);
    this.bus.emit(Events.TOWER_ENTERED, { floor: t.floor });
    return { ok: true, floor: t.floor };
  }

  exit(state) {
    const t = state.tower;
    if (!t.active) return { ok: false, reason: '当前不在试炼塔中' };
    t.active = false;
    t.pendingRelics = null;
    this.combat.towerStage = null;
    this.combat.resetEncounter(state, false);
    this.bus.emit(Events.TOWER_EXITED, { floor: t.floor, best: t.best });
    return { ok: true, floor: t.floor, best: t.best };
  }

  /** 战斗层结算：奖励、层数、圣遗物/诅咒/神器 */
  onFloorCleared(state) {
    const t = state.tower;
    const cleared = t.floor;
    const shards = this.gacha ? this.gacha.addShards(state, 1) : 0;

    t.floor = cleared + 1;
    t.best = Math.max(t.best || 1, t.floor);

    if (cleared % 3 === 0) {
      t.pendingRelics = this._rollRelics(3);
    }
    if (cleared % 5 === 0) {
      t.curses = (t.curses || 0) + 1;
    }
    let artifact = null;
    if (cleared % 10 === 0) {
      artifact = artifactForFloor(cleared);
      if (artifact && !(t.artifacts || []).includes(artifact.id)) {
        t.artifacts = [...(t.artifacts || []), artifact.id];
      }
    }

    this.combat.towerStage = this.getFloorStage(state);
    this.bus.emit(Events.TOWER_FLOOR_CLEARED, {
      floor: cleared,
      nextFloor: t.floor,
      shards,
      pendingRelics: t.pendingRelics,
      curses: t.curses,
      artifact,
    });
    return {
      spawnBossNext: true,
      stageAdvanced: false,
      towerClear: cleared,
      nextFloor: t.floor,
      pendingRelics: t.pendingRelics,
      curses: t.curses,
      artifact,
      shards,
    };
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

  /** 当前塔内增益（圣遗物 + 永久神器） */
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

  _rollRelics(n) {
    const pool = [...RELIC_LIST];
    const picked = [];
    while (picked.length < n && pool.length > 0) {
      const idx = this.rng.int(0, pool.length - 1);
      picked.push(pool.splice(idx, 1)[0].id);
    }
    return picked;
  }

  /** 当前虚拟关卡配置（UI 展示用） */
  describe(state) {
    const stage = this.getFloorStage(state);
    const cfg = getStageConfig(stage);
    return {
      floor: state.tower.floor,
      best: state.tower.best,
      stage,
      stageCode: cfg.code,
      curses: state.tower.curses || 0,
      curseMul: this.getCurseMultiplier(state),
      relics: [...(state.tower.relics || [])],
      artifacts: [...(state.tower.artifacts || [])],
      pendingRelics: [...(state.tower.pendingRelics || [])],
    };
  }
}

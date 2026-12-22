/**
 * 轻量发布/订阅事件总线
 * 用于彻底解耦「核心逻辑层」与「表现层 / 日志 / 统计系统」
 */
export class EventBus {
  constructor() {
    /** @type {Map<string, Set<Function>>} */
    this._listeners = new Map();
  }

  on(event, handler) {
    if (!this._listeners.has(event)) {
      this._listeners.set(event, new Set());
    }
    this._listeners.get(event).add(handler);
    return () => this.off(event, handler);
  }

  once(event, handler) {
    const wrapper = (payload) => {
      this.off(event, wrapper);
      handler(payload);
    };
    return this.on(event, wrapper);
  }

  off(event, handler) {
    const set = this._listeners.get(event);
    if (set) {
      set.delete(handler);
      if (set.size === 0) this._listeners.delete(event);
    }
  }

  emit(event, payload) {
    const set = this._listeners.get(event);
    if (!set) return;
    for (const handler of [...set]) {
      handler(payload);
    }
  }

  clear() {
    this._listeners.clear();
  }
}

/**
 * 标准事件常量表（含 4 人小队与队伍编辑事件）
 */
export const Events = Object.freeze({
  STATE_CHANGED: 'state:changed',
  STATS_RECALCULATED: 'stats:recalculated',
  COMBAT_SPAWN: 'combat:spawn',
  COMBAT_TURN: 'combat:turn',
  COMBAT_AWAITING_INPUT: 'combat:awaiting_input',
  COMBAT_HIT: 'combat:hit',
  COMBAT_SKILL: 'combat:skill',
  COMBAT_HEAL: 'combat:heal',
  COMBAT_KILL: 'combat:kill',
  COMBAT_WAVE_CLEARED: 'combat:wave_cleared',
  COMBAT_HERO_DEATH: 'combat:hero_death',
  COMBAT_HERO_REVIVE: 'combat:hero_revive',
  COMBAT_RESOURCE: 'combat:resource',
  COMBAT_PARTY_WIPE: 'combat:party_wipe',
  COMBAT_GRID_MOVE: 'combat:grid_move',
  COMBAT_GRID_DISPLACE: 'combat:grid_displace',
  STATUS_APPLY: 'status:apply',
  STATUS_RESIST: 'status:resist',
  STATUS_REMOVE: 'status:remove',
  STATUS_EXPIRE: 'status:expire',
  STATUS_DISPEL: 'status:dispel',
  STATUS_TICK: 'status:tick',
  CONTROL_APPLIED: 'control:applied',
  CONTROL_RESISTED: 'control:resisted',
  SHIELD_APPLIED: 'shield:applied',
  SHIELD_BROKEN: 'shield:broken',
  LOOT_DROPPED: 'loot:dropped',
  ITEM_EQUIPPED: 'item:equipped',
  ITEM_SALVAGED: 'item:salvaged',
  INVENTORY_FULL: 'inventory:full',
  HERO_LEVEL_UP: 'hero:level_up',
  HERO_RECRUITED: 'hero:recruited',
  HERO_CLASS_CHANGED: 'hero:class_changed',
  SKILL_UPGRADED: 'skill:upgraded',
  TALENT_UPDATED: 'talent:updated',
  PARTY_CHANGED: 'party:changed',
  STAGE_CHANGED: 'stage:changed',
  LIFE_HARVESTED: 'life:harvested',
  LIFE_UPGRADED: 'life:upgraded',
  STAGE_SWEPT: 'stage:swept',
  TOWER_ENTERED: 'tower:entered',
  TOWER_EXITED: 'tower:exited',
  TOWER_NODE_ENTERED: 'tower:nodeEntered',
  TOWER_FLOOR_CLEARED: 'tower:floorCleared',
  TOWER_RELIC_CHOSEN: 'tower:relicChosen',
  TOWER_WAGON_CHOSEN: 'tower:wagonChosen',
  GACHA_PULLED: 'gacha:pulled',
  CONSUMABLE_USED: 'consumable:used',
  FORGE_ENHANCED: 'forge:enhanced',
  FORGE_CRAFTED: 'forge:crafted',
  FORGE_MERGED: 'forge:merged',
  SHOP_TRANSACTION: 'shop:transaction',
  OFFLINE_REPORT: 'offline:report',
  SAVE_LOADED: 'save:loaded',
  SAVE_WRITTEN: 'save:written',
});

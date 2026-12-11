import { Events } from '../../src/core/EventBus.js';

const WATCHED = [
  Events.COMBAT_SPAWN,
  Events.COMBAT_TURN,
  Events.COMBAT_AWAITING_INPUT,
  Events.COMBAT_HIT,
  Events.COMBAT_SKILL,
  Events.COMBAT_HEAL,
  Events.COMBAT_KILL,
  Events.COMBAT_WAVE_CLEARED,
  Events.COMBAT_HERO_DEATH,
  Events.COMBAT_HERO_REVIVE,
  Events.COMBAT_RESOURCE,
  Events.COMBAT_PARTY_WIPE,
  Events.STATUS_APPLY,
  Events.STATUS_RESIST,
  Events.STATUS_REMOVE,
  Events.STATUS_EXPIRE,
  Events.STATUS_DISPEL,
  Events.STATUS_TICK,
  Events.CONTROL_APPLIED,
  Events.CONTROL_RESISTED,
  Events.SHIELD_APPLIED,
  Events.SHIELD_BROKEN,
];

/**
 * 结构化战斗记录器：只订阅，不改变战斗行为。
 * 正式游戏不实例化；Combat Lab 每次测试单独创建。
 */
export class CombatRecorder {
  constructor(bus) {
    this.bus = bus;
    this.records = [];
    this.seq = 0;
    this.actionIndex = 0;
    this.battleId = null;
    this.active = false;
    this._offs = [];
  }

  start(battleId = null) {
    this.stop();
    this.records = [];
    this.seq = 0;
    this.actionIndex = 0;
    this.battleId = battleId;
    this.active = true;
    for (const type of WATCHED) {
      const off = this.bus.on(type, (payload) => this._onEvent(type, payload));
      this._offs.push(off);
    }
    return this;
  }

  stop() {
    for (const off of this._offs) {
      try { off(); } catch { /* ignore */ }
    }
    this._offs = [];
    this.active = false;
  }

  clear() {
    this.records = [];
    this.seq = 0;
    this.actionIndex = 0;
  }

  _onEvent(eventType, payload = {}) {
    if (!this.active) return;
    if (eventType === Events.COMBAT_TURN) this.actionIndex++;
    const record = {
      battleId: this.battleId,
      actionId: `action_${this.actionIndex}`,
      eventId: `evt_${++this.seq}`,
      parentEventId: null,
      eventType,
      actionIndex: this.actionIndex,
      payload: payload || {},
    };
    this.records.push(record);
  }

  filter({ eventType = '', query = '', fromAction = 0, toAction = Infinity } = {}) {
    const q = query.trim().toLowerCase();
    return this.records.filter((r) => {
      if (eventType && r.eventType !== eventType) return false;
      if (r.actionIndex < fromAction || r.actionIndex > toAction) return false;
      if (!q) return true;
      return JSON.stringify(r.payload).toLowerCase().includes(q) || r.eventType.toLowerCase().includes(q);
    });
  }

  toText(limit = 5000) {
    const lines = this.records.slice(0, limit).map((r) => {
      const p = r.payload || {};
      const bits = [];
      for (const k of ['attackerName', 'sourceName', 'targetName', 'skillName', 'statusName', 'amount', 'damage', 'heal', 'shield', 'ep', 'resource', 'outcome', 'isCrit']) {
        if (p[k] !== undefined && p[k] !== null) bits.push(`${k}=${p[k]}`);
      }
      return `[A${r.actionIndex}] ${r.eventType} ${bits.join(' ')}`;
    });
    return lines.join('\n');
  }

  toJSON() {
    return { battleId: this.battleId, records: this.records };
  }
}

export { WATCHED as RECORDER_EVENTS };

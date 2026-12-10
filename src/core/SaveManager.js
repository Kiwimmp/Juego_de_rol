/**
 * 存档管理器 (v2：支持 4 人小队与自动从 v1 单人存档迁移)
 */

export const SAVE_VERSION = 7;

const LEGACY_CLASS_MAP = {
  guardian: 'tank',
  berserker: 'warrior',
  ranger: 'archer',
  bard: 'support',
};

export class SaveManager {
  /**
   * @param {string} [storageKey='idle_rpg_party_save_v7']
   */
  constructor(storageKey = 'idle_rpg_party_save_v7') {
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
    const raw =
      globalThis.localStorage.getItem(this.storageKey) ||
      globalThis.localStorage.getItem('idle_rpg_party_save_v6') ||
      globalThis.localStorage.getItem('idle_rpg_party_save_v5') ||
      globalThis.localStorage.getItem('idle_rpg_party_save_v4') ||
      globalThis.localStorage.getItem('idle_rpg_party_save_v3') ||
      globalThis.localStorage.getItem('idle_rpg_party_save_v2') ||
      globalThis.localStorage.getItem('idle_rpg_save_v1');
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return this.migrate(parsed);
    } catch (err) {
      console.warn('[SaveManager] 存档解析失败，将使用新档:', err);
      return null;
    }
  }

  clear() {
    if (this._hasLocalStorage) {
      globalThis.localStorage.removeItem(this.storageKey);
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
   * 存档版本迁移：平滑将 v1 单人存档升级为 v2 四人小队结构
   */
  migrate(payload) {
    if (!payload || !payload.data) return null;
    const version = payload.version ?? 1;

    // 「全队金币训练」与「八格建筑」已移除：旧档残留字段直接清理
    if (payload.data.training) delete payload.data.training;
    if (payload.data.options && 'autoTrain' in payload.data.options) delete payload.data.options.autoTrain;
    if ('rooms' in payload.data) delete payload.data.rooms;
    if ('farmGrid' in payload.data) delete payload.data.farmGrid;
    if ('riverId' in payload.data) delete payload.data.riverId;
    if ('specialMaterials' in payload.data) delete payload.data.specialMaterials;

    if (version < 2 && payload.data.hero && !Array.isArray(payload.data.roster)) {
      const oldHero = payload.data.hero;
      const leader = {
        id: 'hero_1',
        name: oldHero.name || '老牌剑士',
        classId: 'berserker',
        level: oldHero.level || 1,
        exp: oldHero.exp || 0,
        expToNext: oldHero.expToNext || 45,
        hp: oldHero.hp || 150,
        alive: true,
        equipment: payload.data.equipment || {
          weapon: null,
          armor: null,
          helm: null,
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

    // v2/v3 -> v4：4 格阵型扩展为 9 宫格，旧职业名映射至新专精，补齐属性点/技能树/技能槽字段
    if ((payload.version ?? version) < 4) {
      const oldSlots = payload.data.party?.slots;
      if (Array.isArray(oldSlots) && oldSlots.length === 4) {
        const grid = new Array(9).fill(null);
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
          h.statAlloc = h.statAlloc || { str: 0, vit: 0, end: 0, agi: 0, dex: 0, per: 0, spi: 0, wil: 0 };
          h.skillRanks = h.skillRanks || {};
          h.equippedActiveIds = Array.isArray(h.equippedActiveIds) ? h.equippedActiveIds : ['nov_slash'];
          h.equippedPassiveIds = Array.isArray(h.equippedPassiveIds) ? h.equippedPassiveIds : ['nov_p_resolve'];
        }
      }
      payload.version = 4;
    }

    // v4 -> v5：技能树分支化（坦克 3 流派）。旧线性节点 id 不再存在，
    // 由 GameEngine.init() 调用 PartySystem.pruneOrphanRanks() 清理并返还天赋点。
    if ((payload.version ?? version) < 5) {
      if (Array.isArray(payload.data.roster)) {
        for (const h of payload.data.roster) {
          h.jobId = h.jobId || null;
        }
      }
      payload.version = 5;
    }

    // v5 -> v6：回合制战斗模式 + 自动托管开关
    if ((payload.version ?? version) < 6) {
      payload.data.options = payload.data.options || {};
      if (payload.data.options.autoBattle === undefined) {
        payload.data.options.autoBattle = true;
      }
      payload.version = 6;
    }

    // 兼容清理 v7.28 之前遗留的装备攻速词条（atkSpeed -> critDmg，避免旧档装备面板异常）
    const sanitizeItem = (item) => {
      if (!item || !Array.isArray(item.modifiers)) return;
      for (const m of item.modifiers) {
        if (m && m.stat === 'atkSpeed') {
          m.stat = 'critDmg';
          m.mode = 'flat';
          if (m.label === '攻击速度') m.label = '暴击伤害';
        }
      }
    };
    if (Array.isArray(payload.data.inventory)) {
      for (const item of payload.data.inventory) sanitizeItem(item);
    }
    if (Array.isArray(payload.data.roster)) {
      for (const h of payload.data.roster) {
        if (h?.equipment) {
          for (const item of Object.values(h.equipment)) sanitizeItem(item);
        }
      }
    }

    payload.version = SAVE_VERSION;
    return payload;
  }
}

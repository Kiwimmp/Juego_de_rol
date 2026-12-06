import { Events } from '../core/EventBus.js';
import {
  CROP_MAP,
  FARM_CROPS,
  createEmptyFarmGrid,
  RIVER_MAP,
  ROOM_TYPE_LIST,
  ROOM_TYPES,
  roomDiminishing,
  SPECIAL_MATERIALS,
} from '../data/rooms.js';
import { isUnlocked } from '../data/unlocks.js';

/**
 * 养成八房间系统
 * - 8 个可建造槽位，自由选择房间类型；同类型房间越多，单间收益越低；
 * - 农田房间解锁九宫格种植（每格独立作物与成熟时间）；
 * - 渔场房间可选择河流提升产出；
 * - 小概率产出特殊材料（灵种/灵鱼/灵草/神龛尘埃…）；
 * - 神龛按房间等级提供全队攻击光环。
 */
export class RoomSystem {
  constructor(bus, rng, party, stats, progression, life, gacha) {
    this.bus = bus;
    this.rng = rng;
    this.party = party;
    this.stats = stats;
    this.progression = progression;
    this.life = life;
    this.gacha = gacha;
  }

  getBuildCost(state) {
    const built = (state.rooms || []).filter((r) => r.typeId).length;
    return Math.floor(400 * Math.pow(1.55, built));
  }

  getUpgradeCost(room) {
    return Math.floor(600 * Math.pow(1.35, (room?.level || 1) - 1));
  }

  countType(state, typeId) {
    return (state.rooms || []).filter((r) => r.typeId === typeId).length;
  }

  build(state, slotIndex, typeId) {
    if (!isUnlocked(state, 'life')) return { ok: false, reason: '推关至第 3 章解锁养成建筑' };
    const room = state.rooms?.[slotIndex];
    if (!room) return { ok: false, reason: '无效房间槽位' };
    if (room.typeId) return { ok: false, reason: '该槽位已有建筑' };
    if (!ROOM_TYPES[typeId]) return { ok: false, reason: '无效建筑类型' };
    const cost = this.getBuildCost(state);
    if (state.currencies.gold < cost) return { ok: false, reason: '金币不足', cost };

    state.currencies.gold -= cost;
    room.typeId = typeId;
    room.level = 1;
    room.progress = 0;
    this.bus.emit(Events.ROOM_BUILT, { slotIndex, typeId, cost });
    return { ok: true, slotIndex, typeId, cost, room };
  }

  upgrade(state, slotIndex) {
    const room = state.rooms?.[slotIndex];
    if (!room || !room.typeId) return { ok: false, reason: '该槽位没有建筑' };
    if (room.level >= 10) return { ok: false, reason: '房间已满级' };
    const cost = this.getUpgradeCost(room);
    if (state.currencies.gold < cost) return { ok: false, reason: '金币不足', cost };
    state.currencies.gold -= cost;
    room.level += 1;
    this.bus.emit(Events.ROOM_UPGRADED, { slotIndex, level: room.level, cost });
    return { ok: true, slotIndex, level: room.level, cost };
  }

  /** 每帧产出结算 */
  update(state, dt) {
    if (!isUnlocked(state, 'life')) return;
    for (let i = 0; i < (state.rooms || []).length; i++) {
      const room = state.rooms[i];
      if (!room?.typeId) continue;
      const cfg = ROOM_TYPES[room.typeId];
      if (!cfg) continue;
      const cycle = cfg.cycle / (1 + 0.1 * (room.level - 1));
      room.progress = (room.progress || 0) + dt;
      while (room.progress >= cycle) {
        room.progress -= cycle;
        this._grant(state, cfg, room);
      }
    }
    this._updateFarm(state);
  }

  _grant(state, cfg, room) {
    const dim = roomDiminishing(this.countType(state, cfg.id));
    const levelMul = 1 + 0.15 * (room.level - 1);
    const riverMul = cfg.id === 'fishing' ? this.getRiverMultiplier(state) : 1;
    const mul = dim * levelMul * riverMul;

    const gold = Math.round((cfg.gold || 0) * mul);
    if (gold > 0) this.progression.gainGold(state, gold);
    const exp = Math.round((cfg.exp || 0) * mul);
    if (exp > 0) this.progression.gainPartyExp(state, exp);
    if (cfg.stones) this.life.addMaterial(state, 'enhance_stone', Math.round(cfg.stones * mul));
    if (cfg.material) this.life.addMaterial(state, cfg.material, Math.max(1, Math.round(cfg.materialCount * mul)));
    if (cfg.shardChance && this.rng.chance(cfg.shardChance * mul) && this.gacha) this.gacha.addShards(state, 1);
    if (cfg.specialChance && this.rng.chance(cfg.specialChance)) {
      state.specialMaterials = state.specialMaterials || {};
      state.specialMaterials[cfg.special] = (state.specialMaterials[cfg.special] || 0) + 1;
    }
  }

  // ==================== 农田九宫格 ====================

  getFarmLevel(state) {
    const farm = (state.rooms || []).find((r) => r.typeId === 'farm');
    return farm ? farm.level : 0;
  }

  plant(state, plotIndex, cropId) {
    if (this.getFarmLevel(state) <= 0) return { ok: false, reason: '需要先建造农田房间' };
    const crop = CROP_MAP[cropId];
    if (!crop) return { ok: false, reason: '无效作物' };
    const plot = state.farmGrid?.[plotIndex];
    if (!plot) return { ok: false, reason: '无效地块' };
    if (plot.cropId) return { ok: false, reason: '该地块已有作物' };
    plot.cropId = cropId;
    plot.plantedAt = state.meta.playTimeSeconds;
    plot.ready = false;
    this.bus.emit(Events.FARM_PLANTED, { plotIndex, cropId });
    return { ok: true, plotIndex, cropId };
  }

  _updateFarm(state) {
    const level = this.getFarmLevel(state);
    const speed = 1 + 0.1 * Math.max(0, level - 1);
    for (const plot of state.farmGrid || []) {
      if (!plot.cropId || plot.ready) continue;
      const crop = CROP_MAP[plot.cropId];
      if (!crop) continue;
      if (state.meta.playTimeSeconds - plot.plantedAt >= crop.seconds / speed) plot.ready = true;
    }
  }

  harvest(state, plotIndex) {
    const plot = state.farmGrid?.[plotIndex];
    if (!plot || !plot.cropId) return { ok: false, reason: '该地块没有作物' };
    if (!plot.ready) return { ok: false, reason: '作物尚未成熟' };
    const crop = CROP_MAP[plot.cropId];
    const dim = roomDiminishing(Math.max(1, this.countType(state, 'farm')));
    const gold = Math.round(crop.gold * dim);
    const exp = Math.round(crop.exp * dim);
    this.progression.gainGold(state, gold);
    this.progression.gainPartyExp(state, exp);
    plot.cropId = null;
    plot.plantedAt = 0;
    plot.ready = false;
    this.bus.emit(Events.FARM_HARVESTED, { plotIndex, cropId: crop.id, gold, exp });
    return { ok: true, plotIndex, crop: crop.name, gold, exp };
  }

  // ==================== 渔场河流 ====================

  setRiver(state, riverId) {
    const river = RIVER_MAP[riverId];
    if (!river) return { ok: false, reason: '无效河流' };
    if (riverId === 'deep' && !isUnlocked(state, 'sockets')) {
      return { ok: false, reason: '推关至第 5 章解锁深潭' };
    }
    if (this.countType(state, 'fishing') <= 0) return { ok: false, reason: '需要先建造渔场房间' };
    state.riverId = riverId;
    this.bus.emit(Events.RIVER_CHANGED, { riverId, name: river.name });
    return { ok: true, riverId, name: river.name };
  }

  /** 渔场产出河流加成（在 _grant 中按房间类型使用） */
  getRiverMultiplier(state) {
    return RIVER_MAP[state.riverId || 'calm']?.mul || 1;
  }

  getAuraModifiers(state) {
    const mods = [];
    const shrineCount = this.countType(state, 'shrine');
    if (shrineCount <= 0) return mods;
    const dim = roomDiminishing(shrineCount);
    for (const room of state.rooms) {
      if (room.typeId !== 'shrine') continue;
      const cfg = ROOM_TYPES.shrine;
      mods.push({ stat: 'atk', mode: 'pct', value: cfg.auraAtk * room.level * dim });
    }
    return mods;
  }

  describe(state) {
    return (state.rooms || []).map((room, idx) => ({
      slot: idx,
      ...room,
      cfg: room.typeId ? ROOM_TYPES[room.typeId] : null,
      buildCost: this.getBuildCost(state),
      upgradeCost: room.typeId ? this.getUpgradeCost(room) : 0,
    }));
  }

  getFarmGridInfo(state) {
    const speed = 1 + 0.1 * Math.max(0, this.getFarmLevel(state) - 1);
    return (state.farmGrid || []).map((plot, idx) => {
      const crop = plot.cropId ? CROP_MAP[plot.cropId] : null;
      const elapsed = state.meta.playTimeSeconds - (plot.plantedAt || 0);
      const total = crop ? crop.seconds / speed : 0;
      return {
        idx,
        crop,
        ready: Boolean(plot.ready),
        remain: crop ? Math.max(0, Math.ceil(total - elapsed)) : 0,
      };
    });
  }

  getSpecialMaterials(state) {
    return Object.entries(state.specialMaterials || {})
      .filter(([, n]) => n > 0)
      .map(([id, n]) => ({ ...SPECIAL_MATERIALS[id], count: n }));
  }

  getCropList() {
    return FARM_CROPS;
  }

  getRoomTypes() {
    return ROOM_TYPE_LIST;
  }
}

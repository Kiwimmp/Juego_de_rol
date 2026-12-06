/**
 * ============================================================================
 * 养成：八个可建造房间（类型可选、同类型收益递减）
 * - 农田：九宫格种植，各自成熟收获
 * - 渔场：选择河流影响产出
 * - 牧场：金币 + 英雄碎片
 * - 矿场：强化石
 * - 果园 / 花园 / 工坊 / 神龛：材料 / 经验 / 金币 / 全队光环
 * ============================================================================
 */

export const ROOM_SLOTS = 8;

export const ROOM_TYPES = {
  farm: { id: 'farm', name: '农田', icon: '🌾', desc: '种植作物，九宫格独立成熟', cycle: 60, gold: 60, exp: 20, specialChance: 0.05, special: 'seed' },
  fishing: { id: 'fishing', name: '渔场', icon: '🎣', desc: '选择河流，鱼获随河流品质提升', cycle: 60, gold: 50, exp: 18, specialChance: 0.06, special: 'fish' },
  ranch: { id: 'ranch', name: '牧场', icon: '🐄', desc: '产出金币，小概率获得英雄碎片', cycle: 75, gold: 80, exp: 12, shardChance: 0.12, specialChance: 0.04, special: 'hide' },
  mine: { id: 'mine', name: '矿场', icon: '⛏️', desc: '产出强化石', cycle: 75, gold: 30, exp: 10, stones: 2, specialChance: 0.05, special: 'ore' },
  orchard: { id: 'orchard', name: '果园', icon: '🍎', desc: '产出锻造材料', cycle: 90, gold: 40, exp: 16, material: 'leather', materialCount: 1, specialChance: 0.05, special: 'seed' },
  garden: { id: 'garden', name: '花园', icon: '🌸', desc: '产出大量经验', cycle: 90, gold: 20, exp: 45, specialChance: 0.05, special: 'herb' },
  workshop: { id: 'workshop', name: '工坊', icon: '🔧', desc: '产出金币与材料', cycle: 90, gold: 100, exp: 20, material: 'iron_ore', materialCount: 1, specialChance: 0.05, special: 'ore' },
  shrine: { id: 'shrine', name: '神龛', icon: '⛩️', desc: '为全队提供攻击光环（可叠加，收益递减）', cycle: 120, gold: 20, exp: 30, auraAtk: 0.02, specialChance: 0.04, special: 'relic_dust' },
};

export const ROOM_TYPE_LIST = Object.values(ROOM_TYPES);

/** 同类型房间收益递减：1 间 100%，2 间各 80%，3 间各 67% … */
export function roomDiminishing(count) {
  if (count <= 1) return 1;
  return 1 / (1 + 0.25 * (count - 1));
}

export const FARM_CROPS = [
  { id: 'wheat', name: '小麦', seconds: 120, gold: 150, exp: 30 },
  { id: 'corn', name: '玉米', seconds: 180, gold: 240, exp: 45 },
  { id: 'pumpkin', name: '南瓜', seconds: 300, gold: 420, exp: 80 },
  { id: 'moonflower', name: '月光花', seconds: 600, gold: 900, exp: 160 },
];

export const CROP_MAP = Object.fromEntries(FARM_CROPS.map((c) => [c.id, c]));

export const RIVERS = [
  { id: 'calm', name: '静水河', mul: 1.0, desc: '产出稳定' },
  { id: 'rapid', name: '激流河', mul: 1.35, desc: '产出 +35%' },
  { id: 'deep', name: '深潭', mul: 1.7, desc: '产出 +70%（需要 5 章）' },
];

export const RIVER_MAP = Object.fromEntries(RIVERS.map((r) => [r.id, r]));

/** 特殊材料（局外道具原料） */
export const SPECIAL_MATERIALS = {
  seed: { id: 'seed', name: '灵种', desc: '可用于种植与合成' },
  fish: { id: 'fish', name: '灵鱼', desc: '可用于兑换与烹饪' },
  hide: { id: 'hide', name: '兽皮', desc: '可用于锻造' },
  ore: { id: 'ore', name: '矿石', desc: '可用于锻造' },
  herb: { id: 'herb', name: '灵草', desc: '可用于炼药' },
  relic_dust: { id: 'relic_dust', name: '神龛尘埃', desc: '神器相关的稀有材料' },
};

export function createEmptyRooms() {
  return Array.from({ length: ROOM_SLOTS }, () => ({ typeId: null, level: 1, progress: 0 }));
}

export function createEmptyFarmGrid() {
  return Array.from({ length: 9 }, () => ({ cropId: null, plantedAt: 0, ready: false }));
}

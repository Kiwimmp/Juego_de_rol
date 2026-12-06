/**
 * ============================================================================
 * 局外消耗品（通过养成 / 商店获得，战斗中主动使用）
 * ============================================================================
 */

export const CONSUMABLES = {
  potion: {
    id: 'potion',
    name: '治疗药水',
    icon: '🧪',
    desc: '立即为全队存活成员回复 25% 最大生命',
    price: 120,
    sellPrice: 40,
  },
  bomb: {
    id: 'bomb',
    name: '烈焰炸弹',
    icon: '💣',
    desc: '对场上全体敌人造成其最大生命 12% 的真实伤害',
    price: 180,
    sellPrice: 60,
  },
  trap: {
    id: 'trap',
    name: '减速陷阱',
    icon: '🪤',
    desc: '全体敌人攻击力 -30%，持续 5 个行动回合',
    price: 150,
    sellPrice: 50,
  },
};

export const CONSUMABLE_LIST = Object.values(CONSUMABLES);

export function createEmptyConsumables() {
  return Object.fromEntries(CONSUMABLE_LIST.map((c) => [c.id, 0]));
}

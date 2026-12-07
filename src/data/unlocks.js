/**
 * ============================================================================
 * 玩法解锁门槛（随推关进度逐步开放，避免开局信息过载）
 * ----------------------------------------------------------------------------
 * stage 为该功能开放所需的最低关卡（以 maxUnlocked 计算）。
 * 例：stage 9 = 第 3 章第 1 关；stage 17 = 第 5 章第 1 关。
 * ============================================================================
 */

export const UNLOCKS = {
  gacha: { id: 'gacha', name: '英雄招募', stage: 1, icon: '🎴', desc: '用英雄碎片招募新队员' },
  sweep: { id: 'sweep', name: '一键扫荡', stage: 5, icon: '⚡', desc: '快速扫荡已通关节点（有冷却）' },
  life: { id: 'life', name: '养成产出', stage: 9, icon: '🌾', desc: '农田 / 渔场 / 牧场 / 矿场自动化产出与光环' },
  forge: { id: 'forge', name: '锻造工坊', stage: 13, icon: '⚒️', desc: '强化、打造、融合装备' },
  shop: { id: 'shop', name: '行商', stage: 13, icon: '🏪', desc: '出售原料、购买消耗品' },
  sockets: { id: 'sockets', name: '宝石镶嵌', stage: 17, icon: '💎', desc: '为装备钻孔并镶嵌宝石' },
  tower: { id: 'tower', name: '异界迷宫', stage: 21, icon: '🧭', desc: '棋盘走格推进、三选一圣遗物、温泉/复活/马车补人' },
  fusion: { id: 'fusion', name: '装备融合', stage: 25, icon: '🔗', desc: '两件装备融合，自选保留词条' },
};

export const UNLOCK_LIST = Object.values(UNLOCKS);

/** 该功能是否已解锁 */
export function isUnlocked(state, id) {
  const cfg = UNLOCKS[id];
  if (!cfg) return true;
  return (state?.stage?.maxUnlocked || 1) >= cfg.stage;
}

/** 功能解锁信息（UI 用） */
export function getUnlockInfo(state, id) {
  const cfg = UNLOCKS[id];
  if (!cfg) return { unlocked: true };
  const maxUnlocked = state?.stage?.maxUnlocked || 1;
  return {
    ...cfg,
    unlocked: maxUnlocked >= cfg.stage,
    remaining: Math.max(0, cfg.stage - maxUnlocked),
  };
}

/** 已解锁功能列表 */
export function getUnlockedFeatures(state) {
  return UNLOCK_LIST.filter((u) => isUnlocked(state, u.id));
}

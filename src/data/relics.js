/**
 * ============================================================================
 * 试炼塔：圣遗物（当局增益）、诅咒（敌方增强）、永久神器
 * ============================================================================
 */

export const RELIC_RARITIES = {
  common: { name: '普通', color: '#9ca3af' },
  rare: { name: '稀有', color: '#3b82f6' },
  epic: { name: '史诗', color: '#a855f7' },
};

export const RELICS = {
  // ---- 普通 ----
  iron_oath: { id: 'iron_oath', name: '铁血誓言', rarity: 'common', desc: '全队攻击 +12%', mods: [{ stat: 'atk', mode: 'pct', value: 0.12 }] },
  hawk_eye: { id: 'hawk_eye', name: '鹰眼徽记', rarity: 'common', desc: '全队暴击 +6%', mods: [{ stat: 'critRate', mode: 'flat', value: 0.06 }] },
  swift_boots: { id: 'swift_boots', name: '疾风之靴', rarity: 'common', desc: '全队攻速 +10%', mods: [{ stat: 'atkSpeed', mode: 'pct', value: 0.1 }] },
  blood_chalice: { id: 'blood_chalice', name: '血杯', rarity: 'common', desc: '全队吸血 +4%', mods: [{ stat: 'lifesteal', mode: 'flat', value: 0.04 }] },

  // ---- 稀有 ----
  hourglass: { id: 'hourglass', name: '时之沙漏', rarity: 'rare', desc: '全队冷却缩减 +10%', mods: [{ stat: 'cdr', mode: 'flat', value: 0.1 }] },
  titan_heart: { id: 'titan_heart', name: '泰坦之心', rarity: 'rare', desc: '全队生命 +18%', mods: [{ stat: 'maxHp', mode: 'pct', value: 0.18 }] },
  sharp_edge: { id: 'sharp_edge', name: '锋芒之刃', rarity: 'rare', desc: '全队穿甲 +8%、爆伤 +15%', mods: [{ stat: 'armorPen', mode: 'flat', value: 0.08 }, { stat: 'critDmg', mode: 'flat', value: 0.15 }] },
  bulwark: { id: 'bulwark', name: '不破壁垒', rarity: 'rare', desc: '全队防御 +15%、减伤 +3%', mods: [{ stat: 'def', mode: 'pct', value: 0.15 }, { stat: 'dmgReduction', mode: 'flat', value: 0.03 }] },

  // ---- 史诗 ----
  dragon_blood: { id: 'dragon_blood', name: '龙血结晶', rarity: 'epic', desc: '全队攻击 +20%、爆伤 +25%', mods: [{ stat: 'atk', mode: 'pct', value: 0.2 }, { stat: 'critDmg', mode: 'flat', value: 0.25 }] },
  eternal_engine: { id: 'eternal_engine', name: '永动核心', rarity: 'epic', desc: '全队冷却缩减 +18%、攻速 +12%', mods: [{ stat: 'cdr', mode: 'flat', value: 0.18 }, { stat: 'atkSpeed', mode: 'pct', value: 0.12 }] },
  aegis_core: { id: 'aegis_core', name: '圣盾核心', rarity: 'epic', desc: '全队生命 +25%、减伤 +5%', mods: [{ stat: 'maxHp', mode: 'pct', value: 0.25 }, { stat: 'dmgReduction', mode: 'flat', value: 0.05 }] },
  sunstone: { id: 'sunstone', name: '烈阳圣石', rarity: 'epic', desc: '全队攻击 +16%、生命 +16%、暴击 +8%', mods: [{ stat: 'atk', mode: 'pct', value: 0.16 }, { stat: 'maxHp', mode: 'pct', value: 0.16 }, { stat: 'critRate', mode: 'flat', value: 0.08 }] },
  moonstone: { id: 'moonstone', name: '月华圣石', rarity: 'epic', desc: '全队防御 +22%、吸血 +6%、冷却缩减 +10%', mods: [{ stat: 'def', mode: 'pct', value: 0.22 }, { stat: 'lifesteal', mode: 'flat', value: 0.06 }, { stat: 'cdr', mode: 'flat', value: 0.1 }] },
  icebringer: { id: 'icebringer', name: '霜火双刃', rarity: 'rare', desc: '全队攻击 +14%、穿甲 +10%', mods: [{ stat: 'atk', mode: 'pct', value: 0.14 }, { stat: 'armorPen', mode: 'flat', value: 0.1 }] },
};

export const RELIC_LIST = Object.values(RELICS);

/** 诅咒：每 5 层叠加一层，敌方生命/攻击按层数提升 */
export const TOWER_CURSE_PER_STACK = 0.08;

/** 永久神器：每 10 层获得，永久生效（保存在存档里） */
export const ARTIFACTS = {
  conqueror_seal: { id: 'conqueror_seal', name: '征服者印记', desc: '全队攻击 +10%（永久）', mods: [{ stat: 'atk', mode: 'pct', value: 0.1 }] },
  guardian_seal: { id: 'guardian_seal', name: '守护者印记', desc: '全队生命 +12%（永久）', mods: [{ stat: 'maxHp', mode: 'pct', value: 0.12 }] },
  sage_seal: { id: 'sage_seal', name: '贤者印记', desc: '全队冷却缩减 +8%（永久）', mods: [{ stat: 'cdr', mode: 'flat', value: 0.08 }] },
  hunter_seal: { id: 'hunter_seal', name: '猎手印记', desc: '全队暴击 +5%、穿甲 +5%（永久）', mods: [{ stat: 'critRate', mode: 'flat', value: 0.05 }, { stat: 'armorPen', mode: 'flat', value: 0.05 }] },
};

export const ARTIFACT_LIST = Object.values(ARTIFACTS);

/** 按层数轮换神器 */
export function artifactForFloor(floor) {
  const idx = Math.floor((floor - 1) / 10) % ARTIFACT_LIST.length;
  return ARTIFACT_LIST[idx];
}

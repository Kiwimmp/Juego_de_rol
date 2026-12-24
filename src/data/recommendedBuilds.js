import { FIELD_PATHS } from './fieldPaths.js';
import { ASSASSIN_PATHS } from './assassin.js';
/**
 * ============================================================================
 * 全 12 英雄建议配装配置 (src/data/recommendedBuilds.js)
 * ----------------------------------------------------------------------------
 * - 替代原手动加点技能树界面，为每名英雄提供 3 套清晰可读的流派配装方案；
 * - 所有武器、防具、饰品、副词条池与技能 ID 均严格引用自 gear.js / skills.js / knight.js，
 *   确保不存在悬空引用或不可穿戴装备。
 * ============================================================================
 */

import { CHARACTERS } from './characters.js';
import { COMBAT_STATS_REGISTRY } from './combatStats.js';
import { canWear, fixedValue, gearAffixes, gearById, pools, templates } from './gear.js';
import { GEMS } from './items.js';
import { KNIGHT_PATHS } from './knight.js';
import { SKILLS_MAP } from './skills.js';
import { getSpecBranches } from './skillTrees.js';

const ATTR_NAMES = {
  str: '力量',
  vit: '体质',
  end: '坚韧',
  agi: '敏捷',
  per: '感知',
  spi: '精神',
};

const POOL_TO_RING = {
  圣盾: 'ring_aegis',
  铁壁: 'ring_iron',
  守护: 'ring_aegis',
  强袭: 'ring_fire',
  武斗: 'ring_fire',
  秘法: 'ring_gem',
  术控: 'ring_gem',
  侵蚀: 'ring_gem',
  咒术: 'ring_gem',
  坚守: 'ring_plain',
  庇护: 'ring_plain',
  战歌: 'ring_eternal',
  复苏: 'ring_eternal',
  急救: 'ring_eternal',
};

const POOL_TO_AMULET = {
  圣盾: 'amulet_aegis',
  铁壁: 'amulet_counter',
  守护: 'amulet_ward',
  强袭: 'amulet_soul',
  武斗: 'amulet_soul',
  秘法: 'amulet_soul',
  侵蚀: 'amulet_soul',
  坚守: 'amulet_pendant',
  庇护: 'amulet_pendant',
  术控: 'amulet_oracle',
  咒术: 'amulet_oracle',
  战歌: 'amulet_oracle',
  复苏: 'amulet_necklace',
  急救: 'amulet_necklace',
};

const POOL_TO_GEMS = {
  圣盾: ['sapphire', 'diamond'],
  铁壁: ['sapphire', 'diamond'],
  守护: ['sapphire', 'diamond'],
  坚守: ['sapphire', 'diamond'],
  庇护: ['sapphire', 'diamond'],
  武斗: ['ruby', 'emerald'],
  强袭: ['emerald', 'topaz', 'amethyst'],
  秘法: ['emerald', 'topaz', 'diamond'],
  术控: ['diamond', 'sapphire'],
  侵蚀: ['diamond', 'topaz'],
  复苏: ['diamond', 'sapphire'],
  急救: ['diamond', 'sapphire'],
  咒术: ['diamond', 'sapphire'],
  战歌: ['diamond', 'sapphire'],
};

/**
 * 每名英雄 3 条流派的推荐技能与配装焦点
 * - activeSkillIds: 4 个推荐主动技能
 * - coreOrUltId: 圣盾骑士为 Lv.25 路线核心，其他英雄为终极技能
 * - armorFamily: 推荐主穿甲系（必在英雄可穿范围内）
 * - summary: 一句话核心打法建议
 */
const HERO_BUILD_BLUEPRINTS = {
  shield_knight: [
    {
      branch: '圣盾',
      tag: '护盾循环 · 破盾减CD · 圣光爆破',
      summary: '每 3 回合自动生盾（残血翻倍），破盾/爆盾全技能 CD-1；盾牌猛击转盾、圣盾守护全驱散、圣光爆破引爆十字高伤。',
      activeSkillIds: ['sk_s1', 'sk_s2', 'sk_s3', 'sk_s4'],
      coreOrUltId: 'sk_aegis_core',
      armorFamily: '圣甲',
    },
    {
      branch: '铁壁',
      tag: '蓄势强化 · 防守反击 · 失衡转晕',
      summary: '每 2 技能蓄满强化，防守反击免疫并 220% 减伤前法伤反打且缩短其他技能 CD，强化着装冲击全场直接眩晕。',
      activeSkillIds: ['sk_i1', 'sk_i2', 'sk_i3', 'sk_i4'],
      coreOrUltId: 'sk_iron_core',
      armorFamily: '重甲',
    },
    {
      branch: '守护',
      tag: '双抗转法伤 · 战意叠层 · 承伤共命',
      summary: '50% 双抗转化法术攻击，挺身而出无限替伤叠满 7 层战意（+70% 法伤），圣光冲击、虚弱光环与生命共享攻防兼备。',
      activeSkillIds: ['sk_g1', 'sk_g2', 'sk_g3', 'sk_g4'],
      coreOrUltId: 'sk_guard_core',
      armorFamily: '战甲',
    },
  ],
  wild_colossus: FIELD_PATHS.wild_colossus.map(p=>({branch:p.shortName,tag:p.tag,summary:p.summary,activeSkillIds:p.skills,coreOrUltId:p.core,armorFamily:'重甲'})),
  shadow_assassin: [
    {
      branch: '放血',
      tag: '深度流血 · 连击减CD · 三连斩杀',
      summary: '匕首连击与暗影突击高频叠满 5 层流血并触发快手如风全技能 CD-1，蓄势待发配恩赐解脱三连爆发收割。',
      activeSkillIds: ['sa_b1', 'sa_b2', 'sa_b3', 'sa_b4'],
      coreOrUltId: 'sa_bleed_core',
      armorFamily: '轻甲',
    },
    {
      branch: '刺杀',
      tag: '隐身蓄猎 · 烟雾藏形 · 爆发撤步',
      summary: '烟雾弹与遁入阴影进入隐身，刺杀技巧快速叠满 3 层猎手（+30%暴击/+105%爆伤），终极一击横扫并撤步脱战。',
      activeSkillIds: ['sa_t1', 'sa_t2', 'sa_t3', 'sa_t4'],
      coreOrUltId: 'sa_stealth_core',
      armorFamily: '轻甲',
    },
    {
      branch: '分身',
      tag: '影流分身 · 暗影标记 · 多影突袭',
      summary: '常驻影流分身配合突袭投射幻象，叠满 3 层暗影标记后影杀刷新突袭实现多影齐攻，刺客本能提高影身攻击与实体分身生命上限 30%。',
      activeSkillIds: ['sa_c1', 'sa_c2', 'sa_c3', 'sa_c4'],
      coreOrUltId: 'sa_clone_core',
      armorFamily: '战甲',
    },
  ],
  gunblade_dancer: FIELD_PATHS.gunblade_dancer.map(p=>({branch:p.shortName,tag:p.tag,summary:p.summary,activeSkillIds:p.skills,coreOrUltId:p.core,armorFamily:'轻甲'})),
  frost_mage: [
    {
      branch: '极寒',
      tag: '寒霜冻结 · 强效控场',
      summary: '堆叠效果命中与控制强度，冰刺/绝对零度叠寒霜后由冰封术与永恒冰棺精准冻结。',
      activeSkillIds: ['fm_a1', 'fm_a2', 'fm_a3', 'fm_a6'],
      coreOrUltId: 'fm_u2',
      armorFamily: '法袍',
    },
    {
      branch: '冰爆',
      tag: '寒霜引爆 · 法系爆发',
      summary: '快速铺寒霜后用冰晶爆裂消耗寒能打高额直伤，绝对零度兼顾群体破魔抗。',
      activeSkillIds: ['fm_a1', 'fm_a2', 'fm_a3', 'fm_a4'],
      coreOrUltId: 'fm_u1',
      armorFamily: '法袍',
    },
    {
      branch: '冰晶',
      tag: '冰墙防护 · 攻守兼备',
      summary: '冰墙保队友、极寒锁链沉默压制、寒霜领域降敌攻，稳控整场节奏。',
      activeSkillIds: ['fm_a2', 'fm_a3', 'fm_a5', 'fm_a6'],
      coreOrUltId: 'fm_u1',
      armorFamily: '轻甲',
    },
  ],
  flame_mage: FIELD_PATHS.flame_mage.map(p=>({branch:p.shortName,tag:p.tag,summary:p.summary,activeSkillIds:p.skills,coreOrUltId:p.core,armorFamily:'法袍'})),
  thunder_mage: [
    {
      branch: '超载',
      tag: '速充电荷 · 追加雷击',
      summary: '电流充能叠加暴击与电荷，配合高冷却缩减高频释放超载雷击触发追加伤害。',
      activeSkillIds: ['tm_a1', 'tm_a3', 'tm_a4', 'tm_a5'],
      coreOrUltId: 'tm_u2',
      armorFamily: '法袍',
    },
    {
      branch: '雷链',
      tag: '弹射群伤 · 麻痹削攻',
      summary: '连锁闪电弹射多目标、电磁冲击挂麻痹降敌伤，天雷降世爆发清场。',
      activeSkillIds: ['tm_a2', 'tm_a3', 'tm_a5', 'tm_a6'],
      coreOrUltId: 'tm_u1',
      armorFamily: '法袍',
    },
    {
      branch: '天罚',
      tag: '破魔单点 · 审判斩杀',
      summary: '雷暴领域降敌魔抗后满电荷砸下审判之雷，专打高血量单体 Boss。',
      activeSkillIds: ['tm_a2', 'tm_a4', 'tm_a5', 'tm_a6'],
      coreOrUltId: 'tm_u2',
      armorFamily: '轻甲',
    },
  ],
  tide_mage: FIELD_PATHS.tide_mage.map(p=>({branch:p.shortName,tag:p.tag,summary:p.summary,activeSkillIds:p.skills,coreOrUltId:p.core,armorFamily:'法袍'})),
  life_priest: [
    {
      branch: '生长',
      tag: '长效持续治疗 · 稳健续航',
      summary: '自然祝福+生机扩散铺满全队 HoT，生生不息延长回合，生命之树兜底持久战。',
      activeSkillIds: ['lp_a2', 'lp_a3', 'lp_a5', 'lp_a6'],
      coreOrUltId: 'lp_u1',
      armorFamily: '法袍',
    },
    {
      branch: '绽放',
      tag: '提前结算 · 应急抬血',
      summary: '铺好自然祝福后用生命绽放即时引爆剩余奶量，万物复苏兼顾直疗与强化续疗。',
      activeSkillIds: ['lp_a1', 'lp_a2', 'lp_a3', 'lp_a4'],
      coreOrUltId: 'lp_u2',
      armorFamily: '法袍',
    },
    {
      branch: '庇护',
      tag: '减伤受疗 · 保前排续航',
      summary: '自然庇护为前排提供减伤与受疗增幅，配合高冷却缩减维持全队不断奶。',
      activeSkillIds: ['lp_a1', 'lp_a2', 'lp_a5', 'lp_a6'],
      coreOrUltId: 'lp_u1',
      armorFamily: '战甲',
    },
  ],
  holy_bishop: [
    {
      branch: '圣愈',
      tag: '单点急救 · 残血拉满',
      summary: '神圣治愈与紧急救援专治前排暴血，配合被动低血量增疗瞬间抬满血线。',
      activeSkillIds: ['hb_a1', 'hb_a2', 'hb_a4', 'hb_a5'],
      coreOrUltId: 'hb_u2',
      armorFamily: '法袍',
    },
    {
      branch: '祷言',
      tag: '群体抬血 · 净化驱散',
      summary: '群体祷言与神迹降临应对敌方高频率 AOE，圣光守护驱散减益稳住团队。',
      activeSkillIds: ['hb_a2', 'hb_a3', 'hb_a4', 'hb_a5'],
      coreOrUltId: 'hb_u1',
      armorFamily: '法袍',
    },
    {
      branch: '神迹',
      tag: '复活免死 · 极限翻盘',
      summary: '携带复活术与圣光奇迹提供战地复活和致命免死保护，高压 Boss 战首选。',
      activeSkillIds: ['hb_a2', 'hb_a3', 'hb_a5', 'hb_a6'],
      coreOrUltId: 'hb_u2',
      armorFamily: '重甲',
    },
  ],
  curse_warlock: [
    {
      branch: '虚弱',
      tag: '双攻削弱 · 压制敌方输出',
      summary: '虚弱诅咒与灵魂枷锁大幅削减敌方伤害，深渊降临群体压攻压防保护全队。',
      activeSkillIds: ['cw_a1', 'cw_a2', 'cw_a3', 'cw_a6'],
      coreOrUltId: 'cw_u1',
      armorFamily: '法袍',
    },
    {
      branch: '腐蚀',
      tag: '破防易伤 · 团队增伤',
      summary: '防御侵蚀+破灭印记+灵魂崩解叠加极限易伤与双抗削弱，让主力输出伤害翻倍。',
      activeSkillIds: ['cw_a2', 'cw_a4', 'cw_a5', 'cw_a6'],
      coreOrUltId: 'cw_u2',
      armorFamily: '法袍',
    },
    {
      branch: '深渊',
      tag: '驱散破盾 · 减益扩散',
      summary: '黑暗侵袭破盾驱散敌方增益，积满咒力后诅咒扩散将减益铺满敌群。',
      activeSkillIds: ['cw_a1', 'cw_a4', 'cw_a5', 'cw_a6'],
      coreOrUltId: 'cw_u1',
      armorFamily: '轻甲',
    },
  ],
  war_bard: [
    {
      branch: '战歌',
      tag: '攻暴拉满 · 爆发拐',
      summary: '激昂战歌+英勇乐章+胜利序曲配合英雄交响曲，将核心主 C 的单回合爆发推至极限。',
      activeSkillIds: ['wb_a1', 'wb_a3', 'wb_a6', 'wb_a4'],
      coreOrUltId: 'wb_u1',
      armorFamily: '法袍',
    },
    {
      branch: '颂歌',
      tag: '双抗抗控 · 长效覆盖',
      summary: '银弦琴延长增益时长，守护旋律提升全队双抗与效抗控抗，永恒乐章续杯全场 Buff。',
      activeSkillIds: ['wb_a1', 'wb_a2', 'wb_a3', 'wb_a6'],
      coreOrUltId: 'wb_u2',
      armorFamily: '战甲',
    },
    {
      branch: '乐章',
      tag: '回能减CD · 节奏加速',
      summary: '回响之曲充能终极 EP、战斗节拍缩减主力技能冷却，永恒乐章带动全队高频开大。',
      activeSkillIds: ['wb_a1', 'wb_a4', 'wb_a5', 'wb_a6'],
      coreOrUltId: 'wb_u2',
      armorFamily: '法袍',
    },
  ],
};

function statLabel(statId) {
  return (
    gearAffixes.find((a) => a.stat === statId)?.label ||
    COMBAT_STATS_REGISTRY[statId]?.shortName ||
    COMBAT_STATS_REGISTRY[statId]?.name ||
    statId
  );
}

function fmtPct(v) {
  const n = Number((v * 100).toFixed(1));
  return `${n}%`;
}

/**
 * 获取某英雄的 3 套完整建议配装（技能 + 专属武器 + 防具 + 饰品 + 词条 + 宝石 + 属性点）
 */
export function getRecommendedBuildsForHero(characterId) {
  const ch = CHARACTERS[characterId];
  if (!ch) return [];

  const blueprints = HERO_BUILD_BLUEPRINTS[characterId] || [];
  const heroWeapons = templates.filter((t) => t.slot === 'weapon' && t.owner === characterId);
  const specBranches = getSpecBranches(characterId);
  const statPrioNames = (ch.statPriority || []).map((k) => ATTR_NAMES[k] || k);

  return blueprints.map((bp, idx) => {
    const weapon = heroWeapons.find((w) => w.branch === bp.branch) || heroWeapons[idx] || null;
    const poolName = weapon?.pool || '坚守';
    const poolStats = pools[poolName] || [];
    const preferredStats = poolStats.slice(0, 3).map(statLabel);
    const secondaryStats = poolStats.slice(3).map(statLabel);

    const armorTemplates = templates.filter(
      (t) => t.family === bp.armorFamily && ['armor', 'helm', 'pants'].includes(t.slot)
    );
    const fallbackArmor = templates.filter(
      (t) => t.family && ['armor', 'helm', 'pants'].includes(t.slot) && canWear({ templateId: t.id }, ch)
    );
    const armorPieces = armorTemplates.length === 3 ? armorTemplates : fallbackArmor.slice(0, 3);
    const armorFamilyName = armorPieces[0]?.family || bp.armorFamily;

    const ring = gearById[POOL_TO_RING[poolName] || 'ring_plain'] || null;
    const amulet = gearById[POOL_TO_AMULET[poolName] || 'amulet_pendant'] || null;
    const gems = (POOL_TO_GEMS[poolName] || ['diamond', 'sapphire']).map((id) => GEMS[id]).filter(Boolean);

    const branchMeta =
      characterId === 'shield_knight'
        ? KNIGHT_PATHS.find((p) => p.core === bp.coreOrUltId)
        : characterId === 'shadow_assassin' ? ASSASSIN_PATHS.find(p=>p.core===bp.coreOrUltId)
        : FIELD_PATHS[characterId]?.[idx] || specBranches.find((b) => b.name === bp.branch) || specBranches[idx];

    const displayName = branchMeta?.name || bp.branch;

    return {
      id: `${characterId}_build_${idx + 1}`,
      index: idx,
      characterId,
      name: displayName,
      tag: bp.tag,
      summary: bp.summary,
      activeSkillIds: bp.activeSkillIds.filter((id) => Boolean(SKILLS_MAP[id])),
      coreOrUltId: SKILLS_MAP[bp.coreOrUltId] ? bp.coreOrUltId : null,
      weapon: weapon
        ? {
            id: weapon.id,
            name: weapon.name,
            slot: 'weapon',
            fixedText: `${statLabel(weapon.fixed)} +${fmtPct(fixedValue(weapon.fixed))}`,
            pool: poolName,
          }
        : null,
      armorFamily: armorFamilyName,
      armorPieces: armorPieces.map((a) => ({
        id: a.id,
        name: a.name,
        slot: a.slot,
        extraText: a.extra ? statLabel(a.extra) : '',
      })),
      ring: ring ? { id: ring.id, name: ring.name, slot: 'ring', pool: ring.pool } : null,
      amulet: amulet ? { id: amulet.id, name: amulet.name, slot: 'amulet', pool: amulet.pool } : null,
      poolName,
      preferredStats,
      secondaryStats,
      gems: gems.map((g) => ({ id: g.id, name: g.name, desc: g.desc })),
      statPriority: statPrioNames,
    };
  });
}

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
      branch: '铁壁',
      tag: '格挡反击 · 控场打断',
      summary: '靠盾墙架势与挑战怒吼稳定触发完美格挡，以 150% 物防反击叠失衡打眩晕/断 Boss 蓄力。',
      activeSkillIds: ['sk_i1', 'sk_i2', 'sk_i3', 'sk_i4'],
      coreOrUltId: 'sk_iron',
      armorFamily: '重甲',
    },
    {
      branch: '誓约',
      tag: '链接分担 · 致死代受',
      summary: '绑定最脆核心分担伤害并赠予格挡，用誓约转移净化减益、挺身而出与绝对守护兜底全队。',
      activeSkillIds: ['sk_g1', 'sk_g2', 'sk_g3', 'sk_g4'],
      coreOrUltId: 'sk_oath',
      armorFamily: '重甲',
    },
    {
      branch: '圣盾',
      tag: '护盾循环 · 圣光反打',
      summary: '套盾吸收伤害转化为圣光，用圣盾共鸣铺全队护盾、圣光灌注急救或圣光裁决群伤回血。',
      activeSkillIds: ['sk_a5', 'sk_l2', 'sk_l3', 'sk_l4'],
      coreOrUltId: 'sk_light',
      armorFamily: '战甲',
    },
  ],
  berserker_guard: [
    {
      branch: '血怒',
      tag: '高怒爆发 · 范围破阵',
      summary: '靠战吼嘲讽吃伤积怒，开狂暴姿态后释放终极·战神降临打满范围爆发。',
      activeSkillIds: ['bg_a1', 'bg_a2', 'bg_a3', 'bg_a5'],
      coreOrUltId: 'bg_u1',
      armorFamily: '战甲',
    },
    {
      branch: '不灭',
      tag: '高血回盾 · 持久前排',
      summary: '鲜血汲取与不屈战意双续航撑起超高血线，危急时浴血重生拉满自回。',
      activeSkillIds: ['bg_a2', 'bg_a4', 'bg_a5', 'bg_a6'],
      coreOrUltId: 'bg_u2',
      armorFamily: '重甲',
    },
    {
      branch: '复仇',
      tag: '高频反击 · 越战越勇',
      summary: '战吼吸火配合血怒反击持续反打，靠高暴击暴伤将受击转化为反杀。',
      activeSkillIds: ['bg_a1', 'bg_a2', 'bg_a3', 'bg_a4'],
      coreOrUltId: 'bg_u2',
      armorFamily: '战甲',
    },
  ],
  shadow_assassin: [
    {
      branch: '暗杀',
      tag: '单点秒杀 · 残血斩杀',
      summary: '致命准备配合背刺，残月刃压低血线，死亡宣判击杀后立即刷新。',
      activeSkillIds: ['sa_a2', 'sa_a3', 'sa_d3', 'sa_u1'],
      coreOrUltId: 'sa_execution',
      armorFamily: '轻甲',
    },
    {
      branch: '破绽',
      tag: '高额穿透 · 攻坚破防',
      summary: '裂甲横扫削弱前排，连续攻击同一目标破甲，断筋降低攻击，无影绝杀切后。',
      activeSkillIds: ['sa_a5', 'sa_b2', 'sa_b3', 'sa_u2'],
      coreOrUltId: 'sa_breach',
      armorFamily: '轻甲',
    },
    {
      branch: '猎杀',
      tag: '标记追击 · 群体收割',
      summary: '撒网标记全体，猎影突进消耗并补回标记，满杀意用夜幕围猎清场。',
      activeSkillIds: ['sa_a1', 'sa_h1', 'sa_h3', 'sa_h4'],
      coreOrUltId: 'sa_hunt',
      armorFamily: '战甲',
    },
  ],
  combo_fighter: [
    {
      branch: '蓄势',
      tag: '稳健蓄力 · 满层倾泻',
      summary: '蓄势与极限蓄力快速叠满 6 层蓄势，百裂奥义一口气倾泻最高段数爆发。',
      activeSkillIds: ['cf_a1', 'cf_a2', 'cf_a4', 'cf_a6'],
      coreOrUltId: 'cf_u1',
      armorFamily: '战甲',
    },
    {
      branch: '百裂',
      tag: '多段连打 · 暴击暴伤',
      summary: '三连击与疾风连打配合武神乱舞 8 段高暴击连击，持续压榨单点血线。',
      activeSkillIds: ['cf_a1', 'cf_a2', 'cf_a4', 'cf_a5'],
      coreOrUltId: 'cf_u2',
      armorFamily: '轻甲',
    },
    {
      branch: '破军',
      tag: '破甲贯穿 · 纵列清场',
      summary: '破甲拳削弱目标防御后接贯穿连击打穿同列，兼顾团队破防与爆发。',
      activeSkillIds: ['cf_a1', 'cf_a3', 'cf_a5', 'cf_a6'],
      coreOrUltId: 'cf_u2',
      armorFamily: '战甲',
    },
  ],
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
  flame_mage: [
    {
      branch: '蓄热',
      tag: '灼烧蔓延 · 持续侵蚀',
      summary: '火焰风暴与燃烧蔓延铺满全队灼烧层数，叠加持续伤害加成与效果命中稳步烧穿敌阵。',
      activeSkillIds: ['flm_a1', 'flm_a3', 'flm_a4', 'flm_a6'],
      coreOrUltId: 'flm_u1',
      armorFamily: '法袍',
    },
    {
      branch: '爆炎',
      tag: '叠灼引爆 · 单体毁灭',
      summary: '烈焰冲击速叠灼烧与余烬，爆炎术与焚天爆裂引爆层数打出极限单体伤害。',
      activeSkillIds: ['flm_a1', 'flm_a2', 'flm_a4', 'flm_a5'],
      coreOrUltId: 'flm_u2',
      armorFamily: '法袍',
    },
    {
      branch: '焚天',
      tag: '群伤重伤 · 高暴清场',
      summary: '火焰风暴+地狱之火压低全体血线并挂重伤反制敌方回血，流星火雨收割全场。',
      activeSkillIds: ['flm_a2', 'flm_a3', 'flm_a5', 'flm_a6'],
      coreOrUltId: 'flm_u1',
      armorFamily: '轻甲',
    },
  ],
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
  tide_mage: [
    {
      branch: '深海',
      tag: '易伤增幅 · 同列贯穿',
      summary: '水流贯穿与深海漩涡叠加易伤与潮湿，海神之怒放大全队集火输出。',
      activeSkillIds: ['tdm_a2', 'tdm_a3', 'tdm_a5', 'tdm_a6'],
      coreOrUltId: 'tdm_u1',
      armorFamily: '法袍',
    },
    {
      branch: '潮汐',
      tag: '循环护盾 · 攻防一体',
      summary: '踩准 3 层潮汐循环放大潮汐护盾与巨浪威力，无尽潮汐兼顾群伤与全队护盾。',
      activeSkillIds: ['tdm_a1', 'tdm_a2', 'tdm_a5', 'tdm_a6'],
      coreOrUltId: 'tdm_u2',
      armorFamily: '战甲',
    },
    {
      branch: '泉涌',
      tag: '净化副奶 · 稳线保核',
      summary: '净化之泉驱散队友负面并小幅抬血，配合潮汐护盾与无尽潮汐大幅减轻主奶压力。',
      activeSkillIds: ['tdm_a2', 'tdm_a4', 'tdm_a5', 'tdm_a6'],
      coreOrUltId: 'tdm_u2',
      armorFamily: '法袍',
    },
  ],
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
        : specBranches.find((b) => b.name === bp.branch) || specBranches[idx];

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

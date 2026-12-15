import { themedEncounter } from './monsterThemes.js';
import { ELITE_AFFIXES } from './enemyClasses.js';

/**
 * ============================================================================
 * 8 大敌对势力区域 + 3+1 关卡体系 (24 完整大关 = 96 个节点)
 * ----------------------------------------------------------------------------
 * 关卡结构：
 * - 每 1 个完整关卡 (Chapter X) 由「3 小关 (X-1, X-2, X-3) + 1 大关 (X-4)」组成；
 * - 8 大区域 × 每区 3 个完整大关（12 个节点）= 96 个手工节点（1-1 ~ 24-4），
 *   每个区域都完整以大关 (X-4) 收尾；97+ 节点进入无尽试炼，同样严格遵循 3+1 规则。
 *
 * 产出解耦规则：
 * - 小关 (X-1 / X-2 / X-3)：挂钩【金币与经验产出】（高额金币/经验倍率，不掉落装备）；
 * - 大关 (X-4)：挂钩【装备掉落】（直面 六人 精英小队，成员高掉率 + 队长必掉 + 通关装备箱；
 *   金币与经验仅少量点缀）。
 * ============================================================================
 */

export const STAGE_STRUCTURE = Object.freeze({
  MINOR_PER_CHAPTER: 3,
  NODES_PER_CHAPTER: 4, // 3 小关 + 1 大关
  CHAPTERS_PER_ZONE: 3, // 每大区域 3 个完整 3+1 关卡（12 节点）
});

/**
 * 将线性节点号 (1, 2, 3, 4, 5...) 解析为 3+1 坐标
 * @param {number} stage
 */
export function parseStageIndex(stage) {
  const s = Math.max(1, Math.floor(stage));
  const chapter = Math.floor((s - 1) / STAGE_STRUCTURE.NODES_PER_CHAPTER) + 1;
  const subStage = ((s - 1) % STAGE_STRUCTURE.NODES_PER_CHAPTER) + 1; // 1,2,3=小关, 4=大关
  const isMajor = subStage === STAGE_STRUCTURE.NODES_PER_CHAPTER;
  return {
    stage: s,
    chapter,
    subStage,
    isMajor,
    nodeType: isMajor ? 'major' : 'minor',
    code: `${chapter}-${subStage}`,
    label: isMajor ? `${chapter}-${subStage} [大关]` : `${chapter}-${subStage} [小关]`,
  };
}

export const ZONES = [
  {
    id: 'meadow',
    name: '翠风平原',
    factionName: '绿林劫掠团',
    minStage: 1,
    patrolSquads: [
      {
        name: '林地斥候组',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '荆棘盾猪' },
          { slotIndex: 2, classId: 'assassin', name: '灰鬃突袭狼' },
        ],
      },
      {
        name: '劫掠先遣队',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '木盾哥布林' },
          { slotIndex: 1, classId: 'bruiser', name: '棘背野猪' },
          { slotIndex: 2, classId: 'acolyte', name: '林地小萨满' },
        ],
      },
      {
        name: '林野游猎队',
        members: [
          { slotIndex: 0, classId: 'bruiser', name: '狂暴森林狼' },
          { slotIndex: 2, classId: 'arcanist', name: '孢子术士' },
          { slotIndex: 3, classId: 'warlord', name: '号角手' },
        ],
      },
      {
        name: '密林伏击班',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '树皮守卫' },
          { slotIndex: 2, classId: 'assassin', name: '影爪山猫' },
          { slotIndex: 3, classId: 'arcanist', name: '荆棘投矛手' },
        ],
      },
    ],
    eliteSquads: [
      {
        id: 'meadow_trinity',
        name: '绿林铁三角战团',
        desc: '标准攻守编队：树精主坦吸伤，林地祭司续航',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '古树守卫', isCaptain: true },
          { slotIndex: 1, classId: 'bruiser', name: '重斧野猪王' },
          { slotIndex: 2, classId: 'arcanist', name: '荆棘德鲁伊' },
          { slotIndex: 3, classId: 'acolyte', name: '翠风大萨满' },
        ],
      },
      {
        id: 'meadow_ambush',
        name: '狼群奇袭小队',
        desc: '双突袭切后排编队，考验后排坦度与急救',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '铁皮熊卫' },
          { slotIndex: 1, classId: 'bruiser', name: '狼人先锋', isCaptain: true },
          { slotIndex: 2, classId: 'assassin', name: '影牙猎手' },
          { slotIndex: 3, classId: 'warlord', name: '嚎月战鼓手' },
        ],
      },
      {
        id: 'meadow_grove',
        name: '自然法核编队',
        desc: '双法术群体压血 + 前排铁卫',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '苍翠石人' },
          { slotIndex: 1, classId: 'bruiser', name: '藤蔓狂战士' },
          { slotIndex: 2, classId: 'arcanist', name: '古林大德鲁伊', isCaptain: true },
          { slotIndex: 3, classId: 'arcanist', name: '毒雾术士' },
        ],
      },
    ],
  },

  {
    id: 'ruins',
    name: '沉寂遗迹',
    factionName: '亡灵远征军',
    minStage: 13,
    patrolSquads: [
      {
        name: '骸骨巡逻班',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '骸骨塔盾兵' },
          { slotIndex: 1, classId: 'bruiser', name: '锈剑骷髅' },
          { slotIndex: 2, classId: 'arcanist', name: '死灵学徒' },
        ],
      },
      {
        name: '幽影收割组',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '石像鬼卫兵' },
          { slotIndex: 2, classId: 'assassin', name: '幽影刺魂' },
          { slotIndex: 3, classId: 'acolyte', name: '魂火祭司' },
        ],
      },
      {
        name: '墓穴战斧队',
        members: [
          { slotIndex: 0, classId: 'bruiser', name: '白骨处刑者' },
          { slotIndex: 1, classId: 'bruiser', name: '食尸鬼狂徒' },
          { slotIndex: 3, classId: 'warlord', name: '亡灵旗手' },
        ],
      },
      {
        name: '死灵咒术班',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '石碑守卫' },
          { slotIndex: 2, classId: 'arcanist', name: '瘟疫法师' },
          { slotIndex: 3, classId: 'arcanist', name: '哀嚎女妖' },
        ],
      },
    ],
    eliteSquads: [
      {
        id: 'ruins_lich_cabal',
        name: '巫妖秘法军团',
        desc: '巫妖法核 + 缚魂祭司：高频群体法术压制',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '黑曜石像鬼' },
          { slotIndex: 1, classId: 'bruiser', name: '骸骨剑圣' },
          { slotIndex: 2, classId: 'arcanist', name: '遗迹巫妖', isCaptain: true },
          { slotIndex: 3, classId: 'acolyte', name: '缚魂大祭司' },
        ],
      },
      {
        id: 'ruins_reapers',
        name: '死灵暗杀编队',
        desc: '刺客切后 + 传令官提速，后排高危',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '墓穴巨盾骑士' },
          { slotIndex: 1, classId: 'bruiser', name: '白骨督军' },
          { slotIndex: 2, classId: 'assassin', name: '冥界收割者', isCaptain: true },
          { slotIndex: 3, classId: 'warlord', name: '亡灵传令官' },
        ],
      },
      {
        id: 'ruins_phalanx',
        name: '骸骨铁壁方阵',
        desc: '双前排铁卫 + 法术与战鼓火力',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '死亡骑士队长', isCaptain: true },
          { slotIndex: 1, classId: 'vanguard', name: '巨盾骨卫' },
          { slotIndex: 2, classId: 'arcanist', name: '墓穴死灵师' },
          { slotIndex: 3, classId: 'warlord', name: '丧钟敲击者' },
        ],
      },
    ],
  },

  {
    id: 'swamp',
    name: '迷雾沼泽',
    factionName: '毒沼教派',
    minStage: 25,
    patrolSquads: [
      {
        name: '泥沼猎手队',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '沼泽巨蛙卫' },
          { slotIndex: 2, classId: 'assassin', name: '毒牙蜥蜴人' },
          { slotIndex: 3, classId: 'acolyte', name: '毒沼巫医' },
        ],
      },
      {
        name: '腐殖巡逻组',
        members: [
          { slotIndex: 0, classId: 'bruiser', name: '腐沼食人魔' },
          { slotIndex: 1, classId: 'vanguard', name: '泥甲鳄卫' },
          { slotIndex: 2, classId: 'arcanist', name: '酸液术士' },
        ],
      },
      {
        name: '毒刺奇袭班',
        members: [
          { slotIndex: 0, classId: 'bruiser', name: '沼泽狂战蜥' },
          { slotIndex: 2, classId: 'assassin', name: '迷雾刺客' },
          { slotIndex: 3, classId: 'assassin', name: '吹箭潜行者' },
        ],
      },
      {
        name: '瘟疫仪仗队',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '腐木巨像' },
          { slotIndex: 2, classId: 'arcanist', name: '瘴气祭师' },
          { slotIndex: 3, classId: 'warlord', name: '沼泽鼓手' },
        ],
      },
    ],
    eliteSquads: [
      {
        id: 'swamp_hydra_cult',
        name: '九头蛇毒沼教团',
        desc: '巨鳄前排 + 毒刺切后 + 巫医续航',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '巨鳞沼王', isCaptain: true },
          { slotIndex: 1, classId: 'bruiser', name: '腐沼巨魔' },
          { slotIndex: 2, classId: 'assassin', name: '剧毒影刃' },
          { slotIndex: 3, classId: 'acolyte', name: '毒沼大巫医' },
        ],
      },
      {
        id: 'swamp_miasma',
        name: '瘴气术士议会',
        desc: '法术 AOE + 战鼓增伤，全队高压',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '淤泥魔像' },
          { slotIndex: 1, classId: 'bruiser', name: '酸性爬行者' },
          { slotIndex: 2, classId: 'arcanist', name: '瘟疫大祭司', isCaptain: true },
          { slotIndex: 3, classId: 'warlord', name: '沼泽指挥官' },
        ],
      },
      {
        id: 'swamp_stalkers',
        name: '迷雾断喉小队',
        desc: '双刺客极限点杀后排',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '毒壳龟卫' },
          { slotIndex: 1, classId: 'bruiser', name: '沼泽屠夫' },
          { slotIndex: 2, classId: 'assassin', name: '黑雾刺客王', isCaptain: true },
          { slotIndex: 3, classId: 'assassin', name: '毒镖影手' },
        ],
      },
    ],
  },

  {
    id: 'frost',
    name: '寒霜哨站',
    factionName: '冰原铁骑',
    minStage: 37,
    patrolSquads: [
      {
        name: '雪原盾墙队',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '冰甲重盾兵' },
          { slotIndex: 1, classId: 'vanguard', name: '霜狼卫士' },
          { slotIndex: 2, classId: 'arcanist', name: '寒冰学徒' },
        ],
      },
      {
        name: '极寒游骑兵',
        members: [
          { slotIndex: 0, classId: 'bruiser', name: '冰原战斧手' },
          { slotIndex: 2, classId: 'assassin', name: '雪影猎手' },
          { slotIndex: 3, classId: 'warlord', name: '寒风号手' },
        ],
      },
      {
        name: '霜语巡逻队',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '冰霜巨魔' },
          { slotIndex: 2, classId: 'arcanist', name: '暴雪法师' },
          { slotIndex: 3, classId: 'acolyte', name: '凛冬牧者' },
        ],
      },
      {
        name: '北境狂战组',
        members: [
          { slotIndex: 0, classId: 'bruiser', name: '狂暴雪熊人' },
          { slotIndex: 1, classId: 'bruiser', name: '冰斧勇士' },
          { slotIndex: 3, classId: 'arcanist', name: '霜冻萨满' },
        ],
      },
    ],
    eliteSquads: [
      {
        id: 'frost_citadel',
        name: '寒霜铁骑亲卫队',
        desc: '双前排重甲 + 暴雪法师 + 凛冬牧者',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '冰霜领主骑士', isCaptain: true },
          { slotIndex: 1, classId: 'bruiser', name: '霜巨人战斧' },
          { slotIndex: 2, classId: 'arcanist', name: '极寒大法师' },
          { slotIndex: 3, classId: 'acolyte', name: '雪原圣祭司' },
        ],
      },
      {
        id: 'frost_raiders',
        name: '极北狼骑突击队',
        desc: '高爆伤战鼓 + 刺客切后 + 狂斧扫前排',
        members: [
          { slotIndex: 0, classId: 'bruiser', name: '北境狼王', isCaptain: true },
          { slotIndex: 1, classId: 'vanguard', name: '冻土盾卫' },
          { slotIndex: 2, classId: 'assassin', name: '冰锥潜杀者' },
          { slotIndex: 3, classId: 'warlord', name: '冰原战旗手' },
        ],
      },
      {
        id: 'frost_blizzard',
        name: '永冬风暴议会',
        desc: '双法术暴雪轰炸',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '永恒冰像' },
          { slotIndex: 1, classId: 'vanguard', name: '寒铁卫队长' },
          { slotIndex: 2, classId: 'arcanist', name: '永冬女巫', isCaptain: true },
          { slotIndex: 3, classId: 'arcanist', name: '霜雷术士' },
        ],
      },
    ],
  },

  {
    id: 'volcano',
    name: '余烬裂谷',
    factionName: '炎魔战帮',
    minStage: 49,
    patrolSquads: [
      {
        name: '黑曜卫队',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '黑曜魔像' },
          { slotIndex: 2, classId: 'arcanist', name: '灰烬火法' },
          { slotIndex: 3, classId: 'warlord', name: '熔岩鼓手' },
        ],
      },
      {
        name: '焦土猎杀团',
        members: [
          { slotIndex: 0, classId: 'bruiser', name: '熔岩狂战士' },
          { slotIndex: 1, classId: 'bruiser', name: '炎魔撕裂者' },
          { slotIndex: 2, classId: 'acolyte', name: '余烬巫医' },
        ],
      },
      {
        name: '烈焰突袭班',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '熔核盾卫' },
          { slotIndex: 2, classId: 'assassin', name: '炽刃刺客' },
          { slotIndex: 3, classId: 'arcanist', name: '火球术士' },
        ],
      },
      {
        name: '龙裔巡逻队',
        members: [
          { slotIndex: 0, classId: 'bruiser', name: '炎龙卫士' },
          { slotIndex: 2, classId: 'arcanist', name: '烈焰龙巫' },
          { slotIndex: 3, classId: 'warlord', name: '黑铁军号手' },
        ],
      },
    ],
    eliteSquads: [
      {
        id: 'volcano_warband',
        name: '烈焰战帮主力团',
        desc: '熔核巨像 + 炎龙领主 + 战鼓增伤 + 火灵祭司',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '熔核巨像' },
          { slotIndex: 1, classId: 'bruiser', name: '裂谷炎龙领主', isCaptain: true },
          { slotIndex: 2, classId: 'warlord', name: '炼狱战旗手' },
          { slotIndex: 3, classId: 'acolyte', name: '火灵大祭司' },
        ],
      },
      {
        id: 'volcano_inferno',
        name: '焚天炮台编队',
        desc: '双盾保双火法，高频全队 AOE',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '黑曜重甲卫' },
          { slotIndex: 1, classId: 'vanguard', name: '熔岩盾卫' },
          { slotIndex: 2, classId: 'arcanist', name: '炎魔大魔导师', isCaptain: true },
          { slotIndex: 3, classId: 'arcanist', name: '灰烬唤火者' },
        ],
      },
      {
        id: 'volcano_assassins',
        name: '灰烬影刃突击团',
        desc: '炽热刺客切后 + 狂战横扫',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '焦铁巨盾' },
          { slotIndex: 1, classId: 'bruiser', name: '熔斧处刑者' },
          { slotIndex: 2, classId: 'assassin', name: '赤焰影杀王', isCaptain: true },
          { slotIndex: 3, classId: 'warlord', name: '熔火督军' },
        ],
      },
    ],
  },

  {
    id: 'citadel',
    name: '苍穹圣殿',
    factionName: '堕落炽天使团',
    minStage: 61,
    patrolSquads: [
      {
        name: '圣殿守夜人',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '堕落圣骑士' },
          { slotIndex: 1, classId: 'bruiser', name: '断翼剑士' },
          { slotIndex: 3, classId: 'acolyte', name: '伪光牧师' },
        ],
      },
      {
        name: '审判裁决组',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '金甲傀儡' },
          { slotIndex: 2, classId: 'arcanist', name: '雷光裁决者' },
          { slotIndex: 3, classId: 'warlord', name: '圣歌号角手' },
        ],
      },
      {
        name: '苍穹猎手队',
        members: [
          { slotIndex: 0, classId: 'bruiser', name: '堕落战天使' },
          { slotIndex: 2, classId: 'assassin', name: '疾羽刺客' },
          { slotIndex: 3, classId: 'arcanist', name: '天罚术士' },
        ],
      },
      {
        name: '圣盾巡卫队',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '苍穹巨盾卫' },
          { slotIndex: 1, classId: 'vanguard', name: '辉光卫士' },
          { slotIndex: 2, classId: 'assassin', name: '暗羽行刑者' },
        ],
      },
    ],
    eliteSquads: [
      {
        id: 'citadel_seraphim',
        name: '堕落炽天使仪仗',
        desc: '全面均衡的顶级铁三角阵容',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '圣殿巨盾大将' },
          { slotIndex: 1, classId: 'bruiser', name: '堕落炽天使长', isCaptain: true },
          { slotIndex: 2, classId: 'arcanist', name: '天罚审判官' },
          { slotIndex: 3, classId: 'acolyte', name: '伪光圣女' },
        ],
      },
      {
        id: 'citadel_judgment',
        name: '天罚双法裁决团',
        desc: '法术高穿防输出 + 战鼓光环',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '神罚石像' },
          { slotIndex: 1, classId: 'bruiser', name: '断罪剑圣' },
          { slotIndex: 2, classId: 'arcanist', name: '苍穹大裁判长', isCaptain: true },
          { slotIndex: 3, classId: 'warlord', name: '神谕掌旗官' },
        ],
      },
      {
        id: 'citadel_wings',
        name: '暗羽斩首编队',
        desc: '双刺客极限威胁我方后排',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '白金盾卫' },
          { slotIndex: 1, classId: 'bruiser', name: '黑翼骑士' },
          { slotIndex: 2, classId: 'assassin', name: '坠星刺客长', isCaptain: true },
          { slotIndex: 3, classId: 'assassin', name: '影翼猎手' },
        ],
      },
    ],
  },

  {
    id: 'crimson',
    name: '猩红堡垒',
    factionName: '血月议会',
    minStage: 73,
    patrolSquads: [
      {
        name: '血奴卫队',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '血铠骑士' },
          { slotIndex: 1, classId: 'bruiser', name: '嗜血狂徒' },
          { slotIndex: 2, classId: 'acolyte', name: '鲜血祭司' },
        ],
      },
      {
        name: '夜蝠暗袭组',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '石像守卫' },
          { slotIndex: 2, classId: 'assassin', name: '猩红夜行者' },
          { slotIndex: 3, classId: 'arcanist', name: '血咒术士' },
        ],
      },
      {
        name: '血月战团',
        members: [
          { slotIndex: 0, classId: 'bruiser', name: '猩红刽子手' },
          { slotIndex: 1, classId: 'bruiser', name: '狼血战士' },
          { slotIndex: 3, classId: 'warlord', name: '血宴督军' },
        ],
      },
      {
        name: '赤红法阵组',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '血晶魔像' },
          { slotIndex: 2, classId: 'arcanist', name: '赤月魔导师' },
          { slotIndex: 3, classId: 'arcanist', name: '猩红编织者' },
        ],
      },
    ],
    eliteSquads: [
      {
        id: 'crimson_council',
        name: '血月真祖议会',
        desc: '高吸血狂徒 + 血法 AOE + 鲜血大祭司',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '血铠大公卫' },
          { slotIndex: 1, classId: 'bruiser', name: '猩红真祖', isCaptain: true },
          { slotIndex: 2, classId: 'arcanist', name: '血月女伯爵' },
          { slotIndex: 3, classId: 'acolyte', name: '鲜血大主祭' },
        ],
      },
      {
        id: 'crimson_blades',
        name: '赤月夜刃杀阵',
        desc: '高暴击刺客切后 + 督军提速',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '猩红重甲卫' },
          { slotIndex: 1, classId: 'bruiser', name: '嗜血伯爵' },
          { slotIndex: 2, classId: 'assassin', name: '夜幕血刃王', isCaptain: true },
          { slotIndex: 3, classId: 'warlord', name: '血月传令官' },
        ],
      },
      {
        id: 'crimson_juggernaut',
        name: '鲜血钢铁战阵',
        desc: '双前排吸血狂攻 + 战鼓加伤',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '血晶堡垒' },
          { slotIndex: 1, classId: 'bruiser', name: '血斧战神', isCaptain: true },
          { slotIndex: 2, classId: 'bruiser', name: '猩红狂战' },
          { slotIndex: 3, classId: 'warlord', name: '鲜血指挥官' },
        ],
      },
    ],
  },

  {
    id: 'abyss',
    name: '虚空终焉',
    factionName: '虚空教团',
    minStage: 85,
    patrolSquads: [
      {
        name: '虚空信徒队',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '堕落虚空卫' },
          { slotIndex: 2, classId: 'arcanist', name: '深渊狂信徒' },
          { slotIndex: 3, classId: 'acolyte', name: '虚空祈祷者' },
        ],
      },
      {
        name: '裂隙暗袭组',
        members: [
          { slotIndex: 0, classId: 'bruiser', name: '混沌骑士' },
          { slotIndex: 2, classId: 'assassin', name: '虚空撕裂者' },
          { slotIndex: 3, classId: 'warlord', name: '深渊先驱' },
        ],
      },
      {
        name: '星陨巡逻队',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '黑洞魔像' },
          { slotIndex: 1, classId: 'bruiser', name: '虚空行刑官' },
          { slotIndex: 2, classId: 'arcanist', name: '终焉术士' },
        ],
      },
      {
        name: '暗星猎杀团',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '虚空圣殿卫' },
          { slotIndex: 2, classId: 'assassin', name: '暗星刺客' },
          { slotIndex: 3, classId: 'assassin', name: '裂隙潜行者' },
        ],
      },
    ],
    eliteSquads: [
      {
        id: 'abyss_overlords',
        name: '深渊暗影斩首队',
        desc: '圣殿卫抗线 + 深渊领主主攻 + 影杀切后 + 大祭司续航',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '堕落圣殿骑士' },
          { slotIndex: 1, classId: 'bruiser', name: '深渊领主', isCaptain: true },
          { slotIndex: 2, classId: 'assassin', name: '虚空影杀者' },
          { slotIndex: 3, classId: 'acolyte', name: '虚空大祭司' },
        ],
      },
      {
        id: 'abyss_cataclysm',
        name: '虚空灾厄议会',
        desc: '铁卫壁垒 + 灾厄大魔导 + 战鼓增伤 + 暗星法核',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '虚空堡垒卫士' },
          { slotIndex: 1, classId: 'bruiser', name: '混沌毁灭者' },
          { slotIndex: 2, classId: 'arcanist', name: '灾厄大魔导', isCaptain: true },
          { slotIndex: 3, classId: 'warlord', name: '虚空督军' },
        ],
      },
      {
        id: 'abyss_eclipse',
        name: '终焉日蚀编队',
        desc: '双刺客 + 虚空铁卫 + 暗星祭司，综合终极考验',
        members: [
          { slotIndex: 0, classId: 'vanguard', name: '终焉壁垒' },
          { slotIndex: 1, classId: 'assassin', name: '日蚀刺客王', isCaptain: true },
          { slotIndex: 2, classId: 'arcanist', name: '吞星魔导师' },
          { slotIndex: 3, classId: 'acolyte', name: '暗星圣女' },
        ],
      },
    ],
  },
];

export function getZoneForStage(stage) {
  let current = ZONES[0];
  for (const zone of ZONES) {
    if (stage >= zone.minStage) current = zone;
  }
  return current;
}

/**
 * 构建单个 3+1 节点的显式配置
 */
function buildStageNode(stage, zone, isEndless = false) {
  const pos = parseStageIndex(stage);
  const { chapter, subStage, isMajor } = pos;
  const eliteSquad = zone.eliteSquads[(chapter - 1) % zone.eliteSquads.length];
  const eliteAffix = isMajor ? ELITE_AFFIXES[(chapter - 1) % ELITE_AFFIXES.length] : null;

  const { baseSquad, eliteSquad: finale, ...patrol } = themedEncounter(zone, chapter, eliteSquad);

  // 单节点单波：每个节点是一场独立遭遇，不再要求重复刷同一关的 3 波。
  // 金币/经验保留基础倍率；每个节点额外掉落对应档位材料：
  // X-1 基础材料 / X-2 一阶材料 / X-3 二阶材料 / X-4 Boss 最高阶材料。
  const minorScale = [1.15, 1.28, 1.42][subStage - 1] || 1.25;
  const materialLabels = ['基础材料', '一阶材料', '二阶材料', '最高阶材料'];
  const rewardProfile = isMajor
    ? {
        focusLabel: '装备 + 最高阶材料',
        expMul: 0.35,
        goldMul: 0.35,
        allowLoot: true,
        clearBonusDrops: 3, // 击败整支大关精英小队额外保底 3 件高品装备箱
        materialTier: subStage,
        materialLabel: materialLabels[subStage - 1],
      }
    : {
        focusLabel: '金币 / 经验 / 材料',
        expMul: minorScale,
        goldMul: minorScale * 1.05,
        allowLoot: false,
        clearBonusDrops: 0,
        materialTier: subStage,
        materialLabel: materialLabels[subStage - 1],
      };

  return {
    ...pos,
    zoneId: zone.id,
    zoneName: isEndless ? `${zone.name}·无尽` : zone.name,
    ...patrol,
    baseSquad,
    eliteSquad: isMajor ? finale : baseSquad,
    waves: 1, // 单节点单波：X-1/2/3 各 1 支巡逻队，X-4 直面 6 人精英小队
    hasBoss: isMajor,
    eliteAffix,
    rewardProfile,
  };
}

/**
 * 显式 96 节点关卡表（24 个完整 3+1 关卡 = 8 大区域 × 每区 3 完整章）
 */
export const STAGES = Array.from({ length: 96 }, (_, idx) => {
  const stage = idx + 1;
  const zone = getZoneForStage(stage);
  return buildStageNode(stage, zone, false);
});

export function getStageConfig(stage) {
  const s = Math.max(1, Math.floor(stage));
  if (s <= STAGES.length) return STAGES[s - 1];

  const { chapter } = parseStageIndex(s);
  const zone = ZONES[Math.floor((chapter - 25) / STAGE_STRUCTURE.CHAPTERS_PER_ZONE) % ZONES.length];
  return buildStageNode(s, zone, true);
}

export function getEliteSquadForStage(stage) {
  return getStageConfig(stage).eliteSquad;
}

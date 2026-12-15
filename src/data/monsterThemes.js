/** 每区三章，按实际区域循环，主线和无尽共用。 */
const CHAPTER_THEMES = {
  meadow: ['beast', 'treant', 'bandit'],
  ruins: ['undead', 'undead', 'undead'],
  swamp: ['goblin', 'treant', 'goblin'],
  frost: ['beast', 'bandit', 'orc'],
  volcano: ['orc', 'goblin', 'orc'],
  citadel: ['treant', 'bandit', 'undead'],
  crimson: ['bandit', 'orc', 'undead'],
  abyss: ['undead', 'undead', 'undead'],
};

const ROLES = ['vanguard', 'bruiser', 'assassin', 'arcanist', 'acolyte', 'warlord'];
// 祭司与指挥分别借用本阵营施法者和铁卫的造型，战斗职业独立。
const ART = ['vanguard', 'bruiser', 'assassin', 'arcanist', 'arcanist', 'vanguard'];
const FACTIONS = {
  beast: ['荒野兽群', '铁甲野猪', '赤焰怒熊', '暗影猎豹', '霜尾灵狐', '祈雨灵狐', '兽群头领'],
  treant: ['古林树人', '古橡盾卫', '烈枫巨木', '荆棘潜刃', '樱木灵使', '花冠祭司', '古橡长老'],
  bandit: ['赤巾土匪', '赤巾盾卫', '裂斧悍匪', '蒙面夜盗', '提灯咒师', '提灯药师', '赤巾寨主'],
  undead: ['冥界亡灵', '冥盾禁卫', '鬼火屠夫', '幽刃亡魂', '月蚀巫王', '幽魂祭司', '冥盾统领'],
  goblin: ['苔耳地精', '矮盾地精', '紫鬃斧手', '毒刃潜伏者', '菌伞巫师', '菌伞药师', '地精酋长'],
  orc: ['铁牙兽人', '牛角铁卫', '赤纹狂战', '獠牙猎手', '骨冠萨满', '骨冠祭司', '铁牙督军'],
};

// 章末队长保持原职业。两名增援补齐各章缺少的输出类型。
const FINALS = [
  ['裂岩獠王','assassin','bruiser'], ['赤枝古王','arcanist','assassin'], ['烬灯寨主','assassin','bruiser'],
  ['墓火巫后','assassin','bruiser'], ['断魂行者','arcanist','assassin'], ['白骨壁垒','bruiser','assassin'],
  ['菌甲酋长','arcanist','bruiser'], ['雾泽花母','assassin','arcanist'], ['毒牙猎首','arcanist','bruiser'],
  ['霜铠獠皇','assassin','bruiser'], ['雪岭斧王','arcanist','assassin'], ['凛冬巫首','bruiser','assassin'],
  ['熔核战魁','assassin','arcanist'], ['硫火菌王','bruiser','assassin'], ['焚刃猎王','arcanist','bruiser'],
  ['日轮古树','assassin','bruiser'], ['圣焰教首','assassin','arcanist'], ['折翼影卫','bruiser','arcanist'],
  ['血月屠王','assassin','bruiser'], ['猩红鬼面','arcanist','assassin'], ['血铸魔将','assassin','arcanist'],
  ['星陨巨骸','arcanist','bruiser'], ['裂隙巫皇','assassin','arcanist'], ['终焉蚀影','bruiser','assassin'],
];

export function monsterSprite(theme, classId, eliteId) {
  if (Number.isInteger(eliteId) && eliteId > 0 && eliteId <= FINALS.length) {
    return 'elite_' + String(eliteId).padStart(2, '0');
  }
  const race = Object.hasOwn(FACTIONS, theme) ? theme : 'beast';
  return race + '_' + (ART[ROLES.indexOf(classId)] || 'bruiser');
}

export function themedEncounter(zone, chapter, elite) {
  const theme = CHAPTER_THEMES[zone.id][(chapter - 1) % 3];
  const names = FACTIONS[theme];
  const factionName = names[0];
  const dress = (squad, suffix) => {
    const members = squad.members.map(m => ({
      ...m, theme, name: names[1 + ROLES.indexOf(m.classId)],
    }));
    return { ...squad, members, name: factionName + suffix,
      desc: members.map(m => (m.isCaptain ? '队长·' : '') + m.name).join('、') };
  };
  const eliteId = (chapter - 1) % FINALS.length + 1;
  const [title, ...guards] = FINALS[eliteId - 1];
  const baseSquad = dress(elite, '精英队');
  const members = baseSquad.members.map(m => m.isCaptain ? { ...m, name: title, eliteId } : m);
  for (const classId of guards) {
    members.push({ slotIndex: members.length, classId, theme, name: names[1 + ROLES.indexOf(classId)] });
  }
  const patrols = ['斥候队', '先遣队', '游猎队', '伏击队'];
  return {
    theme, factionName,
    patrolPool: zone.patrolSquads.map((s, i) => dress(s, patrols[i])),
    baseSquad,
    eliteSquad: { ...baseSquad, name: factionName + ' · ' + title, members,
      desc: members.map(m => (m.isCaptain ? '精英·' : '') + m.name).join('、') },
  };
}

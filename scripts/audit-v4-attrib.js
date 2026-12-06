/**
 * v4 职业输出归因：同一队伍里，各专精的 DPS 差异来自 属性 / 装备 / 技能装配 哪一层？
 *   node scripts/audit-v4-attrib.js --hours=6
 */
import { CLASSES, MAX_EQUIPPED_ACTIVES } from '../src/data/classes.js';
import { SKILLS_MAP } from '../src/data/skills.js';
import { calcExpectedDps } from '../src/data/formulas.js';
import { getHeroSkillTreeNodes } from '../src/data/skillTrees.js';
import { parseStageIndex } from '../src/data/monsters.js';
import { GameEngine } from '../src/GameEngine.js';
import { formatNum } from '../src/core/NumberUtils.js';

const argv = {};
for (const raw of process.argv.slice(2)) {
  const [k, v] = raw.replace(/^--/, '').split('=');
  argv[k] = v === undefined ? true : v;
}
const HOURS = Number(argv.hours) || 6;

const engine = new GameEngine({ seed: 2026, enablePersistence: false });
engine.init();
for (const k of ['autoEquip', 'autoSalvage', 'autoChallengeBoss', 'autoAdvance', 'autoLevelUp']) {
  engine.setOption(k, true);
}

const SPEC_PLAN = ['tank', 'warrior', 'mage', 'priest', 'archer', 'support'];
const ATTR = { novice: 'str', tank: 'vit', warrior: 'str', assassin: 'agi', archer: 'agi', mage: 'spi', priest: 'spi', support: 'spi' };

function build() {
  const { state } = engine;
  while (engine.party.getActiveCount(state) < 6) {
    if (!engine.recruitHero().ok) break;
  }
  engine.party.getActiveMembers(state).forEach(({ hero }, idx) => {
    if (hero.classId === 'novice' && hero.level >= 20) {
      engine.chooseSpecialization(hero.id, SPEC_PLAN[idx % SPEC_PLAN.length]);
    }
    const sp = engine.party.getStatPointsInfo(hero);
    if (sp.available > 0) {
      const main = ATTR[hero.classId] || 'str';
      engine.allocateStatPoint(hero.id, main, Math.ceil(sp.available * 0.7));
      const rest = engine.party.getStatPointsInfo(hero).available;
      if (rest > 0) engine.allocateStatPoint(hero.id, hero.classId === 'tank' ? 'end' : 'vit', rest);
    }
    let guard = 60;
    while (guard-- > 0) {
      if (engine.party.getTalentPointsInfo(hero).available <= 0) break;
      const nodes = getHeroSkillTreeNodes(hero.classId).filter(
        (n) => hero.level >= n.unlockLevel && (hero.skillRanks?.[n.id] || 0) < n.maxRank
      );
      if (!nodes.length) break;
      const pick = nodes.find((n) => !(hero.skillRanks?.[n.id] > 0)) || nodes[nodes.length - 1];
      if (!engine.upgradeSkillNode(hero.id, pick.id).ok) break;
    }
  });
}

for (const h of [1, HOURS]) {
  engine.simulateSeconds(h * 3600 - engine.state.meta.playTimeSeconds, 0.25);
  build();
  console.log(`\n===== ${h}h（节点 ${parseStageIndex(engine.state.stage.maxUnlocked).code}）=====`);
  const act = engine.party.getActiveMembers(engine.state);
  const rows = act.map((m) => {
    const st = engine.stats.getHeroStats(m.hero.id);
    const actives = (m.hero.equippedActiveIds || []).map((id) => SKILLS_MAP[id]).filter(Boolean);
    const passives = (m.hero.equippedPassiveIds || []).map((id) => SKILLS_MAP[id]).filter(Boolean);
    const baseOnly = calcExpectedDps(st, [], m.formation.dmgDealtMul, 0, 2.2);
    const withSkills = calcExpectedDps(st, actives, m.formation.dmgDealtMul, 0, 2.2);
    const skillShare = (withSkills - baseOnly) / Math.max(1, withSkills);
    const meter = engine.combat.heroMeters[m.hero.id] || { damage: 0, healing: 0, taken: 0 };
    return {
      角色: `${m.hero.name}(${CLASSES[m.hero.classId].name})`,
      站位: m.formation.label,
      攻击: formatNum(st.atk, 0),
      '攻速': st.atkSpeed.toFixed(2),
      '暴击': `${(st.critRate * 100).toFixed(0)}%`,
      '技能DPS': formatNum(withSkills, 1),
      '普攻DPS': formatNum(baseOnly, 1),
      '技能占比': `${(skillShare * 100).toFixed(0)}%`,
      '已装主动': actives.map((s) => `${s.name}(${s.damageMultiplier || 0}x/${s.cooldown}s)`).join(' / '),
      '已装被动': passives.map((s) => s.name).join('/'),
    };
  });
  console.table(rows);
  const total = act.reduce((s, m) => s + (engine.combat.heroMeters[m.hero.id]?.damage || 0), 0);
  console.log('实战输出占比: ' + act.map((m) => `${CLASSES[m.hero.classId].name} ${((engine.combat.heroMeters[m.hero.id]?.damage || 0) / Math.max(1, total) * 100).toFixed(1)}%`).join(' | '));
}

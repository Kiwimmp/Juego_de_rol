/**
 * 一次性验收：7 专精 × 3 分支的 capstone 是否可装配/释放 + 分支机制是否真的生效
 *   node scripts/audit-branches.js
 */
import { GameEngine } from '../src/GameEngine.js';
import { Events } from '../src/core/EventBus.js';
import { SKILLS_MAP } from '../src/data/skills.js';
import { SPECIALIZATION_TREES, SPEC_BRANCHES } from '../src/data/skillTrees.js';

const rows = [];

for (const [specId, branches] of Object.entries(SPEC_BRANCHES)) {
  for (const branch of branches) {
    const e = new GameEngine({ seed: 42, enablePersistence: false });
    e.init();
    for (const k of ['autoEquip', 'autoSalvage', 'autoChallengeBoss', 'autoAdvance', 'autoLevelUp']) {
      e.setOption(k, true);
    }
    const hero = e.state.roster[0];
    hero.level = 70;
    e.chooseSpecialization(hero.id, specId);
    for (let t = 1; t <= 5; t++) {
      for (let i = 0; i < 5; i++) e.upgradeSkillNode(hero.id, `${specId}_${branch.id}_t${t}`);
    }

    const capstoneNode = SPECIALIZATION_TREES[specId].filter((n) => n.branch === branch.id).slice(-1)[0];
    const capstoneSkillId = capstoneNode.unlockSkills[0];
    const capstoneName = SKILLS_MAP[capstoneSkillId]?.name;

    let castCount = 0;
    let healCast = 0;
    let shieldAbsorb = 0;
    let hitCount = 0;
    const counters = { dot: 0, healBlock: 0, atkDown: 0, defDown: 0, sample: 0 };
    e.bus.on(Events.COMBAT_SKILL, (p) => {
      if (p.source === 'hero' && p.skillName === capstoneName) castCount++;
    });
    e.bus.on(Events.COMBAT_HEAL, (p) => {
      if (p.casterName && p.skillName === capstoneName) healCast++;
    });
    e.bus.on(Events.COMBAT_HIT, (p) => {
      if ((p.absorbed || 0) > 0) shieldAbsorb += p.absorbed;
      if (p.source === 'hero') hitCount++;
    });

    for (let i = 0; i < 300; i++) {
      e.simulateSeconds(1, 0.25);
      const enemies = e.combat.enemies.filter((x) => x.alive);
      counters.sample++;
      if (enemies.some((x) => (x.dots || []).length > 0)) counters.dot++;
      if (enemies.some((x) => (x.healBlockTimer || 0) > 0)) counters.healBlock++;
      if (enemies.some((x) => (x.atkDownPct || 0) > 0)) counters.atkDown++;
      if (enemies.some((x) => (x.defDownPct || 0) > 0)) counters.defDown++;
    }

    const equipped = (hero.equippedActiveIds || []).includes(capstoneSkillId);
    const totalCasts = castCount + healCast;
    rows.push({
      专精: specId,
      分支: branch.name,
      招牌: capstoneName,
      已装配: equipped ? 'Y' : 'N',
      释放次数: totalCasts,
      护盾吸收: Math.round(shieldAbsorb),
      '毒/灼烧秒': counters.dot,
      禁疗秒: counters.healBlock,
      减攻秒: counters.atkDown,
      破甲秒: counters.defDown,
      普攻样本: hitCount,
    });
    e.bus.clear();
  }
}

console.table(rows);
const bad = rows.filter((r) => r.已装配 !== 'Y' || r.释放次数 === 0);
console.log(bad.length ? `⚠️ 异常分支: ${bad.map((b) => b.专精 + '-' + b.分支).join(', ')}` : '✅ 21 条分支招牌技能全部可装配且实际释放');

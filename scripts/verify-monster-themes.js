import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { GameEngine } from '../src/GameEngine.js';
import { CHARACTERS } from '../src/data/characters.js';
import { monsterSprite } from '../src/data/monsterThemes.js';
import { getStageConfig, ZONES } from '../src/data/monsters.js';
import { heroSpriteImg, enemySpriteImg } from '../src/data/heroArt.js';
import { renderEnemyEmblem, renderHeroPortraitSvg } from '../mobile-ui/portraits.js';
import { renderTurnOrderBar } from '../mobile-ui/battleView.js';

const engine = new GameEngine({ enablePersistence:false });
engine.init();
const seen = new Set();
const elites = new Set();
const order = (side, id, activeSlots, enemies) => {
  const listEl = { dataset:{} };
  renderTurnOrderBar({ listEl }, { activeSlots, enemies, turnState:{ turnOrder:[{side,id}] } });
  return listEl.innerHTML;
};
for (const id of Object.keys(CHARACTERS)) {
  const path = 'assets/pixel/heroes/' + id + '.png';
  assert(existsSync(path) && renderHeroPortraitSvg(id).includes(path) && heroSpriteImg(id).includes(path), id);
  assert(order('hero', id, [{hero:{id, characterId:id}}], []).includes(path));
}
for (let stage=1; stage<=192; stage++) {
  const cfg = getStageConfig(stage);
  assert.equal(cfg.theme, getStageConfig((stage - 1) % 96 + 1).theme);
  const zone = ZONES.find(z => z.id === cfg.zoneId);
  const squads = cfg.isMajor ? [cfg.eliteSquad] : cfg.patrolPool;
  const originals = cfg.isMajor ? [zone.eliteSquads.find(s => s.id === cfg.eliteSquad.id)] : zone.patrolSquads;
  for (const [i,squad] of squads.entries()) {
    const stats = s => s.members.map(({name,theme,eliteId,...rest}) => rest);
    assert.deepEqual(stats(squad).slice(0, originals[i].members.length),stats(originals[i]));
    assert.equal(squad.members.length, cfg.isMajor ? 6 : originals[i].members.length);
    assert.equal(squad.members.filter(m => m.eliteId).length, cfg.isMajor ? 1 : 0);
    for (const m of squad.members) {
      assert(m.name && m.theme === cfg.theme);
      const sprite = monsterSprite(m.theme,m.classId,m.eliteId);
      assert(existsSync('assets/pixel/enemies/' + sprite + '.png'),sprite);
      if (m.eliteId) {
        assert(m.isCaptain);
        assert.equal(m.eliteId, (cfg.chapter - 1) % 24 + 1);
        elites.add(m.name);
      }
      if (stage<=96) seen.add(sprite);
    }
  }
  engine.state.stage.current = stage;
  engine.combat.spawnWave(engine.state);
  const { enemies } = engine.getSnapshot();
  assert(enemies.length);
  assert.equal(new Set(enemies.map(e => e.gridIndex)).size, enemies.length);
  if (cfg.isMajor) {
    assert.equal(enemies.length,6);
    assert.equal(enemies.filter(e => e.isBoss).length,1);
    assert(enemies.find(e => e.isBoss).eliteId);
  }
  for (const e of enemies) {
    assert.equal(e.theme,cfg.theme);
    const path = 'assets/pixel/enemies/' + monsterSprite(e.theme,e.classId,e.eliteId) + '.png';
    assert(renderEnemyEmblem(e.role,e.isBoss,e.classId,e.theme,e.eliteId).includes(path));
    assert(enemySpriteImg(e.classId,40,e.theme,e.eliteId).includes(path));
    assert(order('enemy',e.uid,[],enemies).includes(path));
  }
}
assert.equal(seen.size,48);
assert.equal(elites.size,24);
engine.combat.towerStage = 4;
engine.combat.spawnWave(engine.state);
assert.equal(engine.combat.enemies.length,4);
assert(engine.combat.enemies.every(e => !e.eliteId));
engine.combat.towerStage = null;
engine.state.stage.current = 4;
engine.combat.spawnWave(engine.state);
for (const enemy of engine.combat.enemies.slice(0,5)) enemy.alive = false;
assert.equal(engine.combat._checkWaveCleared(engine.state),false);
engine.combat.enemies[5].alive = false;
assert(engine.combat._checkWaveCleared(engine.state));
console.log('Passed: 12 heroes, 24 monsters, 24 elite captains, 96 campaign + 96 endless encounters');

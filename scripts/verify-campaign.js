import assert from 'node:assert/strict';
import { GameEngine } from '../src/GameEngine.js';

const engine = new GameEngine({ campaign: true, enablePersistence: false });
engine.init();
const { combat, state } = engine;
function clearWave() {
  assert.ok(combat.enemies.length);
  for (const enemy of combat.enemies) combat._handleEnemyKilled(state, enemy);
  assert.ok(combat._checkWaveCleared(state));
}

engine.simulateSeconds(10);
const offline = engine.simulateOffline(3600);
assert.equal(offline.kills, 0);
assert.equal(offline.gold, offline.lifeOffline.gold);
const initial = state.currencies.gold;
assert.equal(combat.enemies.length, 0);
assert.equal(state.stage.maxUnlocked, 1);
assert.equal(engine.challengeNode(2), false);
assert.ok(engine.challengeNode(1));
combat.presentationPaused = () => true;
combat.update(state, 2);
assert.equal(combat.turnCount, 0);
assert.equal(engine.performPlayerAction().ok, false);
combat.presentationPaused = () => false;
assert.equal(engine.challengeNode(1), false);
clearWave();
assert.equal(state.stage.stageWaves, 1);
assert.ok(engine.selectNode(1));
assert.equal(combat.campaign.phase, 'map');
assert.equal(state.stage.stageWaves, 0);
assert.equal(state.currencies.gold, initial);

assert.ok(engine.challengeNode());
for (let wave = 0; wave < 3; wave++) {
  if (wave) combat.update(state, 1);
  assert.equal(state.currencies.gold, initial);
  clearWave();
}
assert.equal(combat.campaign.outcome, 'victory');
assert.ok(combat.campaign.first);
assert.equal(state.stage.maxUnlocked, 2);
const balance = state.currencies.gold;
assert.ok(balance > initial);
assert.equal(balance - initial, combat.campaign.gold);
assert.equal(combat._checkWaveCleared(state), false);
combat.update(state, 10);
assert.equal(state.currencies.gold, balance);
assert.equal(state.stage.current, 1);

state.stage.maxUnlocked = 4;
assert.ok(engine.challengeNode(4));
assert.equal(combat.enemies.length, 6);
combat._handleEnemyKilled(state, combat.enemies.find(enemy => enemy.isBoss));
combat._handlePartyWipe(state, 'timeout');
assert.equal(combat.campaign.outcome, 'timeout');
assert.equal(state.currencies.gold, balance);
assert.equal(state.stage.current, 4);
assert.equal(state.stage.maxUnlocked, 4);
assert.ok(engine.challengeNode(4));
clearWave();
assert.equal(combat.campaign.kills, 6);
assert.ok(combat.campaign.items.length);
assert.ok(combat.campaign.items.every(it => it.slot && it.name && it.itemLevel && it.color));
assert.equal(state.stage.maxUnlocked, 5);
assert.ok(engine.challengeNode(5));
assert.equal(state.stage.current, 5);
clearWave();
engine.importSave(engine.exportSave());
assert.equal(combat.campaign.phase, 'map');
assert.equal(engine.state.stage.maxUnlocked, 5);
assert.equal(engine.state.stage.stageWaves, 0);
assert.equal(combat.enemies.length, 0);
console.log('Campaign checks passed');

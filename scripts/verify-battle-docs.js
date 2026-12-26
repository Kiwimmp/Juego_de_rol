import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GRID_ROWS, GRID_COLS } from '../src/systems/BattleGrid.js';
import { SKILLS_MAP } from '../src/data/skills.js';
import { getStatusConfig } from '../src/data/statusEffects.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
for (const file of ['SHIELD_KNIGHT_SKILL_TREE.md','TACTICAL_GRID_4X5.md']) {
  assert.match(read('docs/'+file).slice(0,200), /历史版本.*BATTLE_RULES.md/);
}
const rules = read('docs/BATTLE_RULES.md');
const mark = getStatusConfig('shadow_mark');
for (const token of [GRID_ROWS+'×'+GRID_COLS, '1 级', '50%', '15%', '10 回合', mark.duration+' 回合', '莽荒巨像']) {
  assert.ok(rules.includes(token), token);
}
assert.ok(SKILLS_MAP.sa_clone_core.desc.includes(mark.duration+' 回合'));
assert.match(SKILLS_MAP.sa_clone_passive.desc,/50%.*10 回合/);
assert.match(read('docs/design/暗影刺客设计理念.txt'), /暗影标记.*4 回合/);
const giant=read('docs/design/莽荒巨像设计理念.txt');
assert.match(giant, /^莽荒巨像/);
assert.match(giant,/碎骨流.*5 层/);
assert.match(giant,/血怒流.*三环/);
assert.match(giant,/泰坦流.*4 次/);
console.log('Battle rules and skill descriptions passed');

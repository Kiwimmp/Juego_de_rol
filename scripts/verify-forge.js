import assert from 'node:assert/strict';
import { RNG } from '../src/core/RNG.js';
import { GameEngine } from '../src/GameEngine.js';
import { accepts, affixLevel, affixTemplate, candidates, rollGear, templates } from '../src/data/gear.js';
import { ITEM_RARITIES } from '../src/data/items.js';

const rng = new RNG(20261214);
const armor = templates.filter(t => t.family);
const seen = new Set();
const levels = new Set();
const forbidden = ['atk','magicAtk','armorPen','critRate','critDmg','dotDamageBonus','lifesteal'];
for (const t of [...armor, ...['armor','helm','pants'].map(slot => affixTemplate({slot}))]) {
  const pool = candidates(t);
  if (t.extra) assert.equal(pool.find(a => a.stat === t.extra)?.weight, 3);
  assert(!pool.some(a => forbidden.includes(a.stat)));
  for (const [tier, rarity] of ITEM_RARITIES.entries()) {
    for (let n = 0; n < 100; n++) {
      const rolls = rollGear(rng, t, rarity.affixCount, tier + [0,0.35,0.5][n%3]);
      assert.equal(new Set(rolls.map(m => m.stat)).size, rarity.affixCount);
      for (const m of rolls) {
        assert(accepts(t,m) && !forbidden.includes(m.stat));
        seen.add(m.stat);
        levels.add(affixLevel(m));
      }
    }
  }
}
assert.deepEqual(levels,new Set([1,2,3,4,5]));
for (const stat of ['dmgReduction','hpRegen','controlDurationReduction','debuffResist']) assert(seen.has(stat));

const engine = new GameEngine({enablePersistence:false});
engine.init();
const s = engine.state;
s.options.autoEquip = false;
s.stage.maxUnlocked = 30;
s.currencies.gold = 1e8;
s.materials.leather = 100;
const create = () => engine.craftEquipment('armor','craft_rare','plate_armor').item;
const group = Array.from({length:6},create);
for (const [i,it] of group.entries()) {
  it.rarity = 'rare';
  it.itemLevel = i+1;
}
const [a,b,c,d,e,f] = group;
a.locked = true;
f.rarity = 'common';
const gold = s.currencies.gold;
for (const ids of [[a,b,c],[b,b,c],[d,b,f],[e,d],[b,c,{id:'missing'}]]) {
  assert(!engine.mergeInventoryByRarity('rare', ids.map(it=>it.id)).ok);
  assert.equal(s.currencies.gold,gold);
  assert.equal(s.inventory.length,6);
}
const ids = [e,d,c].map(it => it.id);
const plan = engine.forge.previewMerge(s,'rare',ids);
assert.equal(plan.newIlvl,5);
s.currencies.gold = 0;
assert(!engine.mergeInventoryByRarity('rare',ids).ok);
assert.equal(s.inventory.length,6);
s.currencies.gold = gold;
const result = engine.mergeInventoryByRarity('rare',ids);
assert.equal(result.item.templateId,e.templateId);
assert.equal(result.item.rarity,'epic');
assert.equal(result.item.itemLevel,5);
assert.equal(gold-s.currencies.gold,plan.goldCost);
assert.deepEqual(new Set(s.inventory.map(it=>it.id)),new Set([a.id,b.id,f.id,result.item.id]));
assert(!engine.mergeInventoryByRarity('rare',ids).ok);
// Legacy armor must not inherit offensive affixes through fusion or reforging.
const legacy = create();
delete legacy.templateId;
legacy.modifiers = [...legacy.modifiers.filter(m => m.isPrimary),
  {stat:'critRate',mode:'flat',value:0.03,isPrimary:false}];
const before = s.currencies.gold;
assert(!engine.fuseItems(legacy.id,result.item.id,[0]).ok);
assert.equal(s.currencies.gold,before);
assert(s.inventory.includes(result.item));
const hero = s.roster[0];
assert(engine.equipItem(hero.id,legacy.id));
for (let i=0; i<20; i++) {
  assert(engine.reforgeEquippedItem(hero.id,'armor').ok);
  assert(!legacy.modifiers.some(m => forbidden.includes(m.stat)));
}
const target = result.item;
target.sockets = 3;
s.gems = {ruby:2, sapphire:1};
assert(engine.socketGem(target.id,'ruby',2).ok);
assert.deepEqual(target.gems,[null,null,'ruby']);
assert(!engine.socketGem(target.id,'ruby',0).ok);
assert(!engine.socketGem(target.id,'sapphire',2).ok);
assert(!engine.socketGem(target.id,'sapphire',3).ok);
assert(engine.socketGem(target.id,'sapphire').ok);
assert.deepEqual(target.gems,['sapphire',null,'ruby']);
assert(engine.unsocketGem(target.id,0).ok);
assert(!engine.unsocketGem(target.id,0).ok);
assert.equal(target.gems[2],'ruby');
assert(engine.unsocketGem(target.id,2).ok);
assert.deepEqual(s.gems,{ruby:2, sapphire:1});
console.log('Armor rolls, levels, fusion, reforging, merge consumption and gem slots passed');

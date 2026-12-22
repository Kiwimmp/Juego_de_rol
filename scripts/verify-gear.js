import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { GameEngine } from '../src/GameEngine.js';
import { SKILLS_MAP } from '../src/data/skills.js';
import { EQUIPMENT_SLOTS, ITEM_RARITIES } from '../src/data/items.js';
import { CHARACTER_LIST } from '../src/data/characters.js';
import { templates, accepts, canWear, gearById } from '../src/data/gear.js';
import { resolveEquipVisual } from '../mobile-ui/gameIcons.js';

const e = new GameEngine({seed:2026, enablePersistence:false});
e.init();
const state = e.state;
state.options.autoEquip = false;
state.currencies.gold = 1e12;
for (const key of ['iron_ore','mithril_ore','leather','thick_hide','pearl','herb','refine_crystal','abyss_core']) state.materials[key]=10000;
function check(item) {
  const t = gearById[item.templateId];
  assert.equal(t.slot,item.slot);
  const subs = item.modifiers.filter(m=>!m.isPrimary && !m.isFixed);
  assert.equal(subs.length,ITEM_RARITIES.find(r=>r.id===item.rarity).affixCount);
  assert.equal(new Set(subs.map(m=>m.stat)).size,subs.length);
  assert.ok(subs.every(m=>m.stat!==t.fixed && accepts(t,m)));
  assert.equal(item.modifiers.find(m=>m.isFixed)?.stat,t.fixed);
  assert.ok(item.modifiers.every(m=>Number.isFinite(m.value)));
}
assert.equal(new Set(templates.map(t=>t.id)).size,56);
const icons = new Set();
for (const t of templates) {
  const item = e.craftEquipment(t.slot,'craft_legendary',t.id).item;
  assert.equal(item.templateId,t.id);
  check(item);
  const {icon} = resolveEquipVisual(t.slot,item);
  assert.ok(icon.includes('<img') && icon.includes(`assets/pixel/gear/${t.id}.png`));
  assert.ok(existsSync(new URL(`../assets/pixel/gear/${t.id}.png`,import.meta.url)));
  icons.add(icon);
  const compatible = CHARACTER_LIST.filter(ch=>canWear(item,ch));
  assert.ok(t.owner ? compatible.length===1 : compatible.length>0);
  const slot = EQUIPMENT_SLOTS.find(s=>s.id===t.slot);
  for (let r=0;r<5;r++) for (let i=0;i<1000;i++)
    check(e.forge._createTargetedItem(state,slot,50,r,true,t.id));
}
assert.equal(icons.size,56);
for (let i=0;i<10000;i++) check(e.loot.generateItem(state,50,i%2===0));
const hero=state.roster[0];
const weapon=state.inventory.find(it=>gearById[it.templateId]?.owner===hero.characterId);
const wrong=state.inventory.find(it=>it.slot==='weapon' && !canWear(it,hero));
assert.equal(e.loot.equipFromInventory(state,hero.id,wrong.id),false);
assert.ok(state.inventory.includes(wrong));
assert.ok(e.loot.equipFromInventory(state,hero.id,weapon.id));
const fixed=weapon.modifiers.find(m=>m.isFixed);
assert.ok(e.loot.reforgeEquippedItem(state,hero.id,'weapon').ok);
check(weapon);
assert.ok(weapon.modifiers.includes(fixed));
const base=state.inventory.find(it=>it.templateId==='shadow_assassin_1');
const feed=state.inventory.find(it=>it.templateId==='flame_mage_2');
const gold=state.currencies.gold;
assert.equal(e.forge.fuseItems(state,base.id,feed.id,[100]).ok,false);
assert.equal(state.currencies.gold,gold);
e.forge.rng.chance=()=>true;
const result=e.forge.fuseItems(state,base.id,feed.id);
check(result.item);
assert.equal(result.item.templateId,base.templateId);
for (const [id,old] of Object.entries({sa_a1:1.3,sa_a3:2.6,sa_a5:1.8,sa_a6:3.8,sa_u1:4.5,sa_u2:3.6})) {
  const sk=SKILLS_MAP[id];
  assert.equal(sk.damageMultiplier,Number((old*1.1).toFixed(2)));
  assert.equal(sk.effects.find(x=>x.type==='damage').multiplier,sk.damageMultiplier);
}
[1,2,3,2,2,3].forEach((old,i)=>assert.equal(SKILLS_MAP['flm_a'+(i+1)].cooldownTurns,old+1));
for (const id of ['flm_u1','flm_u2']) assert.equal(SKILLS_MAP[id].cooldownTurns,0);
console.log('PASS: 56 templates and icons, 280000 forge rolls, 10000 drops, equip, reforge, fusion and skills');

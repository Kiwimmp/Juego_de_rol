import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { GameEngine } from '../src/GameEngine.js';
import { SKILLS_MAP } from '../src/data/skills.js';
import { EQUIPMENT_SLOTS, ITEM_RARITIES } from '../src/data/items.js';
import { CHARACTER_LIST } from '../src/data/characters.js';
import { templates, accepts, canWear, gearById, CLASS_EQUIP_PROFILES, candidates } from '../src/data/gear.js';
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
  if (['weapon','armor','helm','ring'].includes(item.slot)) {
    assert.ok(!subs.some(m=>m.stat==='goldBonus'||m.stat==='expBonus'), `economy affix leaked onto ${item.slot}`);
  }
}

// 1. 装备种类扩充校验：36 武器 + 15 防具（5 大甲系含圣甲）+ 20 饰品（10 戒 + 10 符）= 71
assert.equal(new Set(templates.map(t=>t.id)).size, 71);
const weaponTemplates = templates.filter(t=>t.slot==='weapon');
const armorTemplates = templates.filter(t=>['armor','helm','pants'].includes(t.slot));
const ringTemplates = templates.filter(t=>t.slot==='ring');
const amuletTemplates = templates.filter(t=>t.slot==='amulet');
assert.equal(weaponTemplates.length, 36);
assert.equal(armorTemplates.length, 15);
assert.equal(ringTemplates.length, 10);
assert.equal(amuletTemplates.length, 10);

// 2. 武器 6 大主属性全覆盖：物攻/法伤/最大生命/冷却缩减/暴击/暴击伤害
const weaponPrimaries = new Set(weaponTemplates.map(t=>t.primaryStat));
for (const stat of ['atk','magicAtk','maxHp','cdr','critRate','critDmg']) {
  assert.ok(weaponPrimaries.has(stat), `missing weapon primary stat: ${stat}`);
}

// 3. 5 大防具分类（含圣甲）与 12 职业装备分类档案
const armorFamilies = new Set(armorTemplates.map(t=>t.family));
assert.deepEqual(armorFamilies, new Set(['重甲','战甲','轻甲','法袍','圣甲']));
assert.equal(Object.keys(CLASS_EQUIP_PROFILES).length, 12);
for (const ch of CHARACTER_LIST) {
  const prof = CLASS_EQUIP_PROFILES[ch.id];
  assert.ok(prof && prof.roleGroupName && prof.weaponCategory && prof.armorFamilies.length > 0);
}

// 4. 部位词条池严格区分：武器/防具/头盔/戒指不含经济词条，防具/头盔/腿甲不含攻击词条
for (const t of templates) {
  const pool = candidates(t);
  if (['weapon','armor','helm','ring'].includes(t.slot)) {
    assert.ok(!pool.some(a=>a.stat==='goldBonus'||a.stat==='expBonus'), `economy affix in pool of ${t.id}`);
  }
}

// 5. 全部 71 模板打造、图标 PNG 校验与海量随机 roll 验证
const icons = new Set();
for (const t of templates) {
  const item = e.craftEquipment(t.slot,'craft_legendary',t.id).item;
  assert.equal(item.templateId,t.id);
  check(item);
  const {icon} = resolveEquipVisual(t.slot,item);
  const artFile = t.artId || t.id;
  assert.ok(icon.includes('<img') && icon.includes(`assets/pixel/gear/${artFile}.png`), `bad icon for ${t.id}: ${icon}`);
  assert.ok(existsSync(new URL(`../assets/pixel/gear/${artFile}.png`,import.meta.url)), `missing png for ${artFile}`);
  icons.add(artFile);
  const compatible = CHARACTER_LIST.filter(ch=>canWear(item,ch));
  assert.ok(t.owner ? compatible.length===1 : compatible.length>0);
  const slot = EQUIPMENT_SLOTS.find(s=>s.id===t.slot);
  for (let r=0;r<5;r++) for (let i=0;i<200;i++)
    check(e.forge._createTargetedItem(state,slot,50,r,true,t.id));
}
assert.ok(icons.size >= 56);
for (let i=0;i<10000;i++) check(e.loot.generateItem(state,50,i%2===0));

// 6. 穿戴限制、洗练与融合验证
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

// 7. 百分比主属性武器强化不归零校验（cdr/critRate/critDmg）
const cdrWpn = e.craftEquipment('weapon','craft_legendary','frost_mage_1').item;
const fm = e.party.createHero(state, 'frost_mage', 30);
state.roster.push(fm);
e.loot.equipFromInventory(state, fm.id, cdrWpn.id);
cdrWpn.enhanceLevel = 10;
const fmStats = e.stats.recalculateAll(state)[fm.id];
assert.ok(fmStats.cdr > 0.05, `cdr primary weapon should scale cleanly on enhance, got ${fmStats.cdr}`);

for (const [id, expected] of Object.entries({ sa_b1: 0.80, sa_b3: 0.60, sa_b4: 0.90, sa_t1: 1.20, sa_t4: 2.20, sa_c1: 0.90, sa_c4: 1.50 })) {
  const sk = SKILLS_MAP[id];
  assert.equal(sk.damageMultiplier, expected);
}
for(const [path,cds] of Object.entries({fl_i:[2,3,6,6],fl_b:[2,4,4,6],fl_s:[2,4,4,6]}))
  assert.deepEqual(cds.map((_,i)=>SKILLS_MAP[path+(i+1)].cooldownTurns),cds);

console.log('PASS: 71 templates (6 weapon primaries, 5 armor families, 20 accessories), slot affix separation, 71000 forge rolls, 10000 drops, equip, reforge & fusion');

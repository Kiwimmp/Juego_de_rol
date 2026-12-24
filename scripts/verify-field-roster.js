import { collectUnits } from '../src/systems/BattleGrid.js';
import { BALANCE_CONSTANTS } from '../src/data/formulas.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GameEngine } from '../src/GameEngine.js';
import { SaveManager } from '../src/core/SaveManager.js';
import { CHARACTERS } from '../src/data/characters.js';
import { FIELD_PATHS } from '../src/data/fieldPaths.js';
import { getRecommendedBuildsForHero } from '../src/data/recommendedBuilds.js';
import { gearById,canWear } from '../src/data/gear.js';

assert.equal(Object.keys(CHARACTERS).length,12);
const g=new GameEngine({seed:210,enablePersistence:false,campaign:true});
g.init();
const save=new SaveManager();
const oldIds=['berserker_guard','combo_fighter'];
for(const id of oldIds)assert.ok(!CHARACTERS[id]);
for(const [id,paths] of Object.entries(FIELD_PATHS)){
  const builds=getRecommendedBuildsForHero(id);
  assert.equal(builds.length,3);
  for(const [i,p] of paths.entries()){
    const b=builds[i];
    assert.deepEqual(b.activeSkillIds,p.skills);
    assert.equal(b.coreOrUltId,p.core);
    assert.equal(gearById[b.weapon.id].owner,id);
    assert.equal(gearById[b.weapon.id].branch,p.shortName);
  }
}
for(const migrated of [true,false]){
  const data=structuredClone(g.state);
  if(migrated)data.meta.v8Migrated=true;else delete data.meta.v8Migrated;
  const items=[];
  for(const [i,id] of ['wild_colossus','gunblade_dancer'].entries()){
    const h=g.party.createHero(data,id,36);
    h.characterId=h.classId=oldIds[i];
    h.name=['狂战守卫','连击武者'][i];
    const key=['bg','cf'][i]+'_a1';
    h.equippedActiveIds=[key];h.skillLevels={[key]:7};delete h.routeCore;
    h.equipment.weapon={id:'legacy-'+i,name:'稀有·'+['赤血斧','沉铁拳套'][i]+' Lv.36',slot:'weapon',
      templateId:oldIds[i]+'_1',gems:['ruby'],enhanceLevel:8,modifiers:[{stat:'critRate',value:.03}]};
    items.push(structuredClone(h.equipment.weapon));
    data.inventory.push({...h.equipment.weapon,id:'bag-'+i});
    data.overflow.push({...h.equipment.weapon,id:'overflow-'+i});
    data.roster.push(h);data.party.slots[i+4]=h.id;
  }
  const slots=[...data.party.slots];
  const payload=save.migrate({version:8,data});
  const again=save.migrate(structuredClone(payload));
  assert.deepEqual(again,payload);
  const loaded=g._mergeWithDefaults(again.data);
  assert.deepEqual(loaded.party.slots,slots);
  for(const [i,id] of ['wild_colossus','gunblade_dancer'].entries()){
    const h=loaded.roster.find(a=>a.id===slots[i+4]);
    assert.equal(h.characterId,id);assert.equal(h.classId,id);
    assert.equal(h.name,CHARACTERS[id].name);
    assert.equal(h.level,36);assert.equal(h.skillLevels[h.equippedActiveIds[0]],7);
    assert.deepEqual(h.equippedActiveIds,FIELD_PATHS[id][0].skills);
    const item=h.equipment.weapon;
    assert.ok(canWear(item,h));assert.equal(item.templateId,id+'_1');
    assert.deepEqual(item,{...items[i],templateId:id+'_1',name:'稀有·'+gearById[id+'_1'].name+' Lv.36'});
    assert.equal(loaded.inventory.find(t=>t.id==='bag-'+i).templateId,id+'_1');
    assert.equal(loaded.overflow.find(t=>t.id==='overflow-'+i).templateId,id+'_1');
    const read=p=>readFileSync(new URL('../assets/'+p,import.meta.url));
    assert.deepEqual(read('pixel/heroes/'+id+'.png'),read('sprites/hero_'+id+'.png'));
  }
}
console.log('Roster, 12 builds, equipment and repeated V8 save migration passed');

// Exercise the four heroes together across every combination of paths.
for (let seed=0;seed<81;seed++){
  const engine=new GameEngine({seed:seed+300,enablePersistence:false,campaign:true});
  engine.init();
  const {state,combat,party}=engine;
  const team=[];
  for(const [i,[id,paths]] of Object.entries(FIELD_PATHS).entries()){
    let h=state.roster.find(a=>a.characterId===id);
    if(!h){h=party.createHero(state,id,1);state.roster.push(h);}
    const path=paths[Math.floor(seed/(3**i))%3];
    assert.ok(engine.equipKnightSkill(h.id,path.core).ok);
    team.push(h);
    h.level=10;
    party.onHeroLevelUp(h);
  }
  state.party.slots.fill(null);
  team.forEach((h,i)=>state.party.slots[[1,3,6,7][i]]=h.id);
  engine.stats.recalculateAll(state);
  engine.challengeNode(1);
  assert.equal(combat.campaign.phase,'battle');
  assert.equal(combat.fieldMembers.length,4);
  for(let turn=0;turn<600&&combat.campaign.phase==='battle';turn++){
    combat.update(state,BALANCE_CONSTANTS.TURN_STEP_SECONDS);
    assert.ok([...team,...combat.enemies].every(u=>Number.isFinite(u.hp)));
    if(combat.campaign.phase==='battle'){
      const units=collectUnits(combat,combat.fieldMembers);
      assert.equal(new Set(units.map(u=>u.row+','+u.col)).size,units.length,'overlap in lineup '+seed);
    }
  }
  assert.equal(combat.campaign.phase,'result','stalled lineup '+seed);
  assert.deepEqual(combat.terrain,[]);
}
console.log('All 81 four-hero path combinations finished with clean boards');

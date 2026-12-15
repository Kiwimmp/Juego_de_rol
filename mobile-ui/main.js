import { GameEngine } from '../src/GameEngine.js';
import { MobileUI } from './MobileUI.js';

const engine = new GameEngine({
  enablePersistence: true,
  campaign: true,
  autoSaveInterval: 15,
});

const ui = new MobileUI(engine);
engine.init();
engine.start();

// 暴露全局，方便控制台检查
window.engine = engine;
window.mobileUI = ui;

// 本地视觉检查：?dev=tree 直接打开满配技能树（不参与正常游戏流程）
const __dev = new URLSearchParams(location.search).get('dev');
if (__dev === 'tree') {
  setTimeout(() => {
    const hero = engine.state.roster[0];
    if (!hero) return;
    hero.classId = hero.characterId || 'shield_knight';
    hero.level = Math.max(30, hero.level);
    engine.stats.recalculateAll(engine.state);
    ui.selectedHeroId = hero.id;
    ui._openHeroOverlay('tree');
  }, 800);
}

// 本地视觉检查：?dev=hero 打开英雄页
if (__dev === 'hero') {
  setTimeout(() => {
    const hero = engine.state.roster[0];
    if (!hero) return;
    hero.classId = hero.characterId || 'shield_knight';
    hero.level = Math.max(30, hero.level);
    engine.stats.recalculateAll(engine.state);
    ui.selectedHeroId = hero.id;
    ui._switchTab('heroes');
  }, 700);
}

// 本地视觉检查：?dev=equip 打开装备仓库（含示例物品）
if (__dev === 'equip') {
  setTimeout(() => {
    const hero = engine.state.roster[0];
    if (!hero) return;
    hero.classId = hero.characterId || 'shield_knight';
    hero.level = Math.max(30, hero.level);
    for (let i = 0; i < 8; i++) {
      engine.state.inventory.push(engine.loot.generateItem(engine.state, 20, true, true));
    }
    engine.equipItem(hero.id, engine.state.inventory[0].id);
    if (engine.state.inventory[1]) engine.state.inventory[1].locked = true;
    engine.state.materials.iron_ore = 12;
    engine.state.materials.herb = 5;
    engine.state.consumables.potion = 2;
    engine.state.consumables.bomb = 1;
    engine.state.currencies.shards = 25;
    engine.state.currencies.gold = 50000;
    engine.stats.recalculateAll(engine.state);
    ui.selectedHeroId = hero.id;
    ui._switchTab('heroes');
    ui._openHeroOverlay('equip');
  }, 700);
}

import { GameEngine } from '../src/GameEngine.js';
import { MobileUI } from './MobileUI.js';

const engine = new GameEngine({
  enablePersistence: true,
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
    hero.classId = 'tank';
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
    hero.classId = 'tank';
    hero.level = Math.max(30, hero.level);
    engine.stats.recalculateAll(engine.state);
    ui.selectedHeroId = hero.id;
    ui._switchTab('heroes');
  }, 700);
}

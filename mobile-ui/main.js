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

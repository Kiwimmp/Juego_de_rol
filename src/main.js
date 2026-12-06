import { GameEngine } from './GameEngine.js';
import { DebugUI } from './ui/DebugUI.js';

const engine = new GameEngine({
  enablePersistence: true,
  autoSaveInterval: 15,
});

const ui = new DebugUI(engine);
engine.init();
engine.start();

// 暴露到全局，方便在浏览器控制台直接调试数值与引擎状态
window.engine = engine;
window.ui = ui;

import { GameEngine } from './GameEngine.js';
import { DesktopUI } from './ui/DebugUI.js';

const engine = new GameEngine({
  enablePersistence: true,
  campaign: true,
  autoSaveInterval: 15,
});

const ui = new DesktopUI(engine);
engine.init();
engine.start();

// 保留全局引用，方便开发排查（UI 本身不暴露调试台入口）
window.engine = engine;
window.ui = ui;

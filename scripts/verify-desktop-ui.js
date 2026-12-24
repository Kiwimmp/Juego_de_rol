import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAME_ICON_PATHS } from '../mobile-ui/gameIconsData.js';
import { GameEngine } from '../src/GameEngine.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8');
const mainJs = fs.readFileSync(path.join(ROOT, 'src/main.js'), 'utf8');

// 1. 确认 index.html 不再残留旧调试台与旧双九宫格结构
assert.ok(!html.includes('五模块架构与数值控制台'), '标题仍包含旧调试台文案');
assert.ok(!html.includes('dual-nine-arena'), '仍包含旧双九宫格结构');
assert.ok(!html.includes('Combat Lab'), '主导航仍暴露 Combat Lab 调试链接');
assert.ok(!html.includes('btn-offline-1h'), '顶部栏不应直接暴露调试用模拟离线按钮');
assert.ok(mainJs.includes('campaign: true'), 'PC 入口应启用与手游一致的 campaign 选关循环');

// 2. 确认所有核心 DOM 锚点存在（6 大模块 + 6×5 棋盘 + PixelFX + 通用弹窗）
const requiredIds = [
  'main-nav', 'panel-battle', 'panel-heroes', 'panel-life', 'panel-forge', 'panel-shop', 'panel-tower',
  'pc-route', 'pc-tactics-board', 'pc-tactics-cells', 'pc-battle-enemies', 'pc-battle-party',
  'pc-vfx-canvas', 'pc-action-console', 'pc-command-dock', 'pc-battle-skill-bar',
  'pc-battle-intel', 'combat-log', 'pc-meters-list', 'options-panel',
  'pc-hero-strip', 'pc-hero-showcase', 'pc-equip-grid', 'pc-hero-skills-pane',
  'party-editor-slots', 'hero-stat-points', 'inventory-list',
  'life-activities-grid', 'forge-mat-bar', 'forge-enhance-list', 'forge-craft-tiers',
  'shop-buy-list', 'shop-exchange-list', 'shop-sell-list',
  'tower-board-panel', 'tower-relic-pending', 'pc-modal-backdrop', 'btn-open-settings',
];
for (const id of requiredIds) {
  assert.ok(html.includes(`id="${id}"`), `index.html 缺少必要容器 #${id}`);
}

// 3. 校验 index.html 中引用的所有图标键与本地像素资源文件真实存在
for (const m of html.matchAll(/data-(?:nav|ui)-icon="([^"]+)"/g)) {
  assert.ok(GAME_ICON_PATHS[m[1]], `index.html 引用的图标键不存在：${m[1]}`);
}
for (const m of html.matchAll(/src="\.\/(assets\/[^"]+)"/g)) {
  const fp = path.join(ROOT, m[1]);
  assert.ok(fs.existsSync(fp), `index.html 引用的资源不存在：${m[1]}`);
}

// 4. 校验响应式样式规则与护眼降动效规则存在
assert.ok(css.includes('@media (max-width: 1180px)'), '缺少中等桌面响应式断点');
assert.ok(css.includes('@media (max-width: 960px)'), '缺少窄屏响应式断点');
assert.ok(css.includes('body.reduce-motion'), '缺少无障碍减少动效样式');

// 5. 校验全部桌面端 ES 模块可正常加载并导出正确符号
const uiMod = await import('../src/ui/DebugUI.js');
const battleMod = await import('../src/ui/DesktopBattle.js');
const heroesMod = await import('../src/ui/DesktopHeroes.js');
const modulesMod = await import('../src/ui/DesktopModules.js');
assert.equal(typeof uiMod.DesktopUI, 'function');
assert.equal(uiMod.DebugUI, uiMod.DesktopUI);
assert.equal(typeof battleMod.DesktopBattle, 'function');
assert.equal(typeof heroesMod.DesktopHeroes, 'function');
assert.equal(typeof modulesMod.DesktopModules, 'function');

// 6. 校验共享资源路径解析在 Node / 移动端保持兼容，不会破坏 mobile-ui
const { renderHeroPortraitSvg, renderMaterialIcon } = await import('../mobile-ui/portraits.js');
assert.ok(renderHeroPortraitSvg('wild_colossus').includes('wild_colossus.png'));
assert.ok(renderHeroPortraitSvg('gunblade_dancer').includes('gunblade_dancer.png'));
assert.ok(renderMaterialIcon('enhance_stone').includes('enhance_stone.png'));

// 7. 校验引擎在 PC campaign 模式下完整跑通选关 → 6×5 战斗 → 12 英雄三流派切换 → 庄园/工坊/集市 API
const eng = new GameEngine({ seed: 42, enablePersistence: false, campaign: true });
eng.init();
assert.equal(eng.getSnapshot().campaign.phase, 'map');
assert.ok(eng.challengeNode(1), 'PC campaign 开战失败');
assert.equal(eng.getSnapshot().campaign.phase, 'battle');
assert.equal(eng.getSnapshot().grid.rows, 6);
assert.equal(eng.getSnapshot().grid.cols, 5);
for (let i = 0; i < 300 && eng.combat.campaign.phase === 'battle'; i++) {
  eng.combat.update(eng.state, 0.5);
}
assert.equal(eng.combat.campaign.phase, 'result');
assert.ok(eng.selectNode(1), '返回选关页失败');
assert.equal(eng.getSnapshot().campaign.phase, 'map');

// 8. 静态审计所有桌面 UI 文件中的 this.engine.* 方法调用均真实存在
for (const file of ['src/ui/DebugUI.js', 'src/ui/DesktopBattle.js', 'src/ui/DesktopHeroes.js', 'src/ui/DesktopModules.js']) {
  const txt = fs.readFileSync(path.join(ROOT, file), 'utf8');
  for (const m of txt.matchAll(/this\.engine\.([a-zA-Z0-9_]+)(?:\.([a-zA-Z0-9_]+))?\s*\(/g)) {
    const [, a, b] = m;
    if (b) assert.equal(typeof eng[a]?.[b], 'function', `${file} 调用了不存在的方法 engine.${a}.${b}`);
    else assert.equal(typeof eng[a], 'function', `${file} 调用了不存在的方法 engine.${a}`);
  }
}
assert.equal(eng.getCharacterCatalog().length, 12, '图鉴应返回全部 12 名固定角色');
assert.ok(eng.getCharacterCatalog().every((e) => e.character?.id), '图鉴项需包含 character.id');

console.log('Desktop UI smoke & regression checks passed');

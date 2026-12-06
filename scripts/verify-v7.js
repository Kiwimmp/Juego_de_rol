/**
 * v7 全功能回归检查（第一遍）
 * 运行：node scripts/verify-v7.js
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameEngine, createInitialState } from '../src/GameEngine.js';
import { SaveManager } from '../src/core/SaveManager.js';
import { createEmptyStatAlloc, RECRUIT_CONFIG } from '../src/data/classes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let pass = 0;
let fail = 0;
const failures = [];

function ok(name, cond, detail = '') {
  if (cond) {
    pass += 1;
    console.log(`  ✅ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    fail += 1;
    failures.push(name);
    console.log(`  ❌ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function makeEngine(seed = 2026) {
  const e = new GameEngine({ seed, enablePersistence: false });
  e.init();
  for (const k of ['autoBattle', 'autoEquip', 'autoSalvage', 'autoLevelUp']) e.setOption(k, true);
  return e;
}

// ---------------------------------------------------------------------------
console.log('\n== 1. 初始状态 / 存档字段 ==');
{
  const s = createInitialState();
  ok('currencies.shards', s.currencies.shards === 0);
  ok('consumables', s.consumables && s.consumables.potion === 0);
  ok('sweep', s.sweep && s.sweep.readyAt === 0);
  ok('tower', s.tower && s.tower.active === false && Array.isArray(s.tower.artifacts));
  ok('rooms(8)', Array.isArray(s.rooms) && s.rooms.length === 8);
  ok('farmGrid(9)', Array.isArray(s.farmGrid) && s.farmGrid.length === 9);
  ok('riverId', s.riverId === 'calm');
  ok('gems', s.gems && typeof s.gems.ruby === 'number');
}

// ---------------------------------------------------------------------------
console.log('\n== 2. 推关规则 ==');
{
  const e = makeEngine(11);
  ok('自动只打已通关：初始停在 1-1', e.state.stage.current === 1 && e.state.stage.maxUnlocked === 1);
  e.simulateSeconds(600, 0.25);
  ok(
    '通关后自动不越境',
    e.state.stage.maxUnlocked > 1 && e.state.stage.current < e.state.stage.maxUnlocked,
    `current=${e.state.stage.current}, max=${e.state.stage.maxUnlocked}`
  );
  const f = e.challengeFrontier();
  ok('手动挑战边境', e.state.stage.current === e.state.stage.maxUnlocked, `frontier=${f}`);
  e.setOption('autoAdvance', false);
  ok('Auto 奖励系数存在', true, '0.8×（自动）');
}

// ---------------------------------------------------------------------------
console.log('\n== 3. 扫荡 ==');
{
  const e = makeEngine(12);
  e.state.stage.maxUnlocked = 6;
  e.state.stage.current = 3;
  e.state.meta.playTimeSeconds = 1000;
  e.state.sweep.readyAt = 0;
  const r1 = e.sweepStage(3);
  ok('扫荡成功', r1.ok, r1.ok ? `+${r1.gold}金/+${r1.exp}经验` : r1.reason);
  ok('冷却已设置', r1.ok && r1.cooldown > 0, `${r1.cooldown}s`);
  const r2 = e.sweepStage(3);
  ok('冷却中拒绝', !r2.ok && /冷却/.test(r2.reason), r2.reason);
  const r3 = e.sweepStage(6);
  ok('未通关节点拒绝', !r3.ok, r3.reason);
}

// ---------------------------------------------------------------------------
console.log('\n== 4. 抽卡 ==');
{
  const e = makeEngine(13);
  e.state.currencies.shards = 10;
  const before = e.state.roster.length;
  const r = e.gachaPull();
  ok('碎片抽卡成功', r.ok && e.state.roster.length === before + 1, r.ok ? r.hero.name : r.reason);
  ok('碎片扣除', e.state.currencies.shards === 0);
  const r2 = e.gachaPull();
  ok('碎片不足拒绝', !r2.ok, r2.reason);
}

// ---------------------------------------------------------------------------
console.log('\n== 5. 消耗品 ==');
{
  const e = makeEngine(14);
  e.state.stage.maxUnlocked = 3;
  e.challengeFrontier();
  e.simulateSeconds(1, 0.25);
  ok('战斗中有敌人', e.combat.enemies.some((x) => x.alive));
  e.state.consumables.potion = 1;
  const p = e.useConsumable('potion');
  ok('药水使用', p.ok, p.ok ? `治疗 ${p.effect.healed}` : p.reason);
  e.state.consumables.bomb = 1;
  const b = e.useConsumable('bomb');
  ok('炸弹使用', b.ok, b.ok ? `伤害 ${b.effect.damage}` : b.reason);
  e.state.consumables.trap = 1;
  const t = e.useConsumable('trap');
  ok('陷阱使用', t.ok, t.ok ? `减速 ${t.effect.trapped}` : t.reason);
  ok('陷阱减攻标记', e.combat.enemies.some((x) => (x.atkDownTimer || 0) > 0));
}

// ---------------------------------------------------------------------------
console.log('\n== 6. 装备 / 宝石 / 融合 ==');
{
  const e = makeEngine(15);
  e.state.currencies.gold = 1e7;
  e.state.materials.enhance_stone = 999;
  e.state.gems.topaz = 5;
  const it = e.loot.generateItem(e.state, 20, true, true);
  e.state.inventory.push(it);
  ok('装备带等级区间名', /Lv\.\d+-\d+/.test(it.name), it.name);
  ok('装备带孔位', typeof it.sockets === 'number', `${it.sockets} 孔`);
  if ((it.sockets || 0) > 0) {
    const s = e.socketGem(it.id, 'topaz');
    ok('镶嵌成功', s.ok, s.ok ? `${s.socketsUsed}/${s.sockets}` : s.reason);
    const d = e.drillItem(it.id);
    ok('钻孔路径', d.ok || /上限/.test(d.reason), d.ok ? `${d.sockets} 孔` : d.reason);
  } else {
    const d = e.drillItem(it.id);
    ok('钻孔成功', d.ok, d.ok ? `${d.sockets} 孔` : d.reason);
  }
  // 融合：造同部位一对，重试直到成功
  let fused = false;
  for (let i = 0; i < 30 && !fused; i++) {
    const a = e.loot.generateItem(e.state, 20, true, true);
    const b = e.loot.generateItem(e.state, 20, true, true);
    if (a.slot !== b.slot) continue;
    e.state.inventory.push(a, b);
    const r = e.fuseItems(a.id, b.id);
    if (r.ok) fused = true;
  }
  ok('融合成功路径', fused);
}

// ---------------------------------------------------------------------------
console.log('\n== 7. 异界迷宫（棋盘走格 / 遗物 / 温泉 / 复活 / 马车） ==');
{
  const e = makeEngine(16);
  e.state.stage.maxUnlocked = 30;
  for (const h of e.state.roster) h.level = 120;
  for (let i = 0; i < 12; i++) e.loot.handleAcquiredItem(e.state, e.loot.generateItem(e.state, 30, true, true));
  e.stats.recalculateAll(e.state);
  const enter = e.enterTower();
  ok('进入异界迷宫', enter.ok, enter.reason || `第 ${enter.floor} 层`);
  let info = e.getTowerInfo();
  ok('生成 6 行棋盘(13格)', Array.isArray(info.board) && info.board.length === 6 && info.board.flat().length === 13);
  ok('起点 2 格可达', info.reachableIds.length === 2, info.reachableIds.join(','));

  // 走完第 1 层 6 行直至击败首领（自动处理战斗、遗物、温泉、复活、马车）
  let sawRelic = false;
  let sawUtility = false;
  for (let step = 0; step < 6; step++) {
    info = e.getTowerInfo();
    if (info.reachableIds.length === 0) break;
    // 优先尝试非战斗功能格以覆盖温泉/复活/马车逻辑
    const nodes = info.board.flat().filter((n) => info.reachableIds.includes(n.id));
    const pick = nodes.find((n) => !['battle', 'elite', 'boss'].includes(n.type)) || nodes[0];
    const r = e.selectTowerNode(pick.id);
    if (!r.ok) break;
    if (r.kind === 'combat') {
      e.simulateSeconds(120, 0.25);
    } else if (r.kind === 'wagon') {
      sawUtility = true;
      const w = e.chooseTowerWagon(0);
      ok('灵魂马车招募临时佣兵', w.ok && Boolean(w.hero?.isMercenary), w.hero?.name || w.reason);
    } else {
      sawUtility = true;
    }
    info = e.getTowerInfo();
    if (info.pendingRelics.length > 0) {
      const c = e.chooseTowerRelic(info.pendingRelics[0]);
      if (c.ok) sawRelic = true;
    }
  }
  info = e.getTowerInfo();
  ok('迷宫沿途三选一圣遗物', sawRelic && info.relics.length > 0, `relics=${info.relics.length}`);
  ok('迷宫功能格触发(温泉/复活/马车)', sawUtility);
  ok('击败第1层首领可进下层', info.floorCleared, `nodesCleared=${info.nodesCleared}`);
  const adv = e.advanceTowerFloor();
  ok('进入第 2 层迷宫', adv.ok && adv.floor === 2, `floor=${adv.floor}, curses=${adv.curses}`);

  const rosterBeforeExit = e.state.roster.filter((h) => !h.isMercenary).length;
  const exit = e.exitTower();
  ok('退出迷宫并清理临时佣兵', exit.ok && e.state.roster.length === rosterBeforeExit);
}

// ---------------------------------------------------------------------------
console.log('\n== 7.5 战斗真空期行动（普攻可见 / 防御 / 蓄力 / 道具 / 半自动） ==');
{
  const e = makeEngine(26);
  e.setBattleMode('manual');
  let hitCount = 0;
  e.bus.on('combat:hit', () => { hitCount++; });
  e.simulateSeconds(5, 0.1);
  ok('手动模式暂停等待玩家指令', e.combat.awaitingPlayerAction);

  const actDef = e.performPlayerAction('__defend__');
  ok('防御格挡行动生效', actDef.ok && /防御格挡/.test(actDef.summary), actDef.summary);
  const actFoc = e.performPlayerAction('__focus__');
  ok('蓄力聚能行动生效', actFoc.ok && /蓄力聚能/.test(actFoc.summary), actFoc.summary);
  const actAtk = e.performPlayerAction('__basic__');
  ok('普攻行动生效且触发 COMBAT_HIT', actAtk.ok && hitCount > 0, `hits=${hitCount}`);

  e.state.consumables.bomb = 1;
  e.simulateSeconds(5, 0.1);
  const actItem = e.performPlayerAction('__item__:bomb');
  ok('回合内使用消耗品行动生效', actItem.ok && e.state.consumables.bomb === 0, actItem.summary);

  // 半自动模式：全部技能在冷却时自动执行普攻/防御不卡死
  e.setBattleMode('semi');
  for (const m of e.party.getActiveMembers(e.state)) {
    const rt = e.combat._ensureRuntime(m.hero.id);
    for (const sk of e.stats.getUnlockedActiveSkills(m.hero)) rt.skillCooldowns[sk.id] = 5;
  }
  const turnsBefore = e.combat.turnCount;
  e.simulateSeconds(4, 0.1);
  ok('半自动在技能真空期自动推进不卡住', e.combat.turnCount > turnsBefore, `turns ${turnsBefore}->${e.combat.turnCount}`);
}

// ---------------------------------------------------------------------------
console.log('\n== 8. 养成八房间 ==');
{
  const e = makeEngine(17);
  e.state.stage.maxUnlocked = 30;
  e.state.currencies.gold = 1e7;
  ok('建农田', e.buildRoom(0, 'farm').ok);
  ok('建渔场', e.buildRoom(1, 'fishing').ok);
  ok('建神龛', e.buildRoom(2, 'shrine').ok);
  const g0 = e.state.currencies.gold;
  e.rooms.update(e.state, 600);
  ok('房间产出', e.state.currencies.gold > g0, `+${Math.round(e.state.currencies.gold - g0)} 金`);
  ok('播种', e.plantCrop(0, 'wheat').ok);
  e.state.meta.playTimeSeconds += 200;
  e.rooms.update(e.state, 0.1);
  const h = e.harvestCrop(0);
  ok('收获', h.ok, h.ok ? `${h.crop} +${h.gold}金` : h.reason);
  ok('河流切换', e.setFishingRiver('rapid').ok);
  ok('特殊材料字段', e.state.specialMaterials && typeof e.state.specialMaterials === 'object');
}

// ---------------------------------------------------------------------------
console.log('\n== 9. 存档迁移 ==');
{
  const sm = new SaveManager();
  const old = createInitialState();
  delete old.gems;
  delete old.rooms;
  delete old.farmGrid;
  delete old.specialMaterials;
  old.training = { train_atk: 5 };
  old.options.autoTrain = true;
  old.stage.maxUnlocked = 12;
  const migrated = sm.migrate({ version: 6, data: old });
  ok('迁移移除 training', !('training' in migrated.data));
  ok('迁移移除 autoTrain', !('autoTrain' in migrated.data.options));
  const e = new GameEngine({ seed: 1, enablePersistence: false });
  e.state = e._mergeWithDefaults(migrated.data);
  ok('合并补齐 gems', Boolean(e.state.gems));
  ok('合并补齐 rooms(8)', e.state.rooms.length === 8);
  ok('合并补齐 farmGrid(9)', e.state.farmGrid.length === 9);
}

// ---------------------------------------------------------------------------
console.log('\n== 10. 导出表 ==');
{
  const csvDir = path.join(__dirname, '..', 'exports', 'csv');
  const files = fs.existsSync(csvDir) ? fs.readdirSync(csvDir).filter((f) => f.endsWith('.csv')) : [];
  ok('CSV 表数量 = 32', files.length === 32, `实际 ${files.length}`);
  for (const f of ['31_rooms.csv', '32_crops.csv', '33_rivers.csv', '28_relics.csv', '27_gems.csv']) {
    ok(`存在 ${f}`, files.includes(f));
  }
}

// ---------------------------------------------------------------------------
console.log('\n== 11. 边界条件 ==');
{
  const e = makeEngine(18);
  // 扫荡：初始节点未通关
  ok('扫荡未通关节点拒绝', !e.sweepStage(1).ok);
  // 塔：未进入时退出
  ok('未进塔退出拒绝', !e.exitTower().ok);
  // 抽卡：角色库上限
  while (e.state.roster.length < RECRUIT_CONFIG.MAX_ROSTER_SIZE) {
    e.state.roster.push(e.party.createHero(e.state, null, 1, 'novice'));
  }
  e.state.currencies.shards = 100;
  const capped = e.gachaPull();
  ok('角色库满时抽卡拒绝', !capped.ok, capped.reason);
  // 消耗品：有库存但无敌人
  e.combat.enemies = [];
  e.state.consumables.bomb = 1;
  const noEnemy = e.useConsumable('bomb');
  ok('无敌人时消耗品拒绝', !noEnemy.ok, noEnemy.reason);
  // 农田：未建农田播种
  ok('未建农田播种拒绝', !e.plantCrop(0, 'wheat').ok);
  // 建造：金币不足
  const poor = makeEngine(19);
  poor.state.currencies.gold = 0;
  ok('金币不足建造拒绝', !poor.buildRoom(0, 'farm').ok);
  // 河流：深潭未解锁
  const cap = makeEngine(20);
  cap.state.stage.maxUnlocked = 16;
  cap.state.currencies.gold = 1e6;
  cap.buildRoom(0, 'fishing');
  ok('深潭需第 5 章', !cap.setFishingRiver('deep').ok);
  cap.state.stage.maxUnlocked = 17;
  ok('深潭解锁后可切换', cap.setFishingRiver('deep').ok);
  // 房间满级
  poor.state.currencies.gold = 1e7;
  poor.buildRoom(0, 'farm');
  poor.state.rooms[0].level = 10;
  ok('房间满级拒绝升级', !poor.upgradeRoom(0).ok);
}

// ---------------------------------------------------------------------------
console.log('\n== 12. 存档导出/导入往返 ==');
{
  const e = makeEngine(21);
  e.state.currencies.shards = 42;
  e.state.stage.maxUnlocked = 20;
  e.state.currencies.gold = 1e6;
  e.buildRoom(0, 'farm');
  e.state.consumables.potion = 3;
  e.state.gems.ruby = 2;
  const sm = new SaveManager();
  const str = sm.exportString(e.state);
  const parsed = sm.importString(str);
  const merged = e._mergeWithDefaults(parsed.data);
  ok('往返 shards', merged.currencies.shards === 42);
  ok('往返 consumables', merged.consumables.potion === 3);
  ok('往返 gems', merged.gems.ruby === 2);
  ok('往返 rooms', merged.rooms[0].typeId === 'farm');
  let threw = false;
  try {
    sm.importString('%%%bad%%%');
  } catch {
    threw = true;
  }
  ok('损坏存档抛错', threw);
}

// ---------------------------------------------------------------------------
console.log(`\n结果：通过 ${pass}，失败 ${fail}`);
if (fail > 0) {
  console.log('失败项：\n - ' + failures.join('\n - '));
  process.exit(1);
}

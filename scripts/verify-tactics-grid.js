import {setup} from '../src/systems/FieldCombat.js';
import {fieldPreview as preview} from '../src/systems/BattleGrid.js';
import {setRouteCore} from '../src/data/routes.js';
import assert from 'node:assert/strict';
import { GameEngine } from '../src/GameEngine.js';
import { FORMATION_SLOTS } from '../src/data/classes.js';
import { SKILLS_MAP } from '../src/data/skills.js';
import { getEffectiveSkillForHero } from '../src/data/skillTrees.js';
import { resolveSkillTargets } from '../src/systems/BattleEffects.js';
import { knightTargets } from '../src/systems/KnightCombat.js';
import {
  GRID_ROWS,
  GRID_COLS,
  ALLY_START_ROWS,
  ENEMY_START_ROWS,
  NEUTRAL_ROWS,
  ALLY_FACING,
  ENEMY_FACING,
  COLLISION_STATUS_ID,
  shapeCells,
  cellKey,
  inBounds,
  manhattan,
  collectUnits,
  getMovableCells,
  moveUnit,
  resolveDisplacement,
  previewDisplacement,
  resolveHeroGridTargets,
  getGridShapeSpec,
  getGridEffectsForSkill,
  alliesBehindCaster,
  isPreviewDragSkill,
} from '../src/systems/BattleGrid.js';

let checks = 0;
function check(name, cond) {
  assert.ok(cond, name);
  checks++;
}

function make(core = 'sk_iron', elite = true, advance = false) {
  const eng = new GameEngine({ seed: 260, enablePersistence: false, campaign: true });
  eng.init();
  const state = eng.state;
  const h = state.roster.find((a) => a.characterId === 'shield_knight');
  h.level = 50;
  h.knightCore = core;
  eng.party.onHeroLevelUp(h);
  for (const a of state.roster) if (a !== h) a.level = 40;
  eng.stats.recalculateAll(state);
  eng.setBattleMode('manual');
  state.stage.maxUnlocked = Math.max(Number(state.stage.maxUnlocked) || 1, 4);
  eng.challengeNode(4);
  const c = eng.combat;
  if (advance) {
    for (let i = 0; i < 80 && !c.awaitingPlayerAction; i++) eng.combat.update(state, 0.25);
  }
  const members = eng.party.getActiveMembers(state);
  const m = members.find((a) => a.hero.id === h.id);
  const stats = (a) => eng.stats.getHeroStats(a.hero.id);
  const rt = (a) => c._ensureRuntime(a.hero.id);
  for (const a of members) a.hero.hp = stats(a).maxHp;
  return { eng, state, c, h, m, members, stats, rt };
}

function setEnemyLayout(c, cells) {
  c.enemies.forEach((e, i) => {
    const cell = cells[i] || cells[cells.length - 1];
    e.gridRow = cell[0];
    e.gridCol = cell[1];
    e.facing = ENEMY_FACING;
    e.hp = Math.max(e.maxHp, 99999);
    e.maxHp = Math.max(e.maxHp, 99999);
    e.def = 0;
    e.magicDef = 0;
    e.alive = true;
  });
}

function setHeroCell(c, member, row, col) {
  const r = c._ensureRuntime(member.hero.id);
  r.gridRow = row;
  r.gridCol = col;
  r.facing = ALLY_FACING;
}

function castHero(eng, member, skillId, targetUid = null) {
  const state = eng.state;
  const c = eng.combat;
  member.hero.equippedActiveIds = [skillId];
  const sk = getEffectiveSkillForHero(member.hero, SKILLS_MAP[skillId]);
  const stats = eng.stats.getHeroStats(member.hero.id);
  const rt = c._ensureRuntime(member.hero.id);
  rt.skillCooldowns = {};
  return c._tryCastHeroSkill(state, member, stats, sk, eng.party.getActiveMembers(state), targetUid);
}

// ============================================================================
// 1. 6×5 竖屏网格、布阵区（敌上我下）与初始站位
// ============================================================================
check('行列数为 6×5', GRID_ROWS === 6 && GRID_COLS === 5);
check('布阵区 row0-1 敌方 / row2-3 中立 / row4-5 我方', ENEMY_START_ROWS.join() === '0,1' && NEUTRAL_ROWS.join() === '2,3' && ALLY_START_ROWS.join() === '4,5');
{
  const { eng, c, members } = make();
  const units = collectUnits(c, members);
  check('初始单位全部在棋盘内', units.every((u) => inBounds(u.row, u.col)));
  check('初始格子不重叠', new Set(units.map((u) => cellKey(u.row, u.col))).size === units.length);
  check('敌方初始 row 0..1（上方）', units.filter((u) => u.side === 'enemy').every((u) => u.row <= 1));
  check('我方初始 row 4..5（下方）', units.filter((u) => u.side === 'hero').every((u) => u.row >= 4));
  check('中立 row 2..3 开局为空', units.every((u) => !NEUTRAL_ROWS.includes(u.row)));
  check('我方朝上 -1 / 敌方朝下 +1', units.filter((u) => u.side === 'hero').every((u) => u.facing === -1) && units.filter((u) => u.side === 'enemy').every((u) => u.facing === 1));
  check('旧 0..8 格位仍唯一保留（兼容阵型/旧测试）', new Set(c.enemies.map((e) => e.gridIndex)).size === c.enemies.length && c.enemies.every((e) => e.gridIndex >= 0 && e.gridIndex <= 8));
  const snap = eng.getSnapshot();
  check('快照携带 6×5 grid 与单位坐标', snap.grid.rows === 6 && snap.grid.cols === 5 && snap.grid.units.length === units.length);
  check('快照 activeSlots 带 gridRow/gridCol', snap.activeSlots.filter((s) => s.hero).every((s) => Number.isInteger(s.gridRow) && Number.isInteger(s.gridCol)));
  check('快照 enemies 带 gridRow/gridCol', snap.enemies.every((e) => Number.isInteger(e.gridRow) && Number.isInteger(e.gridCol)));
  check('快照 tactical 初始化（尚未轮到玩家）', snap.tactical && snap.tactical.turnPhase === 'idle' && snap.tactical.canMove === false);
  for (let i = 0; i < 80 && !c.awaitingPlayerAction; i++) eng.combat.update(eng.state, 0.25);
  const snapMove = eng.getSnapshot();
  check('轮到玩家手动回合时进入 move 阶段并高亮相邻空格', snapMove.tactical.turnPhase === 'move' && snapMove.tactical.canMove === true && snapMove.tactical.movableCells.length > 0);
}

// ============================================================================
// 2. 标准范围形状（纯函数，6×5 竖屏对峙）
// ============================================================================
{
  const center = { row: 2, col: 2 };
  const cross = shapeCells('cross', center);
  check('十字 = 目标格 + 上下左右 4 格', cross.length === 5 && cross.some((c) => c.row === 1 && c.col === 2) && cross.some((c) => c.row === 3 && c.col === 2) && cross.some((c) => c.row === 2 && c.col === 1) && cross.some((c) => c.row === 2 && c.col === 3));
  const square = shapeCells('square', center);
  check('九宫格 = 中心 3×3', square.length === 9 && square.every((c) => Math.abs(c.row - 2) <= 1 && Math.abs(c.col - 2) <= 1));
  check('九宫格在边缘裁切', shapeCells('square', { row: 0, col: 0 }).length === 4);
  const row = shapeCells('row', center);
  check('整行（横排）5 格', row.length === 5 && row.every((c) => c.row === 2));
  const col = shapeCells('column', center);
  check('整列（纵列）6 格', col.length === 6 && col.every((c) => c.col === 2));
  const front = shapeCells('front', { row: 4, col: 2 }, { facing: ALLY_FACING, steps: 2, sameRow: true });
  check('我方正面同列 2 格（向上）', front.length === 2 && front.every((c) => c.col === 2) && front.map((c) => c.row).join() === '3,2');
  const behind = shapeCells('behind', { row: 3, col: 2 }, { facing: ALLY_FACING, steps: 2, sameRow: true });
  check('我方身后同列 2 格（向下）', behind.length === 2 && behind.every((c) => c.col === 2) && behind.map((c) => c.row).join() === '4,5');
  const frontBand = shapeCells('front', { row: 4, col: 2 }, { facing: ALLY_FACING, steps: 2, sameRow: false });
  check('我方正面整排带（前方 2 排共 10 格）', frontBand.length === 10 && frontBand.every((c) => c.row === 3 || c.row === 2));
  check('正面/身后受朝向反向', shapeCells('front', { row: 1, col: 2 }, { facing: ENEMY_FACING, steps: 1 }).every((c) => c.row === 2) && shapeCells('behind', { row: 4, col: 2 }, { facing: ALLY_FACING, steps: 1 }).every((c) => c.row === 5));
}

// ============================================================================
// 3. 范围规则映射：旧 targetType → 标准形状；远程射程 +1
// ============================================================================
{
  const sk = (id) => SKILLS_MAP[id];
  check('sk_s3 圣光爆破 → 十字', getGridShapeSpec(sk('sk_s3')).shape === 'cross');
  check('sk_g1 圣光冲击 → 身前 1×3 格', getGridShapeSpec(sk('sk_g1')).shape === 'front_1x3');
  check('火雨九宫格与火墙横排',getGridShapeSpec(sk('fl_i3')).shape==='square'&&getGridShapeSpec(sk('fl_s1')).shape==='wall');
  check('暗流可选行列',getGridShapeSpec(sk('td_t3')).shape==='lane');
  check('海神之泉菱形',getGridShapeSpec(sk('td_s4')).shape==='diamond');


  check('tm_a2 连锁闪电 → 九宫格', getGridShapeSpec(sk('tm_a2')).shape === 'square');
  check('sa_t4 终极一击 → 身前半圈 5 格', getGridShapeSpec(sk('sa_t4')).shape === 'front_arc');
  check('sa_c4 影杀 → 横排 1×3 格', getGridShapeSpec(sk('sa_c4')).shape === 'row_1x3');
  check('天崩地裂正前方',getGridShapeSpec(sk('wc_t4')).shape==='forward');
  check('近战、法术、连锁与全图射程',getGridShapeSpec(sk('sk_s1')).range===2&&getGridShapeSpec(sk('wc_b1')).range===1&&getGridShapeSpec(sk('fl_i1')).range===3&&getGridShapeSpec(sk('tm_a2')).range===6&&getGridShapeSpec(sk('sa_t1')).rangeMetric==='chebyshev'&&getGridShapeSpec(sk('td_t4')).range===Infinity);
  check('位移技能表', ['fl_b3','gd_w2','td_s1'].every(id=>getGridEffectsForSkill(id).length));
  check('炎爆、踢击击退，水鞭牵引',getGridEffectsForSkill('fl_b3')[0].mode==='push'&&getGridEffectsForSkill('gd_w2')[0].mode==='push'&&getGridEffectsForSkill('td_s1')[0].mode==='pull');

}

// ============================================================================
// 4. 实际技能目标解析（6×5 竖屏网格）
// ============================================================================
{
  const { eng, c, h, m, members } = make();
  // 敌方：row1 前排 (1,1)(1,2)(1,3) + row0 后排 (0,2)(0,4)(0,0)
  setEnemyLayout(c, [[1, 1], [1, 2], [1, 3], [0, 2], [0, 4], [0, 0]]);
  setHeroCell(c, m, 3, 2);
  const enemies = c.enemies;
  const target = enemies[1]; // (1,2)
  const byId = (ids) => ids.map((id) => enemies.find((e) => e.uid === id));
  const resolve = (skillId, member, targetUid = target.uid) => resolveSkillTargets(c, member, getEffectiveSkillForHero(member.hero, SKILLS_MAP[skillId]), members, targetUid);

  // 十字范围解析（以 (1,2) 为中心命中目标+上下左右共 4 敌）
  const crossGrid = resolveHeroGridTargets(c, members, m, SKILLS_MAP.sk_s3, target.uid);
  const crossTargets = crossGrid.targets.map((u) => u.ref);
  check('sk_s3 以目标为中心命中十字：目标+上下左右', crossGrid.shape === 'cross' && crossTargets.length === 4 && byId([enemies[0].uid, enemies[1].uid, enemies[2].uid, enemies[3].uid]).every((e) => crossTargets.includes(e)));
  check('sk_s3 不命中十字外的敌人', !crossTargets.includes(enemies[4]) && !crossTargets.includes(enemies[5]));

  // 身前 1×3 格解析（骑士在 (2,2) 面向敌方，命中 row 1 col 1,2,3 共 3 敌）
  setHeroCell(c, m, 2, 2);
  const front3 = resolve('sk_g1', m);
  check('sk_g1 圣光冲击命中正前方 1×3 格敌人', front3.shape === 'front_1x3' && front3.targets.length === 3 && byId([enemies[0].uid, enemies[1].uid, enemies[2].uid]).every((e) => front3.targets.includes(e)));
  setHeroCell(c, m, 3, 2);

  const lane=axis=>preview(c,members,m,SKILLS_MAP.td_t3,{row:1,col:2,axis});
  check('整行命中三名敌人',lane('row').targets.length===3&&lane('row').areaCells.length===5);

  // 用临时施法者验证 九宫格 / 整列 / 正面整排 / 后排单体
  const fakeMember = (id, characterId, classId, rowPos, colPos) => {
    c.heroRuntime[id] = { ...(c.heroRuntime[id] || {}), heroId: id, gridRow: rowPos, gridCol: colPos, facing: ALLY_FACING, moveUsed: false, skillCooldowns: {} };
    return { hero: { id, characterId, classId, name: id, alive: true, level: 50, equippedActiveIds: [] }, slotIndex: 8 };
  };
  const quad = fakeMember('fake_tm', 'thunder_mage', 'thunder_mage', 4, 2);
  const quadRes = resolveSkillTargets(c, quad, getEffectiveSkillForHero(quad.hero, SKILLS_MAP.tm_a2), [...members, quad], target.uid);
  check('tm_a2 连锁闪电 = 目标周围 3×3 九宫格', quadRes.shape === 'square' && quadRes.targets.length === 4 && quadRes.cells.length === 9);

  check('整列贯穿前后排',lane('column').targets.length===2&&lane('column').areaCells.length===6);
  check('正前方三排覆盖',preview(c,members,m,SKILLS_MAP.wc_t4).targets.length===4);

  const arcCaster = fakeMember('fake_sa', 'shadow_assassin', 'shadow_assassin', 2, 2);
  const arcRes = resolveSkillTargets(c, arcCaster, getEffectiveSkillForHero(arcCaster.hero, SKILLS_MAP.sa_t4), [...members, arcCaster], null);
  check('sa_t4 终极一击 = 身前半圈 5 格命中敌方前排', arcRes.shape === 'front_arc' && arcRes.cells.length === 5 && arcRes.targets.length === 3);
}

// ============================================================================
// 5. 轻位移与碰撞（6×5 纵向为主轴）
// ============================================================================
{
  const { c, members, eng, m } = make();
  setEnemyLayout(c, [[1, 2], [0, 2], [1, 3], [0, 4], [1, 4], [0, 0]]);
  setHeroCell(c, m, 3, 2);
  const units = () => collectUnits(c, members);
  const e0 = c.enemies[0]; // (1,2)
  const e1 = c.enemies[1]; // (0,2)
  // dryRun：向上推 e0 被后排 e1 挡 -> 不修改坐标
  const before = JSON.stringify(units().map((u) => [u.side, u.id, u.row, u.col]));
  const dry = previewDisplacement(c, members, { actorSide: 'hero', actorId: m.hero.id, targetSide: 'enemy', targetId: e0.uid, mode: 'push', distance: 1, direction: 'away' });
  check('dryRun 返回碰撞与阻挡者', dry.ok && dry.collided && dry.collided.blocker?.id === e1.uid);
  check('dryRun 不修改真实坐标', JSON.stringify(units().map((u) => [u.side, u.id, u.row, u.col])) === before);
  check('击退被单位挡住时停在碰撞前', dry.moved.length === 0 && dry.displaced.to.row === 1 && dry.displaced.to.col === 2);

  // 实际击退：e0 向上撞 e1
  const push = resolveDisplacement(c, members, { actorSide: 'hero', actorId: m.hero.id, targetSide: 'enemy', targetId: e0.uid, mode: 'push', distance: 1, direction: 'away' });
  check('击退撞人：位移停在原格', push.ok && push.collided && push.collided.blocker.id === e1.uid && e0.gridRow === 1 && e0.gridCol === 2);
  check('击退撞人：不重叠', new Set(units().map((u) => cellKey(u.row, u.col))).size === units().length);

  // 击退到空格（向上推入 row 0）
  setEnemyLayout(c, [[1, 2], [0, 4], [1, 3], [0, 3], [1, 4], [0, 0]]);
  const pushFree = resolveDisplacement(c, members, { actorSide: 'hero', actorId: m.hero.id, targetSide: 'enemy', targetId: e0.uid, mode: 'push', distance: 1, direction: 'away' });
  check('击退到空格：向上移动到 row 0', pushFree.ok && !pushFree.collided && e0.gridRow === 0 && e0.gridCol === 2);
  // 撞顶墙（row 0 再向上推 -> 撞墙）
  const wall = resolveDisplacement(c, members, { actorSide: 'hero', actorId: m.hero.id, targetSide: 'enemy', targetId: e0.uid, mode: 'push', distance: 2, direction: 'away' });
  check('击退撞墙：停在前一格并记录 wall', wall.ok && wall.collided && wall.collided.wall === true && e0.gridRow === 0);

  // 拉拽：把 e0 从 (0,2) 向下拉向 (4,2)
  setHeroCell(c, m, 4, 2);
  setEnemyLayout(c, [[0, 2], [0, 4], [1, 3], [0, 3], [1, 4], [0, 0]]);
  const pull = resolveDisplacement(c, members, { actorSide: 'hero', actorId: m.hero.id, targetSide: 'enemy', targetId: e0.uid, mode: 'pull', distance: 2, direction: 'toward' });
  check('拉拽沿目标→施法者方向逐格下拉', pull.ok && e0.gridRow === 2 && e0.gridCol === 2);
  // 冲锋：从 (4,2) 向上冲向 (0,2)
  setHeroCell(c, m, 4, 2);
  setEnemyLayout(c, [[0, 2], [0, 4], [1, 3], [0, 3], [1, 4], [0, 0]]);
  const charge = resolveDisplacement(c, members, { actorSide: 'hero', actorId: m.hero.id, targetSide: 'enemy', targetId: e0.uid, mode: 'charge', distance: 2, direction: 'toward' });
  check('冲锋：施法者向上向目标移动 2 格', charge.ok && c.heroRuntime[m.hero.id].gridRow === 2 && c.heroRuntime[m.hero.id].gridCol === 2);
  check('冲锋未撞到时无碰撞', charge.collided === null);
  // 冲锋撞人（目标相邻）
  setHeroCell(c, m, 2, 2);
  c.enemies[0].gridRow = 1; c.enemies[0].gridCol = 2;
  const chargeHit = resolveDisplacement(c, members, { actorSide: 'hero', actorId: m.hero.id, targetSide: 'enemy', targetId: e0.uid, mode: 'charge', distance: 1, direction: 'toward' });
  check('冲锋到目标面前被目标挡住（碰撞）', chargeHit.ok && chargeHit.collided && chargeHit.collided.blocker.id === e0.uid && c.heroRuntime[m.hero.id].gridRow === 2);
  // 换位
  setHeroCell(c, m, 4, 2);
  setEnemyLayout(c, [[0, 2], [0, 4], [1, 3], [0, 3], [1, 4], [0, 0]]);
  const actorPos = { row: c.heroRuntime[m.hero.id].gridRow, col: c.heroRuntime[m.hero.id].gridCol };
  const swap = resolveDisplacement(c, members, { actorSide: 'hero', actorId: m.hero.id, targetSide: 'enemy', targetId: e0.uid, mode: 'swap' });
  check('换位：双方交换坐标且不碰撞', swap.ok && c.heroRuntime[m.hero.id].gridRow === 0 && c.heroRuntime[m.hero.id].gridCol === 2 && e0.gridRow === actorPos.row && e0.gridCol === actorPos.col && swap.collided === null);
}

// ============================================================================
// 6. 相邻移动：校验、占用、手动移动不结束回合
// ============================================================================
{
  const { eng, c, state, h, m, members, rt } = make('sk_iron', true, true);
  h.equippedActiveIds = ['sk_a1', 'sk_a2', 'sk_a4', 'sk_a3'];
  c.activeTurnActor = { side: 'hero', id: h.id, name: h.name };
  c._activeActorTurnStarted = false;
  c.awaitingPlayerAction = true;
  rt(m).moveUsed = false;
  const units = collectUnits(c, members);
  const hero = units.find((u) => u.id === h.id);
  const moves = getMovableCells(c, members, 'hero', h.id);
  check('可移动格 = 相邻四向空格', moves.length > 0 && moves.every((x) => manhattan(x, hero) === 1 && !units.some((u) => u.row === x.row && u.col === x.col)));
  check('不能原地不动 / 越界 / 跳格移动', !moveUnit(c, members, 'hero', h.id, hero.row, hero.col).ok && !moveUnit(c, members, 'hero', h.id, -1, 0).ok && !moveUnit(c, members, 'hero', h.id, hero.row, hero.col + 2).ok);
  const occupied = units.find((u) => u.side === 'hero' && u.id !== h.id);
  const toOccupied = moveUnit(c, members, 'hero', h.id, occupied.row, occupied.col);
  check('目标格已有单位时移动失败', toOccupied.ok === false);
  const snap = eng.getSnapshot();
  check('手动等待时快照给出 movableCells', snap.tactical.canMove === true && snap.tactical.movableCells.length === moves.length);
  const targetCell = moves[0];
  const res = eng.moveActiveHero(targetCell.row, targetCell.col);
  check('手动移动成功且不结束行动', res.ok && c.awaitingPlayerAction === true && eng.getSnapshot().tactical.moveUsed === true);
  check('移动后坐标已更新', c.heroRuntime[h.id].gridRow === targetCell.row && c.heroRuntime[h.id].gridCol === targetCell.col);
  const secondMove = eng.moveActiveHero(moves[1]?.row ?? targetCell.row + 1, moves[1]?.col ?? targetCell.col);
  check('每回合只能免费移动 1 次', secondMove.ok === false && /已移动/.test(secondMove.reason || ''));
  const movesAfter = eng.getSnapshot().tactical.movableCells;
  check('移动后不再高亮可移动格', movesAfter.length === 0);
  const basic = eng.performPlayerAction('__basic__', c.enemies.find((e) => e.alive)?.uid);
  check('移动后仍可正常行动并结束回合', basic.ok === true);
}

// ============================================================================
// 7. 自动移动（我方近战 / 敌方近战）与邻接占用
// ============================================================================
{
  const eng = new GameEngine({ seed: 31, enablePersistence: false, campaign: true });
  eng.init();
  const state = eng.state;
  const h = state.roster.find((a) => a.characterId === 'shield_knight');
  h.level = 40;
  eng.party.onHeroLevelUp(h);
  eng.stats.recalculateAll(state);
  state.stage.maxUnlocked = Math.max(Number(state.stage.maxUnlocked) || 1, 4);
  eng.challengeNode(4);
  const before = collectUnits(eng.combat, eng.party.getActiveMembers(state)).map((u) => [u.side, u.id, u.row, u.col]);
  for (let i = 0; i < 24; i++) eng.combat.update(state, 0.25);
  const after = collectUnits(eng.combat, eng.party.getActiveMembers(state));
  const events = eng.combat.gridEvents || [];
  check('自动战斗发生轻移动', events.some((e) => e.kind === 'move'));
  check('自动战斗发生我方近战轻移动', events.some((e) => e.kind === 'move' && e.side === 'hero'));
  check('自动战斗发生敌方轻移动', events.some((e) => e.kind === 'move' && e.side === 'enemy'));
  check('自动移动后无重叠、全部在棋盘内', new Set(after.map((u) => cellKey(u.row, u.col))).size === after.length && after.every((u) => inBounds(u.row, u.col)));
}

// ============================================================================
// 8. 技能位移 + 碰撞伤害 + 失衡（6×5 纵向真实战斗入口）
// ============================================================================
{
  const { eng, c, state, h, m, members, rt } = make();
  // 召入烈焰法师测试炎爆（fl_b3）击退 1 格 + 撞人/撞墙碰撞
  const fireHero=state.roster.find(h=>h.characterId==='flame_mage');
  setRouteCore(fireHero,'fl_b_core');


  eng.stats.recalculateAll(state);
  const fireMembers = eng.party.getActiveMembers(state);
  const fireM = fireMembers.find((x) => x.hero.id === fireHero.id);
  setEnemyLayout(c, [[1, 2], [0, 2], [0, 3], [0, 4], [1, 4], [0, 0]]);
  setHeroCell(c, fireM, 3, 2);
  const [e0, e1, e2] = c.enemies;
  const hp0 = e0.hp, hp1 = e1.hp, hp2 = e2.hp;
  setup(c,state,eng.party.getActiveMembers(state)); c._ensureRuntime(fireHero.id).movedThisTurn=true;
  rt(fireM).skillCooldowns = {};
  const cast = castHero(eng, fireM, 'fl_b3', e0.uid);
  check('炎爆冲击施放成功并触发击退事件', cast.ok && (c.gridEvents || []).some((e) => e.kind === 'push' && e.target?.id === e0.uid));
  check('击退撞人：目标与阻挡者均受碰撞伤害', e0.hp < hp0 && e1.hp < hp1);
  check('击退撞人：目标与阻挡者均附加失衡', c.statusSystem.hasStatus(e0.uid, COLLISION_STATUS_ID) && c.statusSystem.hasStatus(e1.uid, COLLISION_STATUS_ID));
  check('击退撞人：位置不重叠且停在碰撞前', e0.gridRow === 1 && e0.gridCol === 2 && e1.gridRow === 0 && e1.gridCol === 2);

  // 超出射程提示：hero 在 (3,2)，e2 在 (0,3) 曼哈顿距离 4 > 射程 2，应拒绝并提示距离不够
  setup(c,state,eng.party.getActiveMembers(state)); c._ensureRuntime(fireHero.id).movedThisTurn=true;
  rt(fireM).skillCooldowns = {};
  const outCast = castHero(eng, fireM, 'fl_b3', e2.uid);
  check('距离不够时拒绝释放并返回 target_out_of_range', outCast.ok === false && outCast.code === 'target_out_of_range' && /距离不够/.test(outCast.reason || ''));

  // 撞墙：hero 移动到 (2,3)（距 (0,3) 为 2 格射程内），向上击退 e2 -> 撞顶墙
  setHeroCell(c, fireM, 2, 3);
  setup(c,state,eng.party.getActiveMembers(state)); c._ensureRuntime(fireHero.id).movedThisTurn=true;
  rt(fireM).skillCooldowns = {};
  const hp2b = e2.hp;
  const castWall = castHero(eng, fireM, 'fl_b3', e2.uid);
  const wallEv = (c.gridEvents || []).filter((e) => e.kind === 'push' && e.target?.id === e2.uid).slice(-1)[0];
  check('击退撞墙事件带有 wall 标记', castWall.ok && wallEv?.collided?.wall === true);
  check('击退撞墙：目标受碰撞伤害并失衡', e2.hp < hp2b && c.statusSystem.hasStatus(e2.uid, COLLISION_STATUS_ID));
  check('碰撞后所有敌人仍唯一占格', new Set(collectUnits(c, fireMembers).filter((u) => u.side === 'enemy').map((u) => cellKey(u.row, u.col))).size === c.enemies.filter((e) => e.alive).length);
}

// 8b. 换位 / 冲锋 位移解析与暗影刺客瞬移背袭/闪现
{
  const { eng, c, h, m, members } = make();
  const a = members.find((x) => x.hero.characterId === 'shadow_assassin');
  setEnemyLayout(c, [[1, 2], [0, 2], [0, 3], [0, 4], [1, 4], [0, 0]]);
  setHeroCell(c, m, 4, 2);
  setHeroCell(c, a, 3, 2);
  const e0 = c.enemies[0]; // (1,2)
  const swapDisp = resolveDisplacement(c, members, { actorSide: 'hero', actorId: a.hero.id, targetSide: 'enemy', targetId: e0.uid, mode: 'swap' });
  check('swap 位移原子交换双方坐标', swapDisp.ok && c.heroRuntime[a.hero.id].gridRow === 1 && c.heroRuntime[a.hero.id].gridCol === 2 && e0.gridRow === 3 && e0.gridCol === 2);

  // 冲锋：向敌方接近 1 格
  setHeroCell(c, a, 4, 1);
  setEnemyLayout(c, [[1, 1], [0, 2], [0, 3], [0, 4], [1, 4], [0, 0]]);
  const chargeDisp = resolveDisplacement(c, members, { actorSide: 'hero', actorId: a.hero.id, targetSide: 'enemy', targetId: c.enemies[0].uid, mode: 'charge', distance: 1, direction: 'toward' });
  check('charge 位移向前移动 1 格且落点不重叠', chargeDisp.ok && c.heroRuntime[a.hero.id].gridRow === 3 && c.heroRuntime[a.hero.id].gridCol === 1 && collectUnits(c, members).every((u) => inBounds(u.row, u.col)));

  // 暗影刺客 sa_b3 暗影突击向前突进并命中十字
  setHeroCell(c, a, 5, 1);
  c.enemies.forEach((e) => { e.def = 0; e.magicDef = 0; e.hp = 99999; e.maxHp = 99999; });
  const hpBeforeDash = c.enemies[0].hp;
  const castDash = castHero(eng, a, 'sa_b3', c.enemies[0].uid);
  check('sa_b3 暗影突击触发突进事件并伤害落地十字敌人', castDash.ok && c.heroRuntime[a.hero.id].gridRow < 5 && c.enemies[0].hp < hpBeforeDash);
}

// 8c. 敌方施法者撞底墙/击退我方 → 我方碰撞伤害与失衡
{
  const { eng, c, h, m, members } = make();
  setEnemyLayout(c, [[1, 2], [0, 2], [0, 3], [0, 4], [1, 4], [0, 0]]);
  setHeroCell(c, m, 5, 2);
  const enemy = c.enemies[0];
  const hp = h.hp;
  const disp = resolveDisplacement(c, members, { actorSide: 'enemy', actorId: enemy.uid, targetSide: 'hero', targetId: h.id, mode: 'push', distance: 1, direction: 'away' });
  check('敌方推我方撞底墙：产生 wall 碰撞', disp.ok && disp.collided?.wall === true);
  const src = { side: 'enemy', id: enemy.uid, enemy };
  const dmg = c._applyGridCollision(eng.state, src, SKILLS_MAP.fl_b3, disp);
  check('我方被撞墙受到碰撞伤害并失衡', dmg > 0 && h.hp < hp && c.statusSystem.hasStatus(h.id, COLLISION_STATUS_ID));
  check('我方受到碰撞后仍存活（或正常处理）', h.alive === true);
}

// 8d. 碰撞伤害是固定比例（不走暴击/随机浮动）
{
  const { eng, c, h, m } = make();
  const e = c.enemies[0];
  e.maxHp = 1000; e.hp = 1000; e.shield = 0;
  const stats = eng.stats.getHeroStats(h.id);
  const expected = Math.max(1, Math.round(Math.max(stats.atk, stats.def) * 0.35));
  c._applyCollisionHit(eng.state, { side: 'hero', id: h.id, member: m, stats, enemy: null }, SKILLS_MAP.fl_b3, 'enemy', e.uid, expected);
  check('碰撞伤害取施法者 max(ATK,DEF) 的固定 35%', e.hp === 1000 - expected && expected > 0);
  check('碰撞固定伤害可正常击杀/保留护盾链路', e.alive === true || e.hp === 0);
}

// ============================================================================
// 9. 身后同列辅助函数 & 圣盾骑士选人
// ============================================================================
{
  const { c, h, m, members } = make();
  setHeroCell(c, m, 4, 2);
  const ally2 = members.find((x) => x.hero.id !== h.id);
  const others = members.filter((x) => x.hero.id !== h.id && x !== ally2);
  setHeroCell(c, ally2, 5, 2);
  others.forEach((x, i) => setHeroCell(c, x, 4, i === 0 ? 0 : 4));
  const behind = alliesBehindCaster(c, members, m, { steps: 2, sameRow: true });
  check('身后同列友方识别（骑士下方）', behind.length === 1 && behind[0].hero.id === ally2.hero.id);
  const targets = knightTargets(c, members, m, 'sk_g3');
  check('sk_g3 挺身而出仅选择其他存活队友', targets.length > 0 && targets.every((t) => t.hero.id !== h.id));
}

// ============================================================================
// 10. 瞄准预览：范围格、位移落点、碰撞；不修改状态
// ============================================================================
{
  const { eng, c, state, h, m, members, rt } = make('sk_aegis_core', true, true);
  setEnemyLayout(c, [[1, 2], [0, 2], [0, 3], [0, 4], [1, 4], [0, 0]]);
  setHeroCell(c, m, 3, 2);
  h.equippedActiveIds = ['sk_g1', 'sk_s1', 'sk_s2', 'sk_s4'];
  c.activeTurnActor = { side: 'hero', id: h.id, name: h.name };
  c._activeActorTurnStarted = false;
  c.awaitingPlayerAction = true;
  rt(m).moveUsed = false;
  rt(m).skillCooldowns = {};
  const before = JSON.stringify(collectUnits(c, members).map((u) => [u.id, u.row, u.col]));
  const preview = eng.getSkillPreview('sk_g1', c.enemies[0].uid);
  check('sk_g1 预览返回身前 1×3 格范围', preview.ok && preview.shape === 'front_1x3' && preview.areaCells.length === 3);
  check('预览不修改任何坐标/状态', JSON.stringify(collectUnits(c, members).map((u) => [u.id, u.row, u.col])) === before);

  // 用烈焰法师验证击退落点预览与超距提示
  const fireHero=state.roster.find(h=>h.characterId==='flame_mage');
  setRouteCore(fireHero,'fl_b_core');


  eng.stats.recalculateAll(state);
  const fireM = eng.party.getActiveMembers(state).find((x) => x.hero.id === fireHero.id);
  setHeroCell(c, fireM, 3, 2);
  setHeroCell(c, m, 4, 2);
  setup(c,state,eng.party.getActiveMembers(state)); c._ensureRuntime(fireHero.id).movedThisTurn=true;
  c.activeTurnActor = { side: 'hero', id: fireHero.id, name: fireHero.name };
  const single = eng.getSkillPreview('fl_b3', c.enemies[0].uid);
  check('fl_b3 预览包含击退落点与碰撞信息（e0 向上撞 e1）', single.ok && single.displacement && single.displacement.displaced && Array.isArray(single.displacement.path) && single.displacement.collided);
  const farPreview = eng.getSkillPreview('fl_b3', c.enemies[1].uid);
  check('fl_b3 对超出射程目标预览标注 targetInRange=false 与距离不够提示', farPreview.ok && farPreview.rangeInfo && farPreview.rangeInfo.targetInRange === false && /距离不够/.test(farPreview.rangeInfo.reason || ''));
  const snap = eng.getSnapshot();
  check('未选技能时快照不携带预览，可移动格仍在', !snap.tactical.preview && snap.tactical.movableCells.length > 0);
}

// ============================================================================
// 11. 失衡状态与快照
// ============================================================================
{
  const { eng, c, h, m } = make();
  setEnemyLayout(c, [[1, 2], [0, 2], [0, 3], [0, 4], [1, 4], [0, 0]]);
  setHeroCell(c, m, 3, 2);
  c.statusSystem.applyStatus(c.enemies[0], COLLISION_STATUS_ID, { guaranteed: true, duration: 1, sourceUnitId: h.id, targetStats: c.enemies[0] });
  check('失衡状态存在并持续 1 回合', c.statusSystem.hasStatus(c.enemies[0].uid, COLLISION_STATUS_ID));
  const snap = eng.getSnapshot();
  const enemySnap = snap.enemies.find((e) => e.uid === c.enemies[0].uid);
  const st = (enemySnap?.statuses || []).find((s) => s.statusId === COLLISION_STATUS_ID || s.id === COLLISION_STATUS_ID);
  check('失衡进入敌人快照状态列表', Boolean(st) && st.name === '失衡');
  const mods = c.statusSystem.getEffectiveModifiers(c.enemies[0].uid);
  check('失衡效果为造成伤害 -15% / 受到伤害 +10%', (mods.dmgDealtDownPct || 0) >= 0.15 && (mods.dmgTakenUpPct || 0) >= 0.1);
}

// ============================================================================
// 12. 移除九宫格站位加成 & 6×5 开局距离不够 -> 前移1步解锁施法
// ============================================================================
{
  check(
    '原九宫格 9 个位置均已清空属性/伤害/仇恨加成',
    FORMATION_SLOTS.length === 9 &&
      FORMATION_SLOTS.every(
        (s) => s.threatMul === 1 && s.dmgTakenMul === 1 && s.dmgDealtMul === 1 && (s.modifiers || []).length === 0
      )
  );

  const { eng, c, h, m, rt } = make('sk_aegis_core', true, true);
  // 6×5 开局：骑士在 (4,2)，敌前排在 (1,2) 距离 3 > 近战 2 格
  setEnemyLayout(c, [[1, 2], [0, 2], [0, 3], [0, 4], [1, 4], [0, 0]]);
  setHeroCell(c, m, 4, 2);
  h.equippedActiveIds = ['sk_s1', 'sk_s2', 'sk_s3', 'sk_s4'];
  c.activeTurnActor = { side: 'hero', id: h.id, name: h.name };
  c._activeActorTurnStarted = false;
  c.awaitingPlayerAction = true;
  rt(m).moveUsed = false;
  rt(m).skillCooldowns = {};

  const snapFar = eng.getSnapshot();
  const knightSlotFar = snapFar.activeSlots.find((s) => s.hero?.id === h.id);
  const stFar = knightSlotFar?.skillStates?.sk_s1;
  check('6×5 开局隔 2 行中立区时近战 skillStates 标出距离不够', stFar && stFar.ok === false && stFar.code === 'out_of_range' && /距离不够/.test(stFar.reason || ''));

  const failRes = eng.performPlayerAction('sk_s1', c.enemies[0].uid);
  check('距离不够施法失败时不消耗本回合移动与行动权', failRes.ok === false && failRes.code === 'out_of_range' && rt(m).moveUsed === false && c.awaitingPlayerAction === true);

  // 向上走 1 步进入中立区 (3,2) -> 距 (1,2) 恰好 2 格解锁！
  const mv = eng.moveActiveHero(3, 2);
  const snapNear = eng.getSnapshot();
  const stNear = snapNear.activeSlots.find((s) => s.hero?.id === h.id)?.skillStates?.sk_s1;
  check('向上移动 1 格进入中立区后近战技能解锁为可释放', mv.ok && stNear && stNear.ok === true && stNear.code === 'ready');
  const okCast = eng.performPlayerAction('sk_s1', c.enemies[0].uid);
  check('进入射程后正式施法成功', okCast.ok === true);
}

// ============================================================================
// 13. C3 混合双轨技能分类 & 撤回移动（Undo Move）
// ============================================================================
{
  check('纯单体无位移技能归为点击直发（isPreviewDragSkill=false）', !isPreviewDragSkill(SKILLS_MAP.td_m1) && !isPreviewDragSkill(SKILLS_MAP.sa_b1));
  check('范围或位移技能归为预览/拖拽双轨（isPreviewDragSkill=true）', isPreviewDragSkill(SKILLS_MAP.fl_b3) && isPreviewDragSkill(SKILLS_MAP.sk_s3) && isPreviewDragSkill(SKILLS_MAP.sa_c4) && isPreviewDragSkill(SKILLS_MAP.fl_i3));

  const { eng, c, h, m, rt } = make('sk_aegis_core', true, true);
  setEnemyLayout(c, [[1, 2], [0, 2], [0, 3], [0, 4], [1, 4], [0, 0]]);
  setHeroCell(c, m, 4, 2);
  c.activeTurnActor = { side: 'hero', id: h.id, name: h.name };
  c._activeActorTurnStarted = false;
  c.awaitingPlayerAction = true;
  rt(m).moveUsed = false;
  rt(m).moveFrom = null;

  const mv = eng.moveActiveHero(3, 2);
  const snapMoved = eng.getSnapshot();
  check('向上移动后快照开启 canUndoMove 并记录 moveFrom', mv.ok && snapMoved.tactical.canUndoMove === true && snapMoved.tactical.moveFrom?.row === 4 && snapMoved.tactical.moveFrom?.col === 2);

  const undo = eng.undoMoveActiveHero();
  const snapUndone = eng.getSnapshot();
  check('撤回移动后坐标还原且恢复本回合移动权', undo.ok && rt(m).gridRow === 4 && rt(m).gridCol === 2 && snapUndone.tactical.canMove === true && snapUndone.tactical.canUndoMove === false);

  const mvAgain = eng.moveActiveHero(3, 2);
  const act = eng.performPlayerAction('__basic__', c.enemies[0].uid);
  check('撤回后可重新移动并正常普攻结束回合', mvAgain.ok && act.ok);
}

console.log(`Tactics grid checks passed (${checks})`);

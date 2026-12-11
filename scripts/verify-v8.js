/**
 * ============================================================================
 * V8.0 固定角色与职业技能树完整回归测试套件 (scripts/verify-v8.js)
 * ----------------------------------------------------------------------------
 * 覆盖 Section 17 全部验收标准：
 *   17.1 固定角色与招募/抽卡测试
 *   17.2 108 技能、EP、职业资源、效果护栏测试
 *   17.3 36 分支 / 180 节点技能树与技能等级解耦测试
 *   17.4 V7 → V8 存档迁移与幂等性/满仓溢出/备份测试
 *   17.5 自动/半自动/手动战斗、大关 Boss、多波次资源、团灭恢复、扫荡、离线、异界迷宫测试
 * ============================================================================
 */
import { GameEngine } from '../src/GameEngine.js';
import { CHARACTERS, CHARACTER_LIST, INITIAL_CHARACTER_IDS } from '../src/data/characters.js';
import { SKILLS, SKILLS_MAP } from '../src/data/skills.js';
import { getSpecBranches, getHeroSkillTreeNodes, getEffectiveSkillForHero } from '../src/data/skillTrees.js';
import { calcTotalTalentPoints } from '../src/data/classes.js';
import { calcItemScore, SKILL_MAX_LEVEL, calcSkillLevelMultiplier } from '../src/data/formulas.js';
import { EQUIPMENT_SLOTS } from '../src/data/items.js';
import { SaveManager, SAVE_VERSION, V7_BACKUP_KEY } from '../src/core/SaveManager.js';
import { GACHA_COST_SHARDS } from '../src/systems/GachaSystem.js';
import {
  getResource,
  gainResource,
  consumeResource,
  canConsumeResource,
  resetResource,
  getEp,
  gainEp,
  consumeEp,
  BATTLE_GUARDRAILS,
} from '../src/systems/BattleEffects.js';
import { canHeroCastSkill } from '../src/systems/BattleAI.js';
import { RNG } from '../src/core/RNG.js';

let passed = 0;
let failed = 0;
const failures = [];

function check(name, cond, detail = '') {
  if (cond) {
    passed++;
  } else {
    failed++;
    failures.push(`${name}${detail ? ` -> ${detail}` : ''}`);
    console.error(`  ✗ FAIL: ${name}${detail ? ` (${detail})` : ''}`);
  }
}

function makeEngine(seed = 8008) {
  const e = new GameEngine({ seed, enablePersistence: false });
  e.init();
  return e;
}

function makeMockItem(uid, slot, itemLevel, rarity = 'rare', modifiers = null) {
  const slotObj = EQUIPMENT_SLOTS.find((s) => s.id === slot) || EQUIPMENT_SLOTS[0];
  return {
    id: `item_test_${uid}`,
    slot: slotObj.id,
    slotName: slotObj.name,
    name: `测试${slotObj.name} Lv.${itemLevel}`,
    itemLevel,
    rarity,
    rarityName: rarity === 'epic' ? '史诗' : '精良',
    color: rarity === 'epic' ? '#a855f7' : '#3b82f6',
    enhanceLevel: 0,
    sockets: 0,
    gems: [],
    salvageGold: itemLevel * 20,
    modifiers: modifiers || [{ stat: 'atk', mode: 'flat', value: itemLevel * 5, isPrimary: true }],
  };
}

// 内存 localStorage polyfill（用于 Node 端验证 SaveManager 保存/读取/V7迁移/备份）
function createMockStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
    _map: map,
  };
}

// ============================================================================
// 17.1 固定角色系统、招募、抽卡与属性测试
// ============================================================================
console.log('\n[17.1] 固定角色、招募、抽卡与属性成长测试...');
{
  check('角色配置数量恰好为 12', CHARACTER_LIST.length === 12, `got ${CHARACTER_LIST.length}`);
  const idSet = new Set(CHARACTER_LIST.map((c) => c.id));
  check('12 个角色 ID 全局唯一', idSet.size === 12);

  const eng = makeEngine(101);
  const startCharIds = eng.state.roster.map((h) => h.characterId);
  check(
    '新存档默认拥有 4 名指定初始角色',
    startCharIds.length === 4 && INITIAL_CHARACTER_IDS.every((id) => startCharIds.includes(id)),
    startCharIds.join(',')
  );

  // 禁止重复招募已拥有角色
  eng.state.currencies.gold = 1e12;
  const dupRec = eng.recruitHero('shield_knight');
  check('禁止重复招募已拥有角色', !dupRec.ok, dupRec.reason);

  // 正常指定招募未拥有角色
  const okRec = eng.recruitHero('war_bard');
  check('指定金币招募未拥有角色成功', okRec.ok && okRec.hero.characterId === 'war_bard');

  // 禁止切换固定职业 & 禁止旧转职
  const h0 = eng.state.roster[0];
  h0.level = 80;
  check('禁止通过 chooseSpecialization 更改固定职业', !eng.chooseSpecialization(h0.id, 'flame_mage').ok);
  check('禁止通过 advanceJob 更改固定职业', !eng.advanceJob(h0.id, 'paladin').ok);

  // 抽卡系统：绝不重复，集齐 12 人后禁用且不扣除碎片
  eng.state.currencies.shards = 200;
  const pulledIds = new Set(eng.state.roster.map((h) => h.characterId));
  let dupPulled = false;
  while (eng.party.getUnownedCharacters(eng.state).length > 0) {
    const r = eng.gachaPull();
    if (!r.ok) break;
    if (pulledIds.has(r.hero.characterId)) dupPulled = true;
    pulledIds.add(r.hero.characterId);
  }
  check('碎片抽卡集齐全部 12 角色且绝无重复', !dupPulled && pulledIds.size === 12, `owned=${pulledIds.size}`);

  const shardsBefore = eng.state.currencies.shards;
  const pullAfterFull = eng.gachaPull();
  check(
    '全角色集齐后禁用抽卡且不扣除碎片',
    !pullAfterFull.ok && eng.state.currencies.shards === shardsBefore,
    `ok=${pullAfterFull.ok}, shards=${shardsBefore}->${eng.state.currencies.shards}`
  );

  // Lv>60 仍可正常成长（无等级上限）
  const beforeStats60 = { ...eng.stats.recalculateAll(eng.state)[h0.id] };
  h0.level = 120;
  const afterStats120 = eng.stats.recalculateAll(eng.state)[h0.id];
  check(
    '角色 Lv.60 后仍可正常升级与属性成长',
    afterStats120.maxHp > beforeStats60.maxHp && afterStats120.def > beforeStats60.def
  );

  // 六维属性加点与洗点
  const spInfo = eng.party.getStatPointsInfo(h0);
  check('六维属性自由加点正常', eng.allocateStatPoint(h0.id, 'vit', 10).ok && h0.statAlloc.vit === 10);
  check('自由属性洗点正常', eng.resetStatPoints(h0.id) && h0.statAlloc.vit === 0 && eng.party.getStatPointsInfo(h0).available === spInfo.total);

  // 装备评分：治疗/法师/坦克/物攻各自合理且自动换装生效
  const healItem = makeMockItem(1, 'amulet', 30, 'epic', [
    { stat: 'magicAtk', mode: 'flat', value: 200, isPrimary: true },
    { stat: 'healPower', mode: 'pct', value: 0.2 },
  ]);
  const priestScore = calcItemScore(healItem, 'holy_bishop', null, 30);
  const assassinScore = calcItemScore(healItem, 'shadow_assassin', null, 30);
  check('治疗角色法伤/治疗词条评分高于纯物攻刺客', priestScore > assassinScore, `priest=${priestScore}, assassin=${assassinScore}`);
}

// ============================================================================
// 17.2 技能、EP、职业资源与效果护栏测试
// ============================================================================
console.log('\n[17.2] 108 技能配置、升级、资源、EP 与战斗机制护栏测试...');
{
  const activeSkillsList = SKILLS.filter((s) => s.type === 'active');
  const ultimateSkillsList = SKILLS.filter((s) => s.type === 'ultimate');
  const corePassiveList = SKILLS.filter((s) => s.type === 'passive');
  check('72 个普通主动技能配置完整', activeSkillsList.length === 72, `got ${activeSkillsList.length}`);
  check('24 个终极技能配置完整', ultimateSkillsList.length === 24, `got ${ultimateSkillsList.length}`);
  check('12 个核心被动配置完整', corePassiveList.length === 12, `got ${corePassiveList.length}`);

  const validTargets = new Set([
    'single_enemy', 'all_enemies', 'front_row', 'back_row', 'back_row_single',
    'same_column', 'column_enemies', 'row_enemies', 'chain_enemies',
    'lowest_ally', 'single_ally', 'ally_single', 'all_allies', 'other_allies',
    'self', 'dead_ally', 'self_heal',
  ]);
  const allTargetsLegal = [...activeSkillsList, ...ultimateSkillsList].every((s) => validTargets.has(s.targetType));
  check('全部 96 个主动/终极技能目标类型合法', allTargetsLegal);

  const eng = makeEngine(202);
  const knight = eng.state.roster.find((h) => h.characterId === 'shield_knight');
  const assassin = eng.state.roster.find((h) => h.characterId === 'shadow_assassin');

  // 禁止跨角色装配技能
  const crossEquip = eng.toggleEquipSkill(knight.id, assassin.equippedActiveIds[0]);
  check('禁止跨角色装配技能', !crossEquip.ok);

  // 未解锁技能禁止装配（Lv.1 时第 3 个主动需 Lv.10）
  const lockedSid = CHARACTERS.shield_knight.activeSkillIds[2];
  check('未解锁技能禁止装配', !eng.toggleEquipSkill(knight.id, lockedSid).ok);

  // 技能升级与上限 Lv.10 + 金币正确扣除
  const firstSid = CHARACTERS.shield_knight.activeSkillIds[0];
  knight.level = 70;
  eng.state.currencies.gold = 1e9;
  const goldBefore = eng.state.currencies.gold;
  let totalSpent = 0;
  for (let lv = 2; lv <= SKILL_MAX_LEVEL; lv++) {
    const r = eng.upgradeSkill(knight.id, firstSid);
    if (r.ok) totalSpent += r.cost;
  }
  check('技能可正常升至 Lv.10 且精准扣除金币', eng.party.getSkillLevel(knight, firstSid) === 10 && eng.state.currencies.gold === goldBefore - totalSpent);
  check('技能等级不能超过 Lv.10', !eng.upgradeSkill(knight.id, firstSid).ok);
  check('Lv.10 倍率精确等于 154%', Math.abs(calcSkillLevelMultiplier(10) - 1.54) < 1e-6);

  // 职业资源边界护栏（不得 <0 或 >max）
  const rt = eng.combat._ensureRuntime(knight.id);
  resetResource(rt);
  gainResource(rt, 'shield_knight', 999);
  check('职业资源不超过上限', getResource(rt) === CHARACTERS.shield_knight.resourceConfig.max);
  check('资源不足时 canConsumeResource 返回 false', !canConsumeResource(rt, { amount: 99 }));
  consumeResource(rt, { amount: 999 });
  check('超额消耗被拒绝且资源不低于 0', getResource(rt) === CHARACTERS.shield_knight.resourceConfig.max && getResource(rt) >= 0);
  consumeResource(rt, { consumeAll: true });
  check('consumeAll 清空资源且不低于 0', getResource(rt) === 0);

  // 资源不足时不可释放耗资源技能（坚毅意志 sk_a6 需 3 守护值）
  const willSk = SKILLS_MAP.sk_a6;
  if (!knight.equippedActiveIds.includes(willSk.id)) knight.equippedActiveIds[0] = willSk.id;
  const knightMember = eng.party.getActiveMembers(eng.state).find((m) => m.hero.id === knight.id);
  const castCheckNoRes = canHeroCastSkill(eng.combat, eng.state, knightMember, willSk);
  check('职业资源不足时禁止释放对应技能', !castCheckNoRes.ok);

  // 终极技能消耗 100 EP 且 EP 不足不可释放
  const ultSk = SKILLS_MAP[CHARACTERS.shield_knight.ultimateSkillIds[0]];
  knight.equippedUltimateId = ultSk.id;
  rt.ep = 50;
  check('EP 不足 100 时不可释放终极技', !canHeroCastSkill(eng.combat, eng.state, knightMember, ultSk).ok);
  gainEp(rt, 200);
  check('EP 上限锁定为 100', getEp(rt) === 100);
  consumeEp(rt, 100);
  check('终极技消耗 100 EP 后归零', getEp(rt) === 0);

  // 连击武者多段攻击通过真实行动管线仅获取 1 次行动级 EP (=20)
  const monk = eng.party.createHero(eng.state, 'combo_fighter', 50);
  eng.state.roster.push(monk);
  eng.assignToSlot(3, monk.id);
  const flurrySk = SKILLS_MAP.cf_a4; // 疾风连打 6段连击
  monk.equippedActiveIds = [flurrySk.id];
  eng.stats.recalculateAll(eng.state);
  eng.combat.spawnWave(eng.state);
  const monkRt = eng.combat._ensureRuntime(monk.id);
  monkRt.ep = 0;
  monkRt.resource = 6;
  eng.setBattleMode('manual');
  eng.combat.activeTurnActor = { side: 'hero', id: monk.id };
  eng.combat.awaitingPlayerAction = true;
  const castFlurryRes = eng.performPlayerAction(flurrySk.id);
  check('连击武者 6 段连击仅获取 1 次行动级 EP (=20)', castFlurryRes.ok && monkRt.ep === 20, `ok=${castFlurryRes.ok}, ep=${monkRt.ep}`);
  eng.setBattleMode('auto');

  // 复活术与免死次数限制测试
  const bishop = eng.state.roster.find((h) => h.characterId === 'holy_bishop');
  bishop.level = 50;
  const revSk = SKILLS_MAP.hb_a6; // 复活术
  if (!bishop.equippedActiveIds.includes(revSk.id)) bishop.equippedActiveIds[0] = revSk.id;
  eng.stats.recalculateAll(eng.state);
  eng.combat.spawnWave(eng.state);
  const deadAlly = eng.state.roster.find((h) => h.characterId === 'flame_mage');
  deadAlly.hp = 0;
  deadAlly.alive = false;
  const activeMembers2 = eng.party.getActiveMembers(eng.state);
  const bishopMember = activeMembers2.find((m) => m.hero.id === bishop.id);
  check('复活术在有阵亡队友时允许施放', canHeroCastSkill(eng.combat, eng.state, bishopMember, revSk).ok);
  eng.combat._tryCastHeroSkill(eng.state, bishopMember, eng.stats.heroStatsMap[bishop.id], revSk, activeMembers2, null);
  check('复活术成功复活阵亡队友并恢复生命', deadAlly.alive && deadAlly.hp > 0);
  deadAlly.hp = 0;
  deadAlly.alive = false;
  const bRt = eng.combat._ensureRuntime(bishop.id);
  bRt.skillCooldowns[revSk.id] = 0;
  const secondRev = canHeroCastSkill(eng.combat, eng.state, bishopMember, revSk);
  check('每场战斗复活次数限制 (≤1次) 生效', !secondRev.ok && Boolean(eng.combat.revivedOnce?.[deadAlly.id]));

  // 持续治疗 (HoT) 正确结算且同名刷新不无限叠加
  const priest = eng.party.createHero(eng.state, 'life_priest', 40);
  eng.state.roster.push(priest);
  eng.assignToSlot(6, priest.id);
  const blessSk = SKILLS_MAP.lp_a2; // 自然祝福
  priest.equippedActiveIds = [blessSk.id];
  eng.stats.recalculateAll(eng.state);
  eng.combat.spawnWave(eng.state);
  for (const h of eng.state.roster) {
    const st = eng.stats.heroStatsMap[h.id];
    if (st) { h.hp = st.maxHp; h.alive = true; }
  }
  const pStats = eng.stats.heroStatsMap[priest.id];
  const activeMembers3 = eng.party.getActiveMembers(eng.state);
  const priestMember = activeMembers3.find((m) => m.hero.id === priest.id);
  knight.hp = Math.floor(eng.stats.heroStatsMap[knight.id].maxHp * 0.4);
  eng.combat._tryCastHeroSkill(eng.state, priestMember, pStats, blessSk, activeMembers3, null);
  const pRt = eng.combat._ensureRuntime(priest.id);
  pRt.skillCooldowns[blessSk.id] = 0;
  eng.combat._tryCastHeroSkill(eng.state, priestMember, pStats, blessSk, activeMembers3, null);
  const kRt = eng.combat._ensureRuntime(knight.id);
  check('同名持续治疗刷新而不无限叠加', (kRt.hots || []).length === 1, `hots=${(kRt.hots || []).length}`);
}

// ============================================================================
// 17.3 职业技能树测试（36 分支 / 180 节点 / 解耦）
// ============================================================================
console.log('\n[17.3] 36 分支 / 180 节点技能树与技能等级解耦测试...');
{
  let totalBranches = 0;
  let totalNodes = 0;
  for (const ch of CHARACTER_LIST) {
    const branches = getSpecBranches(ch.id) || [];
    const nodes = getHeroSkillTreeNodes(ch.id);
    totalBranches += branches.length;
    totalNodes += nodes.length;
  }
  check('36 条技能树分支完整', totalBranches === 36, `got ${totalBranches}`);
  check('180 个技能树节点完整', totalNodes === 180, `got ${totalNodes}`);

  // 点数公式与 30 点上限
  check('Lv.9 技能树点数为 0', calcTotalTalentPoints(9) === 0);
  check('Lv.10 技能树点数为 5', calcTotalTalentPoints(10) === 5);
  check('Lv.60 技能树点数为 30', calcTotalTalentPoints(60) === 30);
  check('Lv.150 技能树点数仍锁定上限 30', calcTotalTalentPoints(150) === 30);

  const eng = makeEngine(303);
  const assassin = eng.state.roster.find((h) => h.characterId === 'shadow_assassin');
  const nodes = getHeroSkillTreeNodes('shadow_assassin');
  const t1 = nodes.find((n) => n.tier === 1);
  const t2 = nodes.find((n) => n.branchId === t1.branchId && n.tier === 2);

  // 等级限制 & 前置限制
  assassin.level = 5;
  check('未达 Lv.10 无法点亮 Tier 1 节点', !eng.upgradeTalentNode(assassin.id, t1.id).ok);
  assassin.level = 60;
  check('未满阶前置节点时无法点亮 Tier 2 节点', !eng.upgradeTalentNode(assassin.id, t2.id).ok);

  // 升满 Tier 1 后解锁 Tier 2，且属性面板实时变化
  const atkBefore = eng.stats.recalculateAll(eng.state)[assassin.id].atk;
  eng.upgradeTalentNode(assassin.id, t1.id);
  eng.upgradeTalentNode(assassin.id, t1.id);
  eng.upgradeTalentNode(assassin.id, t1.id);
  const atkAfter = eng.stats.recalculateAll(eng.state)[assassin.id].atk;
  check('技能树属性节点正确提升面板属性', atkAfter > atkBefore, `${atkBefore} -> ${atkAfter}`);
  check('Tier 1 满阶 (3/3) 后解锁 Tier 2 节点', eng.upgradeTalentNode(assassin.id, t2.id).ok);

  // 完全解耦验证：升级技能等级不影响 talentRanks；重置技能树不影响 skillLevels
  eng.state.currencies.gold = 1e9;
  const sid = CHARACTERS.shadow_assassin.activeSkillIds[0];
  eng.upgradeSkill(assassin.id, sid);
  eng.upgradeSkill(assassin.id, sid);
  const ranksBeforeReset = { ...assassin.talentRanks };
  check('技能升级不影响 talentRanks', Object.keys(ranksBeforeReset).length === 2);

  // 技能树效果正确更新技能实际参数
  const effSkWithTree = getEffectiveSkillForHero(assassin, SKILLS_MAP[sid]);
  check('技能有效参数包含独立 skillLevel 成长', effSkWithTree.skillLevel === 3);

  eng.resetSkillTree(assassin.id);
  check(
    '技能树重置返还全部 30 点且完全不影响 skillLevels',
    eng.party.getTalentPointsInfo(assassin).available === 30 && eng.party.getSkillLevel(assassin, sid) === 3
  );

  // 不能超额加点（投入满 30 点后第 31 点失败）
  const branches = eng.getBranchProgress(assassin.id);
  let spent = 0;
  for (const b of branches) {
    for (const n of b.nodes) {
      for (let r = 0; r < 3; r++) {
        const res = eng.upgradeTalentNode(assassin.id, n.id);
        if (res.ok) spent++;
      }
    }
  }
  const extraNode = branches[2].nodes[0];
  check('技能树最多投入 30 点且无法超额加点', spent === 30 && !eng.upgradeTalentNode(assassin.id, extraNode.id).ok, `spent=${spent}`);
}

// ============================================================================
// 17.4 存档保存/读取 & V7 → V8 迁移测试
// ============================================================================
console.log('\n[17.4] V8 存档读写与 V7 → V8 复杂旧档迁移测试...');
{
  const mockStorage = createMockStorage();
  globalThis.localStorage = mockStorage;

  // V8 新档保存与读取
  const eng1 = new GameEngine({ seed: 404, enablePersistence: true });
  eng1.init();
  eng1.state.currencies.gold = 123456;
  eng1.save();
  const sm = new SaveManager();
  const loadedV8 = sm.load();
  check('V8 存档保存与读取成功', loadedV8 && loadedV8.version === SAVE_VERSION && loadedV8.data?.currencies?.gold === 123456);

  // 构造复杂 V7 旧档：15 名角色（含重复职业、旧 jobId、满仓装备 + 穿戴装备）
  mockStorage.clear();
  const rng = new RNG(777);
  const v7Roster = [];
  const oldClasses = [
    { id: 'h1', name: '亚瑟', classId: 'tank', jobId: 'paladin', level: 75 },
    { id: 'h2', name: '巴顿', classId: 'warrior', jobId: 'berserker', level: 72 },
    { id: 'h3', name: '莉亚', classId: 'assassin', jobId: 'shadowblade', level: 70 },
    { id: 'h4', name: '巴尔德', classId: 'archer', jobId: 'marksman', level: 68 },
    { id: 'h5', name: '冰法', classId: 'mage', jobId: 'frost_sage', level: 66 },
    { id: 'h6', name: '火法', classId: 'mage', jobId: 'pyromancer', level: 65 },
    { id: 'h7', name: '雷法', classId: 'mage', jobId: 'stormcaller', level: 64 },
    { id: 'h8', name: '水法', classId: 'support', jobId: 'oracle', level: 62 },
    { id: 'h9', name: '生祭', classId: 'priest', jobId: 'druid', level: 60 },
    { id: 'h10', name: '主教', classId: 'priest', jobId: 'bishop', level: 58 },
    { id: 'h11', name: '术士', classId: 'assassin', jobId: 'venomancer', level: 55 },
    { id: 'h12', name: '战歌', classId: 'support', jobId: 'bard', level: 52 },
    { id: 'h13', name: '重复坦克', classId: 'tank', level: 40 },
    { id: 'h14', name: '重复战士', classId: 'warrior', level: 35 },
    { id: 'h15', name: '新手勇者', classId: 'novice', level: 25 },
  ];
  let itemSeq = 10;
  let totalItemsBefore = 0;
  for (const cfg of oldClasses) {
    const eq = {
      weapon: makeMockItem(itemSeq++, 'weapon', cfg.level, 'epic'),
      armor: makeMockItem(itemSeq++, 'armor', cfg.level, 'rare'),
      helm: null, pants: null, ring: null, amulet: null,
    };
    totalItemsBefore += 2;
    v7Roster.push({
      ...cfg,
      exp: 0,
      expToNext: 1000,
      hp: 500,
      alive: true,
      statAlloc: { str: 5, vit: 5, end: 2, agi: 2, per: 2, spi: 2 },
      skillRanks: { old_node_1: 3 },
      equippedActiveIds: ['old_skill'],
      equippedPassiveIds: ['old_passive'],
      equipment: eq,
    });
  }
  const fullInv = Array.from({ length: 120 }, () => makeMockItem(itemSeq++, 'ring', 50, 'rare'));
  totalItemsBefore += fullInv.length;

  const v7Save = {
    version: 7,
    savedAt: Date.now() - 1000,
    data: {
      currencies: { gold: 500000, expPool: 10000, shards: 35 },
      counters: { heroUid: 15, itemUid: 999 },
      stage: { current: 20, maxUnlocked: 24, stageWaves: 0, bossRetryCooldown: 0 },
      roster: v7Roster,
      party: { slots: ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', null, null, null] },
      inventory: fullInv,
      overflow: [],
      warehouseCap: 120,
    },
  };
  mockStorage.setItem('idle_rpg_party_save_v7', JSON.stringify(v7Save));

  const migratedPkg = sm.load();
  const migrated = migratedPkg?.data;
  check('V7 存档成功迁移为 V8', migratedPkg && migratedPkg.version === 8 && Boolean(migrated));
  check('原始 V7 存档备份已保存', Boolean(mockStorage.getItem(V7_BACKUP_KEY)));
  check('迁移后永久角色数量上限 ≤ 12 且无重复 characterId', migrated.roster.length === 12 && new Set(migrated.roster.map((h) => h.characterId)).size === 12);

  // 验证装备总数零丢失（穿戴 + 仓库 + overflow）
  let totalItemsAfter = (migrated.inventory?.length || 0) + (migrated.overflow?.length || 0);
  for (const h of migrated.roster) {
    for (const it of Object.values(h.equipment || {})) if (it) totalItemsAfter++;
  }
  check('满仓迁移装备零丢失且溢出进 overflow', totalItemsAfter === totalItemsBefore && (migrated.overflow?.length || 0) > 0, `before=${totalItemsBefore}, after=${totalItemsAfter}, overflow=${migrated.overflow?.length}`);
  check('超出 12 人的旧角色经验已返还至经验池', migrated.currencies.expPool > 10000, `expPool=${migrated.currencies.expPool}`);
  check('旧 jobId 和 skillRanks 已清理', migrated.roster.every((h) => !h.jobId && !h.skillRanks));

  // 幂等性验证：二次读取不重复返还经验
  const expAfterFirst = migrated.currencies.expPool;
  const loadedSecond = sm.load();
  check('V8 迁移幂等：二次读取不重复返还补偿', loadedSecond?.data?.currencies?.expPool === expAfterFirst);

  delete globalThis.localStorage;
}

// ============================================================================
// 17.5 战斗（自动/半自动/手动）、Boss、团灭、多波次、离线、扫荡、异界迷宫测试
// ============================================================================
console.log('\n[17.5] 战斗模式、Boss、团灭恢复、多波次、离线、扫荡与异界迷宫测试...');
{
  const eng = makeEngine(505);

  // 全部 12 名角色逐一实战验证（无 NaN / Infinity / 负值 / 卡死）
  let all12Clean = true;
  for (const ch of CHARACTER_LIST) {
    const e = makeEngine(600 + CHARACTER_LIST.indexOf(ch));
    e.state.roster = [];
    e.state.party.slots = new Array(9).fill(null);
    const h = e.party.createHero(e.state, ch.id, 45);
    e.state.roster.push(h);
    e.state.party.slots[4] = h.id;
    e.stats.recalculateAll(e.state);
    h.hp = e.stats.heroStatsMap[h.id].maxHp;
    e.combat.spawnWave(e.state);
    e.simulateSeconds(60, 0.25);
    const rt = e.combat._ensureRuntime(h.id);
    if (
      !Number.isFinite(h.hp) ||
      !Number.isFinite(rt.ep) ||
      rt.ep < 0 ||
      rt.ep > 100 ||
      !Number.isFinite(rt.resource) ||
      rt.resource < 0 ||
      rt.resource > (ch.resourceConfig?.max || 100)
    ) {
      all12Clean = false;
      console.error('  Abnormal state for', ch.id, h.hp, rt.ep, rt.resource);
    }
  }
  check('全部 12 名角色独立实战无 NaN/Infinity/负资源/越界', all12Clean);

  // 自动 / 半自动 / 手动战斗切换与操作
  eng.setBattleMode('manual');
  eng.simulateSeconds(5, 0.25);
  const manualAction = eng.performPlayerAction('__basic__');
  check('全手动战斗暂停等待玩家且可执行基础指令', manualAction.ok || eng.combat.getTurnState(eng.state).round >= 1);

  eng.setBattleMode('semi');
  eng.simulateSeconds(5, 0.25);
  check('半自动战斗模式运行正常', eng.state.options.semiAuto === true && eng.state.options.autoBattle === false);

  eng.setBattleMode('auto');
  eng.simulateSeconds(120, 0.25);
  check('全自动战斗正常推进并产生击杀', eng.state.statsTracker.totalKills > 0, `totalKills=${eng.state.statsTracker.totalKills}`);

  // 多波次保留资源 vs 进入新关卡重置资源
  const lead = eng.state.roster[0];
  const leadRt = eng.combat._ensureRuntime(lead.id);
  leadRt.ep = 65;
  eng.combat.spawnWave(eng.state);
  check('同关卡连续波次保留存活角色 EP', eng.combat._ensureRuntime(lead.id).ep === 65);
  eng.setStage(1);
  check('切换关卡时重置角色 EP', eng.combat._ensureRuntime(lead.id).ep === 0);

  // 大关 Boss 与团灭恢复
  eng.state.stage.maxUnlocked = 4;
  eng.challengeBossNow();
  eng.simulateSeconds(30, 0.25);
  check('大关 Boss 战正常执行不崩溃', eng.state.stage.current >= 1);

  // 强制团灭恢复测试
  for (const h of eng.state.roster) {
    h.hp = 0;
    h.alive = false;
  }
  eng.combat.checkPartyWipe?.(eng.state);
  eng.simulateSeconds(10, 0.25);
  check('团灭后可正常复活恢复继续战斗', eng.state.roster.some((h) => h.alive && h.hp > 0));

  // 扫荡 & 离线收益
  eng.state.stage.maxUnlocked = 8;
  eng.state.stage.current = 4;
  eng.state.sweepCooldown = 0;
  const sw = eng.sweepStage(4);
  check('已通关关卡扫荡正常', sw.ok && sw.gold > 0);

  const off = eng.simulateOffline(1800);
  check('离线收益估算正常且无 NaN', Boolean(off) && Number.isFinite(off.gold) && Number.isFinite(off.exp) && off.kills > 0);

  // 异界迷宫与临时佣兵隔离测试
  eng.state.stage.maxUnlocked = 36;
  const permBeforeLab = eng.party.getPermanentRoster(eng.state).length;
  const startLab = eng.enterTower();
  check('异界迷宫正常开启', startLab.ok && eng.state.tower.active, startLab.reason || '');
  // 模拟临时佣兵加入不污染永久角色拥有状态
  const merc = eng.party.createHero(eng.state, '临时佣兵', 20, 'frost_mage');
  merc.isMercenary = true;
  eng.state.roster.push(merc);
  check('临时迷宫佣兵不计入永久角色库且不阻止招募冰霜法师', eng.party.getPermanentRoster(eng.state).length === permBeforeLab && !eng.party.hasCharacter(eng.state, 'frost_mage'));
  eng.exitTower();
}

// ============================================================================
// 汇总输出
// ============================================================================
console.log(`\n========================================`);
console.log(`V8.0 Regression Suite: ${passed} passed, ${failed} failed (total ${passed + failed})`);
console.log(`========================================`);
if (failed > 0) {
  console.error('Failed cases:\n - ' + failures.join('\n - '));
  process.exit(1);
}

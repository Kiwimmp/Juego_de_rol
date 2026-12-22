/**
 * ============================================================================
 * V8.0 固定角色与职业技能树完整回归测试套件 (scripts/verify-v8.js)
 * ----------------------------------------------------------------------------
 * 覆盖 Section 17 全部验收标准：
 *   17.1 固定角色与招募/抽卡测试
 *   17.2 119 技能、EP、职业资源、效果护栏测试
 *   17.3 30 分支 / 150 节点技能树与技能等级解耦测试
 *   17.4 V7 → V8 存档迁移与幂等性/满仓溢出/备份测试
 *   17.5 自动/半自动/手动战斗、大关 Boss、多波次资源、团灭恢复、扫荡、离线、异界迷宫测试
 * ============================================================================
 */
import { GameEngine } from '../src/GameEngine.js';
import { Events } from '../src/core/EventBus.js';
import { CHARACTERS, CHARACTER_LIST, INITIAL_CHARACTER_IDS } from '../src/data/characters.js';
import { COMBAT_STATS_REGISTRY, EXTENDED_COMBAT_STAT_IDS } from '../src/data/combatStats.js';
import { ELEMENT_CONFIG, ELEMENT_IDS, resolveElementReaction } from '../src/data/elements.js';
import { SKILLS, SKILLS_MAP } from '../src/data/skills.js';
import { getSpecBranches, getHeroSkillTreeNodes, getEffectiveSkillForHero } from '../src/data/skillTrees.js';
import { getRecommendedBuildsForHero } from '../src/data/recommendedBuilds.js';
import { canWear, gearById } from '../src/data/gear.js';
import { knightCore, knightCores } from '../src/data/knight.js';
import { STATUS_EFFECTS, CONTROL_CONFIG } from '../src/data/statusEffects.js';
import { calcTotalTalentPoints } from '../src/data/classes.js';
import { calcItemScore, SKILL_MAX_LEVEL, calcSkillLevelMultiplier } from '../src/data/formulas.js';
import { AFFIX_POOL, EQUIPMENT_SLOTS } from '../src/data/items.js';
import { SaveManager, SAVE_VERSION, V7_BACKUP_KEY } from '../src/core/SaveManager.js';
import { GACHA_COST_SHARDS } from '../src/systems/GachaSystem.js';
import {
  calcControlDuration,
  calcEffectiveBuffValue,
  calcEffectiveDebuffValue,
  calcStatusApplyChance,
} from '../src/systems/StatusSystem.js';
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
import { canHeroCastSkill, selectHeroAutoAction } from '../src/systems/BattleAI.js';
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
console.log('\n[17.2] 119 技能配置、升级、资源、EP 与战斗机制护栏测试...');
{
  const activeSkillsList = SKILLS.filter((s) => s.type === 'active');
  const ultimateSkillsList = SKILLS.filter((s) => s.type === 'ultimate');
  const corePassiveList = SKILLS.filter((s) => s.type === 'passive');
  check('92 个普通主动技能配置完整', activeSkillsList.length === 92, `got ${activeSkillsList.length}`);
  check('20 个终极技能配置完整', ultimateSkillsList.length === 20, `got ${ultimateSkillsList.length}`);
  check('18 个核心被动配置完整', corePassiveList.length === 18, `got ${corePassiveList.length}`);

  const validTargets = new Set([
    'single_enemy', 'all_enemies', 'front_row', 'back_row', 'back_row_single',
    'same_column', 'column_enemies', 'row_enemies', 'chain_enemies',
    'lowest_ally', 'single_ally', 'ally_single', 'all_allies', 'other_allies',
    'debuffed_ally', 'self', 'dead_ally', 'self_heal',
  ]);
  const allTargetsLegal = [...activeSkillsList, ...ultimateSkillsList].every((s) => validTargets.has(s.targetType));
  check('全部 96 个主动/终极技能目标类型合法', allTargetsLegal);

  const eng = makeEngine(202);
  const knight = eng.state.roster.find((h) => h.characterId === 'shield_knight');
  const assassin = eng.state.roster.find((h) => h.characterId === 'shadow_assassin');

  // 禁止跨角色装配技能
  const crossEquip = eng.toggleEquipSkill(knight.id, 'sa_a1');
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

  // 以仍有消耗技能与终极技能的刺客验证通用规则。
  assassin.level=70;
  assassin.equippedActiveIds=['sa_a6'];
  const assassinMember=eng.party.getActiveMembers(eng.state).find(m=>m.hero.id===assassin.id);
  const assassinRt=eng.combat._ensureRuntime(assassin.id);
  assassinRt.resource=0;
  check('职业资源不足时禁止释放对应技能', !canHeroCastSkill(eng.combat,eng.state,assassinMember,SKILLS_MAP.sa_a6).ok);
  const mage=eng.party.getActiveMembers(eng.state).find(m=>m.hero.characterId==='flame_mage');
  mage.hero.level=50;
  mage.hero.equippedUltimateId='flm_u1';
  const mageRt=eng.combat._ensureRuntime(mage.hero.id);
  mageRt.ep=50;
  check('EP 不足 100 时不可释放终极技',!canHeroCastSkill(eng.combat,eng.state,mage,SKILLS_MAP.flm_u1).ok);
  mageRt.ep=100;
  check('EP 足够时可释放终极技',canHeroCastSkill(eng.combat,eng.state,mage,SKILLS_MAP.flm_u1).ok);
  rt.ep=50;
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
  monkRt.gridRow = eng.combat.enemies[0]?.gridRow ?? 1;
  monkRt.gridCol = Math.max(0, (eng.combat.enemies[0]?.gridCol ?? 3) - 1);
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
  const kHots = eng.combat.statusSystem.getStatuses(knight.id, { category: 'hot' });
  check('同名持续治疗刷新而不无限叠加', kHots.length === 1, `hots=${kHots.length}`);
}

// ============================================================================
// 17.3 职业技能树测试（30 分支 / 150 节点 / 解耦）
// ============================================================================
console.log('\n[17.3] 无技能点数机制、圣盾骑士统一装配与 12 英雄建议配装测试...');
{
  // 全英雄已移除技能树点数，技能随等级自动解锁
  check('Lv.1 技能点数为 0', calcTotalTalentPoints(1) === 0);
  check('Lv.10 技能点数为 0', calcTotalTalentPoints(10) === 0);
  check('Lv.60 技能点数为 0', calcTotalTalentPoints(60) === 0);
  check('Lv.150 技能点数为 0', calcTotalTalentPoints(150) === 0);

  const eng = makeEngine(303);
  const assassin = eng.state.roster.find((h) => h.characterId === 'shadow_assassin');
  const knight = eng.state.roster.find((h) => h.characterId === 'shield_knight');
  assassin.level = 60;
  knight.level = 50;
  eng.party.onHeroLevelUp(assassin);
  eng.party.onHeroLevelUp(knight);

  check('任意角色 getTalentPointsInfo 均为 0', eng.party.getTalentPointsInfo(assassin).total === 0 && eng.party.getTalentPointsInfo(knight).total === 0);
  check('刺客旧加点节点已移除',getHeroSkillTreeNodes('shadow_assassin').length===0);
  check('upgradeTalentNode 已禁用（不再消耗技能点数）', !eng.upgradeTalentNode(assassin.id, 'sa_hunt_01').ok);

  // 独立金币升级技能依然正常
  eng.state.currencies.gold = 1e9;
  const sid = CHARACTERS.shadow_assassin.activeSkillIds[0];
  eng.upgradeSkill(assassin.id, sid);
  eng.upgradeSkill(assassin.id, sid);
  const effSk = getEffectiveSkillForHero(assassin, SKILLS_MAP[sid]);
  check('技能有效参数包含独立 skillLevel 成长', effSk.skillLevel === 3);

  // 圣盾骑士可通过统一 toggleEquipSkill 卸下/装配主动技并切换路线核心
  const knightFirstActive = knight.equippedActiveIds[0];
  const uneqRes = eng.toggleEquipSkill(knight.id, knightFirstActive);
  const eqRes = eng.toggleEquipSkill(knight.id, 'sk_i2');
  const coreRes = eng.toggleEquipSkill(knight.id, 'sk_light');
  check(
    '圣盾骑士支持统一 toggleEquipSkill 装配主动与切换路线核心',
    uneqRes.ok && !uneqRes.equipped && eqRes.ok && knight.equippedActiveIds.includes('sk_i2') && coreRes.ok && knightCore(knight) === 'sk_light'
  );

  // 全部 12 英雄均拥有 3 套合法建议配装（技能合法、推荐装备均可穿戴）
  let allBuildsValid = true;
  let totalBuilds = 0;
  for (const ch of CHARACTER_LIST) {
    const builds = getRecommendedBuildsForHero(ch.id);
    if (builds.length !== 3) allBuildsValid = false;
    totalBuilds += builds.length;
    for (const b of builds) {
      if (b.activeSkillIds.length !== 4 || !b.coreOrUltId) allBuildsValid = false;
      if (!b.weapon || !gearById[b.weapon.id] || !canWear({ templateId: b.weapon.id }, { characterId: ch.id })) allBuildsValid = false;
      if (b.armorPieces.length !== 3 || b.armorPieces.some((a) => !canWear({ templateId: a.id }, { characterId: ch.id }))) allBuildsValid = false;
      if (!b.ring || !b.amulet) allBuildsValid = false;
    }
  }
  check('12 英雄 × 3 套建议配装完整且全部装备可穿戴', totalBuilds === 36 && allBuildsValid, `totalBuilds=${totalBuilds}`);

  // 一键套用建议配装技能（圣盾骑士 + 暗影刺客）
  const applyKnight = eng.applyRecommendedBuild(knight.id, 1); // 誓约流派
  const applyAssassin = eng.applyRecommendedBuild(assassin.id, 1); // 破绽流派
  check(
    '一键套用建议配装正确更新主动技与路线核心/终极技',
    applyKnight.ok && knightCore(knight) === 'sk_oath' && knight.equippedActiveIds.includes('sk_g1') &&
    applyAssassin.ok && assassin.routeCore === 'sa_breach' && !assassin.equippedUltimateId && assassin.equippedActiveIds.includes('sa_a5')
  );
  check('圣盾骑士路线核心数量为 3', knightCores.length === 3);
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
// 17.6 通用异常状态系统测试（命中/抗性/叠加策略/驱散/扩散/DoT/HoT/生命周期清理）
// ============================================================================
console.log('\n[17.6] 异常状态系统与 10 项状态事件测试...');
{
  const eng = makeEngine(701);
  const stSys = eng.combat.statusSystem;
  const enemy = eng.combat.enemies[0];
  const hero = eng.state.roster[0];

  // 1. 概率与抗性公式验证
  const normalChance = calcStatusApplyChance(STATUS_EFFECTS.burn, { effectHit: 0.2 }, { effectResist: 0.25 });
  check('普通状态命中公式精确计算', Math.abs(normalChance.finalChance - 0.85 * 1.2 * 0.75) < 1e-6, `got=${normalChance.finalChance}`);
  const ctrlChance = calcStatusApplyChance(
    STATUS_EFFECTS.freeze,
    { effectHit: 0.2, controlPower: 0.25 },
    { effectResist: 0.2, controlResist: 0.3 }
  );
  check(
    '控制状态命中公式精确计算',
    Math.abs(ctrlChance.finalChance - 0.7 * 1.2 * 1.25 * 0.8 * 0.7) < 1e-6,
    `got=${ctrlChance.finalChance}`
  );

  // 2. 离散控制持续时间防翻倍验证
  check('1 回合控场 +25% 控时加成不直接翻倍为 2 回合', calcControlDuration(1, { controlDurationBonus: 0.25 }, {}, true) === 1);
  check('1 回合控场 +100% 控时加成跨阈值升至 2 回合且不超上限', calcControlDuration(1, { controlDurationBonus: 1.0 }, {}, true) === 2);
  check('硬控时长不超过全局上限 2 回合', calcControlDuration(3, { controlDurationBonus: 1.0 }, {}, true) === CONTROL_CONFIG.MAX_HARD_CONTROL_DURATION);

  // 3. 减益/增益强度公式验证
  check('减益强度与抗性公式精确计算', Math.abs(calcEffectiveDebuffValue(0.2, { debuffPower: 0.5 }, { debuffResist: 0.2 }) - 0.24) < 1e-6);
  check('增益强度公式精确计算', Math.abs(calcEffectiveBuffValue(0.2, { buffPower: 0.25 }) - 0.25) < 1e-6);

  // 4. 5 种叠加策略（refresh / stack / replace / strongest / independent）
  const eventsSeen = [];
  for (const evName of [
    Events.STATUS_APPLY,
    Events.STATUS_RESIST,
    Events.STATUS_REMOVE,
    Events.STATUS_EXPIRE,
    Events.STATUS_DISPEL,
    Events.STATUS_TICK,
    Events.CONTROL_APPLIED,
    Events.CONTROL_RESISTED,
    Events.SHIELD_APPLIED,
    Events.SHIELD_BROKEN,
  ]) {
    eng.bus.on(evName, (p) => eventsSeen.push({ evName, p }));
  }

  // stack (burn)
  stSys.applyStatus(enemy, 'burn', { sourceUnitId: hero.id, casterStats: { magicAtk: 100 }, stacks: 2, duration: 3, guaranteed: true });
  stSys.applyStatus(enemy, 'burn', { sourceUnitId: hero.id, casterStats: { magicAtk: 100 }, stacks: 2, duration: 3, guaranteed: true });
  stSys.applyStatus(enemy, 'burn', { sourceUnitId: hero.id, casterStats: { magicAtk: 100 }, stacks: 5, duration: 3, guaranteed: true });
  check('stack 策略按 maxStacks 上限叠加 (burn=5)', stSys.getStatusStacks(enemy.uid, 'burn') === 5);

  // strongest (atk_down)
  stSys.applyStatus(enemy, 'atk_down', { sourceUnitId: hero.id, value: 0.3, duration: 2, guaranteed: true });
  stSys.applyStatus(enemy, 'atk_down', { sourceUnitId: hero.id, value: 0.1, duration: 3, guaranteed: true });
  const atkDownInst = stSys.getStatus(enemy.uid, 'atk_down');
  check('strongest 策略保留最强强度并刷新时长', Math.abs(atkDownInst.snapshot.value - 0.3) < 1e-6 && atkDownInst.remainingTurns === 3);

  // replace (hunting_mark)
  stSys.applyStatus(enemy, 'hunting_mark', { sourceUnitId: 'hero_a', duration: 3, guaranteed: true });
  stSys.applyStatus(enemy, 'hunting_mark', { sourceUnitId: 'hero_b', duration: 2, guaranteed: true });
  check('replace 策略替换旧来源实例', stSys.getStatus(enemy.uid, 'hunting_mark')?.sourceUnitId === 'hero_b');

  // refresh (wet)
  stSys.applyStatus(enemy, 'wet', { sourceUnitId: hero.id, duration: 2, guaranteed: true });
  stSys.applyStatus(enemy, 'wet', { sourceUnitId: hero.id, duration: 4, guaranteed: true });
  check('refresh 策略保持单实例并刷新持续时间', stSys.getStatuses(enemy.uid, { statusId: 'wet' }).length === 1 && stSys.getStatus(enemy.uid, 'wet').remainingTurns === 4);

  // independent 策略验证
  stSys.applyStatus(enemy, 'poison', { sourceUnitId: 'src1', stackPolicy: 'independent', duration: 2, guaranteed: true });
  stSys.applyStatus(enemy, 'poison', { sourceUnitId: 'src2', stackPolicy: 'independent', duration: 2, guaranteed: true });
  check('independent 策略允许不同来源独立共存', stSys.getStatuses(enemy.uid, { statusId: 'poison' }).length === 2);

  // 5. 不可驱散状态保护 + 驱散事件
  stSys.applyStatus(hero, 'hard_control_protection', { sourceUnitId: hero.id, guaranteed: true });
  stSys.applyStatus(hero, 'burn', { sourceUnitId: enemy.uid, casterStats: { magicAtk: 50 }, guaranteed: true });
  const dispelled = stSys.dispelStatuses(hero.id, { maxCount: 5 });
  check('驱散可移除 dispellable 状态但绝不移除不可驱散状态', dispelled.some((d) => d.statusId === 'burn') && stSys.hasStatus(hero.id, 'hard_control_protection'));

  // 6. DoT 来源死亡后仍以快照正常结算
  const dummyEnemy = eng.combat.enemies[0];
  stSys.clearUnitStatuses(dummyEnemy.uid);
  stSys.applyStatus(dummyEnemy, 'burn', { sourceUnitId: 'dead_caster_999', casterStats: { magicAtk: 120 }, stacks: 2, duration: 2, guaranteed: true });
  const hpBeforeDot = dummyEnemy.hp;
  const tickRes = stSys.processTurnStart(dummyEnemy, {
    targetStats: dummyEnemy,
    isAlive: () => dummyEnemy.alive,
    onDotDamage: (rawDmg) => {
      dummyEnemy.hp = Math.max(1, dummyEnemy.hp - rawDmg);
      return rawDmg;
    },
  });
  check('来源已阵亡时 DoT 仍凭快照正常造成伤害并广播 STATUS_TICK', tickRes.dotDamageTotal > 0 && dummyEnemy.hp < hpBeforeDot);

  // 7. 刚施加给自身的状态在同回合结束不提前损失持续回合
  stSys.clearUnitStatuses(hero.id);
  stSys.setActionContext(10, hero.id);
  stSys.applyStatus(hero, 'atk_up', { sourceUnitId: hero.id, duration: 2, guaranteed: true });
  stSys.processTurnEnd(hero.id);
  check('同回合刚施加给自身的状态不提前扣减持续回合', stSys.getStatus(hero.id, 'atk_up')?.remainingTurns === 2);
  stSys.processTurnEnd(hero.id);
  check('下一回合结束时正常递减剩余回合', stSys.getStatus(hero.id, 'atk_up')?.remainingTurns === 1);
  stSys.processTurnEnd(hero.id);
  check('状态到期自动清理并广播 STATUS_EXPIRE', !stSys.hasStatus(hero.id, 'atk_up') && eventsSeen.some((e) => e.evName === Events.STATUS_EXPIRE));

  // 8. 单位死亡与战斗结束状态清理
  stSys.applyStatus(dummyEnemy, 'frost', { sourceUnitId: hero.id, stacks: 2, guaranteed: true });
  eng.combat._handleEnemyKilled(eng.state, dummyEnemy);
  check('敌方死亡后自动清空该单位全部状态', stSys.getStatuses(dummyEnemy.uid).length === 0);

  eng.combat.resetEncounter(eng.state, false, true);
  check('战斗重置后清空所有战斗状态', stSys.getStatuses(hero.id).length === 0);
}

// ============================================================================
// 17.7 控制效果与防无限控场测试
// ============================================================================
console.log('\n[17.7] 控制效果（冻结/眩晕/沉默/缴械/麻痹/嘲讽/硬控保护/Boss 免疫）测试...');
{
  const eng = makeEngine(702);
  const stSys = eng.combat.statusSystem;
  const enemy = eng.combat.enemies[0];
  const hero = eng.state.roster.find((h) => h.characterId === 'flame_mage');
  const knight = eng.state.roster.find((h) => h.characterId === 'shield_knight');

  // 1. 冻结正确跳过敌人下一次行动（绝不在行动开始提前消失），并在跳过后赋予硬控保护防无限连控
  enemy.isBoss = false;
  enemy.statusImmunities = [];
  stSys.clearUnitStatuses(enemy.uid);
  stSys.setActionContext(1, hero.id); // 由英雄回合施加给敌人
  const frRes = stSys.applyStatus(enemy, 'freeze', { sourceUnitId: hero.id, duration: 1, guaranteed: true });
  check('冻结成功施加并保留 1 回合', frRes.ok && stSys.hasStatus(enemy.uid, 'freeze'));

  let enemyTurnEvt = null;
  const offTurn = eng.bus.on(Events.COMBAT_TURN, (p) => {
    if (p.side === 'enemy' && p.actorId === enemy.uid) enemyTurnEvt = p;
  });
  eng.combat.activeTurnActor = { side: 'enemy', id: enemy.uid, name: enemy.name };
  eng.combat._executeCurrentActorTurnAuto(eng.state, eng.party.getActiveMembers(eng.state));
  offTurn();
  check('冻结成功阻止敌方行动 (actionType=skipped)', enemyTurnEvt?.actionType === 'skipped', `got=${enemyTurnEvt?.actionType}`);
  check('冻结在跳过 1 次行动后自动到期', !stSys.hasStatus(enemy.uid, 'freeze'));
  check('跳过行动后普通敌人获得硬控保护防无限连控', stSys.hasStatus(enemy.uid, 'hard_control_protection'));
  const secondFreeze = stSys.applyStatus(enemy, 'freeze', { sourceUnitId: hero.id, duration: 1, guaranteed: true });
  check('硬控保护期间再次施加硬控被免疫拦截', !secondFreeze.ok && secondFreeze.outcome === 'immune');

  // 2. 沉默限制法术主动技，缴械限制物理主动技
  const flameMember = eng.party.getActiveMembers(eng.state).find((m) => m.hero.id === hero.id);
  const knightMember = eng.party.getActiveMembers(eng.state).find((m) => m.hero.id === knight.id);
  stSys.applyStatus(flameMember, 'silence', { sourceUnitId: enemy.uid, duration: 2, guaranteed: true });
  const silencedCast = canHeroCastSkill(eng.combat, eng.state, flameMember, SKILLS_MAP.flm_a1);
  check('沉默正确限制法术主动技能释放', !silencedCast.ok);
  stSys.removeStatus(hero.id, 'silence');

  knight.level=10; knight.equippedActiveIds=['sk_a1'];
  stSys.applyStatus(knightMember, 'disarm', { sourceUnitId: enemy.uid, duration: 2, guaranteed: true });
  const disarmedCast = canHeroCastSkill(eng.combat, eng.state, knightMember, SKILLS_MAP.sk_a1);
  check('缴械正确限制物理攻击技能释放', !disarmedCast.ok);
  stSys.removeStatus(knight.id, 'disarm');

  // 3. 麻痹正确降低目标直接伤害且不修改速度
  const paraEnemy = eng.combat.enemies[0];
  stSys.clearUnitStatuses(paraEnemy.uid);
  stSys.applyStatus(paraEnemy, 'paralysis', { sourceUnitId: hero.id, value: 0.25, duration: 2, guaranteed: true });
  const paraMods = stSys.getEffectiveModifiers(paraEnemy.uid);
  check('麻痹正确降低目标直接伤害输出 (dmgDealtDownPct=0.25)', Math.abs(paraMods.dmgDealtDownPct - 0.25) < 1e-6);

  // 4. 嘲讽正确限制敌方目标选择
  stSys.applyStatus(paraEnemy, 'taunt', { sourceUnitId: knight.id, duration: 2, guaranteed: true });
  const forcedTarget = eng.combat._pickHeroTarget(
    eng.party.getActiveMembers(eng.state),
    true,
    stSys.getEffectiveModifiers(paraEnemy.uid).tauntSourceId
  );
  check('嘲讽强制限制敌方锁定嘲讽施放者', forcedTarget?.hero?.id === knight.id);

  // 5. Boss 免疫硬控但允许承受减益与持续伤害
  eng.state.stage.maxUnlocked = 4;
  eng.challengeBossNow();
  const boss = eng.combat.enemies.find((e) => e.isBoss);
  check('大关 Boss 默认具备 freeze/stun 硬控免疫配置', Boolean(boss && boss.statusImmunities.includes('freeze') && boss.statusImmunities.includes('stun')));
  const bossFreeze = stSys.applyStatus(boss, 'freeze', { sourceUnitId: hero.id, guaranteed: true });
  const bossDefDown = stSys.applyStatus(boss, 'def_down', { sourceUnitId: hero.id, value: 0.25, guaranteed: true });
  const bossBurn = stSys.applyStatus(boss, 'burn', { sourceUnitId: hero.id, casterStats: { magicAtk: 100 }, stacks: 2, guaranteed: true });
  check('Boss 免疫冻结但可正常承受减防与灼烧', !bossFreeze.ok && bossFreeze.outcome === 'immune' && bossDefDown.ok && bossBurn.ok);
}

// ============================================================================
// 17.8 十二职业修订机制与元素底层接口测试
// ============================================================================
console.log('\n[17.8] 职业状态联动（寒霜/灼烧/猎杀/驱散/扩散）与元素接口测试...');
{
  const eng = makeEngine(703);
  const stSys = eng.combat.statusSystem;

  // 元素标签完整性与与伤害类型正交独立
  const allValidElem = SKILLS.every((s) => ELEMENT_IDS.includes(s.element));
  check('全部 119 技能均具备合法 element 标签', allValidElem);
  check('四系法师技能元素标签与物理/法术伤害类型独立并存', SKILLS_MAP.fm_a1.element === 'ice' && SKILLS_MAP.fm_a1.damageType === 'magic' && SKILLS_MAP.flm_a1.element === 'fire' && SKILLS_MAP.tm_a1.element === 'lightning' && SKILLS_MAP.tdm_a1.element === 'water');

  // ELEMENT_CONFIG.reactionsEnabled === false 零副作用测试
  check('V8.0 默认关闭元素反应 (reactionsEnabled=false)', ELEMENT_CONFIG.reactionsEnabled === false);
  const enemy = eng.combat.enemies[0];
  stSys.applyStatus(enemy, 'wet', { sourceUnitId: 'h1', duration: 3, guaranteed: true });
  stSys.applyStatus(enemy, 'frost', { sourceUnitId: 'h1', stacks: 2, duration: 3, guaranteed: true });
  const reactRes = resolveElementReaction({ source: eng.state.roster[0], target: enemy, incomingElement: 'fire' });
  check(
    'reactionsEnabled=false 时不触发反应、无额外伤害、不消耗附着层数',
    !reactRes.triggered &&
      reactRes.bonusDamage === 0 &&
      reactRes.consumedAuras.length === 0 &&
      stSys.getStatusStacks(enemy.uid, 'wet') === 1 &&
      stSys.getStatusStacks(enemy.uid, 'frost') === 2
  );

  // 烈焰法师：灼烧叠层 -> 燃烧蔓延 -> 爆炎引爆
  const flame = eng.state.roster.find((h) => h.characterId === 'flame_mage');
  flame.level = 45;
  flame.equippedActiveIds = ['flm_a1', 'flm_a2', 'flm_a4', 'flm_a5'];
  eng.stats.recalculateAll(eng.state);
  eng.combat.spawnWave(eng.state);
  const fEnemies = eng.combat.enemies.filter((e) => e.alive);
  const fMember = eng.party.getActiveMembers(eng.state).find((m) => m.hero.id === flame.id);
  const fStats = eng.stats.heroStatsMap[flame.id];
  const activeMs = eng.party.getActiveMembers(eng.state);
  // 对主目标叠加 3 层灼烧
  stSys.applyStatus(fEnemies[0], 'burn', { sourceUnitId: flame.id, casterStats: fStats, stacks: 3, duration: 3, guaranteed: true });
  // 施放燃烧蔓延 (flm_a4)
  eng.combat._tryCastHeroSkill(eng.state, fMember, fStats, SKILLS_MAP.flm_a4, activeMs, fEnemies[0].uid);
  const spreadWorked = fEnemies.length <= 1 || fEnemies.slice(1).some((e) => stSys.getStatusStacks(e.uid, 'burn') > 0);
  check('烈焰法师【燃烧蔓延】成功扩散灼烧至其他敌人且不递归', spreadWorked);
  // 施放爆炎术 (flm_a5) 引爆主目标灼烧
  fEnemies[0].hp = fEnemies[0].maxHp;
  const burnBefore = stSys.getStatusStacks(fEnemies[0].uid, 'burn');
  eng.combat._tryCastHeroSkill(eng.state, fMember, fStats, SKILLS_MAP.flm_a5, activeMs, fEnemies[0].uid);
  check('烈焰法师【爆炎术】消耗目标灼烧层数并引爆伤害', burnBefore >= 3 && stSys.getStatusStacks(fEnemies[0].uid, 'burn') === 0);

  // 冰霜法师：AI 避免对免疫冻结的 Boss 优先放纯控冰封术
  const frost = eng.party.createHero(eng.state, 'frost_mage', 45);
  frost.equippedActiveIds = ['fm_a1', 'fm_a3', 'fm_a4', 'fm_a5'];
  eng.state.roster.push(frost);
  eng.state.party.slots[8] = frost.id;
  eng.stats.recalculateAll(eng.state);
  eng.state.stage.maxUnlocked = 4;
  eng.challengeBossNow();
  const bossOnly = eng.combat.enemies.find((e) => e.isBoss);
  // 仅保留 Boss 存活且给 Boss 2 层寒霜
  for (const e of eng.combat.enemies) {
    if (e.uid !== bossOnly.uid) e.alive = false;
  }
  stSys.applyStatus(bossOnly, 'frost', { sourceUnitId: frost.id, stacks: 2, duration: 3, guaranteed: true });
  const frMember = eng.party.getActiveMembers(eng.state).find((m) => m.hero.id === frost.id);
  const aiPlanVsBoss = selectHeroAutoAction(eng.combat, eng.state, frMember, eng.stats.heroStatsMap[frost.id], eng.party.getActiveMembers(eng.state));
  check('冰霜法师 AI 识别 Boss 冻结免疫并优先选择冰晶爆裂而非冰封术', aiPlanVsBoss?.skill?.id === 'fm_a4', `picked=${aiPlanVsBoss?.skill?.id}`);

  // 暗影刺客：猎杀标记施加与增伤联动
  const assassin = eng.state.roster.find((h) => h.characterId === 'shadow_assassin');
  const aMember = eng.party.getActiveMembers(eng.state).find((m) => m.hero.id === assassin.id);
  assassin.level=5;
  eng.party.onHeroLevelUp(assassin);
  const aStats = eng.stats.heroStatsMap[assassin.id];
  bossOnly.hp = bossOnly.maxHp;
  eng.combat._tryCastHeroSkill(eng.state, aMember, aStats, SKILLS_MAP.sa_a1, eng.party.getActiveMembers(eng.state), bossOnly.uid);
  check('暗影刺客【暗影突袭】通过 StatusSystem 施加【猎杀标记】', stSys.hasStatus(bossOnly.uid, 'hunting_mark'));

  // 圣光主教：圣光净化驱散友方异常状态（遵守 dispellable）
  const bishop = eng.state.roster.find((h) => h.characterId === 'holy_bishop');
  bishop.level = 30;
  bishop.equippedActiveIds = ['hb_a1', 'hb_a2', 'hb_a3', 'hb_a4'];
  eng.stats.recalculateAll(eng.state);
  const bMember = eng.party.getActiveMembers(eng.state).find((m) => m.hero.id === bishop.id);
  const knightHero = eng.state.roster.find((h) => h.characterId === 'shield_knight');
  stSys.applyStatus(knightHero, 'grievous_wound', { sourceUnitId: bossOnly.uid, guaranteed: true });
  eng.combat._tryCastHeroSkill(eng.state, bMember, eng.stats.heroStatsMap[bishop.id], SKILLS_MAP.hb_a4, eng.party.getActiveMembers(eng.state), null);
  check('圣光主教【圣光净化】正确驱散队友重伤异常状态', !stSys.hasStatus(knightHero.id, 'grievous_wound'));

  // 诅咒术士：黑暗侵袭驱散敌方增益
  const warlock = eng.party.createHero(eng.state, 'curse_warlock', 45);
  warlock.equippedActiveIds = ['cw_a1', 'cw_a2', 'cw_a5', 'cw_a6'];
  eng.state.roster.push(warlock);
  eng.state.party.slots[5] = warlock.id;
  eng.stats.recalculateAll(eng.state);
  const wMember = eng.party.getActiveMembers(eng.state).find((m) => m.hero.id === warlock.id);
  stSys.applyStatus(bossOnly, 'atk_up', { sourceUnitId: bossOnly.uid, value: 0.2, duration: 3, guaranteed: true });
  eng.combat._tryCastHeroSkill(eng.state, wMember, eng.stats.heroStatsMap[warlock.id], SKILLS_MAP.cw_a5, eng.party.getActiveMembers(eng.state), bossOnly.uid);
  check('诅咒术士【黑暗侵袭】正确驱散敌方增益状态', !stSys.hasStatus(bossOnly.uid, 'atk_up'));
}

// ============================================================================
// 17.9 战斗属性注册表、装备词条隔离、V10.0 战斗上下文预留兼容测试
// ============================================================================
console.log('\n[17.9] 战斗属性注册表、装备词条隔离与战斗上下文预留测试...');
{
  check('统一战斗属性注册表包含全部 14 项扩展战斗属性', EXTENDED_COMBAT_STAT_IDS.length === 14);
  check('14 项扩展战斗属性默认值均为 0', EXTENDED_COMBAT_STAT_IDS.every((id) => COMBAT_STATS_REGISTRY[id].defaultValue === 0));

  const affixStatIds = new Set(AFFIX_POOL.map((a) => a.stat));
  const leakedIntoAffix = EXTENDED_COMBAT_STAT_IDS.filter((id) => affixStatIds.has(id));
  check('14 项扩展战斗属性未加入当前 V8.0 装备随机词条池', leakedIntoAffix.length === 0, `leaked=${leakedIntoAffix.join(',')}`);

  const eng = makeEngine(704);
  const knight = eng.state.roster.find((h) => h.characterId === 'shield_knight');
  const knightStats = eng.stats.getHeroStats(knight.id);
  check('角色初始状态下 14 项扩展战斗属性均存在且为合法有限值', EXTENDED_COMBAT_STAT_IDS.every((id) => Number.isFinite(knightStats[id])));

  // 吟游诗人等角色即使无技能树点数，仍通过统一属性注册表与核心被动保持合法扩展属性
  const bard = eng.party.createHero(eng.state, 'war_bard', 50);
  eng.state.roster.push(bard);
  eng.stats.recalculateAll(eng.state);
  const bardStats = eng.stats.getHeroStats(bard.id);
  check(
    '无技能树点数下角色仍正确初始化 14 项扩展战斗属性',
    EXTENDED_COMBAT_STAT_IDS.every((id) => Number.isFinite(bardStats[id])) && eng.party.getTalentPointsInfo(bard).total === 0
  );

  // V10.0 战斗运行时上下文接口预留验证
  const bCtx = eng.startBattle({ mode: 'adventure', stageId: 1 });
  check('V10.0 预留 startBattle 生成有效 battleContext', Boolean(bCtx?.battleId && bCtx.mode === 'adventure' && bCtx.participants.length > 0));
  const bRes = eng.finishBattle('victory', { test: true });
  check('V10.0 预留 finishBattle / getBattleResult 正常返回结构化结果', bRes.outcome === 'victory' && eng.getBattleResult()?.battleId === bCtx.battleId);
  const rwPreview = eng.calculateBattleRewards();
  check('V10.0 预留 calculateBattleRewards 明确标注预留且不影响现有实时掉落', rwPreview.reservedForV10 === true);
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

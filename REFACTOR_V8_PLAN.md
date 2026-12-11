# 放置 RPG V8.0 —— 固定角色与职业技能树重构影响分析与实施计划 (`REFACTOR_V8_PLAN.md`)

> **基线版本**：v7.31.1（分支 `gem-test`，提交 `8550f2a`）
> **生成日期**：2026-12-11
> **范围原则**：基于现有原生 JS ES Modules + `GameEngine` + `EventBus` + `state` 架构做增量重构，保留未提交用户文件（`待办.txt`、`assets/pixel/_cc0_original/`、`assets/test/`），不引入第三方前端框架或运行时依赖。

---

## 1. 基线测量结果（V7.31.1 修改前）

在改动任何源代码前，已实际运行全套基线验证命令：

| 验证项 | 命令 | 结果 | 关键指标 |
|---|---|---|---|
| V7 回归测试 | `node scripts/verify-v7.js` | **65 通过 / 0 失败** | 存档/推关/扫荡/抽卡/消耗品/装备/迷宫/真空期行动/双九宫格/导出表全部通过 |
| 12 小时数值仿真 | `node scripts/simulate.js` | **成功 (785 ms)** | 12h 均等 Lv.73.0，最高 10-4 (#40)，有效 DPS 38.3K，大关通关 9，累计金币 60M；离线 4h 击杀 506 / +250.67M EXP / +84.19M 金币 (Lv.73→83) |
| 数据表导出 | `node scripts/export-data.js` | **成功** | 导出 29 张 CSV/JSON 表（`03_hero_classes`=8, `04_hero_skills`=118, `23_skill_trees`=108, `24_job_advancements`=21） |

---

## 2. 全局关键符号引用审计（18 项）

| 符号 | 总引用数 | 分布文件 | V8.0 处置策略 |
|---|---:|---|---|
| `classId` | 389 | 27 个文件（含敌方 `monsters.js` 191 处） | 保留敌方 `classId`；我方角色同时持有 `characterId` 与固定 `classId`（12 固定角色值），不可更改 |
| `jobId` | 37 | `SaveManager`, `jobs.js`, `PartySystem`, `StatSystem`, `GameEngine`, `DebugUI`, `MobileUI`, `battleView`, `portraits`, `export-data` | 正常游戏逻辑彻底废弃；仅在 V7→V8 存档迁移时读取用于精准映射新角色 |
| `skillRanks` | 29 | `SaveManager`, `skillTrees`, `PartySystem`, `StatSystem`, `GameEngine`, `DebugUI`, `MobileUI`, `simulate` | 迁移为 `talentRanks`（技能树独立点数）；与 `skillLevels`（技能基础等级 1..10）完全解耦 |
| `equippedActiveIds` | 25 | `SaveManager`, `PartySystem`, `StatSystem`, `GameEngine`, `DebugUI`, `MobileUI`, `simulate` | 保留用于最多 4 个角色专属普通主动技能；新增 `equippedUltimateId` 装配 1 个终极技能 |
| `equippedPassiveIds` | 23 | `SaveManager`, `PartySystem`, `StatSystem`, `GameEngine`, `DebugUI`, `MobileUI` | 移除自由被动槽，改为每角色固定 `passiveId` 核心被动始终生效（兼容只读空数组防旧代码崩溃） |
| `chooseSpecialization` | 8 | `PartySystem`, `GameEngine`, `DebugUI`, `MobileUI`, `audit-*`, `simulate` | 正常入口移除；引擎/系统保留兼容拒绝对话（固定职业不可转换），防止旧入口越权改职 |
| `SPECIALIZATION_UNLOCK_LEVEL` | 18 | `classes`, `PartySystem`, `DebugUI`, `MobileUI`, `export-data`, `simulate` | 从 UI 与正常养成流程移除；保留常量导出标注 `@deprecated` 供历史脚本兼容 |
| `JOB_UNLOCK_LEVEL` | 11 | `jobs`, `PartySystem`, `export-data` | 废弃转职入口，不再在 UI 或正常引擎中触发 |
| `CLASS_STAT_PRIORITY` | 4 | `classes`, `DebugUI` | 扩展覆盖 12 个固定角色，优先读取 `CHARACTERS[id].statPriority` |
| `PARTY_SYNERGIES` | 5 | `classes`, `PartySystem`, `export-data` | 保留 6 大羁绊框架，将判定条件统一改为基于角色 `role` / `tags`（tank / physical_dps / magic_dps / healer / support） |
| `RECRUIT_CONFIG` | 21 | `classes`, `formulas`, `GachaSystem`, `PartySystem`, `ProgressionSystem`, `DebugUI`, `MobileUI`, `export-data`, `verify-v7` | `MAX_ROSTER_SIZE` 动态由 `CHARACTER_LIST.length`（当前 12）决定；保留 `BASE_COST` / `COST_GROWTH` |
| `getEffectiveSkillForHero` | 7 | `skillTrees`, `StatSystem`, `MobileUI` | 重构为统一计算：`base * (1 + 0.06*(skillLevel-1))` + 技能树节点效果（`skill_multiplier` / `skill_cooldown` / `extra_hits` / `resource_cost` 等） |
| `getHeroActiveBranchCombos` | 4 | `skillTrees`, `CombatSystem`, `MobileUI` | 废弃旧 21 条共振，返回空数组或由新核心被动 + 技能树机制替代 |
| `calcTotalTalentPoints` | 3 | `classes`, `PartySystem` | 改为新公式：`level < 10 ? 0 : Math.min(30, 5 + Math.floor((level - 10) / 2))` |
| `calcItemScore` | 15 | `formulas`, `ForgeSystem`, `LootSystem`, `DebugUI`, `MobileUI`, `audit-probe` | 扩展 12 角色定位权重（防御坦克/反击坦克/物爆/多段/法伤/持续治疗/爆发治疗/削弱辅/增益辅），确保治疗与辅助不会因低直接 DPS 评分异常 |
| `heroBaseStats` | 12 | `formulas`, `PartySystem`, `StatSystem`, `audit-*` | 解除旧 `['mage','priest','support']` 硬编码，直接读取新角色独立 `baseStats` / `growth`（含 `magicAtk` / `magicDef` / `damageType`） |
| `_heroDealDamage` | 6 | `CombatSystem` | 统一由效果处理器调用，清理旧 21 条分支共振 `if/else`，加入单段/多段/暴击/穿甲/伤害增幅/护盾分担/免死结算 |
| `_tryCastHeroSkill` | 2 | `CombatSystem` | 重构为 12 步标准技能施放管线 + 轻量效果处理器注册表（支持 19 种基础战斗效果与事件粒度防递归限制） |

---

## 3. 模块变更清单

### 3.1 新增模块
1. `src/data/characters.js`：12 个固定角色静态配置（`CHARACTERS` / `CHARACTER_LIST` / `INITIAL_CHARACTER_IDS` / `getCharacterById`），包含独立基础属性、成长、定位、`damageType`、`statPriority`、`passiveId`、6 主动 + 2 终极列表、职业资源配置、`aiProfile`、美术映射（复用到现有 CC0 像素精灵与稳定 fallback）。
2. `src/data/v8Skills.js`（或整合进 `src/data/skills.js` 并清晰分层）：
   - 12 个核心被动配置；
   - 72 个角色专属普通主动技能 + 24 个终极技能（共 96 个主动/终极技能），含完整目标类型、冷却（行动回合）、资源消耗/获取、等级解锁门槛、特殊成长声明、效果数组（`effects`）；
   - 技能等级升级公式与 API（`SKILL_LEVEL_REQUIREMENTS`, `getSkillUpgradeCost`, `canUpgradeSkill`, `getEffectiveSkillForHero`）。
3. `src/data/v8SkillTrees.js`（或重构 `src/data/skillTrees.js`）：
   - 12 角色 × 3 分支 × 5 节点 = **36 条分支、180 个数据驱动节点**（每节点 3 阶，前置阶满 + 等级 10/20/30/40/50，11 种标准效果类型，无可执行代码）。
4. `src/systems/BattleEffects.js`：统一轻量级战斗效果处理器注册表（19 种效果）+ 事件粒度控制（`OnActionStart/End`, `OnHit`, `OnCritical`, `OnDamage`, `OnDamageTaken`, `OnHeal`, `OnKill`, `OnDeath`, `OnWaveStart/End`, `OnBattleStart/End`）+ 职业资源与 EP 管理器（`getResource/gainResource/consumeResource/canConsumeResource/resetResource`）+ 递归/次数限制（每周期反击≤2、每次主动行动追击≤1、复活≤1、免死≤1、伤害分担防递归）。
5. `src/systems/BattleAI.js`：12 角色独立智能自动战斗 AI 评分系统（与手动操作共享同一合法性检查）。
6. `scripts/verify-v8.js`：完整 V8.0 回归验收套件（覆盖角色/技能/技能树/战斗资源/AI/V7→V8 存档迁移/离线/迷宫/边界条件）。
7. `REFACTOR_V8_REPORT.md`：最终交付报告。

### 3.2 修改模块
- **数据层**：`src/data/classes.js`（保留阵型/六维/羁绊并兼容映射 12 角色）、`src/data/skills.js`、`src/data/skillTrees.js`、`src/data/formulas.js`（`heroBaseStats`、`calcItemScore`、`calcExpectedDps`、技能升级金币费用、EP/资源常量）、`src/data/heroArt.js`（12 角色立绘配色与像素精灵映射）。
- **核心与存档**：`src/core/EventBus.js`（新增技能升级/天赋更新/资源/复活事件）、`src/core/SaveManager.js`（`SAVE_VERSION = 8`、新 V8 键 `idle_rpg_party_save_v8`、保留 V7 备份、完整幂等 V7→V8 迁移与迁移报告）。
- **子系统**：`src/systems/PartySystem.js`（固定角色创建、唯一永久库、指定角色招募、技能解锁/装配/升级、`talentRanks` 技能树加点与免费重置、禁用转职/专精）、`src/systems/GachaSystem.js`（从尚未拥有角色随机抽卡、不重复、集齐禁用且不扣碎片）、`src/systems/StatSystem.js`（独立基础属性、核心被动、`talentRanks` 属性加成、移除自由被动槽与旧 `jobId`）、`src/systems/CombatSystem.js`（接入 `BattleEffects` 与 `BattleAI`、EP 与职业资源、持续治疗 HoT、护盾/嘲讽/分担/反击/追击/复活/免死、手动终极技能与阵亡目标复活）、`src/systems/TowerSystem.js`（临时佣兵改用 12 固定角色模板且不污染永久拥有状态）、`src/systems/OfflineSystem.js`（适配新角色多段/HoT/资源/终极技能/辅助增益估算）、`src/GameEngine.js`（对外新增固定角色招募、图鉴、技能升级、终极技能装配、新技能树加点/重置 API，安全移除/拒绝对旧专精与转职的调用）。
- **UI 层**：`src/ui/DebugUI.js`、`index.html`、`mobile-ui/MobileUI.js`、`mobile-ui/battleView.js`、`mobile-ui/index.html`、`mobile-ui/mobile.css`、`mobile-ui/portraits.js`、`mobile-ui/gameIcons.js`、`mobile-ui/pixelVfx.js`。
- **脚本与文档**：`scripts/simulate.js`、`scripts/export-data.js`、`docs/SYSTEMS.md`、`CHANGELOG.md`、`README.md`、`package.json`。

### 3.3 废弃/兼容保留模块
- `src/data/jobs.js`：正常游戏逻辑完全废弃；仅保留静态表供 `SaveManager.migrate()` 读取旧 `jobId` 以精准推断角色迁移目标。
- `src/data/heroes.js`：12 固定角色已自带固定名称；旧随机名池仅保留供迷宫临时佣兵或兼容引用。
- 旧 21 条分支共振（`getHeroActiveBranchCombos`）：彻底从战斗逻辑清理，保留空返回兼容函数避免外部调用报错。

---

## 4. V7 → V8 存档迁移方案

1. **存储键与备份**：
   - 新键：`idle_rpg_party_save_v8`（`SAVE_VERSION = 8`）；
   - 读取时若 V8 键不存在则自动读取 V7 键 `idle_rpg_party_save_v7`，并将原始 V7 JSON 备份至 `idle_rpg_party_save_v7_backup`（不覆盖已有备份）。
2. **职业精准映射优先级**（基于真实 `src/data/jobs.js`）：
   - `jobId` 优先映射：
     - `paladin`/`warlord` → `shield_knight`；`sunder_lord`/`blood_reaver`/`sword_saint`/`army_breaker` → `berserker_guard`；
     - `shadow_king`/`plague_king`/`gale_blade` → `shadow_assassin`；`deadeye`/`rain_lord`/`ranger_lord` → `combo_fighter`；
     - `frost_queen` → `frost_mage`；`pyromancer` → `flame_mage`；`arcane_master` → `thunder_mage`；
     - `wishgranter`/`harvest_king` → `life_priest`；`saint`/`inquisitor` → `holy_bishop`；
     - `warden` → `curse_warlock`；`war_commander` → `war_bard`。
   - `classId` 默认映射：`tank`→`shield_knight`，`warrior`→`berserker_guard`，`assassin`→`shadow_assassin`，`archer`→`combo_fighter`，`mage`→`flame_mage`，`priest`→`holy_bishop`，`support`→`war_bard`。
   - `novice` 确定性映射：按六维加点 / 已装配技能 / 装备主属性在尚未被占用的初始或相近角色中确定性分配。
3. **去重与超容（>12）处理**：
   - 按「已上阵优先 → 等级降序 → 战力/装备数降序」排序；
   - 已映射角色若冲突，优先分配同定位/相近定位尚未拥有的唯一角色（如第二名法师→冰霜/雷霆/潮汐，第二名治疗→生命祭司，第二名坦克→狂战守卫，第二名辅助→诅咒术士）；
   - 超过 12 名的溢出旧角色：按升级公式 `sum(expToNextLevel(1..level-1)) + exp` 精确核算并返还至 `currencies.expPool`，卸下全部装备入仓库（满仓进 `overflow`），绝不凭空生成装备；
   - 生成结构化 `migrationReport`（保留在 `state.meta.v8MigrationReport`，并标记幂等位 `migratedFromV7: true`，重复加载不二次补偿）。
4. **数据重置与保留**：
   - 保留：角色等级、六维 `statAlloc`、六槽装备/强化/宝石/锁定、金币、经验池、碎片、材料、仓库、`overflow`、关卡、生活设施、迷宫进度、神器、设置、统计；
   - 清空旧 `skillRanks`、`jobId`、`equippedPassiveIds`，初始化 `talentRanks = {}`、`skillLevels = {}`（已解锁技能均为 Lv.1）、自动装配该角色已解锁主动技能（≤4）与首个终极技能（≥Lv.15）。

---

## 5. 潜在兼容风险与防护措施

1. **敌人与消耗品依赖旧 `dots` / `defDownPct` / `atkDownPct`**：保留 `CombatSystem` 底层敌方减益/DoT 结算逻辑，仅新角色技能不依赖复杂异常状态。
2. **多段攻击与反击/追击导致无限循环或 EP 刷爆**：在 `BattleEffects` 中显式传递 `sourceType: 'action' | 'counter' | 'follow_up' | 'hot' | 'redirect'`，仅 `'action'` 产生行动级 EP 和触发追击，`'counter'` 不触发反击，`'redirect'` 不再分担。
3. **复活术选择阵亡目标**：`CombatSystem` 与 `BattleAI` 对 `targetType === 'dead_ally'` 单独走阵亡队友筛选路径，且记录每场战斗 `revivedOnce` 映射，每人每场至多被复活 1 次。
4. **UI 频繁重建 DOM**：新增的职业资源条、终极能量条、Buff/HoT 图标均走 `_renderIfChanged` 结构签名 + 数值原地更新。
5. **旧测试 `scripts/verify-v7.js`**：保留原文件作为历史参照；针对 V8 架构变化（如固定 12 角色、无转职、无重复抽卡）在 `scripts/verify-v8.js` 中建立全量新验收测试，并在报告中说明 V7 差异项。

---

## 6. 分阶段实施与测试计划

| 阶段 | 核心交付 | 阶段验收与进度 |
|---|---|---|
| **Phase 0** | 项目分析、符号审计、基线测试、`REFACTOR_V8_PLAN.md` | ✅ 已完成 |
| **Phase 1** | `characters.js`、固定 12 角色创建/唯一库/指定招募/不重复抽卡、属性成长与装备评分适配 | ✅ 已完成 |
| **Phase 2** | 96 技能 + 12 核心被动、`BattleEffects`、EP & 职业资源、技能等级、12 角色专属 `BattleAI` | ✅ 已完成 |
| **Phase 3** | 36 分支 180 节点数据驱动技能树、`talentRanks` 与 `skillLevels` 解耦、新点数公式、清理旧共振 | ✅ 已完成 |
| **Phase 4** | `SAVE_VERSION = 8` 幂等迁移、羁绊/迷宫/离线收益/数据导出全面适配 | ✅ 已完成 |
| **Phase 5** | 移动端（402×874 单屏）与桌面端 UI 全面重构（角色/图鉴/招募/技能升级/三列技能树/战斗 HUD） | ✅ 已完成 |
| **Phase 6** | `verify-v8.js` 全量回归、12h 数值仿真与 12 职业对比调优、文档与 `REFACTOR_V8_REPORT.md` | ✅ 已完成 |

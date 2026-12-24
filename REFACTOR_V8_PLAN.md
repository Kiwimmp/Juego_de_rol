# 放置 RPG V8.0 —— 固定角色、职业技能树与异常状态重构实施计划 (`REFACTOR_V8_PLAN.md`)

> **历史归档（V8.0 重构计划，2026-12）**：记录当时的基线与实施方案，不代表当前状态。当前文档见 [README.md](README.md)、[docs/BATTLE_RULES.md](docs/BATTLE_RULES.md) 与 [docs/SYSTEMS.md](docs/SYSTEMS.md)。

> **基线版本**：v7.31.1（分支 `gem-test`，提交 `8550f2a`）
> **当前增量修订基准**：v8.0.1（提交 `4f77bfa`） → **V8.0 需求修订版（异常状态 / 统一战斗属性 / 元素底层 / 十二职业修订 / 长期架构预留）**
> **生成与修订日期**：2026-12-11
> **范围原则**：基于现有原生 JS ES Modules + `GameEngine` + `EventBus` + `state` 架构做增量重构，保留未提交用户文件（`待办.txt`、`assets/pixel/_cc0_original/`、`assets/test/`），不引入第三方前端框架或运行时依赖；不提前实施 V9.0 装备重构、V10.0 关卡循环重构或 V11.0 全局数值经济平衡。

---

## 1. 基线测量结果（修改前与 V8.0.1 阶段基线）

| 验证项 | 命令 | V7.31.1 基线 (`8550f2a`) | V8.0.1 阶段基线 (`4f77bfa`) |
|---|---|---|---|
| V8 回归测试 | `node scripts/verify-v8.js` | N/A | **69 通过 / 0 失败** |
| V7 历史回归 | `node scripts/verify-v7.js` | **65 通过 / 0 失败** | **64 通过 / 1 预期差异**（固定 12 角色唯一抽卡） |
| 12 小时数值仿真 | `node scripts/simulate.js --hours=12` | Lv.73.0 / 10-4 (#40) / DPS 38.3K | Lv.81.0 / 12-4 (#48) / DPS 92.7K / 0 团灭 |
| 12 职业单目标基准 | `node scripts/simulate.js --benchmark` | N/A | **12/12 角色位于定位带内** |
| 数据表导出 | `node scripts/export-data.js` | 29 张表 | 29 张表 |
| PixelFX 技能映射审计 | 108 技能映射核验 | N/A | **108/108 合法（0 缺失 / 0 无效路径或调色板）** |

---

## 2. 全局关键符号引用审计（18 项，已于 V8.0.0 完成重构）

| 符号 | 原引用数 | V8.0 处置状态 |
|---|---:|---|
| `classId` | 389 | 保留敌方 `classId`；我方角色同时持有 `characterId` 与固定 `classId`（12 固定角色值），不可更改 |
| `jobId` | 37 | 正常游戏逻辑彻底废弃；仅保留 `SaveManager.migrate()` 读取旧 `jobId` |
| `skillRanks` | 29 | 迁移为 `talentRanks`（技能树独立点数），与 `skillLevels`（技能等级 1..10）解耦 |
| `equippedActiveIds` | 25 | 保留用于最多 4 个角色专属普通主动技能；新增 `equippedUltimateId` 装配 1 个终极技能 |
| `equippedPassiveIds` | 23 | 移除自由被动槽，改为每角色固定 `passiveId` 核心被动始终生效 |
| `chooseSpecialization` | 8 | 正常入口移除；引擎/系统明确拒绝转职 |
| `SPECIALIZATION_UNLOCK_LEVEL` / `JOB_UNLOCK_LEVEL` | 29 | 正常流程废弃，仅保留兼容常量 |
| `CLASS_STAT_PRIORITY` / `PARTY_SYNERGIES` / `RECRUIT_CONFIG` | 30 | 全部适配 12 固定角色与 `role`/`tags` |
| `getEffectiveSkillForHero` | 7 | 统一计算技能等级倍率 + 技能树节点效果（扩展支持 15 种状态/控制/DoT/HoT 效果类型） |
| `getHeroActiveBranchCombos` | 4 | 废弃旧 21 条共振，返回空数组 |
| `calcTotalTalentPoints` | 3 | `level < 10 ? 0 : Math.min(30, 5 + Math.floor((level - 10) / 2))` |
| `calcItemScore` / `heroBaseStats` | 27 | 解除旧职业硬编码，按 12 角色独立配置与定位权重计算 |
| `_heroDealDamage` / `_tryCastHeroSkill` | 8 | 统一由 `BattleEffects` + `StatusSystem` 结算管线驱动 |

---

## 3. V8.0 需求修订核心架构设计

本次需求修订撤销此前“暂不实现异常状态/控制/DoT”的临时限制，在保留已完成 12 固定角色、技能等级、36 分支 180 节点技能树、V7→V8 存档迁移和双端 UI 基础上，正式补齐并升级以下 6 大系统底座：

### 3.1 统一战斗属性注册表（`src/data/combatStats.js`）
- 建立统一注册表 `COMBAT_STATS_REGISTRY`，完整覆盖基础战斗属性与 **14 项新增扩展战斗属性**（默认均为 `0`）：
  - `effectHit`（效果命中）、`effectResist`（效果抵抗）
  - `controlPower`（控制强度）、`controlResist`（控制抗性）
  - `controlDurationBonus`（控制时间加成）、`controlDurationReduction`（控制时间减免）
  - `dotDamageBonus`（持续伤害加成）、`dotDamageReduction`（持续伤害减免）
  - `debuffPower`（减益强度）、`debuffResist`（减益抗性）
  - `buffPower`（增益强度）、`buffDurationBonus`（增益时间加成）
  - `shieldPower`（护盾强度）、`hotPower`（持续治疗加成）
- 每个注册项包含：`id`、`name`、`defaultValue`、`valueType`、`min`、`max`、`stackMode`、`displayFormat`、`category`。
- `StatSystem` 直接读取注册表完成初始化、修正汇总与边界钳制，**禁止为单个扩展属性重复写死计算分支**；**不将这 14 项加入 V8.0 装备随机词条池**（为 V9.0 装备词条直接引用 `statId` 预留统一接口）。

### 3.2 数据驱动异常状态系统（`src/data/statusEffects.js` + `src/systems/StatusSystem.js`）
- **8 大效果分类**：`buff`、`debuff`、`hard_control`、`soft_control`、`dot`、`hot`、`elemental_aura`、`special`，支持多 `tags` 与 `element` 标注。
- **首批完整静态配置（16+ 种）**：
  - 硬控制：`freeze`（冻结）、`stun`（眩晕）
  - 软控制：`paralysis`（麻痹，降低直接伤害，不改变行动速度）、`silence`（沉默，限制指定类别主动技能）、`disarm`（缴械，限制物理攻击类技能）、`taunt`（嘲讽，限制合法目标选择）
  - 持续伤害：`burn`（灼烧，法术 DoT，可叠层与引爆）、`poison`（中毒，通用 DoT）、`bleed`（流血，物理 DoT）
  - 减益：`grievous_wound`（重伤，降低受疗）、`atk_down`（攻击削弱）、`def_down`（防御削弱）、`vulnerability`（易伤）
  - 元素附着：`frost`（寒霜，冰元素附着/可叠层供冰封与冰爆消耗）、`wet`（潮湿，水元素附着，预留反应接口）
  - 持续治疗：`heal_over_time`（统一状态生命周期管理，支持扩散/绽放/延长）
  - 职业特殊与标准增益：`hunting_mark`（猎杀标记）、`atk_up`、`def_up`、`crit_up`、`dmg_reduction`、`dmg_amp`、`heal_received_up`、`hard_control_protection`（硬控保护）
- **5 种叠加策略（由静态配置决定）**：`refresh`、`stack`、`replace`、`strongest`、`independent`。
- **运行时状态实例与静态配置彻底分离**：含 `instanceId`、`statusId`、`sourceUnitId`、`targetUnitId`、`stacks`、`remainingTurns`、`appliedAtAction`、`snapshot`、`skillId`、`strength`、`tickCount`、`order`、`dispellable`、`justApplied`、`meta`。
- **统一接口**：`applyStatus`、`removeStatus`、`hasStatus`、`getStatus`、`getStatuses`、`getStatusStacks`、`consumeStatusStacks`、`refreshStatus`、`dispelStatuses`、`processTurnStart`、`processTurnEnd`、`clearBattleStatuses`、`getEffectiveModifiers`。
- **等速 CTB 10 步回合生命周期**：
  1. 检查单位存活；
  2. 处理行动开始的持续伤害（DoT）与持续治疗（HoT）及状态触发；
  3. 再次检查单位存活（DoT 击杀立即中止行动）；
  4. 处理技能冷却（-1）与每周期护栏重置；
  5. 判断硬控制状态（`freeze` / `stun`）；
  6. 若被硬控则跳过正常行动（并记录跳过事件、赋予普通敌人短暂硬控保护），否则校验 `silence` / `disarm` / `taunt` 后执行正常行动；
  7. 处理行动结束效果；
  8. 更新该单位状态持续时间（跳过 `justApplied` 新施加状态，避免同回合提前损耗）；
  9. 移除已到期状态；
  10. 广播状态变化事件。
  > 关键保障：冻结/眩晕在步骤 5 生效阻止行动，在步骤 8 才递减剩余回合，绝不会在行动开始时先过期而失效；同一行动中刚施加给自身的状态因 `justApplied` 标记在本回合步骤 8 清除标记而非扣减回合。
- **状态命中、控制与离散回合时长公式**：
  - 普通异常：`chance = clamp(baseChance * (1 + caster.effectHit) * (1 - target.effectResist), 0, 1)`
  - 控制状态：`chance = clamp(baseChance * (1 + caster.effectHit) * (1 + caster.controlPower) * (1 - target.effectResist) * (1 - target.controlResist), 0, 1)`
  - 离散控制持续时间方案（防少量加成直接翻倍）：
    ```js
    const rawDuration = baseDuration * (1 + caster.controlDurationBonus) * (1 - target.controlDurationReduction);
    const duration = clamp(Math.max(1, Math.floor(rawDuration + 1e-6)), 1, maxControlDuration);
    ```
    - 说明：对于 `baseDuration = 1` 的冻结/眩晕，少量 `+20%`/`+30%` 控制时间加成得到 `1.2`/`1.3`，向下取整仍为 `1` 回合；仅当总加成累积达到 `+100%`（或 `baseDuration = 2` 配合 `+50%`）才跨阈值增加整 1 回合；硬控制设置全局上限 `MAX_HARD_CONTROL_DURATION = 2` 回合，彻底杜绝无限控场。
  - 减益与增益强度：
    - `effectiveDebuff = baseDebuff * (1 + caster.debuffPower) * (1 - target.debuffResist)`
    - `effectiveBuff = baseBuff * (1 + caster.buffPower)`
- **防无限控制规则（配置化）**：
  - 普通敌人因硬控跳过行动后自动获得 1 回合 `hard_control_protection`（期间免疫硬控）；
  - 精英敌人拥有较高默认 `controlResist`（如 `0.35`）与 `effectResist`（如 `0.20`）；
  - Boss 单位默认配置 `statusImmunities: ['freeze', 'stun']` 免疫硬控制（但仍可正常承受 `atk_down`、`def_down`、`vulnerability`、`grievous_wound`、`burn`、`frost`、`wet`、`hunting_mark` 等减益、附着与 DoT），不实现 Boss 韧性条。
- **10 项未来装备兼容事件（`EventBus`）**：
  - `STATUS_APPLY`、`STATUS_RESIST`、`STATUS_REMOVE`、`STATUS_EXPIRE`、`STATUS_DISPEL`、`STATUS_TICK`、`CONTROL_APPLIED`、`CONTROL_RESISTED`、`SHIELD_APPLIED`、`SHIELD_BROKEN`。
  - 施加结果明确区分：`applied` / `failed_roll` / `resisted` / `immune` / `invalid_target`。

### 3.3 元素系统底层接口（`src/data/elements.js`）
- 5 种元素：`none`、`ice`、`fire`、`lightning`、`water`，与 `damageType`（`physical`/`magic`）完全正交独立。
- 所有 108 技能补充 `element` 字段并传递至伤害与状态事件。
- 预留 `ELEMENT_CONFIG = { reactionsEnabled: false }` 与 `resolveElementReaction({ source, target, incomingElement, actionContext })`；当 `reactionsEnabled === false` 时严格零副作用（不产生额外伤害、不消耗元素附着、不生成新状态、不改动资源或统计）。

### 3.4 十二角色技能与机制修订（对应修订文档第 6 节）
| 角色 | 本次修订重点 |
|---|---|
| 圣盾骑士 | `sk_a6` 坚毅意志恢复自我驱散（1~2 个可驱散异常）+ 生命恢复；技能树引入 `controlResist` / `effectResist` / `shieldPower` |
| 狂战守卫 | 保留怒气、反击、自回与高血；部分分支技能树节点可为重斩/战吼附加低概率 `bleed` 或 `stun`（不喧宾夺主） |
| 影刃刺客 | 恢复 `hunting_mark`（猎杀标记，由 `StatusSystem` 管理）；主动技能可施加标记，攻击被标记目标额外获得杀意与爆发加成；保持单次高爆发定位 |
| 连击武者 | `cf_a3` 破甲拳施加 `def_down`；技能树可强化破甲或附加 `disarm`/低概率 `stun`；**多段技能控制效果默认每次技能行动仅判定 1 次**，严禁按段数重复判定 |
| 冰霜法师 | 恢复控制型法师定位：冰系攻击施加 `frost`（寒霜）附着；`fm_a3` 冰封术消耗寒霜尝试 `freeze`；`fm_a4` 冰晶爆裂按寒霜层数增伤；`fm_a6` 极寒锁链施加 `silence`；`fm_u1` 绝对零度全体伤+寒霜+减攻；`fm_u2` 永恒冰棺高伤+尝试 `freeze` |
| 烈焰法师 | 恢复灼烧与引爆核心机制：火系技能施加可叠加 `burn`（灼烧 DoT）；`flm_a4` 改为【燃烧蔓延】扩散有限层数灼烧；`flm_a5` 爆炎术与 `flm_u2` 焚天爆裂消耗目标灼烧层数引爆额外伤害；`flm_a6` 地狱之火附带 `grievous_wound`（重伤）；职业资源显示当前引燃/余烬层数并与灼烧联动 |
| 雷霆法师 | 保留超载电荷、连锁与追加攻击；`tm_a3` 电磁冲击恢复 `paralysis`（麻痹，降低目标直接伤害，不修改速度） |
| 潮汐法师 | 保留潮汐循环；水系技能施加 `wet`（潮湿附着，暂不触发反应）；`tdm_a4` 净化之泉恢复友方异常驱散；`tdm_a6` 深海漩涡施加 `vulnerability`（易伤） |
| 生命祭司 | 持续治疗统一接入 `StatusSystem` 的 `heal_over_time` 生命周期；支持扩散、绽放提前结算与全队延长；有效持续治疗按周期上限积累生机 |
| 圣光主教 | 恢复【圣光净化】友方异常状态驱散能力（严格遵守 `dispellable`）；保留高额单奶、低血救援、复活与免死 |
| 诅咒术士 | 恢复完整专业减益套件：`atk_down`、`def_down`、`grievous_wound`、`vulnerability`、敌方增益驱散（`cw_a5` 黑暗侵袭同时削盾与驱散敌方增益）、防递归减益扩散 |
| 战歌吟游者 | 团队增益接入 `StatusSystem` 与 `buffPower` / `buffDurationBonus`；防御分支（颂歌）为队友提供 `effectResist` / `controlResist` |

### 3.5 技能树 15 种扩展效果类型（对应修订文档第 7 节）
在原有 11 种效果基础上新增并统一通过数据驱动处理器执行：
`status_apply_chance`、`status_duration`、`status_max_stacks`、`status_stack_gain`、`status_damage`、`status_consumption_bonus`、`status_dispel_count`、`status_spread_count`、`control_power`、`control_resist`、`dot_multiplier`、`hot_multiplier`、`debuff_strength`、`buff_strength`、`status_trigger_modifier`。
全部 180 个节点保证拥有真实可执行的效果与数值，禁止空描述节点。

### 3.6 为 V10.0 关卡重构预留独立战斗上下文（对应修订文档第 8 节）
在 `CombatSystem` 中维护显式 `battleContext`（`battleId`、`mode`、`stageId`、`waveIndex`、`participants`、`runtime`、`result`）并提供轻量生命周期接口：
`startBattle`、`finishBattle`、`getBattleResult`、`calculateBattleRewards`、`claimBattleRewards`（当前版本复用于主线/迷宫波次状态记录与清理，不改动现有开局自动战斗与自动推关行为）。

---

## 4. 模块变更清单（修订增量）

### 新增模块
1. `ROADMAP.md` — V8.0～V11.0 及元素反应长期架构路线图。
2. `src/data/combatStats.js` — 统一战斗属性注册表（基础属性 + 14 项扩展战斗属性）。
3. `src/data/elements.js` — 5 元素定义、`ELEMENT_CONFIG` 与 `resolveElementReaction` 预留接口。
4. `src/data/statusEffects.js` — 16+ 种异常状态/增益/附着静态配置表与控制保护规则。
5. `src/systems/StatusSystem.js` — 通用运行时状态引擎（施加/叠加/刷新/扩散/驱散/回合起止结算/属性修正汇总/事件广播）。
6. `STATUS_SYSTEM.md`、`COMBAT_STATS.md`、`ELEMENT_SYSTEM.md` — 正式系统与接口说明文档。

### 修改模块
- `src/core/EventBus.js` — 新增 10 项状态与护盾事件常量。
- `src/systems/StatSystem.js` — 接入 `COMBAT_STATS_REGISTRY` 统一计算与钳制 14 项扩展战斗属性（不入装备随机词条池）。
- `src/systems/CombatSystem.js` — 接入 `StatusSystem` 10 步回合生命周期、硬控跳过与保护、`silence`/`disarm`/`taunt` 校验、`resolveElementReaction` 调用点、以及 `battleContext` 预留接口。
- `src/systems/BattleEffects.js` — 统一经由 `StatusSystem` 执行状态施加/驱散/扩散/引爆/HoT，并接入 `shieldPower`/`hotPower`/`buffPower`/`debuffPower`/`dotDamageBonus`。
- `src/data/skills.js` & `src/data/characters.js` — 全量补充 `element` 标签并按第 6 节修订 12 角色技能与被动。
- `src/data/skillTrees.js` — 扩展 15 种状态/控制/DoT/HoT 效果类型并升级对应分支节点，保持 36 分支 180 节点全部实装生效。
- `src/systems/BattleAI.js` — 接入 Boss 硬控免疫识别、灼烧扩散/引爆、防重复减益、异常驱散、重伤治疗折算与沉默/缴械合法性校验。
- `src/systems/OfflineSystem.js` & `src/GameEngine.js` — 适配新状态快照暴露与离线 DoT/HoT 估算。
- `mobile-ui/`（`battleView.js`, `MobileUI.js`, `mobile.css`, `gameIcons.js`, `pixelVfx.js`）& `src/ui/DebugUI.js` — 状态图标/层数/剩余回合展示、沉默/缴械禁用态、扩展战斗属性展示。
- `scripts/verify-v8.js`、`scripts/export-data.js`、`docs/SYSTEMS.md`、`CHANGELOG.md`、`REFACTOR_V8_REPORT.md`。

---

## 5. 严格保持不变的既有系统（第 9 节红线）

- 禁止修改：现有金币/经验产出曲线、碎片/装备/宝石掉落概率、装备品质权重、装备随机词条池、生活设施产出、离线收益倍率、强化成本、敌人关卡成长曲线、全局 `DAMAGE_SCALE`、以及游戏启动自动进入主线推关行为。
- 禁止引入：攻速属性（`atkSpeed`）、行动条加减速、无限额外行动、Boss 韧性条、元素反应实际伤害/消耗、角色品质/升星/保底抽卡。

---

## 6. 修订后的分阶段实施与验收计划（对应第 13 节）

| 阶段 | 核心交付 | 状态 |
|---|---|---|
| **Phase 0** | 项目分析、基线测试、更新 `REFACTOR_V8_PLAN.md`、建立 `ROADMAP.md` | ✅ 已完成 |
| **Phase 1** | 固定 12 角色与角色获取重构（唯一库/指定招募/不重复抽卡） | ✅ 已完成 |
| **Phase 2** | `combatStats.js`、`elements.js`、`statusEffects.js`、`StatusSystem.js`、10 项状态事件、10 步回合生命周期与 `battleContext` | ✅ 已完成 |
| **Phase 3** | 12 职业技能与核心被动修订（全量 `element` 标签、寒霜冻结、灼烧引爆、猎杀标记、麻痹、潮湿驱散、重伤减益） | ✅ 已完成 |
| **Phase 4** | 180 节点技能树扩展 15 种状态/控制效果类型 + 独立技能升级核验 | ✅ 已完成 |
| **Phase 5** | 异常状态感知 `BattleAI`、装备/迷宫/离线收益/数据导出兼容核验 | ✅ 已完成 |
| **Phase 6** | 存档迁移复验、移动端（402×874）与桌面端 UI 状态/控制/扩展属性展示适配 | ✅ 已完成 |
| **Phase 7** | 扩展 `verify-v8.js` 全量回归（117/117 通过）、12h 仿真、浏览器实测、全套文档与最终验收 | ✅ 已完成 |

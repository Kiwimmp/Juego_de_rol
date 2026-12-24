# Combat Lab 开发计划（Phase 0）

> **历史开发记录（v8.0.2 基线）**：仅用于追溯 Combat Lab 的设计过程；当前使用说明见 [COMBAT_LAB.md](COMBAT_LAB.md)，项目现状见 [README.md](README.md)。

> 基准：v8.0.2 / `gem-test` / 2026-12-11
> 状态：Phase 0 完成，进入 Phase 1–7 实现

## 1. 当前项目核对结果

### 1.1 V8.0 已具备

- 12 名固定角色：`src/data/characters.js`（`CHARACTERS`、`CHARACTER_LIST`、`getCharacterById`）
- 108 个技能：`src/data/skills.js`（`SKILLS`、`SKILLS_MAP`、`getCharacterSkills`）
- 180 节点技能树：`src/data/skillTrees.js`（`getHeroSkillTreeNodes`、`getHeroTalentEffects`、`getEffectiveSkillForHero`）
- 29 项战斗属性注册表：`src/data/combatStats.js`（`COMBAT_STAT_LIST`、`clampCombatStat`、`formatCombatStatValue`）
- 异常状态/控制/DoT/HoT/元素附着：`src/data/statusEffects.js` + `src/systems/StatusSystem.js`
- 职业资源与 EP：`src/systems/BattleEffects.js`（`getResourceConfig`、`gainResource`、`consumeResource`、`gainEp`、`consumeEp`）
- 真实战斗：`src/systems/CombatSystem.js`（CTB、多段、状态、护盾、EP、资源）
- 统一公式：`src/data/formulas.js`（`calcDamage`、`calcHeal`、`calcMitigation`、`calcExpectedDps`）
- 事件总线：`src/core/EventBus.js`（战斗、状态、护盾、资源、EP 事件）
- 存档：`src/core/SaveManager.js`（`SAVE_VERSION`、迁移）
- 现有回归：`scripts/verify-v7.js`（65 项）

### 1.2 可复用的关键接口

| 用途 | 接口 |
|---|---|
| 真实面板 | `engine.stats.getHeroStats(heroId)`、`getHeroBreakdown` |
| 真实技能（含技能等级/树修正） | `getEffectiveSkillForHero(hero, baseSkill)` |
| 装备技能 | `engine.stats.getEquippedActiveSkills/UltimateSkill/CorePassiveSkill` |
| 伤害 | `calcDamage(attacker, defender, options, rng)` |
| 治疗 | `calcHeal(caster, target, skill, rng)` |
| 护盾 | `calcShieldAmount(casterStats, effect, outerMul)`（本次从 BattleEffects 提取） |
| 状态概率 | `calcStatusApplyChance`、`calcControlDuration` |
| 状态实例 | `new StatusSystem(bus, rng)`、`applyStatus`、`processTurnStart/End` |
| 状态修正 | `computeHeroRuntimeModifiers(rt, statusSystem, heroId)` |
| 资源/EP | `getResourceConfig`、`gainResource`、`consumeResource`、`gainEp`、`consumeEp` |
| 完整战斗 | `engine.combat.update(state, dt)`、`engine.startBattle`、`engine.combat.heroMeters` |
| 事件 | `engine.bus.on(...)` |

### 1.3 本次需要提取的纯函数

1. `calcDamage` 增加 `breakdown` 返回（不改变数值与调用方行为）。
2. `calcShieldAmount` 从 `BattleEffects` 提取到 `formulas.js`，`BattleEffects` 改为调用（行为不变）。
3. `calcHeal` 增加 `breakdown` 返回。

## 2. 数据隔离方案

- 每个测试实例 `new GameEngine({ enablePersistence:false, seed })`，不调用 `start()`，不写 localStorage。
- `TestStateFactory` 负责清空 roster/party，按需创建真实角色（`party.createHero`）并重算。
- 正式存档 key `idle_rpg_party_save_v7` 与 Combat Lab 预设 key `idle_rpg_combat_lab_presets_v1` 完全分离。
- 测试修改仅发生在隔离实例的 state/hero 上；页面卸载不触发正式存档。

## 3. 随机数方案

- 直接使用引擎自带 `RNG(seed)`；CombatSystem/StatusSystem 均接收该 RNG。
- 所有随机测试暴露种子输入；同种子同配置复现。
- 不覆盖全局 `Math.random`。

## 4. 事件追踪方案

- `CombatRecorder` 订阅 `engine.bus` 的战斗/状态/护盾/资源/EP 事件，记录为 `{seq, actionIndex, type, payload, time}`。
- 完整战斗用真实事件；公式模块用本地阶段记录（不伪造 EventBus）。
- 正式游戏默认不启用该记录器。

## 5. 能力检测与限制

| 能力 | 当前状态 |
|---|---|
| 直接伤害/治疗/护盾 | 可用（真实公式） |
| 多段/暴击/随机 | 可用 |
| DoT/HoT | 可用（StatusSystem 真实结算） |
| 状态/控制/免疫/抗性 | 可用 |
| 职业资源/EP | 可用（BattleEffects 真实 API） |
| 技能树/技能等级 | 可用（真实 `getEffectiveSkillForHero`） |
| 完整战斗 | 可用（隔离引擎 + 真实 CombatSystem） |
| 元素标签 | 只读展示；元素反应未实现，明确禁用 |
| 伤害分担/嘲讽/免死 | 完整战斗可观察；独立公式面板未单列 |
| Web Worker | 未使用；采用分批异步避免阻塞 |

## 6. 页面结构

- `dev/combat-lab.html`
- `dev/combat-lab/styles.css`
- `dev/combat-lab/main.js`
- `dev/combat-lab/CombatLab.js`
- `dev/combat-lab/TestStateFactory.js`
- `dev/combat-lab/SimulationRunner.js`
- `dev/combat-lab/Statistics.js`
- `dev/combat-lab/CombatRecorder.js`
- `dev/combat-lab/PresetManager.js`

## 7. 实施顺序

1. Phase 1：页面壳、隔离状态、真实属性、公式调用、种子、记录器。
2. Phase 2：伤害、多段、DoT、治疗、护盾、增益/减益。
3. Phase 3：状态/控制、时间轴、资源/EP、元素只读。
4. Phase 4：真实角色、技能树/技能等级、完整战斗、日志。
5. Phase 5：A/B、蒙特卡洛、曲线、热力图。
6. Phase 6：预设、导入导出、CSV/JSON/TXT。
7. Phase 7：`scripts/verify-combat-lab.js`、回归、浏览器验收、报告。

## 8. 验收基线

- 现有 `scripts/verify-v7.js` 保持全绿。
- Combat Lab 公式与 `calcDamage/calcHeal/calcShieldAmount` 同源。
- 同种子重复运行结果一致。
- 正式存档 key 不被读写。
- 无 NaN/Infinity/无限循环。

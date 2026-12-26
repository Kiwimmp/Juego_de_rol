> **历史归档 · V8.0.2（2026-12-11）**。本文保留当时原文，仅用于追溯 V8.0 架构与设计决策。
> 现行文档：[系统设计总览](../SYSTEMS.md) · [现行战斗规则](../BATTLE_RULES.md) · [文档中心](../README.md)
> 归档说明：文中相对链接按原 `docs/` 位置书写，归档后部分链接需从仓库根目录或 `docs/` 查找。

# 放置 RPG · 系统设计文档

> **适用版本**：v8.0.2（`gem-test`，2026-12-11）
> **文档定位**：面向开发/维护者的系统级说明，覆盖数据模型、核心循环、战斗、养成、经济、UI 与工具链。
> **维护约定**：数值以 `src/data/*.js` 与 `src/data/formulas.js` 为准；改数值/公式时请同步本文档与 `CHANGELOG.md`。

---

## 目录

1. [项目概览与运行](#1-项目概览与运行)
2. [架构与数据流](#2-架构与数据流)
3. [状态树与主循环](#3-状态树与主循环)
4. [角色养成](#4-角色养成)
5. [战斗系统](#5-战斗系统)
6. [技能与技能树](#6-技能与技能树)
7. [装备与仓库](#7-装备与仓库)
8. [锻造与宝石](#8-锻造与宝石)
9. [经济、商店与抽卡](#9-经济商店与抽卡)
10. [关卡、敌人与迷宫](#10-关卡敌人与迷宫)
11. [离线收益](#11-离线收益)
12. [存档与版本迁移](#12-存档与版本迁移)
13. [UI 体系](#13-ui-体系)
14. [开发、测试与工具链](#14-开发测试与工具链)
15. [扩展指南与已知约束](#15-扩展指南与已知约束)
16. [附录：关键常量表](#16-附录关键常量表)

---

## 1. 项目概览与运行

### 1.1 技术栈

| 项 | 说明 |
|---|---|
| 语言 | 原生 JavaScript（ES Modules），零运行时依赖 |
| 渲染 | 原生 DOM + CSS；SVG（Game-icons.net）+ 像素 PNG（LibreSprite） |
| 引擎 | 无框架，`GameEngine` + 14 个系统类（含 `StatusSystem` / `BattleEffects` / `BattleAI`） |
| 存储 | `localStorage`（键 `idle_rpg_party_save_v8`，自动备份 V7 至 `idle_rpg_party_save_v7_backup`），支持 base64 导入导出 |
| UI | 桌面 `index.html` + `src/ui/DebugUI.js`；竖屏 `mobile-ui/`（402×874 单屏无滚动） |
| 测试 | `scripts/verify-v8.js`（117 项验收断言）、`scripts/verify-v7.js`（历史基线）、`scripts/simulate.js`（12h 仿真 + 12 职业基准） |
| 美术 | `assets/pixel/*` 像素资源、`mobile-ui/gameIconsData.js` SVG 图标库 |

### 1.2 启动方式

```bash
npm run dev            # 静态服务 http://127.0.0.1:3000
npm run verify:v8      # V8.0 全量回归测试（117 项断言）
npm run sim            # 12h 数值仿真（含在线 vs 离线 1h 对比）
npm run sim:benchmark  # 12 固定角色单目标 + 多目标基准对比
npm run export         # 导出 31 张 CSV/JSON 到 exports/
```

- 桌面入口：`index.html` → `src/main.js` → `GameEngine` + `DebugUI`
- 移动入口：`mobile-ui/index.html` → `mobile-ui/main.js` → `GameEngine` + `MobileUI`
- 移动端视觉验收钩子：`?dev=hero`、`?dev=tree`、`?dev=equip`
- 两套 UI 共享同一份存档与同一套引擎，互不 import。

### 1.3 版本现状

- 当前为 **六维属性**（力量/体质/坚韧/敏捷/感知/精神），旧八维的灵巧/意志在读档时迁移。
- 已移除攻速：所有单位行动速度固定为 1，旧 `atkSpeed` 词条在读档/面板阶段迁移为爆伤。
- 装备为 **6 槽**：武器、护甲、头盔、裤子、戒指、护符。
- 伤害分为 **物理/法术** 两套：物攻→物抗，法伤→魔抗。
- 仓库初始 120 格，可扩容至 240；满仓进入 `overflow` 待处理区。
- 英雄主界面为单屏无滚动（402×874），属性与加点合并为一个弹窗。
- **V8.0 需求修订底座**：新增统一战斗属性注册表（14 项扩展战斗属性，见 `COMBAT_STATS.md`）、通用数据驱动异常状态系统（27 项状态配置与 10 步回合生命周期，见 `STATUS_SYSTEM.md`）、元素标签与反应预留接口（`reactionsEnabled=false`，见 `ELEMENT_SYSTEM.md`）、以及面向 V10.0 的 `battleContext` 预留接口；长期规划见 `ROADMAP.md`。

---

## 2. 架构与数据流

### 2.1 分层

```mermaid
flowchart TB
  UI1[DebugUI / index.html] --> E[GameEngine]
  UI2[MobileUI / mobile-ui] --> E
  E --> BUS[EventBus]
  E --> LOOP[GameLoop]
  E --> STATE[(state 状态树)]
  E --> SYS[13 个子系统]
  SYS --> DATA[data/* 配置表]
  SYS --> FORM[formulas.js 数值公式]
  SYS --> BUS
  E --> SAVE[SaveManager]
```

### 2.2 设计原则

1. **单一状态树**：所有系统原地读写 `engine.state`，不各自持有副本。
2. **单向数据流**：UI 只读 `getSnapshot()`，通过 `engine.xxx()` 修改状态；状态变化由 `STATE_CHANGED` 广播。
3. **配置与逻辑分离**：职业、技能、装备、关卡、商店、生活设施等均在 `src/data/`。
4. **公式集中**：伤害、治疗、减伤、评分、升级成本等放在 `src/data/formulas.js`，便于审计与仿真。
5. **事件驱动表现层**：战斗命中/击杀/掉落/升级发事件，UI 订阅后播放动效、飘字、日志。

### 2.3 子系统依赖

```mermaid
flowchart LR
  Party --> Stat
  Life --> Stat
  Stat --> Combat
  Progression --> Combat
  Loot --> Combat
  Forge --> Combat
  Combat --> Offline
  Loot --> Forge
  Life --> Forge
  Life --> Shop
  Progression --> Shop
  Gacha --> Party
  Combat --> Tower
  Tower --> Gacha
```

`GameEngine` 构造顺序（`src/GameEngine.js`）：`PartySystem → LifeSystem → StatSystem → ProgressionSystem → LootSystem → ForgeSystem → ShopSystem → CombatSystem → OfflineSystem → GachaSystem → SweepSystem → ConsumableSystem → TowerSystem`。

---

## 3. 状态树与主循环

### 3.1 `state` 核心字段

| 字段 | 含义 |
|---|---|
| `meta` | `createdAt`、`playTimeSeconds` |
| `roster` | 英雄数组，上限 16；含 `classId/level/exp/statAlloc/skillRanks/jobId/equipment/equippedActiveIds/equippedPassiveIds` |
| `party.slots` | 长度 9 的九宫格（`heroId | null`），最多上阵 6 |
| `currencies` | `gold`、`expPool`、`shards` |
| `materials` / `gems` / `consumables` | 材料、宝石、战斗消耗品库存 |
| `inventory` / `overflow` / `warehouseCap` | 装备仓库 / 满仓待处理 / 容量（120 起，最高 240） |
| `stage` | `current`、`maxUnlocked`、`stageWaves`、`bossPending`、`bossRetryCooldown`、`bossConsecutiveFails` |
| `options` | `autoBattle`、`semiAuto`、`autoEquip`、`autoChallengeBoss`、`autoAdvance`、`autoLevelUp` |
| `life` / `lifeTracker` | 四条生活产线状态与累计产出 |
| `sweep` | 扫荡冷却 `readyAt`、计数 |
| `tower` | 迷宫层数、棋盘、圣遗物、诅咒、马车、临时佣兵等 |
| `counters` | `itemUid`、`heroUid` |
| `statsTracker` | 击杀、Boss、团灭、伤害、金币、掉落、分解等统计 |

英雄对象关键字段：

```js
{
  id, name, classId, level, exp, expToNext, hp, alive,
  statAlloc: { str, vit, end, agi, per, spi },
  skillRanks: { nodeId: rank },
  jobId: 'guardian' | null,
  equippedActiveIds: [...<=4],
  equippedPassiveIds: [...<=2],
  equipment: { weapon, armor, helm, pants, ring, amulet }
}
```

### 3.2 主循环

`GameLoop`（`src/core/GameLoop.js`）：

- `setInterval(50ms)`，固定步长 `fixedStep = 0.1s`（10 TPS）
- 真实 Δt 上限 `maxDelta = 2s`；`battleSpeed` 仅乘入战斗更新（1/2/3x），生活/离线/游戏时间保持真实速度
- 单帧最多 200 步，防止卡顿后雪崩
- 真实间隔 >30s 时调用 `onLongGap(elapsedSec)`，**不再补 tick**，直接走离线结算

`GameEngine.tick(dt)` 顺序：

```text
playTime += dt
→ CombatSystem.update(state, dt)
→ LifeSystem.update(state, dt)
→ 累计 15 游戏秒自动 save()
→ emit(STATE_CHANGED, getSnapshot())
```

`simulateSeconds(seconds)` 是 Node 仿真入口，只推进战斗与生活系统，不写盘。

### 3.3 事件总线

`EventBus` 提供 `on / once / off / emit`；事件常量冻结在 `Events`。主要分组：

| 分组 | 事件 |
|---|---|
| 状态 | `state:changed`、`stats:recalculated` |
| 战斗 | `combat:spawn/turn/awaiting_input/hit/skill/heal/kill/wave_cleared/hero_death/party_wipe` |
| 掉落/装备 | `loot:dropped`、`item:equipped`、`item:salvaged`、`inventory:full` |
| 养成 | `hero:level_up`、`hero:recruited`、`hero:class_changed`、`party:changed`、`stage:changed` |
| 生活/商店/抽卡 | `life:harvested/upgraded`、`shop:transaction`、`gacha:pulled` |
| 迷宫/扫荡 | `tower:entered/exited/nodeEntered/floorCleared/relicChosen/wagonChosen`、`stage:swept` |
| 其他 | `offline:report`、`save:loaded/written`、`consumable:used` |

---

## 4. 角色养成

### 4.1 基础面板

`heroBaseStats(level, classCfg)`（`formulas.js`）：

```text
lv = level - 1
expBoost = 1.035 ^ lv
maxHp = round((base.maxHp + perLevel.maxHp * lv) * expBoost)
atk      = round((base.atk      + growth.atk      * lv) * expBoost)
magicAtk = round((base.magicAtk + growth.magicAtk * lv) * expBoost)
def      = round((base.def      + growth.def      * lv) * expBoost)
magicDef = round((base.magicDef + growth.magicDef * lv) * expBoost)
```

- V8.0 解除对旧职业字符串的硬编码判断：12 名固定角色均在 `src/data/characters.js` 独立声明 `baseStats`、`growth`、`damageType`（`'physical' | 'magic'`）与 `statWeights`。
- 暴击、爆伤、吸血、回血、治疗、减伤来自角色独立模板 `baseStats`。
- 面板计算统一：`最终 = (base + flat) × (1 + pct) × mult`。

### 4.2 等级与经验

- 升级所需：`expToNextLevel(L) = floor(85 × L^1.45 × 1.06^(L-1))`，Lv.1 为 85。
- 经验来源：击杀、离线、生活产出、经验药；统一进入 `currencies.expPool`。
- `levelUpHero(heroId, levels)` 支持 `1 / 5 / 10 / 'max'`，从经验池精确扣费；无等级上限。
- `levelUpPartyEvenly()` 依次给等级最低的出战英雄升 1 级，直到经验不足。
- 战斗不直接写 `hero.exp`；升级后经验归 0，`expToNext` 随档保存。
- 升级只按 ΔmaxHp 补血，不会自动回满；需要 `stats.recalculateAll` 刷新面板。

### 4.3 六维属性

`ATTRIBUTE_ALLOCATIONS`（`src/data/classes.js`）：

![六维属性图标](../assets/screenshots/ui/attribute-icons.png)

| id | 名称 | 每点效果 | 推荐职业 |
|---|---|---|---|
| `str` | 力量 | 物攻 +2.2、物攻 +1.1% | 战士、勇者 |
| `vit` | 体质 | 生命 +20、生命 +1.2%、回血 +0.3/s | 坦克、牧师 |
| `end` | 坚韧 | 物抗 +1.8、魔抗 +1.4、双抗 +1%、减伤 +0.16% | 坦克 |
| `agi` | 敏捷 | 暴击率 +0.35%、冷却 +0.2%、吸血 +0.05% | 刺客、射手 |
| `per` | 感知 | 爆伤 +0.65%、穿甲 +0.25% | 刺客、射手、法师 |
| `spi` | 精神 | 法伤 +2/+1%、治疗 +1.1%、冷却 +0.3%、回血 +0.35/s | 法师、牧师、辅助 |

- 总属性点：`calcTotalStatPoints(L) = (L-1)×2 + floor(L/10)×5`；洗点免费。
- 旧档迁移：`dex → agi`，`wil → spi`（`migrateStatAlloc`）。
- 推荐加点：`CLASS_STAT_PRIORITY`，UI 按 50%/30%/20% 轮转投放。
- 加点面板即《角色属性与加点》弹窗：雷达图 + 核心面板 + 六维网格。

![角色属性与加点](../assets/screenshots/ui/attribute-alloc.png)

### 4.4 固定角色与获取（V8.0）

- **已废弃自由专精与进阶转职**：`chooseSpecialization`、`advanceJob` 与 `jobId` 不再用于正常游戏流程，固定角色职业不可更改。
- 首批 **12 名固定角色**（`src/data/characters.js`）：圣盾骑士、狂战守卫、影刃刺客、连击武者、冰霜法师、烈焰法师、雷霆法师、潮汐法师、生命祭司、圣光主教、诅咒术士、战歌吟游者。
- 永久角色库全局唯一（每名角色至多持有 1 个实例，上限由 `CHARACTER_LIST.length = 12` 动态决定，不与迷宫临时佣兵冲突）。
- **开局初始 4 人**：圣盾骑士、影刃刺客、烈焰法师、圣光主教。
- **金币指定招募**（`recruitHero(characterId)`）：玩家可从图鉴中指定招募尚未拥有的固定角色，价格沿用 `calcRecruitCost(永久已拥有人数)`。
- **碎片不重复抽卡**（`gachaPull()`）：消耗 10 碎片从未拥有角色池中随机抽取 1 名，绝不重复；12 人集齐后禁用且不扣除碎片。

### 4.5 队伍与阵型

- 九宫格 3×3，最多上阵 **6** 人；`party.slots` 长度为 9。
- 开局默认 4 名固定角色按定位入列前后排（圣盾骑士前排、影刃刺客中排、烈焰法师与圣光主教后排）。
- 新招募角色按 `preferredRow`（`front / mid / back`）自动择优补位。
- 中心格 4 **严格无增减**；其余格有攻防/仇恨/承伤修正（见 `FORMATION_SLOTS`）。
- 队伍羁绊 `PARTY_SYNERGIES`：基于角色定位与标签（`role` / `roleGroup` / `damageType`）判定，不再依赖旧职业字符串。
- 上阵/换位 API：`assignToSlot`、`removeFromSlot`、`swapSlots`；永久固定角色不可遣散，仅迷宫临时佣兵离塔清理。

---

## 5. 战斗系统

### 5.1 行动条（CTB）

- `CombatSystem.update(state, dt)`：每 `TURN_STEP_SECONDS = 0.65s` 推进一步（受倍速缩放）。
- 所有存活单位 `speed = 1`（v7.28 移除攻速；v7.31.1 统一，旧词条迁移为爆伤）。
- 行动条 0→100，先满者出手；出手后 `actionGauge -= 100`。
- 并列时英雄优先，再按 `slotIndex`。
- 回合开始：该角色所有技能 CD −1、护盾/嘲讽/防御计时 −1、`hpRegen × 1.4` 回血。

### 5.2 九宫格与目标选择

- 英雄格位由 `FORMATION_SLOTS` 定义（前排/中排/后排），带 `modifiers / threatMul / dmgTakenMul / dmgDealtMul`。
- 敌人只占 4 个格：`[0, 1, 6, 7]`（前排 0/1、后排 6/7）。
- 目标选择：
  - 有嘲讽时优先嘲讽英雄；
  - 否则按仇恨 `threat` 加权；有前排时中排 ×0.45、后排 ×0.2；
  - `preferBackRow` 技能优先后排；
  - 敌方后排优先点名治疗。
- AOE 类型：`all_enemies`、`front_row`、`all_allies`、`lowest_ally`、`back_row_single`、`self_heal`。
- 多段技能 `hits > 1` 对每个目标重复结算，循环中必须继续判断目标存活。

### 5.3 伤害公式

`calcDamage(attacker, defender, options, rng)`：

```text
damageType = options.damageType || attacker.damageType || 'physical'
atkStat = magic ? (attacker.magicAtk || attacker.atk) : attacker.atk
defStat = magic ? (defender.magicDef || 0)   : (defender.def || 0)

rawAtk = (atkStat × skillMultiplier + attacker.def × defScaling) × attackerDmgMul
pen = clamp(skill.armorPen + attacker.armorPen, 0, 0.85)
effDef = max(0, defStat × (1 - pen))

L = min(defender.level, attacker.level)
mitigation = clamp(effDef / (effDef + 92 × 1.14^(L-1)), 0.05, 0.70)

afterDef = rawAtk
  × (1 - mitigation)
  × (1 - min(defender.dmgReduction, 0.55))
  × defenderTakenMul
  × (1 + executeBonus × (1 - hpRatio))

final = max(1, round(afterDef × critMul × variance × 0.17))
```

- `critRate ≤ 0.95`，`critMul = critDmg`（默认 1.5）。
- `variance ∈ [0.95, 1.05]`；`DAMAGE_SCALE = 0.17`。
- 吸血：`round(final × lifesteal)`。
- 物理用 `atk vs def`，法术用 `magicAtk vs magicDef`；穿甲对两者同时生效。
- 英雄 `attackerDmgMul` 由站位、蓄力（×1.45）、combo 倍率组成。

### 5.4 治疗 / 护盾 / DoT

- 治疗：`calcHeal`
  - `healAtk = max(atk, magicAtk)`
  - `(healAtk × healAtkMultiplier × 0.17 + target.maxHp × healMaxHpRatio) × (1 + healPower) × 暴击 1.4`
  - 治疗暴击率 = `critRate × 0.75`，上限 0.6。
- 护盾：`atk × shieldAtkMultiplier × 0.17 + target.maxHp × shieldMaxHpRatio`，上限为目标 maxHp，持续 `secToTurns`。
- DoT：`施法者 atk × dotPctAtk × 0.17`，目标回合开始 `round(dps × 1.5)`，无视防御；当前只对敌人生效。

### 5.5 波次、大关与失败

- 小关：`waves = 3`，从 `patrolPool` 随机刷 2~3 人小队。
- 清波：存活回 **8% maxHp**，阵亡按 **25% maxHp** 复活；`respawnTimer = 0.6s`。
- 大关（X-4）：1 波 4 人精英队；回合上限 `min(45, 20 + floor(stage/3))`，超时判负。
- 团灭：全体满血复活、清场、1s 重刷；大关失败累加冷却：
  - `bossRetryCooldown = min(600, 120 × 1.85^(fails-1))` 秒；
  - `autoAdvance` 时退回上一关；清小怪可削减冷却（−35/−15s）。
- 自动推关：`ProgressionSystem.onWaveCleared` 累计 `stageWaves`，满 3 波进下一关；`autoAdvance=false` 时停留刷当前关。

### 5.6 战斗模式

| 模式 | 行为 |
|---|---|
| 全自动 `autoBattle` | 系统自动出招，不暂停 |
| 半自动 `semiAuto` | 仅当技能就绪时暂停，等待玩家选择 |
| 手动 | 每回合发 `COMBAT_AWAITING_INPUT`，玩家选择普攻/防御/蓄力/技能/道具 |

手动入口：`performPlayerAction(state, actionId, targetEnemyUid)`。

- `__basic__`：普攻。
- `__defend__`：+20% maxHp 护盾、承伤 ×0.6、CD −1。
- `__focus__`：下击 ×1.45 伤害、+20% 暴击、回血 8%、CD −1。
- `__item__:<type>`：使用消耗品。
- `__auto__`：切回自动。

---

## 6. 技能、资源与职业技能树（V8.0）

### 6.1 技能构成与解锁

每名固定角色拥有 **1 核心被动 + 6 普通主动 + 2 终极技能**（全库 **12 + 72 + 24 = 108 技能**，`src/data/skills.js`）：

- **解锁等级**：Lv.1（核心被动 + 普攻 + 主动 1/2）、Lv.10（主动 3）、Lv.15（终极 1）、Lv.20（主动 4）、Lv.30（主动 5）、Lv.40（主动 6 + 终极 2）。
- **装配上限**：**4 个普通主动槽 + 1 个终极技能槽**；核心被动始终生效不占槽位；禁止跨角色装配；已移除旧 2 个自由被动槽。
- 新解锁技能仅在有空槽时自动填入，不覆盖玩家既有配置。

### 6.2 独立技能等级（`skillLevels`）

- 普通主动与终极技能各自拥有独立等级 **Lv.1～10**，与技能树 `talentRanks` 完全解耦。
- 基础倍率成长：`effectiveMultiplier = baseMultiplier × (1 + 0.06 × (skillLevel - 1))`（Lv.10 = **154%**），仅缩放伤害/治疗/护盾/持续治疗倍率，不自动改变冷却、段数、嘲讽时长、EP 消耗或复活次数。
- 升级要求：Lv.2..10 分别对应角色 Lv.5/10/15/20/25/30/40/50/60，使用金币升级（`getSkillUpgradeCost` / `canUpgradeSkill` / `upgradeSkill`）。

### 6.3 终极能量 EP、12 种职业资源与统一效果处理器

- **终极能量 EP（0～100）**：普攻 +15、普通主动 +20、防御 +10、每周期首次受敌伤 +5；终极技消耗 100 EP 且自身不产 EP；多段/反击/追击/HoT 不重复产 EP。
- **12 种职业专属资源**：守护值(5)、怒气(100)、杀意(3)、蓄势(6)、寒能(3)、热能(5)、电荷(3)、潮汐值(3)、生机(5)、圣辉(3)、咒力(5)、音符(3)；统一通过 `BattleEffects.js` API 管理，严格夹紧在 `[0, max]`。
- **波次边界**：同关卡连续波次保留存活角色 EP 与职业资源；切换关卡、独立迷宫或团灭重开时重置。
- **19 类统一效果处理器与护栏**（`src/systems/BattleEffects.js`）：覆盖伤害、多段伤害、治疗、持续治疗 HoT、护盾、嘲讽、属性增益/削弱、减伤/易伤、伤害分担（不递归）、资源/EP/减冷却、反击（≤2/周期不递归）、追击（≤1/行动不递归）、复活（≤1/场）、免死（≤1/场）；同名 Buff 与 HoT 默认刷新不无限叠加。
- **12 角色专属自动战斗 AI**（`src/systems/BattleAI.js`）：与手动操作共享 `canHeroCastSkill`，按坦克/爆发/连击/四系法师/持续与爆发治疗/削弱与增幅辅助差异化决策。

### 6.4 职业技能树（`talentRanks`）

- 每名角色 **3 条独立分支 × 5 个节点 × 3 阶**（共 **36 分支 / 180 节点**，`src/data/skillTrees.js`），每阶消耗 1 点，完全数据驱动（11 类标准效果类型，无内嵌代码）。
- 节点解锁条件：第 1～5 层分别要求角色 **Lv.10 / 20 / 30 / 40 / 50** 且前置节点满阶（3/3）；允许跨分支投入。
- 点数公式：`calcTotalTalentPoints(L) = L < 10 ? 0 : min(30, 5 + floor((L - 10) / 2))`（满额上限 **30 点**，角色等级继续无上限）。
- 支持免费重置技能树（`resetSkillTree`），仅清空 `talentRanks`，绝不影响 `skillLevels` 或已装配技能。
- 已废弃旧 21 条硬编码分支共振（`getHeroActiveBranchCombos` 返回 `[]`）。

---

## 7. 装备与仓库

### 7.1 槽位

| 槽位 | 主属性 | 基础值 | 每级成长 |
|---|---|---|---|
| 武器 `weapon` | 物攻 | 9 | 1.13 |
| 护甲 `armor` | 最大生命 | 55 | 1.13 |
| 头盔 `helm` | 物抗 | 5 | 1.12 |
| 裤子 `pants` | 物抗 | 4 | 1.12 |
| 戒指 `ring` | 物攻 | 5 | 1.12 |
| 护符 `amulet` | 最大生命 | 35 | 1.12 |

### 7.2 品质与词条

| 品质 | 权重 | 主属性倍率 | 词条数 | 孔数 | 分解金 |
|---|---|---|---|---|---|
| 普通 | 52 | 1.0 | 0 | 0 | 5 |
| 优秀 | 28 | 1.25 | 1 | 1 | 14 |
| 精良 | 13 | 1.55 | 2 | 1 | 35 |
| 史诗 | 5.5 | 1.95 | 3 | 2 | 90 |
| 传说 | 1.5 | 2.5 | 4 | 3 | 240 |

- 装等 = 当前关卡（队长 +1）。
- 主属性 = `base × scale^(装等-1) × 品质倍率 × (0.90~1.12)`。
- 副词条池 11 条：物攻%、生命%、物抗%、暴击率、爆伤、法伤%、魔抗%、CDR、吸血、金币、经验。
- 词条数值 = `rand(min,max) × (0.85 + 品质序×0.12)`，同件不重复。
- 词条品质色（UI）按 roll 比例：蓝 <40%、紫 40–70%、橙 ≥70%。
- `salvageGold = 品质基数 × 1.13^(装等-1)`。

### 7.3 评分与自动换装

`calcItemScore(item, classId, heroStats, heroLevel)`：

- 有面板：按真实边际 `ΔDPS / ΔEHP / ΔCDR / 吸血` 计算，`score = max(1, round(totalValue × 10000 + itemLevel × 5))`。
- 无面板：静态职业权重求和 + 装等保底。
- 自动换装 `_tryAutoEquipForParty`：
  - 空槽收益记为 `1e6 + 评分`；
  - 逐人取最大提升率，换下的装备继续传给队友，链式最多 6 人；
  - 无人需要则入仓库。
- 打造/合成/融合走 `_deliverForgedItem`，同样自动装备，但**绝不自动分解**。

### 7.4 仓库

- 初始 **120 格**；`expandWarehouse` 每次 +30，上限 **240**。
- 扩容费用：`3000 × 2^((cap-120)/30)`（3000 / 6000 / 12000 / 24000）。
- 满仓掉落进入 `state.overflow`，发 `INVENTORY_FULL`；不丢失。
- 批量能力：
  - `claimOverflowItem` / `claimAllOverflow`：按剩余空位领取；
  - `salvageOverflowItem` / `salvageAllOverflow`：分解，保留锁定；
  - `salvageItems` / `salvageByRarity` / `salvageAllInferior`；
  - `sortInventory`：按品质+评分排序；
  - `toggleItemLock`：锁定后禁止分解/融合/三合一。
- UI：4 列图标网格、品质边框、分类页签（全部/装备/材料/消耗品/碎片）、底部拇指操作区、物品详情弹卡。

![装备仓库](../assets/screenshots/equipment/equip-warehouse.png)

### 7.5 锁定规则

`item.locked = true` 时：

- 单件分解、批量分解、稀有度分解、溢出分解 → 全部拒绝；
- 三合一、融合 → 拒绝；
- 强化、洗练、钻孔、镶嵌 → 允许；
- 装备/卸下 → 允许。

---

## 8. 锻造与宝石

### 8.1 打造

`craftEquipment(slotId, tierId)`，装等 = 当前最高解锁关：

| 档位 | 材料 | 金币 | 结果 |
|---|---|---|---|
| 精良保底 | 8 基础料 | 60 | 精良 |
| 史诗保底 | 6 基础 + 5 高阶 + 1 晶石 | 160 | 史诗 |
| 传说 100% | 8 高阶 + 3 晶石 + 1 晶核 | 360 | 传说 |

基础/高阶料按槽位：武器 铁/秘银；护甲头盔 皮/硬皮；戒指 铁/珍珠；护符 草/珍珠。
> 注意：裤子当前未加入 `SLOT_CRAFT_MATERIALS`，只能靠掉落/三合一/融合获得。

### 8.2 强化

- 范围 +1 ~ +20；每级主属性 +12%。
- 成功率：+0~4 100%、+5~9 85%、+10~14 72%、+15~19 60%。
- 失败叠 `enhancePity`，下次 +15% 成功率。
- 消耗：强化石 `max(1, 1 + 1.2L + 2×floor(L/4))`，金币 `25 × 1.13^(装等-1) × 1.22^L`。

### 8.3 三合一 / 融合 / 洗练

- **三合一** `mergeInventoryByRarity`：
  - 取评分最低的 3 件同品质未锁定装备；
  - 装等 = 平均值 +1，品质 +1 档；
  - 费用 `35 × 1.13^(均装等-1) × 目标品质序`。
- **融合** `fuseItems`：
  - 同部位、双方未锁定；
  - 费用 `120 × 1.12^(max装等-1)` 金币；
  - 成功率 `clamp(0.6 - 0.1×品质差, 0.3, 0.85)`；
  - 失败吞材料装、基础保留；
  - 成功取较高品质、自选 ≤4 条副词条、孔取 max、清空宝石。
- **洗练/重铸** `reforgeEquippedItem`：
  - 费用 `45 × 1.15^(装等-1)` 金币；
  - 保留主属性与强化等级，重抽全部副词条（品质序 +0.5）；
  - 普通品质不可洗。

### 8.4 宝石

- 6 种，固定 Lv.1：
  - 赤红（物攻 +2%）、湛蓝（生命 +2%）、翠绿（暴击 +1.2%）、
    雷光（爆伤 +5%）、虚空（穿甲 +1.2%）、钻石（CDR +1.2%）。
- 钻孔 `drillItem`：消耗 `(3 + 孔数×2)` 强化石 + `80 × 1.12^(装等-1)` 金币，上限 3 孔。
- 镶嵌 `socketGem`：同件不可重复同种宝石。
- 当前没有宝石合成/升级。

---

## 9. 经济、商店与抽卡

### 9.1 货币与材料

| 资源 | 来源 | 主要消耗 |
|---|---|---|
| 金币 | 击杀、钓鱼、牧场、卖材料、分解、扫荡 | 强化、打造、融合、洗练、招募、设施、扩容、商店 |
| 经验池 | 击杀、种田、牧场、经验药 | 英雄升级 |
| 碎片 | 大关 60%、牧场 25%、迷宫战斗 | 抽卡（10/抽） |
| 强化石 | 挖矿、商店、置换 | 强化、钻孔 |
| 锻造材料 14 种 | 大关宝箱、商店、置换 | 打造、三合一、融合 |

### 9.2 掉落

- 小关 `X-1/2/3`：`allowLoot=false`，只出金币/经验（1.15 / 1.28 / 1.42 倍，自动推关再 ×0.8）。
- 大关 `X-4`：
  - 普通精英成员 65% 掉落；
  - 队长 100%；
  - 通关宝箱 3 件；
  - 约 6 件/大关，品质池从「优秀」起。
- 掉落流程：`rollDrop → generateItem → handleAcquiredItem → 自动装备/入仓/溢出`。
- 装备编号：`counters.itemUid`。

### 9.3 商店

`SHOP_EXCHANGES` 9 条置换，例如：

- 8 小麦 → 4 皮革
- 8 鱼 → 5 铁矿石
- 6 羊毛 → 3 草药
- 8 铁矿石 → 3 强化石
- 12 铁矿石 → 3 秘银
- 10 皮革 → 3 硬皮
- 3 珍珠 → 2 晶石
- 6 深海鱼 → 1 晶核
- 2 灵果 + 4 草药 → 全队 18 波经验

金币商品 9 件：强化石包、铁/皮/草包、补给箱、晶石、晶核、经验药、装备盲盒等；价格随关卡 `×1.12~1.14^(stage-1)`。

### 9.4 生活设施

4 条产线，最高 50 级：

| 设施 | 主产出 | 升级成本 | 光环 |
|---|---|---|---|
| 农田 | 全队经验 | 40 × 1.30^(L-1) | 全队生命 +0.8%/级 |
| 钓鱼 | 金币 | 45 × 1.30^(L-1) | 全队暴击 +0.15%/级 |
| 牧场 | 金币 + 经验（25% +1 碎片） | 45 × 1.30^(L-1) | 全队物抗 +0.8%/级 |
| 矿场 | 强化石 1~7 | 50 × 1.30^(L-1) | 全队物攻 +0.8%/级 |

- 速度 +8%/级，双倍产出 2.5%/级（上限 80%）。
- 离线产出按 `OFFLINE_EFFICIENCY = 0.72` 结算。

### 9.5 抽卡与招募

- 抽卡：10 碎片/次；需解锁（`maxUnlocked ≥ 1`）、角色库 <16、碎片足够。
- 结果恒为 Lv.1「勇者」，**当前无品质概率/保底**。
- 金币招募：`calcRecruitCost(n) = floor(120 × 1.75^max(0, n-4))`
  - 前 4 人 120；第 5 人 210；第 6 人 367；第 16 人约 56,571。
- 新角色自动补位九宫格：`[4,2,3,5,6,8,0,1,7]`。

---

## 10. 关卡、敌人与迷宫

### 10.1 关卡解析

`parseStageIndex(s)`：

```text
chapter = floor((s-1)/4) + 1
subStage = (s-1) % 4 + 1
subStage === 4  → 大关
```

- 手工表 `STAGES` 共 96 关 = 8 区域 × 3 章 × (3 小关 + 1 大关)。
- 超过 96 进入无尽循环，区域按 `ZONES[(chapter-25)/3 % 8]` 轮换。
- 解锁节点：招募 1、扫荡 5、生活 9、锻造/商店 13、宝石 17、迷宫 21、融合 25。

### 10.2 敌人

- 敌人职业：`vanguard / bruiser / assassin / arcanist / acolyte / warlord` 等。
- 数值缩放（`enemyUnitBaseStats`）：
  - `s = stage - 1`
  - `tier = 1.13^floor(s/10)`
  - `hp = 145 × 1.165^s × tier × lateFactor × cls.hpMul × eliteMul`
  - `atk = 8.4 × 1.132^s × tier × …`
  - `def = 14 × 1.125^s × tier × …`
- 精英倍率：队长 hp ×2.45 / atk ×1.25 / def ×1.2 / 奖励 ×2.8；队员 1.65 / 1.1 / 1.1 / 1.6。
- 精英羁绊 4 条：铁三角、钢铁前阵、暗影合围、秘法共鸣。
- 关底词缀 4 种轮换：狂暴、铁壁、疾行、献祭。
- 每队最多 1 名续航位，多余治疗技能被剔除。

### 10.3 异界迷宫（Tower）

- 解锁：`maxUnlocked ≥ 21`。
- 棋盘：6 行 13 格，行容量 `[2,3,2,3,2,1]`。
- 层数关卡：`getFloorStage = max(21, maxUnlocked) + 3 × (floor-1)`。
- 格倍率：普通 0.94 / 精英 1.12 / Boss 1.24；Boss 层通关 `floorCleared`。
- 战斗胜利三选一圣遗物（精英/首领保底 rare）；Boss 层与每 10 层产出永久神器。
- 每前进一层 `curses +1`；诅咒倍率 `1 + 0.08 × curses`，同时乘敌 hp/atk。
- 温泉 +50%、圣坛复活 80%、马车招临时佣兵（占 6 人上限）。
- 塔内**不清波回血/复活**，仅 +5%；团灭直接退出。

### 10.3.1 圣遗物与神器

- 圣遗物 13 件（普通/稀有/史诗三档），仅在迷宫内生效；精英/首领战斗胜利后三选一。
- 神器 4 件，永久生效；Boss 层与每 10 层轮换产出。
- 诅咒：每前进一层 `curses +1`，敌方 hp/atk 同时乘 `1 + 0.08 × curses`；进入下一层后保留。
- 马车/温泉/圣坛属于迷宫内一次性恢复或补人节点，不带到迷宫外。

### 10.4 扫荡

- 解锁：`maxUnlocked ≥ 5`；仅能扫 `stage < maxUnlocked`。
- 冷却：`min(300, 30 + stage × 1.5)` 秒。
- 收益：`0.85 × (autoAdvance ? 0.8 : 1)` 倍手动；大关额外 1 件装备。
- 击杀统计：大关 +4，小关 `waves × 3`。

### 10.5 消耗品

`ConsumableSystem` 三种：

| 道具 | 效果 | 价格 |
|---|---|---|
| 药水 | 全队 +25% maxHp | 120 |
| 炸弹 | 全体敌人 12% maxHp 真伤 | 180 |
| 陷阱 | 全体敌人 atk −30%，5 回合 | 150 |

仅在英雄回合、场上仍有敌人时可用；每次扣 1 个并发 `CONSUMABLE_USED`。

---

## 11. 离线收益

入口：

1. `init()` 读档间隔 ≥10s；
2. 主循环真实间隔 >30s；
3. `simulateOffline(seconds)`。

规则（`OfflineSystem.applyOfflineProgress`）：

- `<5s` 返回 `null`；上限 **12h（43,200s）**。
- 效率 `0.72`，按 20s 分块模拟；掉落判定上限 320 次。
- 大关判断 `_canClearMajor`：TTK ≤ 0.85 × `min(180, 60+2×stage)` 且 EHP×1.4 ≥ 净承伤。
  - 能过：`autoAdvance` 打 1 次；
  - 打不过：冷却 120s，退回 X−3。
- 离线不乘自动推关的 0.8 惩罚。
- 结算尾部：生活离线产出、全队满血、`STATS_RECALCULATED` + `OFFLINE_REPORT`。

---

## 12. 存档与版本迁移

- `SaveManager.SAVE_VERSION = 8`；键 `idle_rpg_party_save_v8`。
- 读档优先读取 V8 键，不存在时依次回退 `v7 → v1` 旧键，并在迁移前将原始 V7 字符串完整备份至 `idle_rpg_party_save_v7_backup`（已存在时不覆盖）。
- payload：`{ version, savedAt, data }`；导出为 base64(JSON)。
- **V7 → V8 幂等迁移**（`SaveManager.migrate`）：
  1. 按旧 `jobId`（完整 21 进阶职业映射表）优先映射目标固定角色，其次按旧 `classId` 与属性/装备确定性映射；
  2. 优先保留已上阵且高等级角色；重复角色尝试重映射至相近未拥有固定角色；
  3. 超出 12 人永久上限的旧角色，按升级经验公式严格核算可追溯升级经验并返还至 `currencies.expPool`，同时卸下其全部穿戴装备并返还至 `inventory`（满仓自动入 `overflow`，确保装备零丢失）；
  4. 清空旧 `jobId` 与 `skillRanks`，初始化 `skillLevels = {}`（Lv.1）与 `talentRanks = {}`（按新公式自动可分配点数），重建合法默认技能槽并生成 `v8MigrationReport`；
  5. 迁移后立即写入 V8 键，二次读取严格幂等、不重复返还经验或装备。
- `_mergeWithDefaults`：保留 V1–V7 全部数据清洗规则（移除 `training/rooms/farmGrid`、`atkSpeed→critDmg`、`dex→agi`/`wil→spi`），并校验 `characterId` 合法性。

---

## 13. UI 体系

### 13.1 桌面端

- `index.html` + `src/ui/DebugUI.js`。
- 6 个页签：战斗、英雄、生活、工坊、商店、迷宫。
- 调试能力：战斗 1/2/3 倍速、离线 +1h、导出/导入/重置存档、战斗日志、属性明细表、六维雷达、推荐加点。
- 主要渲染函数：`_renderBattleTab / _renderHeroesTab / _renderLifeTab / _renderForgeTab / _renderShopTab / _renderTowerTab`。
- 桌面端部分新系统（批量分解/溢出领取/锁定）尚未接 UI。

### 13.2 移动端

- `mobile-ui/index.html` + `MobileUI.js` + `battleView.js` + `mobile.css`。
- 外壳：`.phone-stage` → `.app-shell` → `.top-hud + .main-viewport + .bottom-nav`。
- 单屏无滚动：`heroes-mode` / `battle-mode` 覆盖 `overflow`；战斗页用 `flex` + `clamp()` 锁定九宫格与操作台。
- 底部导航 6 个页签：冒险、英雄、庄园、工坊、集市、迷宫；未解锁显示锁与红点。
- 浮层：
  - `data-hoverlay` → 英雄浮层（formation/recruit/spec/equip/skills/alloc/tree）；
  - `data-boverlay` → 战斗浮层（log/meters/chapter/battlecfg）；
  - 二级弹卡：`#m-item-detail`、`#m-skill-detail`、`#m-tree-detail`、`#m-enemy-detail`；
  - `_popTopModal()` 维护关闭优先级。
- 渲染约定：`_renderIfChanged(key, sig, fn)` 结构变化才重建；数值走 `data-*` 原地更新，保留动画与点击。

### 13.3 英雄页

![英雄页](../assets/screenshots/heroes/hero-layout.png)

- 顶部头像栏：等级 + 提醒黄点，不再显示前/中/后排标签。
- 中央：圆形发光底座立绘 + 名称/等级/职业一行（可点进专精）。
- 装备 3+3：左（武器/护甲/头盔），右（裤子/戒指/护符）。
- 核心战力速览：无框，按职业动态 4 项（坦克：战力/生命/物抗/魔抗）。
- 技能装配：主动圆角方形、被动圆形；空槽仅 `+`。
- 属性入口：唯一「属性」按钮，有未分配点时金色圆点；打开合并的《角色属性与加点》。
- 经验栏：`升+1 / 升+3 / 拉满+3` 三等宽按钮。

### 13.4 战斗 HUD

- 九宫格：`#m-enemy-grid / #m-party-grid`；上→下 = 前/中/后；空位占位符。
- 行动条：右侧 `turn-order-dock`，取 `turnState.turnOrder` 前 6。
- 技能栏：左栏立绘 + 攻击/防御/蓄力/托管；右栏 4 个技能槽（ready/cooldown/no_mana）。
- 敌人意图：attack/aoe/debuff/shield/heal 五类，`predictEnemyIntent` 写入。
- 波次：`1/3 → 2/3 → 3/3`，大关带 ★。
- 战斗菜单：日志、统计、章节、设置；战斗倍速 1/2/3；托管 auto/semi/manual。
- 敌方详情卡：属性、减伤、下回合意图、主动技能、减益、精英词缀，可一键集火。

### 13.5 图标与美术

- SVG：`gameIconsData.js` 102 张 game-icons.net（CC BY 3.0），`renderGameIcon` / `resolveSkillVisual` / `resolveEquipVisual`。
- 像素：`assets/pixel/heroes|enemies|items|consumables|labyrinth`，32×32。
- 装备 6 槽统一为 SVG 发光徽章；技能/装备/属性图标视觉一致。
- VFX：`pixelVfx.js` 的 244 个特效 + `SkillPreviewPlayer`。
- Juice：`juice.js` 的震屏、顿帧、闪光（≤3Hz）、音高、触感、数字滚动；尊重 `prefers-reduced-motion`。

---

## 14. 开发、测试与工具链

| 命令/文件 | 作用 |
|---|---|
| `npm run dev` / `scripts/serve.js` | 零依赖静态服务 `127.0.0.1:3000`，同时服务 `/` 与 `/mobile-ui/` |
| `npm run sim` / `scripts/simulate.js` | 12h 数值仿真，支持 `--compare --hours --deploy` |
| `scripts/verify-v7.js` | 回归测试，65 项断言，失败 exit 1 |
| `npm run export` / `scripts/export-data.js` | 导出 CSV（UTF-8 BOM + CRLF）与 JSON 到 `exports/` |
| `npm run art:*` | LibreSprite 导出/生成像素图 |
| 无头浏览器 | 402×874 截图验收；`?dev=hero|tree|equip` 直达深层页面 |

验证基线：

- `verify-v7.js`：65/65。
- 移动主界面：`#m-viewport` 742/742（无滚动）。
- 属性弹窗：524/524（无滚动）。
- 仿真 12h 正常，无 NaN/团灭异常。

---

## 15. 扩展指南与已知约束

### 15.1 新增内容清单

| 需求 | 需要改动的文件 |
|---|---|
| 新职业 | `classes.js`（模板/优先级/专精）、`skillTrees.js`、`jobs.js`、`skills.js`、`SKILL_ICON_MAP` |
| 新技能 | `skills.js`、`skillTrees.js`（可选）、`SKILL_ICON_MAP`、`pixelVfx` 映射 |
| 新装备槽 | `items.js`、`portraits.js`（VALID_ITEM_SPRITES）、`renderItemIcon`、UI 3+3 布局、图标资源 |
| 新关卡区域 | `monsters.js`（STAGES/ZONES/patrolPool）、`export-data` 表 |
| 新生活设施 | `lifeSkills.js`、`LifeSystem.js`、UI 页面、离线产出 |
| 新 UI 页签 | `mobile-ui/index.html`、底部导航、`_switchTab()`、`render()` 分派、`_renderXTab()` |

### 15.2 已知约束/坑

1. **攻速已移除**：`atkSpeed` 字段仍在部分数据表，但战斗 `speed` 固定 1；改它不生效。旧词条在面板/存档迁移为爆伤。
2. **六维**：源码部分注释仍写「八维」；旧 `dex/wil` 仅在迁移函数处理。
3. **技能树点数紧张**：Lv.70 仅 72 点，单支满 50 点；`branchReq` 不满足时不能点深层。
4. **切换专精**：保留属性点，清空旧专精 rank 与 `jobId`，需重新装配技能。
5. **自动推关惩罚**：在线击杀 ×0.8，离线不乘；关 `autoAdvance` 收益更高。
6. **大关冷却**：`120 × 1.85^(fails-1)`，上限 600s；清小怪可削减。
7. **仓库**：初始 120，扩容至 240；`locked` 装备不可分解/融合/三合一；批量操作保留锁定。
8. **裤子打造缺口**：`SLOT_CRAFT_MATERIALS` 未包含 pants，只能掉落/三合一/融合。
9. **抽卡无保底**：10 碎片固定 Lv.1 勇者；角色库上限 16。
10. **消耗品**：仅战斗内使用，`ConsumableSystem` 三种；商店购买入口需确认。
11. **UI 覆盖**：`mobile.css` 为追加式覆盖（7000+ 行），同名类/keyframes 多处定义，改样式需找最后生效段。
12. **死钩子**：`#m-hero-fab-toggle/#m-hero-fab-popover/#m-hfab-*-badge/#m-cfg-options` 在 JS 仍有引用但 HTML 已删，勿接新逻辑。
13. **精灵白名单重复**：`battleView.js` 与 `portraits.js` 各有一份，新增职业/敌人需同步。
14. **快照引用**：`getSnapshot()` 返回真实 state，UI 直接改快照会改存档。
15. **自动升级不重算**：`levelUpHeroFromPool/autoLevelUpParty` 不调用 `recalculateAll`，需外层刷新。
16. **README 过期**：仍写 4v4/2+2，实际为 3×3/6 人九宫格。

### 15.3 后续可扩展方向

- 完整词条重铸/洗练系统（当前为全词条重抽）。
- 抽卡概率/保底与角色品质。
- 消耗品商店入口与更多战斗道具。
- 桌面端仓库批量/锁定 UI。
- 塔内事件与更多圣遗物/神器组合。
- 离线收益的逐场日志与更细的失败回退。

---

## 16. 附录：关键常量表

| 常量 | 值 | 位置 |
|---|---|---|
| `DAMAGE_SCALE` | 0.17 | `formulas.js` |
| 减伤常数 `DEF_K` | 92 | `formulas.js` |
| 减伤范围 | 5% ~ 70% | `BALANCE_CONSTANTS` |
| 暴击率上限 | 95% | 同上 |
| 吸血上限 | 40% | 同上 |
| 固定减伤上限 | 55% | 同上 |
| CDR 上限 | 60% | 同上 |
| 穿甲上限 | 85% | 战斗公式 |
| 伤害浮动 | 0.95 ~ 1.05 | 同上 |
| 行动步长 | 0.65s | `TURN_STEP_SECONDS` |
| 回合上限（大关） | `min(45, 20+floor(stage/3))` | `calcBossRoundLimit` |
| 清波回血 / 复活 | 8% / 25% | `WAVE_CLEAR_*` |
| 离线时长上限 | 12h | `MAX_OFFLINE_SECONDS` |
| 离线效率 | 0.72 | `OFFLINE_EFFICIENCY` |
| 自动推关收益 | ×0.8 | `AUTO_REWARD_MUL` |
| 扫荡收益 | ×0.85 | `SWEEP_REWARD_MUL` |
| 仓库初始/上限 | 120 / 240 | `GameEngine` / `items.js` |
| 仓库扩容 | +30，3000×2^n | `GameEngine.expandWarehouse` |
| 技能装配 | 4 主动 + 2 被动 | `classes.js` |
| 专精解锁 | Lv.20 | `SPECIALIZATION_UNLOCK_LEVEL` |
| 转职解锁 | Lv.70 | `JOB_UNLOCK_LEVEL` |
| 技能树 | 3 分支 × 5 阶，2 点/段 | `skillTrees.js` |
| 角色库上限 | 16 | `RECRUIT_CONFIG` |
| 抽卡成本 | 10 碎片 | `GACHA_COST_SHARDS` |
| 存档版本 | 7 | `SaveManager.SAVE_VERSION` |

---

*文档完 · 如与实现冲突，以 `src/` 代码与 `scripts/verify-v7.js` 为准。*


---

## 17. V8.0 与 Combat Lab

### 17.1 V8.0 新增

- 12 名固定角色（`src/data/characters.js`），每名角色 1 个核心被动、6 个专属主动、2 个终极技能、3 分支 15 节点技能树。
- 独立技能等级（1~10）与技能树 `talentRanks`；`getEffectiveSkillForHero` 统一修正倍率、冷却、状态概率等。
- 职业资源 + EP：`src/systems/BattleEffects.js` 提供 `getResourceConfig / gainResource / consumeResource / gainEp / consumeEp`。
- 通用状态系统：`src/systems/StatusSystem.js` + `src/data/statusEffects.js`，覆盖硬控/软控/DoT/HoT/增益/减益/元素附着/控制保护/免疫/驱散/扩散。
- 29 项战斗属性注册表：`src/data/combatStats.js`。
- 元素标签基础：`src/data/elements.js`；元素反应尚未实现。

### 17.2 Combat Lab

- 页面：`/dev/combat-lab.html`；入口：桌面开发者导航「🧪 Combat Lab」。
- 独立隔离引擎，不读正式存档、不启动正式循环。
- 模块：直接伤害、多段、DoT、治疗、护盾、异常状态、增益减益、职业资源、角色/技能树、完整战斗、A/B、属性曲线、日志。
- 公式完全复用 `calcDamage / calcHeal / calcShieldAmount` 与 `StatusSystem`；`calcShieldAmount` 从 `BattleEffects` 提取为纯函数。
- 详细使用：`COMBAT_LAB.md`；开发报告：`COMBAT_LAB_REPORT.md`；计划：`COMBAT_LAB_PLAN.md`。

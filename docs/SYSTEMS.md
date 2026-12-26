# 放置 RPG · 系统设计文档（当前）

> **适用版本**：v8.2.0（2026-12-25，`main` / `gem-test`） · **存档结构**：V8
> **文档定位**：当前实现的系统总览，面向开发与维护者；现行战斗细则以 [BATTLE_RULES.md](BATTLE_RULES.md) 为准，数值以 `src/data/*.js` 为准。
> **历史版本**：V8.0.2 全文已归档至 [archive/SYSTEMS_V8.0.md](archive/SYSTEMS_V8.0.md)；V8.0 的装备、经济、生活等底层设计仍然有效，本文只描述当前结构与变化。
> **文档中心 / 阅读顺序**：[docs/README.md](README.md)

---

## 目录

1. [概览与运行](#1-概览与运行)
2. [架构与数据流](#2-架构与数据流)
3. [状态树与主循环](#3-状态树与主循环)
4. [角色与养成](#4-角色与养成)
5. [战斗系统](#5-战斗系统)
6. [关卡、敌人与迷宫](#6-关卡敌人与迷宫)
7. [装备、锻造与经济](#7-装备锻造与经济)
8. [双端 UI 与美术](#8-双端-ui-与美术)
9. [测试、基准与工具](#9-测试基准与工具)
10. [兼容、历史与维护约定](#10-兼容历史与维护约定)

---

## 1. 概览与运行

### 1.1 技术栈

| 项 | 当前实现 |
|---|---|
| 语言 / 运行时 | 原生 JavaScript（ES Modules），零第三方运行时依赖 |
| 渲染 | 原生 DOM + CSS；SVG（Game-icons.net）+ 像素 PNG / LibreSprite 素材 + PixelFX 画布特效 |
| 引擎 | `GameEngine` + 13 个由引擎直接构造的子系统；战斗辅助模块含 `BattleGrid`、`BattleEffects`、`BattleAI`、`KnightCombat`、`AssassinCombat`、`FieldCombat` 等（`src/systems/` 共 20 个文件） |
| 存储 | `localStorage` 键 `idle_rpg_party_save_v8`，支持导出/导入；`SAVE_VERSION = 8` |
| UI | **桌面网页版**：`index.html` + `style.css` + `src/main.js` + `src/ui/*`；**竖屏手游版**：`mobile-ui/`（402×874） |
| 美术 | `assets/pixel/*`、`assets/sprites/*`、`assets/libresprite/*.ase`、`mobile-ui/gameIconsData.js` |
| 测试 | 21 个 `verify-*.js`、`benchmark-battle-720.js`、`simulate.js`、`export-data.js` |

### 1.2 启动方式

```bash
npm run dev
# 桌面网页版：   http://127.0.0.1:3000/
# 竖屏手游版：   http://127.0.0.1:3000/mobile-ui/
# Combat Lab：   http://127.0.0.1:3000/dev/combat-lab.html

node scripts/verify-v8.js          # 核心回归（117 项）
node scripts/verify-desktop-ui.js  # 桌面网页版冒烟/结构回归
node scripts/benchmark-battle-720.js
npm run sim                        # 12h 成长仿真
npm run sim:benchmark              # 单目标 + 多目标基准
npm run export                     # 导出 CSV + JSON 到 exports/
```

- 桌面入口：`index.html` → `src/main.js` → `GameEngine` + 桌面主控制器（`src/ui/DebugUI.js` 内为 `DesktopUI`，并保留 `DebugUI` 兼容导出）。
- 移动入口：`mobile-ui/index.html` → `mobile-ui/main.js` → `GameEngine` + `MobileUI`。
- 两端共享同一份引擎、数据、存档与战斗快照；表现层互不 import 战斗逻辑。

### 1.3 当前版本要点

- **v8.2.0**：6×5 战棋、六名重做角色（18 条流派）、新英雄 **莽荒巨像 / 铳刃舞者**、P0–P2 战斗修复、桌面网页版重构、盾击特效与文档同步。
- **12 名固定角色**；初始队伍为圣盾骑士、暗影刺客、烈焰法师、圣光主教。
- **6×5 棋盘**：6 行 × 5 列；旧 9 格布阵槽位仅用于初始站位映射，**不再提供属性/伤害/仇恨加成**。
- 六名重做角色 Lv.1 即可整套切换三流派；旧六名保留原有技能与终极技能体系，旧技能树数据留存但已停用。
- 存档结构仍为 **V8**；旧英雄/旧技能按角色实例迁移；`berserker_guard → wild_colossus`、`combo_fighter → gunblade_dancer`。
- 待定数值规则 A～F 尚未定案，未擅自改动（见 [../战斗修复清单.md](../战斗修复清单.md)）。

---

## 2. 架构与数据流

```mermaid
flowchart TB
  D[桌面网页版 index.html / style.css] --> E[GameEngine]
  M[竖屏手游版 mobile-ui/] --> E
  E --> BUS[EventBus]
  E --> LOOP[GameLoop]
  E --> STATE[(state 状态树)]
  E --> SYS[13 个子系统 + 战斗辅助模块]
  SYS --> DATA[src/data/* 配置表]
  SYS --> FORM[formulas.js / 公式]
  SYS --> BUS
  E --> SAVE[SaveManager V8]
```

**设计原则**

1. **单一状态树**：所有持久状态在 `engine.state`，系统原地读写；战斗运行时（`heroRuntime`、`enemies`、`shadowUnits`、`smokeZones`、`fields` 等）不写入存档。
2. **单向数据流**：UI 只读 `getSnapshot()`；通过 `engine.xxx()` 修改；状态变化经 `STATE_CHANGED` 广播。
3. **配置与逻辑分离**：角色、流派、技能、敌人、装备、关卡、商店、生活设施均在 `src/data/`。
4. **公式集中**：伤害/治疗/减伤/护盾/评分/升级成本等集中在 `src/data/formulas.js`；战斗专属路径在 `KnightCombat` / `AssassinCombat` / `FieldCombat`，但都走统一 `calcDamage` 或明确对齐其减伤/缩放口径。
5. **事件驱动表现层**：命中/击杀/治疗/护盾/位移/状态变化发事件，UI 与 PixelFX 订阅。
6. **两端一套逻辑**：桌面与移动端只共享 `getSnapshot()` 和 `engine` API，不各自维护战斗规则。

---

## 3. 状态树与主循环

### 3.1 `state` 核心字段

| 字段 | 含义 |
|---|---|
| `meta` | `createdAt`、`playTimeSeconds` |
| `roster` | 英雄数组（12 名固定角色，全局唯一） |
| `party.slots` | 长度 9 的布阵槽（`heroId \| null`，最多上阵 6 人）；现在仅决定初始站位映射，无属性加成 |
| `currencies` | `gold`、`expPool`、`shards` |
| `materials` / `gems` / `consumables` | 材料、宝石、消耗品 |
| `inventory` / `overflow` / `warehouseCap` | 仓库 / 满仓待处理 / 容量（120 起，最高 240） |
| `stage` | `current`、`maxUnlocked`、`stageWaves`、`bossPending`、`bossRetryCooldown`、`bossConsecutiveFails` |
| `options` | `autoBattle`、`semiAuto`、`autoEquip`、`autoChallengeBoss`、`autoAdvance`、`autoLevelUp` |
| `life` / `lifeTracker` | 庄园四条产线与累计产出 |
| `sweep` | 扫荡冷却与计数 |
| `tower` | 迷宫层数、棋盘、圣遗物、诅咒、马车、临时佣兵、`savedSlots` |
| `counters` | `itemUid`、`heroUid` |
| `statsTracker` | 击杀、Boss、团灭、伤害/承伤明细、金币、掉落、分解等 |

**英雄对象关键字段**

```js
{
  id, characterId, classId, name, level, exp, hp, alive,
  statAlloc: { str, vit, end, agi, per, spi },
  skillLevels: { [skillId]: 1..10 },
  talentRanks: { [nodeId]: rank },        // 旧技能树数据留存（已停用，迁移时清空）
  routeCore / knightCore / assassinCore,   // 六名重做英雄的当前流派核心
  equippedActiveIds: [...<=4],
  equippedUltimateId, equippedPassiveIds,  // 旧六英雄使用
  equipment: { weapon, armor, helm, pants, ring, amulet }
}
```

**战斗运行时字段**（不持久化）：`combat.heroRuntime[heroId]`（`gridRow/gridCol/facing/moveUsed`、护盾层、资源、`field` 职业状态等）、`combat.enemies[]`（`uid/hp/gridRow/gridCol/facing/nextIntent/statuses` 等）、`combat.shadowUnits`、`combat.smokeZones`、`combat.terrain[]`（火海、水雾、细雨、火山、暗流等）与 `combat.fieldMembers`。

### 3.2 主循环

`GameLoop`（`src/core/GameLoop.js`）：`setInterval(50ms)` + 固定步长 `0.1s`（10 TPS）；真实 Δt 上限 2s；`battleSpeed` 仅作用于 `CombatSystem.update`；长间隔 >30s 走离线结算而不补 tick。

`GameEngine.tick(dt)`：`playTime += dt` → `CombatSystem.update(state, dt)` → `LifeSystem.update(state, dt)` → 累计约 15 游戏秒自动 `save()` → 派发 `STATE_CHANGED(getSnapshot())`。`simulateSeconds()` 是 Node 仿真入口，不写盘。

### 3.3 事件总线

`EventBus` 提供 `on / once / off / emit`，事件常量冻结在 `Events`。主要事件：

- 状态：`state:changed`、`stats:recalculated`
- 战斗：`combat:spawn/turn/awaiting_input/hit/skill/heal/kill/wave_cleared/hero_death/hero_revive/party_wipe/grid_move/resource`
- 状态与护盾：`status:apply/resist/remove/expire/dispel/tick`、`control:applied/resisted`、`shield:applied/shield:broken`
- 掉落/装备/养成：`loot:dropped`、`item:equipped/salvaged`、`inventory:full`、`hero:level_up/recruited/class_changed`、`party:changed`、`stage:changed`、`skill:upgraded`、`talent:updated`
- 外围：`life:*`、`shop:transaction`、`forge:*`、`gacha:pulled`、`tower:*`、`stage:swept`、`offline:report`、`save:loaded/written`、`consumable:used`

---

## 4. 角色与养成

### 4.1 名册与获取

- 固定 12 人；初始 4 人：圣盾骑士、暗影刺客、烈焰法师、圣光主教。
- 金币指定招募 `recruitHero(characterId)` 或 10 碎片不重复抽卡；抽卡只从未拥有角色中抽取，集齐 12 人后停用。
- 旧档迁移：`berserker_guard → wild_colossus`、`combo_fighter → gunblade_dancer`；同时迁移武器模板与角色等级/技能。

### 4.2 六名重做角色（三流派）

每名角色 3 条独立流派；每条 = 1 被动 + 1 核心 + 4 主动；**Lv.1 起可在战斗外整套切换**，不可混装；不设独立终极槽。

| 角色 | 流派 | 核心机制摘要 |
|---|---|---|
| 圣盾骑士 | 圣盾流 / 铁壁流 / 守护流 | 护盾周期与爆破；反击/举盾/强制嘲讽；双抗转法攻、战意、代伤与生命共享 |
| 暗影刺客 | 放血流 / 刺杀流 / 分身流 | 流血连击；暗夜猎手、潜行、终极一击；实体分身、幻象、暗影标记与刺客本能 |
| 莽荒巨像 | 碎骨流 / 血怒流 / 泰坦流 | 5 层碎骨印记；3 层血印/三环；4 次受击的震荡复苏与生命叠加 |
| 铳刃舞者 | 华尔兹流 / 猎杀流 / 重炮流 | 近击/破绽、连奏；锁定与绕背舞步；穿甲与翻滚装填高爆弹 |
| 烈焰法师 | 业火流 / 爆裂流 / 焦土流 | 灼烧传染；未移动增程与过载；火海/火山/炼狱领域 |
| 潮汐法师 | 喷涌流 / 潮汐流 / 浸润流 | 牵引水雾与海神之泉；溺水/暗流；潮湿易伤、细雨与洪流 |

规则细节、数值倍率与边界约定见 [BATTLE_RULES.md](BATTLE_RULES.md) 和 `docs/design/` 下对应的设计稿。

### 4.3 六名旧角色（旧版单套技能）

冰霜法师、雷霆法师、生命祭司、圣光主教、诅咒术士、战歌吟游者保留原 V8.0 的 1 核心被动 + 6 普通主动 + 2 终极技能、EP 终极能量（0–100）与各自 1 种职业资源（六人共 6 种）；`talentRanks` 旧技能树数据仍留存，但**技能点恒为 0、加点不可用**，读档迁移时会清空。

### 4.4 成长

- 等级/经验、六维属性（力量/体质/坚韧/敏捷/感知/精神）、自由加点；`StatSystem` 分层计算装备、技能等级、核心被动、状态与战斗运行时修正。
- 技能等级 Lv.1–10：倍率成长 `1 + 0.06 × (等级-1)`（Lv.10 = 154%），只缩放伤害/治疗/护盾倍率。
- 旧技能树：6 名旧英雄 × 3 分支 × 5 节点 = 18 分支 / 90 节点静态数据留存，但已停用；重做英雄改为三流派整套切换。
- 队伍：`party.slots` 9 格、最多上阵 6；布阵只决定 6×5 初始行/列映射，**无旧九宫格属性加成**；队伍羁绊按 `role` / `roleGroup` 与布阵槽位判定（7 条）。
- 换位/上阵 API：`assignToSlot / removeFromSlot / swapSlots`。

---

## 5. 战斗系统

> 完整规则、各流派逐条说明与统计口径以 [BATTLE_RULES.md](BATTLE_RULES.md) 为准；本节为系统实现视角的概览。

### 5.1 棋盘与站位

- **6 行 × 5 列**（`GRID_ROWS=6, GRID_COLS=5`）；初始 `row 0–1` 敌方、`row 2–3` 中立、`row 4–5` 我方；`col 0–4` 为列。
- 我方 `facing=-1`（朝上），敌方 `facing=+1`（朝下）；每格至多 1 个存活单位。
- 9 格布阵槽位 → 初始站位偏好（前/中/后排），在己方区域回退；坐标保存在战斗运行时，不写存档。
- 行动前可上下左右移动到相邻空格；技能可额外给予移动/牵引/传送/固定等（如绕背舞步、幻象、烟雾）。

### 5.2 回合与模式

- 等速 CTB（所有存活单位速度固定）；`TURN_STEP_SECONDS = 0.65s`，行动条满 100 后出手；`actionGauge -= 100`。
- 回合开始：CD −1、护盾/控制/增益计时递减、`hpRegen` 回复；部分流派在回合开始触发（气场、地形、毒/流血等）。
- 模式：全自动 / 半自动（技能就绪时暂停）/ 手动（每回合 `COMBAT_AWAITING_INPUT`，可选择移动、普攻、防御、蓄力、技能、道具或托管）。
- 行动入口：`performPlayerAction(state, actionId, targetEnemyUid, allyId)`；移动 `performPlayerMove(state,row,col)` / `moveActiveHero` / 撤回 `performPlayerUndoMove`。

### 5.3 范围、位移与碰撞

- `BattleGrid.shapeCells()` 统一按坐标计算：`single / cross / square / row / column / front / behind / front_1x3 / front_arc / row_1x3` 等；边界自动裁切。
- 目标类型与技能可用 `gridShape / gridSteps / gridSameRow / gridRange` 覆盖；默认射程 `Infinity` 兼容旧行为，专项技能单独标注射程。
- 击退 `push`、拉拽 `pull`、冲锋 `charge`、换位 `swap`；逐格检测，撞墙或撞人立即停在碰撞前最后一格。
- 碰撞伤害 = 施法者 `max(ATK, DEF)` 的固定 **35%**；撞人双方受伤；施加 1 回合【失衡】（造成伤害 −15%，受到伤害 +10%）。
- 手动预览：蓝格=可移动；红=目标格；黄=实际影响格；绿/橙=落点/碰撞格；预览与实际结算共用 `BattleGrid` 解析。

### 5.4 伤害、治疗与统计

`calcDamage(attacker, defender, options, rng)`（`formulas.js`）：

```text
rawAtk = (atkStat × skillMultiplier + attacker.def × defScaling) × attackerDmgMul
effDef = max(0, defStat × (1 - clamp(armorPen + attacker.armorPen, 0, 0.85)))
contentLevel = min(defender.level, attacker.level)
mitigation = clamp(effDef / (effDef + 92 × 1.14^(contentLevel-1)), 0.05, 0.70)
afterDef = rawAtk × (1 - mitigation) × (1 - min(defender.dmgReduction, 0.55))
         × defenderTakenMul × (1 + executeBonus × (1 - hpRatio))
final = max(1, round(afterDef × critMul × variance × DAMAGE_SCALE))
```

- `DAMAGE_SCALE = 0.17`，`variance ∈ [0.95, 1.05]`；物理用 `atk/def`，法术用 `magicAtk/magicDef`。
- 治疗 `calcHeal`、护盾 `calcShieldAmount`；护盾吸收先于扣血，护盾可分层（骑士 `knightLayers`）。
- 骑士公式 `dealKnightFormulaDamage` 对齐 `calcDamage` 的防御、`contentLevel` 与目标 `dmgReduction`；反击来伤已含 `DAMAGE_SCALE`，不二次缩放。
- **伤害统计**：`statsTracker.totalDamageDealt` = 实际扣血 + 削盾；另分列 `totalHpDamage`、`totalShieldDamage`、`totalOverkill`。英雄个人 `heroMeters` 有 `damage/hpDamage/shieldDamage/overkill/healing/taken/shieldAbsorbed/redirected/overheal/revives`。同一事件只记一次；己方承伤另行计算。

### 5.5 状态与流派特有条

- `StatusSystem` 管理 32 项状态（`src/data/statusEffects.js`）；分类见 `STATUS_SYSTEM.md`；8 大分类与 5 种叠加策略（refresh/stack/replace/strongest/independent）。
- 相较 V8.0 新增：`weakness`、`gunblade_imbalance`、`imbalance`、`shadow_mark`、`stealth`；现共 32 项。
- 硬控保护（防无限控）、控制抗性/命中、DoT/HoT 统一在回合开始结算。
- 重做英雄的流派状态（碎骨印记、血印、破绽、潮湿、溺水、暗影标记、烟雾/潜行等）由各自战斗模块维护或写入 `StatusSystem`；可见 [BATTLE_RULES.md](BATTLE_RULES.md)。

### 5.6 地形与特殊区域

- 烈焰法师：火海（敌人经过/停留到回合结束时结算）、火山（占格）、炼狱领域逐格引爆。
- 潮汐法师：水雾（隐身）、暗流（整行/整列）、细雨（敌伤友疗）、海神之泉（曼哈顿半径 2，13 格）、洪流。
- 地形按施法者回合开始结算；同类重叠刷新；波次切换/战后清空；范围在边界裁切。具体见 `FieldCombat.js` 与 BATTLE_RULES。

---

## 6. 关卡、敌人与迷宫

- 8 大区域、24 章、96 个手工主线节点（`X-1`～`X-3` 小关 + `X-4` 精英大关）；无尽遭遇另行扩展。
- 敌方 6 职业与小队羁绊/光环/精英词缀；`applyEnemySquadBuffs` 统一加角色被动、队伍光环、羁绊、词缀。
- 异界迷宫：每层 6 行菱形 13 格棋盘（2-3-2-3-2-1），节点包括战斗/精英/首领/温泉/复活圣坛/灵魂马车；每通过 3 层解锁 1 件永久神器；第 6 行首领后进入下一层。
- 扫荡 / 离线收益：保留旧 V8.0 逻辑；离线以 `simulateOffline` 结算，不补 tick。

---

## 7. 装备、锻造与经济

| 系统 | 当前要点 |
|---|---|
| 装备槽 | 武器、护甲、头盔、裤子、戒指、护符 6 槽 |
| 装备库 | 71 个模板（6 武器主类、5 护甲系、20 饰品等）；分品质/词条/孔位/套系 |
| 仓库 | 初始 120 格，最高 240；满仓进 `overflow`；支持批量分解、锁定、对比 |
| 锻造 | 强化、洗练、定向打造（款式模板选择器）、三合一升品、宝石钻孔/镶嵌/融合 |
| 经济 | 金币、经验池、碎片、材料、宝石、消耗品；商店金币百货/原料置换/商贸出售 |
| 庄园 | 4 条产线，实时进度与升级，产出离线累计 |
| 迷宫 | 圣遗物三选一、灵魂马车、永久神器；临时佣兵不占固定角色库 |

数值细节仍可参考归档的 [archive/SYSTEMS_V8.0.md](archive/SYSTEMS_V8.0.md)；当前装备模板以 `src/data/gear.js` 与 `scripts/verify-gear.js` 为准。

---

## 8. 双端 UI 与美术

### 8.1 桌面网页版（v8.2.0 重构）

- `index.html` + `style.css`：暗色星夜/毛玻璃奇幻外壳；顶部 6 大系统导航（冒险/英雄/庄园/工坊/集市/迷宫）；设置与存档收纳进弹窗；不再暴露旧调试按钮与 Combat Lab 入口。
- `src/ui/DesktopBattle.js`：像素选关地图、战利品结算、6×5 棋盘（点击/拖拽走位、撤回、技能瞄准、范围/落点预览、敌方详情、PixelFX 战场与飘字、右侧战报/统计/策略栏）。
- `src/ui/DesktopHeroes.js`：12 人图鉴与招募、三流派切换、技能升级、6 槽装备、属性雷达、自由加点、共享背包。
- `src/ui/DesktopModules.js`：庄园、工坊、集市、迷宫、设置与存档。
- `src/ui/DebugUI.js`：桌面主控制器 `DesktopUI`（保留 `DebugUI` 兼容导出）；`src/main.js` 为入口。
- 宽屏 1440×900 单屏战斗无需滚动；窄屏 ≤960px 自动折叠为单列/抽屉，无横向溢出。

### 8.2 竖屏手游版

`mobile-ui/`：402×874 单屏无滚动；像素选关地图、毛玻璃 HUD、6×5 棋盘、三流派切换条、技能范围/落点预览、行动条与 PixelFX。

### 8.3 共享组件与美术

- 两端共享 `mobile-ui/portraits.js`、`gameIcons.js`、`campaign.js`、`battleView.js`、`pixelVfx.js`、`knight.js`、`gearView.js` 等组件；新版本按页面路径自动使用 `./assets/pixel` 或 `../assets/pixel`，一份资源两端复用。
- LibreSprite：12 英雄 + 6 把新专属武器（`wild_colossus`、`gunblade_dancer` 各 3 把）+ 72 张四层素材（56 装备图 + 14 材料 + 2 新英雄图）；4 图层 32×32。
- 盾牌冲击 `shield-bash`：24 帧、112×80、接触点 (56,48)、第 7 帧命中；4 图层（Shadow/Base/Detail/Outline）；标准速度 200ms 命中，变速同步。说明见 [assets/libresprite/README.md](../assets/libresprite/README.md)。

---

## 9. 测试、基准与工具

### 9.1 验证脚本（21 个）

> 每个脚本的命令、当前计数、覆盖范围与文档依赖详见 [TESTING.md](TESTING.md)。

| 脚本 | 覆盖 |
|---|---|
| `verify-v8.js` | 核心数据/战斗/技能树/元素/存档回归（117 项） |
| `verify-v7.js` | V7 历史迁移与存档回归（66 项） |
| `verify-shield-knight.js` | 圣盾骑士三流派、P0–P2 修复、自动战斗（173 项） |
| `verify-assassin.js` | 暗影刺客三流派、猎手/终极一击/烟雾/分身（190 项） |
| `verify-wild-colossus.js` / `verify-gunblade-dancer.js` / `verify-flame-mage.js` / `verify-tide-mage.js` | 四名重做英雄 × 3 流派 × 12 技能、图标、FX、自动战斗 |
| `verify-field-roster.js` | 12 人阵容、旧档迁移、装备、81 种四人流派组合 |
| `verify-tactics-grid.js` | 6×5 棋盘、范围、位移、碰撞、预览（104 项） |
| `verify-shield-bash.js` | 盾击 24 帧、朝向/镜像/命中时间/单目标 |
| `verify-desktop-ui.js` | 桌面网页版 DOM、资源、静态审计、12 角色图鉴与 campaign |
| `verify-battle-docs.js` | BATTLE_RULES 与设计稿/技能描述一致性 |
| `verify-passives.js` | 核心被动常驻/触发/资源（63 项） |
| `verify-gear.js` | 装备模板/词条/锻造/宝石（71 模板） |
| `verify-inventory-art.js` | 72 张四层素材（56 装备 + 14 材料 + 2 新英雄）与 PNG 对齐 |
| `verify-monster-themes.js` | 12 英雄/24 怪物/24 精英/96 战役 + 96 无尽 |
| `verify-campaign.js` | 战役结算/推进/超时/存档导入导出 |
| `verify-forge.js` | 护甲/融合/洗练/合并/宝石孔 |
| `verify-combat-lab.js` | Combat Lab 沙盒公式（23 项） |
| `verify-skill-actor.js` | 技能 ↔ 动作/特效映射（280 条双向） |

### 9.2 基准与工具

- `scripts/benchmark-battle-720.js` — 720 场战斗基准；报告 [BATTLE_RETEST_720.md](BATTLE_RETEST_720.md)（2026-12-24，范围早于 Field 四角色重做）。
- `scripts/simulate.js` — 12 小时成长、队伍对比、12 职业基准。
- `scripts/export-data.js` — 导出 CSV/JSON 数据表；`scripts/export-libresprite.ps1`、`prepare-shield-sheet.js` 等美术工具。
- `dev/combat-lab.html` — Combat Lab 开发工具；说明见 [../COMBAT_LAB.md](../COMBAT_LAB.md)。当前桌面正式版导航不再暴露该入口，仍可通过直链访问。

---

## 10. 兼容、历史与维护约定

### 10.1 存档与旧档

- `SAVE_VERSION = 8`，键 `idle_rpg_party_save_v8`；读档时执行 V7→V8 等迁移；旧英雄映射到新英雄；旧六英雄主动/终极技能保留，旧技能树数据按迁移规则清空/停用；重做英雄切换到三流派。`party.slots` 保持长度 9。
- 战斗坐标、移动、烟雾、地形、影身等均为运行时数据，不写入存档；换关/读档/进塔重建。

### 10.2 文档约定

- 本文与 [BATTLE_RULES.md](BATTLE_RULES.md) 是当前规范；[docs/README.md](README.md) 是文档入口与时效矩阵。
- 历史文档顶部带 `历史` / `归档` 标记；旧 `SHIELD_KNIGHT_SKILL_TREE.md`、`TACTICAL_GRID_4X5.md` 仅作追溯，现行规则看 BATTLE_RULES。
- 修改规则/数值时：先改代码与测试，再同步 BATTLE_RULES / SYSTEMS / README / CHANGELOG；历史结论不要覆盖。
- 变更记录见 [../CHANGELOG.md](../CHANGELOG.md)。

---

*最后同步：2026-12-25 · v8.2.0 · 数据以 `src/data` 与验证脚本为准。*

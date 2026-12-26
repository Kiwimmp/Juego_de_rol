# 文档中心

> 最后同步：2026-12-26 · 当前版本 **v8.2.0** · 存档结构 V8
>
> 规则与数值以 `src/data/*.js`、`src/systems/*.js` 和 [BATTLE_RULES.md](BATTLE_RULES.md) 为准。本页说明每份文档的定位、时效与推荐阅读顺序。

---

## 1. 先读这三份

| 顺序 | 文档 | 适合谁 | 内容 |
|---|---|---|---|
| 1 | [README.md](../README.md) | 所有人 | 项目概览、启动命令、当前 12 英雄与系统目录 |
| 2 | [BATTLE_RULES.md](BATTLE_RULES.md) | 策划 / 战斗开发 / 测试 | **现行** 6×5 战斗规则、六名重做角色 18 流派、统计口径、边界约定 |
| 3 | [SYSTEMS.md](SYSTEMS.md) | 开发 / 维护者 | **当前** 架构、状态树、角色、战斗、外围系统、双端 UI、测试与目录 |

---

## 2. 按场景查找

### 我是新加入的开发者

1. [README.md](../README.md) → 跑起 `npm run dev`。
2. [SYSTEMS.md](SYSTEMS.md) → 了解 `GameEngine`、状态树和系统边界。
3. [BATTLE_RULES.md](BATTLE_RULES.md) → 对照实际战斗行为。
4. 需要改动某条流派时，再读对应设计稿（见第 3 节）与 `scripts/verify-*.js`。

### 我在改战斗 / 技能

- **现行规则总表**：[BATTLE_RULES.md](BATTLE_RULES.md)
- **测试与基准指南**：[TESTING.md](TESTING.md)
- **现行战斗修复与验收**：[../战斗修复清单.md](../战斗修复清单.md)（01～12 已勾选；待定规则 A～F 另行讨论）
- **720 场复测记录**：[BATTLE_RETEST_720.md](BATTLE_RETEST_720.md)（2026-12-24 历史基准，范围早于 Field 四角色重做）
- **6×5 棋盘详细语义**：见 [BATTLE_RULES.md](BATTLE_RULES.md) 与 `src/systems/BattleGrid.js`
- **旧 4×5 棋盘设计（历史）**：[TACTICAL_GRID_4X5.md](TACTICAL_GRID_4X5.md)
- **旧圣盾骑士技能树（历史）**：[SHIELD_KNIGHT_SKILL_TREE.md](SHIELD_KNIGHT_SKILL_TREE.md)

### 我在做角色 / 美术

**角色设计理念**（12 份，统一位于 `docs/design/`）：

**已落地到当前代码（6 名重做角色）**

| 角色 | 设计稿 | 三条流派 |
|---|---|---|
| 圣盾骑士 | [圣盾骑士设计理念.txt](design/圣盾骑士设计理念.txt) | 圣盾 / 铁壁 / 守护 |
| 莽荒巨像 | [莽荒巨像设计理念.txt](design/莽荒巨像设计理念.txt) | 碎骨 / 血怒 / 泰坦 |
| 暗影刺客 | [暗影刺客设计理念.txt](design/暗影刺客设计理念.txt) | 放血 / 刺杀 / 分身 |
| 铳刃舞者 | [铳刃舞者设计理念.txt](design/铳刃舞者设计理念.txt) | 华尔兹 / 猎杀 / 重炮 |
| 烈焰法师 | [烈焰法师设计理念.txt](design/烈焰法师设计理念.txt) | 业火 / 爆裂 / 焦土 |
| 潮汐法师 | [潮汐法师设计理念.txt](design/潮汐法师设计理念.txt) | 喷涌 / 潮汐 / 浸润 |

**新设计稿（6 名旧角色：设计已更新，代码尚未重做）**

| 角色 | 设计稿 | 当前状态 |
|---|---|---|
| 冰霜法师 | [冰霜法师设计理念.txt](design/冰霜法师设计理念.txt) | 待落地；当前代码仍为旧版单套技能 |
| 雷霆法师 | [雷霆法师设计理念.txt](design/雷霆法师设计理念.txt) | 待落地 |
| 生命祭司 | [生命祭祀设计理念.txt](design/生命祭祀设计理念.txt) | 待落地 |
| 圣光主教 | [圣光主教设计理念.txt](design/圣光主教设计理念.txt) | 待落地 |
| 诅咒术士 | [诅咒术士设计理念.txt](design/诅咒术士设计理念.txt) | 待落地 |
| 战歌吟游者 | [吟游诗人设计理念.txt](design/吟游诗人设计理念.txt) | 待落地 |

> 设计稿写的是目标机制与数值；“当前生效规则”仍以 [BATTLE_RULES.md](BATTLE_RULES.md) 和 `src/data/` 为准。冰霜法师等 6 名旧角色的重做尚未进入代码。

**美术与特效**：

- [assets/libresprite/README.md](../assets/libresprite/README.md) — LibreSprite 4 图层规范、12 英雄、72 张四层素材（56 装备图 + 14 材料 + 2 新英雄图）、24 帧盾牌冲击、导出命令。
- 预览图：`assets/libresprite/hero-roster.png`、`field-preview.png`、`shield-bash-preview.png`、`inventory-preview.png`。
- 盾牌冲击命中帧（第 7 帧 / 标准速度 200ms）与方向/镜像规则见 `docs/BATTLE_RULES.md` 与 `scripts/verify-shield-bash.js`。

**文档截图与图表**：

- [docs/assets/README.md](assets/README.md) — 原 `docs/` 根目录的截图、图表与预览页已集中到 `docs/assets/`，按 `screenshots/{battle,heroes,equipment,combat-lab,ui}`、`diagrams/`、`previews/` 分类；文档与历史归档中的图片链接已同步。

### 我在看外围系统

- [ESTATE-REDESIGN.md](ESTATE-REDESIGN.md) — 庄园/养成模块重做方案（历史方案记录，当前实现以 `src/` 为准）。
- [TALENT-TREE-DESIGN.md](TALENT-TREE-DESIGN.md) — V8.0 技能树改造设计（旧角色；重做角色已改为 Lv.1 三流派）。
- [STATUS_SYSTEM.md](../STATUS_SYSTEM.md) — 异常状态系统 V8.0 基线（当前共 32 项，新增 5 项见文首说明）。
- [COMBAT_STATS.md](../COMBAT_STATS.md) — 统一战斗属性注册表（V8.0 基线）。
- [ELEMENT_SYSTEM.md](../ELEMENT_SYSTEM.md) — 元素标签与反应预留接口（`reactionsEnabled=false`）。
- [COMBAT_LAB.md](../COMBAT_LAB.md) — Combat Lab 开发工具使用说明。

### 我在查历史

以下文档保留原貌供追溯，**不代表当前实现**：

| 文档 | 说明 |
|---|---|
| [archive/SYSTEMS_V8.0.md](archive/SYSTEMS_V8.0.md) | V8.0.2 系统设计全文（2026-12-11），已被新版 [SYSTEMS.md](SYSTEMS.md) 取代 |
| [../REFACTOR_V8_PLAN.md](../REFACTOR_V8_PLAN.md) / [../REFACTOR_V8_REPORT.md](../REFACTOR_V8_REPORT.md) | V8.0 重构计划与交付报告 |
| [../ROADMAP.md](../ROADMAP.md) | V8.0 时期长期路线图（V9/V10/V11 为当时规划） |
| [../COMBAT_LAB_PLAN.md](../COMBAT_LAB_PLAN.md) / [../COMBAT_LAB_REPORT.md](../COMBAT_LAB_REPORT.md) | Combat Lab 开发过程记录 |
| [../juice-changes.md](../juice-changes.md) | v7.22.0 手感/音频/HUD 改动日志 |
| [BALANCE-AUDIT.md](BALANCE-AUDIT.md) | 早期数值体检报告 |
| [V3-REVIEW.md](V3-REVIEW.md) | v3 版本评审 |
| [SHIELD_KNIGHT_SKILL_TREE.md](SHIELD_KNIGHT_SKILL_TREE.md) | 圣盾骑士旧四路线技能树（历史；现行三流派见 BATTLE_RULES） |
| [TACTICAL_GRID_4X5.md](TACTICAL_GRID_4X5.md) | 4×5 轻战棋设计（历史；现行 6×5 见 BATTLE_RULES） |
| [BATTLE_RETEST_720.md](BATTLE_RETEST_720.md) | 2026-12-24 战斗复测（Field 四角色重做前） |

历史文档顶部均带 `历史` / `归档` 标记；**不要用旧文档里的 9 宫格、旧四路线、旧英雄名单来推断当前行为**。

---

## 3. 文档时效矩阵

| 文档 | 状态 | 最后同步 | 备注 |
|---|---|---|---|
| [README.md](../README.md) | ✅ 当前 | 2026-12-25 | v8.2.0 |
| [BATTLE_RULES.md](BATTLE_RULES.md) | ✅ 现行规则 | 2026-12-25 | 与 `verify-battle-docs.js` 联动 |
| [SYSTEMS.md](SYSTEMS.md) | ✅ 当前 | 2026-12-25 | 重写为 v8.2.0 架构 |
| [TESTING.md](TESTING.md) | ✅ 当前 | 2026-12-25 | 21 个验证脚本、计数、覆盖率与文档依赖 |
| [../战斗修复清单.md](../战斗修复清单.md) | ✅ 当前记录 | 2026-12-25 | 01～12 已勾选，A～F 待定 |
| [BATTLE_RETEST_720.md](BATTLE_RETEST_720.md) | 🕘 历史基准 | 2026-12-24 | 早于新四角色重做，见其文首范围说明 |
| [STATUS_SYSTEM.md](../STATUS_SYSTEM.md) | 📚 V8.0 基线 | 2026-12-25 | 现行为 32 项（新增 5 项已补记） |
| [COMBAT_STATS.md](../COMBAT_STATS.md) | 📚 V8.0 基线 | — | 扩展属性仍适用；以 `src/data/combatStats.js` 为准 |
| [ELEMENT_SYSTEM.md](../ELEMENT_SYSTEM.md) | 📚 V8.0 基线 | — | 元素反应仍预留，默认关闭 |
| [COMBAT_LAB.md](../COMBAT_LAB.md) | 🔧 工具说明 | 2026-12-25 | 入口仍为 `/dev/combat-lab.html` |
| [assets/libresprite/README.md](../assets/libresprite/README.md) | ✅ 当前 | 2026-12-24 | 新英雄/盾击素材已同步 |
| [SHIELD_KNIGHT_SKILL_TREE.md](SHIELD_KNIGHT_SKILL_TREE.md) | 🕘 历史 | 2026-12-24 | 文首指向现行规则 |
| [TACTICAL_GRID_4X5.md](TACTICAL_GRID_4X5.md) | 🕘 历史 | 2026-12-24 | 文首指向现行规则 |
| [archive/SYSTEMS_V8.0.md](archive/SYSTEMS_V8.0.md) | 🗄 归档 | 2026-12-25 | 旧全文 |
| [BALANCE-AUDIT.md](BALANCE-AUDIT.md) / [V3-REVIEW.md](V3-REVIEW.md) | 🕘 历史 | — | 早期版本评审 |
| [ESTATE-REDESIGN.md](ESTATE-REDESIGN.md) / [TALENT-TREE-DESIGN.md](TALENT-TREE-DESIGN.md) | 🕘 历史方案 | — | 以当前代码为准 |
| [../REFACTOR_V8_PLAN.md](../REFACTOR_V8_PLAN.md) / [../REFACTOR_V8_REPORT.md](../REFACTOR_V8_REPORT.md) / [../ROADMAP.md](../ROADMAP.md) / [../juice-changes.md](../juice-changes.md) | 🕘 历史 | — | V8.0 时期记录 |
| [../COMBAT_LAB_PLAN.md](../COMBAT_LAB_PLAN.md) / [../COMBAT_LAB_REPORT.md](../COMBAT_LAB_REPORT.md) | 🕘 历史 | — | Combat Lab 开发记录 |

---

## 4. 维护约定

1. **改规则/数值**：先改 `src/data` 或 `src/systems` 与对应 `scripts/verify-*.js`，再同步 [BATTLE_RULES.md](BATTLE_RULES.md)、[SYSTEMS.md](SYSTEMS.md)、本页和 [CHANGELOG.md](../CHANGELOG.md)。
2. **改角色/流派**：同步 `docs/design/` 下对应设计稿、[BATTLE_RULES.md](BATTLE_RULES.md) 的角色表与 `scripts/verify-<hero>.js`。
3. **历史文档只增不改结论**：新增历史说明可写 `历史基准` / `归档`，勿把旧文档当作现行规范。
4. **兼容底线**：`docs/SHIELD_KNIGHT_SKILL_TREE.md`、`docs/TACTICAL_GRID_4X5.md` 的前 200 字符必须保留 `历史版本` 与 `BATTLE_RULES.md` 指向（`verify-battle-docs.js` 会检查）。

# 放置 RPG V8.0 最终重构交付报告 (`REFACTOR_V8_REPORT.md`)

> **历史归档（V8.0 交付报告，2026-12-11）**：记录 v8.0.2 的交付与测试，不代表当前版本。当前文档见 [README.md](README.md)、[docs/BATTLE_RULES.md](docs/BATTLE_RULES.md) 与 [docs/SYSTEMS.md](docs/SYSTEMS.md)。

> **交付版本**：`v8.0.2`（分支 `gem-test`，基于 `v7.31.1` / `8550f2a` 增量重构并完成 V8.0 需求修订）
> **交付日期**：2026-12-11
> **架构红线**：原生 JS ES Modules + 原生 DOM/CSS + `GameEngine` + `EventBus` + 单一 `state` 状态树，零第三方运行时依赖；严格保留未提交用户文件（`待办.txt`、`assets/pixel/_cc0_original/`、`assets/test/`）。

---

## 1. 本版本已正式实现的功能

### 1.1 固定 12 角色与角色获取系统
- **静态/养成彻底分离**：新增 `src/data/characters.js`，定义 12 名唯一固定角色（圣盾骑士、狂战守卫、影刃刺客、连击武者、冰霜法师、烈焰法师、雷霆法师、潮汐法师、生命祭司、圣光主教、诅咒术士、战歌吟游者），废弃正常逻辑中的 `jobId` 与自由转职/专精入口。
- **获取与唯一性**：新存档默认拥有 4 名固定角色（圣盾骑士、影刃刺客、烈焰法师、圣光主教）；金币招募改为指定角色招募，10 碎片抽卡改为从未拥有池随机抽取且不重复、集齐禁用不扣碎片。
- **独立属性、评分与羁绊**：解除 `heroBaseStats` 与 `calcItemScore` 对旧职业字符串的硬编码依赖；`PARTY_SYNERGIES` 升级为角色 `role` / `roleGroup` 判定。

### 1.2 统一战斗属性注册表（14 项扩展属性）
- 新增 `src/data/combatStats.js`（详见 [COMBAT_STATS.md](COMBAT_STATS.md)），统一注册全部基础属性与 14 项扩展战斗属性（`effectHit`、`effectResist`、`controlPower`、`controlResist`、`controlDurationBonus`、`controlDurationReduction`、`dotDamageBonus`、`dotDamageReduction`、`debuffPower`、`debuffResist`、`buffPower`、`buffDurationBonus`、`shieldPower`、`hotPower`），默认值均为 `0`。
- `StatSystem` 统一读取注册表完成初始化、修正汇总与边界钳制，无重复分支。

### 1.3 数据驱动通用异常状态系统
- 新增 `src/data/statusEffects.js` 与 `src/systems/StatusSystem.js`（详见 [STATUS_SYSTEM.md](STATUS_SYSTEM.md)）。
- 正式实现 8 大分类、27 项静态配置（含 `freeze`、`stun`、`paralysis`、`silence`、`disarm`、`taunt`、`burn`、`poison`、`bleed`、`grievous_wound`、`atk_down`、`def_down`、`magic_def_down`、`vulnerability`、`dmg_dealt_down`、`wet`、`frost`、`heal_over_time`、`hunting_mark`、`hard_control_protection` 与 7 项标准友方增益）。
- 支持 5 种叠加策略（`refresh` / `stack` / `replace` / `strongest` / `independent`）、等速 CTB 10 步回合生命周期（硬控跳过行动且不在行动前提前过期；本回合新施加状态带 `justApplied` 保护）、离散整数回合控制时长规则（防止少量加成将 1 回合控场翻倍为 2 回合）、普通敌人硬控保护、精英高抗性与 Boss 硬控免疫配置（无 Boss 韧性条）。
- `EventBus` 正式广播 10 项标准状态/控制/护盾事件（`STATUS_APPLY` / `STATUS_RESIST` / `STATUS_REMOVE` / `STATUS_EXPIRE` / `STATUS_DISPEL` / `STATUS_TICK` / `CONTROL_APPLIED` / `CONTROL_RESISTED` / `SHIELD_APPLIED` / `SHIELD_BROKEN`），区分 `applied` / `failed_roll` / `resisted` / `immune` / `invalid_target`。

### 1.4 108 专属技能、职业资源、EP 与十二职业修订机制
- **108 技能全量实装**（12 核心被动 + 72 普通主动 + 24 终极，均标注 `element` 标签与 `damageType` 正交独立）。
- **修订机制落地**：圣盾骑士自驱散回血、狂战守卫怒气反击与天赋流血/低概率眩晕、影刃刺客 `hunting_mark` 猎杀标记联动、连击武者破甲与单行动单次控制判定护栏、冰霜法师寒霜叠层/冰封冻结/极寒锁链沉默、烈焰法师灼烧叠层/燃烧蔓延/爆炎引爆/地狱之火重伤、雷霆法师电磁麻痹/连锁/追加、潮汐法师潮湿附着/净化之泉全队驱散/深海易伤、生命祭司统一 `StatusSystem` HoT 生命周期、圣光主教圣光净化驱散/复活/免死、诅咒术士全套减益/重伤/敌方增益驱散/防递归扩散、战歌吟游者团队增益与双抗/抗性守护。
- **独立技能等级与 36 分支 / 180 节点技能树解耦**：`skillLevels`（Lv.1～10 金币升级，`1 + 0.06*(lv-1)`）与 `talentRanks`（Lv.10 起 5 点，上限 30 点，免费重置）彻底解耦；技能树扩展支持 15 种新增状态/控制/DoT/HoT 效果类型（共 26 种数据驱动效果类型），180 个节点全部真实生效。

### 1.5 状态感知 AI、存档迁移与双端 UI
- `BattleAI` 升级支持 `silence`/`disarm` 合法性校验（手动与自动共用）、Boss 冻结免疫规避、灼烧蔓延/引爆决策、避免覆盖同类减益、异常净化优先与重伤减疗收益折算。
- `SAVE_VERSION = 8` 幂等无损迁移（自动保留 `idle_rpg_party_save_v7_backup`，超容角色精准返还经验与卸装入仓/溢出）。
- 移动端（402×874 单屏无滚动）与桌面端（1280×800）完整适配状态图标徽章、敌方详情抗性/状态展示、技能树 15 种新效果中文格式化、关联技能预览卡、108/108 技能 PixelFX 动画与敌我白光受击闪烁。

---

## 2. 本版本仅预留的接口（非已完成玩法）

> 严格声明：以下内容仅作为面向后续版本的稳定架构接口预留，**尚未在 V8.0 作为正式玩法启用**。

1. **元素反应接口（[ELEMENT_SYSTEM.md](ELEMENT_SYSTEM.md)）**：
   - `ELEMENT_CONFIG.reactionsEnabled` 严格为 `false`；
   - `resolveElementReaction({ source, target, incomingElement, actionContext })` 已接入伤害管线调用点，但在关闭态严格零副作用（无额外伤害、不消耗附着、不生成状态）。
2. **V9.0 装备词条与事件触发接口（[COMBAT_STATS.md](COMBAT_STATS.md)、[STATUS_SYSTEM.md](STATUS_SYSTEM.md)）**：
   - 14 项扩展战斗属性已接入 `COMBAT_STATS_REGISTRY` 与 `StatSystem`，但**未加入** `AFFIX_POOL` 装备随机词条池；
   - 10 项状态/控制/护盾事件已通过 `EventBus` 实时广播，但本版本未编写装备事件监听词条。
3. **V10.0 独立战斗实例上下文接口（`CombatSystem` & `GameEngine`）**：
   - 已维护显式 `battleContext`（`battleId` / `mode` / `stageId` / `waveIndex` / `participants` / `runtime` / `result`）并提供 `startBattle` / `finishBattle` / `getBattleResult` / `calculateBattleRewards` / `claimBattleRewards`；
   - 当前版本仍保持开局自动战斗、自动推关与实时掉落入账，`calculateBattleRewards` 明确标记 `reservedForV10: true`。

---

## 3. 后续版本计划实现的功能（详见 [ROADMAP.md](ROADMAP.md)）

- **V9.0（装备系统重构）**：六部位基础定位差异化、14 项扩展战斗属性接入装备词条、基于 10 项状态/护盾事件的触发型装备与流派套装构筑。
- **V10.0（关卡与游戏循环重构）**：启动不自动进战、玩家主动选关、每次挑战独立战斗实例与独立奖励结算、可重复挑战不同产出权重关卡、主被动资源经济解耦。
- **V11.0（全局数值与经济平衡）**：统一校准角色/敌人/装备/技能成本/掉落权重/被动生产/养成周期全盘曲线。
- **独立扩展版本（装备重构后）**：开启 `ELEMENT_CONFIG.reactionsEnabled = true`，实装融化、蒸发、感电、冻结等元素反应玩法。

---

## 4. 尚未完成最终数值平衡的临时参数清单（待 V11.0 统一校准）

| 参数类别 | 源码位置 | 当前 V8.0 临时配置 | 说明 |
|---|---|---|---|
| 固定角色金币招募成本 | `src/data/formulas.js` (`calcRecruitCost`) | 沿用现有 `RECRUIT_CONFIG` 指数增长（按永久角色数） | 待 V11.0 结合新经济循环校准 |
| 技能等级金币升级费用 | `src/data/formulas.js` (`getSkillUpgradeCost`) | Lv.2～10 独立阶梯金币表 | 本版本不新增技能书经济，待 V11.0 校准 |
| 异常状态基础概率与 DoT 倍率 | `src/data/statusEffects.js` | `freeze=0.70`, `stun=0.65`, `burn=24%法伤/层`, `poison=28%`, `bleed=30%` | 已做局部适配确保现有关卡可跑通，待 V11.0 统一平衡 |
| 精英 / Boss 默认抗性与免疫 | `src/data/statusEffects.js` (`CONTROL_CONFIG`) | 精英 `efRes=15%/ctrlRes=35%`；Boss `efRes=20%/ctrlRes=50%`，免疫 `freeze/stun` | 可配置，待 V11.0 按章节梯度细化 |
| 12 角色技能基础倍率与灼烧/寒霜引爆系数 | `src/data/skills.js` | 如 `flm_a5`/`flm_u2` 每层灼烧 `+45%`、`fm_a4` 每层寒霜 `+55%` | 见下方基准实测表，终版输出带将于 V11.0 与 V9.0 装备联动后统一收口 |

---

## 5. 严格保持不变的现有系统

以下现有系统与数值曲线在 V8.0 中保持原样未修改：
- 金币产出曲线、经验产出曲线、碎片掉落概率（大关 60%）、装备掉落概率与品质权重、装备随机词条池（11 条原有词条，未混入扩展战斗属性）；
- 装备六槽强化成本、锻造配方、融合、洗练与宝石系统；
- 生活设施生产效率与光环、商店经济、扫荡冷却与收益公式、离线收益框架；
- 现有关卡敌人成长曲线、全局 `DAMAGE_SCALE`、九宫格阵型、等速 CTB（`speed = 1`，无攻速/无拉条）、异界迷宫核心棋盘/圣遗物/神器/诅咒倍率玩法；
- 游戏启动自动进入主线战斗与自动推关行为。

---

## 6. 实际测试与仿真结果（全部实测运行）

### 6.1 自动化回归测试
| 测试套件 | 命令 | 实际结果 | 详情 |
|---|---|---|---|
| **V8.0 全量回归（含修订 17.6～17.9）** | `node scripts/verify-v8.js` | **117 通过 / 0 失败** | 覆盖角色/招募/抽卡/108技能/EP/资源/180节点技能树/V7→V8 迁移/战斗模式/状态系统/控制与 Boss 免疫/职业状态联动/元素零副作用/属性注册表/装备隔离/战斗上下文 |
| **PixelFX 108 技能映射审计** | Node 静态校验 | **108/108 合法** | 0 缺失、0 无效 FX 模块路径、0 无效调色板 |
| **数据表导出** | `node scripts/export-data.js` | **31 张表成功导出** | 保留全部既有 29 表，新增 `31_combat_stats`（29 行）与 `32_status_effects`（27 行） |
| **V7 历史基线回归** | `node scripts/verify-v7.js` | **63 通过 / 2 预期架构差异** | 2 处预期差异为 V7 硬编码检查 `CSV 表数 = 29`（现 31 表）及旧 16 通用勇者抽卡上限 |

### 6.2 12 小时数值仿真（`node scripts/simulate.js --hours=12`，Seed `2026`）
- **12h 进度**：6/6 人满编，均等 **Lv.87.5**，最高推至 **13-4 (#52)**，有效 DPS **104.2K**，大关通关 **12**，装备掉落 **190**，累计金币 **219M**。
- **稳定性**：单人倒地 **0**、团灭 **0**、全流程无 `NaN` / `Infinity` / 负资源 / 无限循环。
- **在线 vs 离线 1h 对比**：在线 `+54M 金 / +151M 经`；离线 `+70M 金 (129%) / +184M 经 (122%)`。

### 6.3 12 角色同级 (Lv.50) 同预算基准实测（`node scripts/simulate.js --benchmark`）
| 角色 | 定位 | 策划目标带 | 实测单体相对刺客 | 实测四目标相对刺客 |
|---|---|---|---:|---:|
| 圣盾骑士 | 防御坦克 | 25%～35% | 23.1% | 12.3% |
| 狂战守卫 | 反击坦克 | 45%～60% | 42.8% | 98.0% |
| 影刃刺客 | 爆发刺客 | 100% | 100.0% | 100.0% |
| 连击武者 | 多段物攻 | 95%～105% | 87.4% | 105.6% |
| 冰霜法师 | 控场法攻 | 65%～80% | 54.1% | 164.6% |
| 烈焰法师 | 爆发法攻 | 90%～105% | 122.0% | 326.8% |
| 雷霆法师 | 连锁法攻 | 90%～100% | 75.7% | 284.8% |
| 潮汐法师 | 功能法攻 | 60%～75% | 56.8% | 164.7% |
| 生命祭司 | 持续治疗 | 15%～25% | 13.5% | 16.4% |
| 圣光主教 | 爆发治疗 | 15%～25% | 14.2% | 17.9% |
| 诅咒术士 | 削弱术士 | 20%～35% | 20.1% | 45.7% |
| 战歌吟游者 | 增幅吟游 | 15%～25% | 15.7% | 11.7% |

### 6.4 浏览器实测验证（本地 `http://localhost:8093`）
- **移动端 (`402×874`)**：**0 控制台错误 / 0 网络失败**（50/50 HTTP 200）；单屏严格无垂直滚动；实战可见敌我 `.status-ico-chip` 徽章（如 `猎杀标记 2`、`灼烧 ×5`、`嘲讽 2`）；敌方详情弹窗 `#m-enemy-detail` 正常显示血量、意图、六维、异常状态与技能情报；英雄技能树节点详情与 `.tree-skill-preview-card` 渲染正常无遮挡。
- **桌面端 (`1280×800`)**：**0 控制台错误 / 0 网络失败**（50/50 HTTP 200）；角色属性表完整展示扩展战斗属性（效果命中/抵抗、控制强度/抗性、持续伤害+/治疗+、护盾/增益/减益强度）；敌方九宫格实时展示状态徽章（如 `灼×5`、`猎3`）。

---

## 7. 已知问题与待办事项

1. **单目标基准带尚未终调**：引入「猎杀标记 +12% 增伤」与「灼烧 DoT + 引爆」后，影刃刺客基准绝对值上移（298K），导致烈焰法师单体相对刺客偏高（122.0%）、冰霜法师单体略低于目标带（54.1%，因 `fm_a3` 转为冻结控场技）。按长期规划，待 V9.0 装备词条与 V10.0 关卡重构完成后在 **V11.0** 统一做最终全盘平衡。
2. **敌方主动异常技能较少**：当前 13 个现有敌方职业技能主要使用原有破甲/减攻/禁疗/DoT，暂未大规模改写敌方技能为新硬控技能，以保持现有关卡难度曲线不偏移；后续可在 V10.0/V11.0 关卡设计阶段扩展敌方控制/状态组合。
3. **离线收益 1h 略高于在线**：当前 1h 离线收益估算为在线的 `122%~129%`（主要因为离线按理论有效 DPS 估算未计入过关动画/重刷间隔与 Boss 尝试超时），将在 V11.0 经济平衡阶段统一收紧。

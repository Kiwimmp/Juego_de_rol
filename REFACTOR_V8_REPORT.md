# 放置 RPG V8.0 —— 固定角色与职业技能树重构交付报告

> **版本**：`v8.0.0`（分支：`gem-test`，未合并至 `main`）  
> **日期**：2026-12-11  
> **重构范围**：固定 12 角色体系、108 专属技能、36 分支 180 节点职业技能树、技能等级与技能树解耦、EP 与 12 职业资源、19 类统一效果管线、12 角色专属 AI、V7→V8 幂等存档迁移、移动端与桌面端 UI 重构及全量验证。

---

## 1. 文件变更清单

### 1.1 新增文件
| 文件路径 | 用途说明 |
|---|---|
| `src/data/characters.js` | 12 名固定角色完整配置（基础属性、等级成长、定位标签、`statPriority`、`statWeights`、职业资源、美术映射、初始 4 人与默认阵型） |
| `src/systems/BattleEffects.js` | 终极能量 EP 与 12 种职业资源统一 API、19 类战斗效果处理器、12 职业核心被动事件分发、统一防递归/次数护栏 |
| `src/systems/BattleAI.js` | 手动与自动共享的 `canHeroCastSkill` 合法性校验 + 12 角色专属战术评分 AI |
| `scripts/verify-v8.js` | V8.0 全量回归验收测试套件（69 项断言，覆盖 Section 17 全部类别） |
| `REFACTOR_V8_PLAN.md` | Phase 0 全局依赖审计、重构架构规划、迁移方案与基线对照文档 |
| `REFACTOR_V8_REPORT.md` | 本交付报告 |

### 1.2 修改文件
| 文件路径 | 核心修改内容 |
|---|---|
| `src/core/EventBus.js` | 新增 `COMBAT_HERO_REVIVE`、`COMBAT_RESOURCE`、`SKILL_UPGRADED`、`TALENT_UPDATED` 事件 |
| `src/core/SaveManager.js` | 升级至 `SAVE_VERSION = 8`（`idle_rpg_party_save_v8`）、迁移前 V7 原档备份、21 进阶职业与旧职业确定性映射、去重与超容经验/装备返还（含满仓 `overflow`）、幂等保护 |
| `src/data/classes.js` | `CLASSES` 直接桥接 `CHARACTERS`；新 `calcTotalTalentPoints` 公式（上限 30）；`RECRUIT_CONFIG.MAX_ROSTER_SIZE = 12`；`PARTY_SYNERGIES` 改用定位标签判定；`MAX_EQUIPPED_PASSIVES = 0`、`MAX_EQUIPPED_ULTIMATES = 1` |
| `src/data/formulas.js` | `heroBaseStats` 读取角色独立属性成长；`calcItemScore` 扩展至 12 角色子定位权重；新增 `SKILL_MAX_LEVEL = 10`、`SKILL_LEVEL_REQUIREMENTS`、`calcSkillUpgradeCost`、`calcSkillLevelMultiplier`、`EP_CONSTANTS` |
| `src/data/skills.js` | 全量重构为 12 核心被动 + 72 普通主动 + 24 终极技能（共 108 技能），配置回合制冷却、EP/职业资源与结构化 `effects` |
| `src/data/skillTrees.js` | 全量重构为 12 × 3 分支 × 5 节点 = 36 分支 180 节点纯数据驱动技能树；实现 `getEffectiveSkillForHero` 合并 `skillLevels` 与 `talentRanks`；废弃旧分支共振 |
| `src/data/heroArt.js` | 补充全部 12 固定角色像素精灵映射与稳定 fallback |
| `src/systems/PartySystem.js` | 固定角色唯一库（隔离迷宫临时佣兵）、指定金币招募、固定职业保护、技能自动解锁与独立金币升级、解耦 `talentRanks` 加点与重置、`getCharacterCatalog()` |
| `src/systems/GachaSystem.js` | 10 碎片不重复抽卡，集齐 12 人自动停用且不扣碎片 |
| `src/systems/StatSystem.js` | 支持 `talentRanks` 属性加成、核心被动与终极技能获取，移除旧 `jobId`/`skillRanks`/自由被动槽 |
| `src/systems/CombatSystem.js` | 接入 `BattleEffects` 与 `BattleAI`；清理旧 21 分支共振硬编码；实现 HoT、Buff/Debuff、伤害分担、反击、复活、免死、法系普攻与多波次资源留存/重置边界 |
| `src/systems/ProgressionSystem.js` | 角色升级触发 `partySystem.onHeroLevelUp(hero)` 自动填充空技能槽 |
| `src/systems/TowerSystem.js` | 适配 12 固定角色迷宫临时佣兵模板（`isMercenary: true`），严格与永久角色库隔离 |
| `src/systems/OfflineSystem.js` | 适配 `magicAtk`、HoT、护盾、终极技与辅助团队增幅的离线大关判定与收益估算 |
| `src/GameEngine.js` | 暴露 `getCharacterCatalog`、`canUpgradeSkill`、`upgradeSkill`、`upgradeTalentNode`，快照补充 `ep`/`resource`/`buffs`/`hots`/`ultimateSkill`/`corePassive` |
| `mobile-ui/index.html` / `MobileUI.js` / `battleView.js` / `mobile.css` / `portraits.js` / `gameIcons.js` / `pixelVfx.js` / `juice.js` | 移动端单屏英雄界面重构、12 角色图鉴与指定招募、核心被动+4主+1终极技能栏与 Lv.1~10 金币升级、3×5 技能树、战斗 HUD EP/职业资源/终极技按钮、108 技能图标与特效全覆盖、修复 `navigator.vibrate` 控制台提示 |
| `index.html` / `src/ui/DebugUI.js` | 桌面端移除旧专精/转职面板，接入 12 角色图鉴招募、技能独立升级、3×5 技能树及战斗面板 EP/职业资源/终极技操作 |
| `scripts/simulate.js` / `scripts/export-data.js` | 适配 V8 12 角色自动化养成、新增 `--benchmark` 12 职业单/多目标对比与在线/离线收益对比、导出 29 张表更新 |
| `package.json` / `CHANGELOG.md` / `docs/SYSTEMS.md` / `README.md` | 版本升级至 `8.0.0` 并同步全量系统文档与脚本入口 |

### 1.3 废弃模块 / 历史保留说明
| 文件 / 符号 | 处理方式与原因 |
|---|---|
| `src/data/jobs.js` | **逻辑废弃，文件保留只读**：V8.0 已移除进阶转职（`jobId`），但 `SaveManager.js` 的 V7→V8 存档迁移映射表与 `scripts/export-data.js` 历史表仍作参考，保留原文件以维持兼容安全。 |
| `getHeroActiveBranchCombos` / `chooseSpecialization` / `advanceJob` | **保留兼容壳并安全拒绝/返回空**：防止旧调用方或外部控制台调用崩溃，明确返回固定职业不可更改的错误原因。 |
| `scripts/verify-v7.js` | **保留作为历史回归参照**：未删改原断言；详见第 3 节测试对比说明。 |

---

## 2. 功能完成情况

### 2.1 已完成功能
- [x] 12 名固定职业角色配置、独立基础属性与成长曲线、全局唯一永久库、初始 4 人队与九宫格前后排自动入列。
- [x] 指定角色金币招募 + 10 碎片不重复抽卡（集齐 12 人自动关闭不扣碎片）。
- [x] 12 职业核心被动 + 72 普通主动技能 + 24 终极技能（共 108 技能），按角色等级自动解锁，装配上限 4 主 + 1 终极。
- [x] 独立技能等级 `skillLevels`（Lv.1~10，金币升级，倍率 100%~154%），与技能树完全解耦。
- [x] 终极能量 EP（0~100）+ 12 种职业资源统一 API + 19 类效果处理器 + 反击/追击/分担/复活/免死/多段 EP 护栏。
- [x] 36 条分支 / 180 个数据驱动技能树节点（3×5×3 阶），新点数公式（Lv.10 起 5 点，每 2 级 +1，上限 30 点），免费重置不影响 `skillLevels`。
- [x] 12 角色专属自动战斗 AI（与手动战斗共享 `canHeroCastSkill` 校验）。
- [x] V7 → V8 幂等存档迁移（含原始 V7 备份、21 职业映射、去重、超容经验返还、满仓 `overflow` 零丢装）。
- [x] 移动端（402×874 单屏无滚动）与桌面端 UI 全面重构 + 108 技能 Game-icons / PixelFX 全量映射 + 真实浏览器双端验收。
- [x] 12 角色数值平衡校准（全部 12 角色单目标输出命中策划目标区间）+ 12h 仿真验证 + 完整文档更新。

### 2.2 未完成 / 本版本按规范暂不实现的内容
- 本版本按需求文档 2.3 节明确排除：元素反应、元素附着、元素抗性、冻结/眩晕/沉默/麻痹等复杂异常状态、效果命中/抵抗、Boss 韧性条、通用天赋树、角色星级/品质/升星、新付费系统与抽卡保底。
- 12 名角色的专属独立像素立绘仍复用现有 CC0 角色像素精灵体系（全部 12 角色已建立明确映射与 fallback，无破损图片），后续可随时替换为 12 套独立美术资产。

---

## 3. 实际测试执行与结果

### 3.1 测试命令与实测结果
| 测试套件 | 执行命令 | 实测结果 | 备注 |
|---|---|---|---|
| **V8 全量回归验收** | `node scripts/verify-v8.js` | **69 通过 / 0 失败** (69/69) | 覆盖 17.1~17.5 全部核心需求 |
| **策划数据表导出** | `node scripts/export-data.js` | **29/29 表成功生成** | `03_hero_classes=12`, `04_hero_skills=108`, `23_skill_trees=180` |
| **12 职业平衡基准** | `node scripts/simulate.js --benchmark` | **12/12 命中目标区间** | 详见第 4 节 |
| **12h 成长与多队仿真** | `node scripts/simulate.js --hours=12` | **通过（0 团灭 / 0 NaN）** | 12h 达 Lv.81 / 12-4 (#48) / DPS 92.7K |
| **历史 V7 回归对照** | `node scripts/verify-v7.js` | **64 通过 / 1 预期差异** (64/65) | 仅「角色库满时抽卡拒绝」断言按旧逻辑往 `roster` 塞入 16 个无 `characterId` 哑对象；V8 已改为按 12 名固定角色未拥有池判定，并在 `verify-v8.js` 严格验收 |
| **浏览器真实 UI 验收** | 移动端 `402×874` + 桌面端 `1280×800` | **全部通过** | 0 JS 报错、0 破损图片、单屏无滚动；验收中发现的 4 项细节（KPI 标题折行、`navigator.vibrate` 警告、技能树连线层级、法师角色标签去重）均已同步修复 |

---

## 4. 数值平衡与仿真结果

### 4.1 12 角色同级（Lv.50）同预算单目标 & 四目标基准（影刃刺客 = 100%）

| 角色 | 定位 | 策划目标 | 单体伤害 | 单体相对刺客% | 四目标伤害 | 四目标相对刺客% | 是否达标 |
|---|---|---|---|---|---|---|---|
| 圣盾骑士 | 防御坦克 | 25%~35% | 69K | **26.9%** | 12K | 11.2% | ✅ |
| 狂战守卫 | 反击坦克 | 45%~60% | 119K | **46.6%** | 92K | 87.1% | ✅ |
| 影刃刺客 | 爆发刺客 | 100% | 255K | **100.0%** | 106K | 100.0% | ✅ (基准) |
| 连击武者 | 多段物攻 | 95%~105% | 255K | **100.0%** | 99K | 94.1% | ✅ |
| 冰霜法师 | 控场法攻 | 65%~80% | 177K | **69.3%** | 131K | 124.6% | ✅ |
| 烈焰法师 | 爆发法攻 | 90%~105% | 239K | **93.7%** | 170K | 161.1% | ✅ |
| 雷霆法师 | 连锁法攻 | 90%~100% | 239K | **93.6%** | 263K | 249.2% | ✅ |
| 潮汐法师 | 功能法攻 | 60%~75% | 166K | **65.2%** | 172K | 163.2% | ✅ |
| 生命祭司 | 持续治疗 | 15%~25% | 40K | **15.7%** | 15K | 14.3% | ✅ |
| 圣光主教 | 爆发治疗 | 15%~25% | 42K | **16.5%** | 17K | 15.7% | ✅ |
| 诅咒术士 | 削弱术士 | 20%~35% | 63K | **24.8%** | 42K | 40.2% | ✅ |
| 战歌吟游者 | 增幅吟游 | 15%~25% | 40K | **15.7%** | 10K | 9.0% | ✅ |

- **定位差异验证**：影刃刺客以高单次爆发与斩杀见长；连击武者呈现「蓄势 → 3~10 段连打」节奏且单体总伤与刺客持平（100.0%）；四系法师在四目标群战中分别以连锁（雷 249%）、范围爆发（火 161%）、功能易伤（潮 163%）、降攻控场（冰 125%）清晰分化；未修改全局 `DAMAGE_SCALE`。

### 4.2 12 小时成长曲线（6 人均衡固定角色队，Seed=2026）
| 时间 | 均等 | 最高关 | 有效 DPS | 大关通关 | 装备掉落 | 团灭 | 累计金币 |
|---|---|---|---|---|---|---|---|
| 15m | Lv.8.5 | 2-2 (#6) | 238.7 | 1 | 8 | 0 | 9K |
| 1h | Lv.20.7 | 5-4 (#20) | 1.3K | 4 | 32 | 0 | 167K |
| 4h | Lv.46.3 | 8-4 (#32) | 10.2K | 7 | 85 | 0 | 5M |
| 8h | Lv.65.7 | 10-4 (#40) | 40.6K | 9 | 139 | 0 | 32M |
| **12h** | **Lv.81.0** | **12-4 (#48)** | **92.7K** | **11** | **175** | **0** | **124M** |

- **V7.31.1 基线对照**（12h 均等 Lv.73.0 / 10-4 / DPS 38.3K / 60M 金）：V8 因 12 角色独立技能等级 + 终极技 + 30 点流派技能树与更优 AI 协同，12h 成长平滑推进至 12-4 且零团灭。
- **6h 多阵容横向对比**：6 人均衡队（`+战歌+连击武者`，10-4，DPS 27.4K）> 6 人双法诅咒队（`+冰法+诅咒`，9-4，DPS 17.2K）> 6 人双坦双奶续航队（8-4，DPS 10.7K）≈ 开局 4 人队（8-4，DPS 9.4K），清晰体现满编羁绊与增幅/削弱辅助对全队的放大收益。
- **在线 1h vs 离线 1h 实测**：12h 节点在线 1h 收益 `+46M 金 / +129M 经`，离线 1h 估算 `+69M 金 (150%) / +183M 经 (142%)`（因离线不触发自动推关 0.8× 收益惩罚且按稳态 DPS 估算，处于合理区间）。

---

## 5. V7 → V8 存档迁移验证结果

通过 `scripts/verify-v8.js` 构造含 **15 名旧角色（含 12 个不同 `jobId` + 2 个重复职业 + 1 个通用勇者）+ 120 件满仓仓库 + 30 件穿戴装备（共 150 件装备）** 的极端 V7 存档实测：
- 迁移后自动升级为 `version: 8` 并写入 `idle_rpg_party_save_v8`；
- 原始 V7 字符串完整保留于 `idle_rpg_party_save_v7_backup`；
- 永久角色精准去重并映射为 **12 名唯一固定角色**，无重复 `characterId`，旧 `jobId` / `skillRanks` 全部清空；
- 超出 12 人上限的 3 名旧角色可追溯升级经验精准返还至 `currencies.expPool`，其 6 件装备因仓库已满（120/120）无缝进入 `overflow`，迁移前后总装备数严格守恒（`150 === 150`，零丢失）；
- 二次读档严格幂等，`expPool` 与装备数量完全不变，不重复发放任何补偿。

---

## 6. 已知问题与后续可扩展方向

### 已知问题 / 注意事项
1. **在线 vs 离线收益差异**：当前 12h 后期离线 1h 约为在线 1h 的 `142%~150%`（主要源于离线未计入自动推关 0.8× 惩罚与波次切换动画间隔），若后续希望严格对齐离线 ≤ 在线，可将 `OfflineSystem` 的 `EFFICIENCY` 从 `0.72` 微调至 `0.55~0.60`。
2. **多角色同职业扩展预留**：当前 12 名角色采用 `characterId === classId`，但数据结构与 `PartySystem` / `SaveManager` 均已将 `characterId` 与 `classId` 字段解耦，未来新增同职业不同角色时仅需在 `src/data/characters.js` 增量登记并配置新 `characterId`。

### 后续可扩展方向
1. 为 12 名固定角色绘制独立专属 LibreSprite 像素立绘与待机/攻击帧动画，替换 `src/data/characters.js` 的 `visual.spriteId` 映射即可无缝生效。
2. 在现有 19 类统一效果处理器与事件总线基础上，未来版本可低成本扩展装备套装效果、世界 Boss 竞速榜或第二批固定角色（13~20 号）。
3. 桌面端与移动端均可基于 `v8MigrationReport` 增加首次迁移后的可视化弹窗摘要，向老玩家直观展示角色转换与经验/装备返还明细。

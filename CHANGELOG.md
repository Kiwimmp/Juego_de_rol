# Changelog

本项目采用语义化版本记录每次重大改版与功能迭代，版本号与存档数据结构版本（`SaveManager.SAVE_VERSION`）保持主版本对齐。

---

## [v8.2.0] - 2026-12-25

### 新增与重做 (Added / Reworked)
- **6×5 竖屏轻战棋**：棋盘改为 6 行 × 5 列（我方 4–5 行、敌方 0–1 行、中立 2–3 行；我方朝上、敌方朝下）；攻击前免费移动 1 格；技能范围、位移、碰撞与手动预览统一按网格坐标结算。旧 9 格布阵只保留初始站位映射，移除九宫格属性/伤害/仇恨加成。
- **六名角色三流派重做（18 条流派）**：
  - 圣盾骑士：圣盾流 / 铁壁流 / 守护流；暗影刺客：放血流 / 刺杀流 / 分身流；
  - 烈焰法师：业火流 / 爆裂流 / 焦土流；潮汐法师：喷涌流 / 潮汐流 / 浸润流（火海、火山、水雾、暗流、细雨、洪流等场地与地形）；
  - 新增 **莽荒巨像**（碎骨流 / 血怒流 / 泰坦流）与 **铳刃舞者**（华尔兹流 / 猎杀流 / 重炮流），移除 **狂战守卫** 与 **连击武者**；旧档按角色实例与武器模板自动迁移。
  - 六名重做角色 Lv.1 起可整套切换三流派（每套 1 被动 + 1 核心 + 4 主动）；旧六名角色保留原技能树与终极技能体系。
- **战斗修复与规则统一（P0–P2，01–12 全部验收）**：
  - 骑士击杀接入 `_handleEnemyKilled` 并补全清场边界；三流派自动测试改读 `path.core`；骑士公式对齐 `calcDamage`（目标减伤、contentLevel、固定比例碰撞与失衡）；
  - 猎手暴伤（`critDmgFlat`）与通用增伤（`dmgAmp`）恢复，0–3 层猎手为 1.65 / 2.00 / 2.35 / 2.70 倍；
  - 终极一击命中/朝向、烟雾隐身与选敌、强制嘲讽、着装冲击中心落位、守护流自动空挥、战斗伤害统计（扣血/削盾/溢出分列）等；
  - 新增 [docs/BATTLE_RULES.md](docs/BATTLE_RULES.md)、[战斗修复清单.md](战斗修复清单.md)、`scripts/verify-battle-docs.js`、`scripts/benchmark-battle-720.js` 与 [docs/BATTLE_RETEST_720.md](docs/BATTLE_RETEST_720.md)（720 场复测基线）。
- **桌面网页版重构**：`index.html` / `style.css` / `src/main.js` 与新增 `src/ui/DesktopBattle.js`、`DesktopHeroes.js`、`DesktopModules.js` 重构为正式桌面网页版（选关地图、6×5 棋盘、范围/落点预览、PixelFX 战场、英雄图鉴/三流派/装备/加点、庄园/工坊/集市/迷宫、设置与存档）；`DebugUI.js` 收拢为 `DesktopUI` 并保留兼容导出；新增 `scripts/verify-desktop-ui.js`。
- **美术与特效**：LibreSprite 新角色与武器素材（`wild_colossus`、`gunblade_dancer` 及 6 把专属武器）；重做 **盾牌冲击** 为 24 帧 Heavy cleave 风格像素特效（4 图层、第 7 帧命中、200ms 标准命中点），接入 `assets/pixelfx/fx/melee/shield-bash.js`、`pixelVfx.js` 与 `verify-shield-bash.js`。
- **文档同步**：新增 [docs/README.md](docs/README.md) 文档中心与 [docs/SYSTEMS.md](docs/SYSTEMS.md) 当前系统总览；V8.0.2 系统设计归档至 [docs/archive/SYSTEMS_V8.0.md](docs/archive/SYSTEMS_V8.0.md)；历史文档加注时效与现行入口；README 更新为 v8.2.0 当前状态。

### 变更 (Changed)
- 当前测试基线：`verify-v8` 117、`verify-v7` 66、`verify-shield-knight` 173、`verify-assassin` 190、`verify-wild-colossus / gunblade-dancer / flame-mage / tide-mage`、`verify-field-roster`（81 种四人流派组合）、`verify-tactics-grid` 104、`verify-battle-docs`、`verify-desktop-ui`、`verify-shield-bash`、`verify-passives` 63、`verify-gear`（71 模板）、`verify-inventory-art`（72 套四层素材）、`verify-monster-themes`、`verify-campaign`、`verify-forge`、`verify-combat-lab` 23、`verify-skill-actor` 280 双向映射，共 21 个验证脚本。
- 存档结构仍为 **V8**；`party.slots` 保持 9 格以兼容旧档与阵型界面；新增数据字段均带默认值/迁移。
- 待定规则 A～F 保持原样；本次未调整职业倍率或数值平衡。

### 说明 (Notes)
- 720 场复测（2026-12-24）早于 Field 四角色重做，仅覆盖圣盾/铁壁/守护、放血/刺杀/分身六条路线；现行 18 流派规则以 `docs/BATTLE_RULES.md` 为准。
- PC 正式版不再在导航中暴露 Combat Lab；开发工具仍可通过 `/dev/combat-lab.html` 直链访问，说明见 [COMBAT_LAB.md](COMBAT_LAB.md)。

---

## [v8.1.0] - 2026-12-21

### 新机制 (Added)
- **4×5 轻战棋共享棋盘**：`row 0..3 × col 0..4`；col 0..1 我方初始区、col 2 中立争夺区（开局为空）、col 3..4 敌方初始区；每格最多 1 个存活单位。
  - 新增 `src/systems/BattleGrid.js`：坐标/占位/范围形状/初始落位/轻位移/碰撞/目标解析纯函数。
  - 我方运行时 `heroRuntime` 与敌方对象新增 `gridRow/gridCol/facing/moveUsed`；`spawnWave` 统一落位，保留旧 9 格布阵与 `gridIndex` 兼容字段。
  - 快照新增 `grid`（单位坐标、`movableCells`、`events`、`revision`）与 `tactical`（`turnPhase/activeHeroId/moveUsed/canMove`）。
- **每回合 1 次免费轻移动**：行动前可向上下左右相邻空格移动 1 格（或原地不动），不结束回合；手动点击蓝格调用 `GameEngine.moveActiveHero(row,col)`，自动/半自动与敌方由 AI 选择接近目标的移动。
- **标准范围**：十字（曼哈顿≤1）、九宫格（3×3）、整行、整列、正面/身后（按 `facing` 与 `steps`）、同列/后排/全体。旧 `targetType` 自动映射到网格形状，技能可用 `gridShape/gridSteps/gridSameRow/gridRange` 覆盖；默认射程 Infinity 保持旧测试兼容。
  - `sk_i2` 震地猛击 → 十字；`tm_a2` 连锁闪电 → 九宫格；`flm_a6/tdm_a6` → 整行；`cf_a5/tdm_a3` → 整列；`bg_a2` 战吼 → 正面 2 列（可回退前排整列）；`sk_a4` 骑士援护 → 身后同行队友（无则回退常规选人）。
- **轻位移技能与碰撞**：
  - 击退：`sk_a1` 盾牌打击（1 格）、`sk_i2` 震地猛击（命中目标 1 格）；拉拽：`tdm_a6` 深海漩涡（1 格）；冲锋：`sa_a1` 暗影突袭（1 格）；换位：`sa_a3` 背刺。
  - 逐格检测撞墙/撞人，停在碰撞前最后一格；碰撞造成施法者 `max(ATK,DEF)` 的固定 35% 伤害（墙只伤被位移者，撞人双方受伤）。
  - 新增可驱散 debuff【失衡】：持续 1 回合，造成伤害 -15%、受到伤害 +10%。
  - 新增 `Events.COMBAT_GRID_MOVE` 与 `grid.events`（`moved/path/collided/collisionDamage`）。
- **移动端 4×5 战场交互**：
  - 替换原双 3×3 阵列为单一共享棋盘（20 个持久格 + 敌/我单位层）；单位节点持久化，仅更新 `--row/--col`，用 CSS 过渡实现移动/击退/换位平滑位移。
  - 手动回合高亮蓝色可移动格；点技能进入瞄准态，红色标记目标格、黄色标记实际影响范围、绿色标记位移落点、橙色标记碰撞格/阻挡者；支持点击不同敌人切换预览、再点确认释放、点空格/再点技能取消。
  - 碰撞时抖动、闪烁与“碰撞!”飘字；保留原有受击/突刺/像素 VFX 与 `reduce-motion` 适配。

### 说明 (Notes)
- 9 格布阵/阵型属性（`FORMATION_SLOTS/GRID_SIZE=9`）、存档版本与旧目标类型白名单不变；坐标与 `moveUsed` 仅为战斗运行时数据，不入档。
- 新增 `scripts/verify-tactics-grid.js`（92 项）；既有 `verify-v8` 116/116、`verify-shield-knight` 110、`verify-passives` 63、`verify-combat-lab` 23/23、`verify-campaign`、`verify-assassin` 等保持通过。
- 设计文档见 `docs/TACTICAL_GRID_4X5.md`。

---

## [v8.0.10] - 2026-12-15

### 变更 (Changed)
- **核心被动详情可视化**：点击核心被动时不再只有一段描述，新增结构化说明：
  - **常驻属性**：从 `passive.modifiers` 读取（如物抗 +8%、生命 +8%、暴击率 +6% 等），并显示树被动强化后的实际数值。
  - **触发规则**：按 `passiveKind` + `params` 展开（如受击 +1 守护值、损失 10% 生命 +15 怒气、冰系主动 +1 寒能）。
  - **职业资源**：显示资源名与上限（如守护值上限 5）。
  - 核心被动没有施放动作，详情中不再播放技能特效预览。
- 新增 `src/data/passiveFacts.js`：统一把核心被动拆解为常驻 / 触发 / 资源文本，供 UI 与测试复用。

### 说明 (Notes)
- 核心被动并非只有文字：常驻属性在 `StatSystem._computeHero` 第 6 步应用；触发型效果在 `BattleEffects.dispatchHeroPassive` 中按受击 / 行动结束 / 治疗 / HoT / 击杀等事件结算，并产出各职业资源。
- 新增 `scripts/verify-passives.js`：63 项通过（12 个被动常驻属性真实改变面板、拆解文本完整、12 个触发事件均产出资源，以及真实行动链路抽样）。

---

## [v8.0.9] - 2026-12-15

### 变更 (Changed)
- **圣盾骑士三条技能树重做为机制分支（不再只是数值强化）**：
  - 【铁壁】= 盾反堡垒：盾牌打击/钢铁壁垒进入盾反姿态，嘲讽承伤 → 盾反回守护值、缩盾击 CD，满阶变为全体范围反击。
  - 【守护】= 誓约链接：庇护替伤时治疗/驱散队友、为骑士回馈守护值与减伤；终极可为队友承受致死伤害（每次链接每名队友限 1 次）。
  - 【圣盾】= 圣盾爆裂：施盾回守护值，护盾被击破时对全体敌人造成圣光伤害；盾牌打击追加当前护盾 35%（满阶 65%）的圣光伤害；终极全队护盾同样可爆裂。
- 新增技能树通用效果类型 `skill_effect`（向技能注入新机制，支持按阶成长），及 `guardian_oath` / `shield_burst` / `bonusFromSelfShieldRatio` 等机制；原「援护技艺」不再使用对 `damage_redirect` 无效的 `buff_strength`。
- 战斗日志中圣盾骑士反击显示为「盾反」；盾牌爆裂显示对应技能名。
- 设计文档：`docs/SHIELD_KNIGHT_SKILL_TREE.md`（含三线循环、节点表与后续英雄复用模板）。

### 验证 (Verified)
- 新增 `scripts/verify-shield-knight.js`：40 项通过（三线注入差异、盾反/誓约/爆裂运行时行为）。
- `verify-v8.js` 117/117；`verify-combat-lab.js` 23/23；`verify-campaign.js` 通过；`verify-v7.js` 63/65（2 项既有 V8 基线）。

---

## [v8.0.8] - 2026-12-15

### 修复 (Fixed)
- **结算奖励掉落图标固定大小**：奖励格固定 58×58、每行 6 格，不再随结算面板高度拉伸；装备/物品图标固定 32×32，材料 emoji 固定 22px；超过两行时奖励区内部滚动，结算面板改为内容自适应高度。

### 验证 (Verified)
- 402×874 实测奖励格均为 58×58；材料/装备图标不随行高放大；结算面板顶部地图区获得更多空间。

---

## [v8.0.7] - 2026-12-15

### 变更 (Changed)
- **推关改为「单节点单波」**：
  - `STAGES` 中所有节点 `waves = 1`：X-1 / X-2 / X-3 各为一场独立遭遇，X-4 为 6 人精英 Boss；不再要求重复刷同一关的 3 波。
  - 标题/选关文案同步为 `1-1 (1/1)`、`单波 · 随机编队`；离线与进度注释同步。
- **节点材料产出分层**（基础金币/经验与 Boss 装备掉落保留）：
  - X-1：基础材料（铁矿石 / 兽皮 / 草药 + 概率强化石）
  - X-2：一阶材料（基础材料 + 强化石，概率进阶材料）
  - X-3：二阶材料（秘银 / 硬皮 / 珍珠 / 灵果 + 强化石，小概率精炼晶石）
  - X-4 Boss：最高阶材料（精炼晶石必掉 + 概率深渊晶核 + 高阶材料）
  - 材料随战斗结算直接入库，并在结算面板展示；扫荡与离线小关同样产出材料。
- **移除战斗界面左上角悬浮情报窗**（回合/波次/存活/目标），保留战场符文阵/流萤/草丛装饰。

### 验证 (Verified)
- `verify-campaign.js` 更新为单波/材料分层断言并通过（阶段 1/2 单波解锁；Boss 必掉精炼晶石）。
- 材料池实测：X-1 基础、X-2 含进阶、X-3 二阶+概率精炼、X-4 精炼/深渊晶核。
- `verify-v7.js` 63/65（2 项既有 V8 基线）；`verify-combat-lab.js` 23/23；`verify-forge.js` / `verify-monster-themes.js` / `verify-skill-actor.js` 全部通过。

---

## [v8.0.6] - 2026-12-15

### 变更 (Changed)
- **扫荡按钮放大**：
  - 顶栏扫荡按钮从 53×25 放大到 **78×38**，改为渐变蓝色按钮 + 图标。
  - 选关面板底部新增 **⚡ 扫荡** 主操作按钮（约 113×61），支持剩余冷却秒数与未解锁状态。
  - 统一扫荡逻辑到 `MobileUI._doSweep()`；路线面板与顶栏共用。
- **战斗界面填充（减少空旷感）**：
  - 战场加入中央符文阵（旋转虚线环 + 菱形核心）、流萤粒子、前景草丛与暗角层次，不拦截点击、不遮挡单位。
  - 左上角新增紧凑战场情报卡：回合 / 波次 / 存活（我方:敌方）/ 目标；随战斗状态实时更新。
  - 敌我阵型层级提升到装饰层之上，保证单位与血条始终可读。

### 验证 (Verified)
- 402×874 实测：扫荡按钮 78×38；选关按钮 113×61；情报卡与敌我单位无重叠（overlap=0）。
- 进入战斗后 `phase=battle`，情报显示 `1 | 1/3 | 4:3`，无运行时异常。
- 扫荡逻辑实测：已通关关卡 `sweepStage(3)` 返回 ok，+112 金币。

---

## [v8.0.5] - 2026-12-15

### 变更 (Changed)
- **战斗加速改为仅战斗生效，最高 3x**：
  - 顶栏/战斗设置倍速循环与按钮改为 `1x / 2x / 3x`，移除 5x/10x。
  - `GameEngine.setTimeScale()` 现在只写入 `battleSpeed`（1~3 钳制）并仅乘入 `CombatSystem.update`；`LifeSystem`、离线收益、游戏时间、自动存档保持真实速度。
  - `GameLoop.timeScale` 固定为 1；`getSnapshot().timeScale` 返回战斗倍速，供 UI/VFX 读取。
  - 切换倍速时立即广播 `STATE_CHANGED`，修复按钮文字/渲染与实际速度短暂不同步。
- **资源图标更新**：导出 LibreSprite 新源文件 `assets/libresprite/ui/{gold,stone,shard}.ase` 为成品 PNG，更新 `assets/pixel/ui/{gold,stone,shard}.png`；`exp` 无变化。HUD 金币/经验/强化石/碎片图标同步生效。

### 验证 (Verified)
- 同 300 tick：1x 与 3x 的 `playTimeSeconds`、生活任务进度完全一致；3x 战斗伤害/击杀约为 3 倍。
- `setTimeScale(10)` 钳制为 3；`loop.timeScale` 保持 1。
- 移动端顶栏循环：2x → 3x → 1x，按钮文字与 `battleSpeed` 一致；设置面板只有 1/2/3 三个选项。
- 4 个资源图标 `naturalWidth=32`，HUD 正常显示；`verify-v7.js` 63/65（2 项 V8 既有基线失败）；`verify-combat-lab.js` 23/23。

---

## [v8.0.4] - 2026-12-11

### 修复 (Fixed)
- **技能树浮层布局**：
  - 浮层改为全屏模态，覆盖底部经验灌注栏，避免技能树底部操作条与「升+1/升+3/拉满+3」重叠。
  - 技能树面板改为内部可滚动，底部「剩余点数 / 重置点数 / 自动加点」操作条固定在面板底部，不再遮挡 Tier 5 节点。
  - 修复 V8 开发钩子把 `classId` 写成旧 `tank` 导致 `getTurnOrderPreview` 读取 `CLASSES.tank.name` 崩溃；`?dev=tree/hero/equip` 恢复可用。
  - `CombatSystem.getTurnOrderPreview` 对未知职业增加安全回退，避免 UI 因单个职业配置缺失而中断渲染。

### 验证 (Verified)
- 460×904 与 402×874 实测：技能树 5 层全部可见，底部操作条不遮挡节点；`#m-hero-exp-dock` 在浮层打开时隐藏；无运行时异常。
- `verify-v7.js` 63/65（2 项为 V8 既有基线问题，与本次布局修复无关）。

---

## [v8.0.3] - 2026-12-11

### 新增 (Added)
- **Combat Lab 开发者战斗测试台**：`/dev/combat-lab.html`
  - 独立隔离 GameEngine；不读写正式存档、不启动正式循环、不消耗资源。
  - 13 个模块：直接伤害、多段、DoT、治疗、护盾承伤、异常状态、增益减益、职业资源、角色/技能树、完整战斗、A/B、属性曲线、战斗日志。
  - 真实复用 `calcDamage / calcHeal / StatusSystem / BattleEffects / StatSystem / CombatSystem`。
  - 固定随机种子、统计分布、时间轴、SVG 图表、预设、JSON/TXT/CSV 导出。
  - 桌面开发者导航新增「🧪 Combat Lab」入口。
- `scripts/verify-combat-lab.js`：23 项公式一致性/隔离/边界/可复现测试。
- 文档：`COMBAT_LAB_PLAN.md`、`COMBAT_LAB.md`、`COMBAT_LAB_REPORT.md`。

### 变更 (Changed)
- `calcDamage` / `calcHeal` 增加 `breakdown` 返回（数值不变）。
- 新增 `calcShieldAmount` 纯函数，`BattleEffects` 改为复用（行为不变）。
- `docs/SYSTEMS.md` 追加 V8.0 与 Combat Lab 章节。
- README 增加 Combat Lab 说明。

### 验证 (Verified)
- `node scripts/verify-combat-lab.js`：23/23 通过。
- 桌面 13 模块无运行时异常；移动端 402×874 无横向溢出。
- `verify-v7.js`：63/65（2 项为 V8 既有基线问题：CSV 表数量、角色库满抽卡断言）。

---

## [v8.0.2] - 2026-12-11

### V8.0 需求修订与长期架构底座 (Revision & Architecture Foundation)
- **统一战斗属性注册表** (`src/data/combatStats.js`, `src/systems/StatSystem.js`, `COMBAT_STATS.md`)：
  - 注册全部基础属性与 **14 项扩展战斗属性**（`effectHit`、`effectResist`、`controlPower`、`controlResist`、`controlDurationBonus`、`controlDurationReduction`、`dotDamageBonus`、`dotDamageReduction`、`debuffPower`、`debuffResist`、`buffPower`、`buffDurationBonus`、`shieldPower`、`hotPower`），默认值均为 `0`；`StatSystem` 统一读取注册表汇总与钳制，**不加入当前 V8.0 装备随机词条池**（为 V9.0 预留）。
- **数据驱动通用异常状态系统** (`src/data/statusEffects.js`, `src/systems/StatusSystem.js`, `src/core/EventBus.js`, `STATUS_SYSTEM.md`)：
  - 实现 8 大分类、27 项静态配置（冻结、眩晕、麻痹、沉默、缴械、嘲讽、灼烧、中毒、流血、重伤、减攻、减防、破魔、易伤、弱伤、潮湿、寒霜、持续治疗、猎杀标记、控场保护及 7 项标准友方增益）与 5 种叠加策略（`refresh` / `stack` / `replace` / `strongest` / `independent`）。
  - 在 `CombatSystem` 落地等速 CTB 10 步目标回合生命周期、离散整数控制时长公式（防少量加成直接翻倍）、普通敌硬控保护、精英高抗性与 Boss 硬控免疫配置；`EventBus` 新增并广播 10 项状态/控制/护盾事件（面向 V9.0 装备钩子）。
- **元素系统底层接口** (`src/data/elements.js`, `ELEMENT_SYSTEM.md`)：
  - 108 技能全量补充 `element`（`none` / `ice` / `fire` / `lightning` / `water`），与 `damageType` 正交独立；`ELEMENT_CONFIG.reactionsEnabled = false` 预留 `resolveElementReaction()` 零副作用接口。
- **十二角色技能修订与 180 节点技能树扩展** (`src/data/skills.js`, `src/data/characters.js`, `src/data/skillTrees.js`, `src/systems/BattleEffects.js`)：
  - 恢复并落地圣盾自驱散、影刃猎杀标记、连击破甲与单行动单次控制判定护栏、冰霜寒霜/冻结/沉默、烈焰灼烧/燃烧蔓延/爆炎引爆/重伤、雷霆电磁麻痹、潮汐潮湿附着/净化驱散、生命祭司统一 `StatusSystem` HoT、圣光净化、诅咒术士完整减益与敌方增益驱散、战歌团队抗性守护；技能树新增并实装全部 15 种状态/控制/DoT/HoT 效果类型。
- **状态感知 AI、V10.0 战斗上下文预留与双端 UI** (`src/systems/BattleAI.js`, `src/systems/CombatSystem.js`, `src/GameEngine.js`, `mobile-ui/*`, `src/ui/DebugUI.js`)：
  - `canHeroCastSkill` 统一校验沉默/缴械/硬控；AI 识别 Boss 冻结免疫、灼烧蔓延/引爆、异常驱散与重伤减疗；新增 `battleContext` 与 `startBattle`/`finishBattle`/`getBattleResult` 预留接口；双端 UI 完整展示只读状态徽章、敌方抗性/状态与扩展战斗属性。
- **文档、导出与回归验收**：新增 `ROADMAP.md`、`STATUS_SYSTEM.md`、`COMBAT_STATS.md`、`ELEMENT_SYSTEM.md`；`scripts/export-data.js` 扩展至 31 张表（新增 `31_combat_stats` 与 `32_status_effects`）；`scripts/verify-v8.js` 扩充至 **117/117 全部通过**，108/108 PixelFX 审计零缺陷，12h 模拟 0 团灭，双端浏览器 0 报错。

---

## [v8.0.1] - 2026-12-11

### 修复与增强 (Fixed & Enhanced)
- **恢复职业技能树节点详情内的「关联技能预览卡」** (`mobile-ui/MobileUI.js`)：新增 `_getRelatedSkillsForTreeNode`，自动为全部 180 个 V8 技能树节点提取受影响的主动/终极技能与核心被动，在 `#m-tree-detail` 中渲染可点击 `.tree-skill-preview-card`，点击直通 `#m-skill-detail` 实时播放 PixelFX 像素动画、查看有效倍率与金币升级。
- **修复并补全全部 108 个 V8 技能的 PixelFX 特效映射** (`mobile-ui/pixelVfx.js`, `src/systems/BattleEffects.js`)：
  - 修复 11 个无效模块路径（如 `ice/ice-shatter`、`ice/blizzard-vortex`、`fire/meteor`、`fire/flame-pillar`、`explosions/big-explosion`、`lightning/lightning-strike`、`lightning/thunderclap`、`water/water-orb`、`water/wave-crash`、`water/water-jet`、`water/whirlpool`、`water/geyser` 等真实模块）及 6 个无效 `void` 调色板；
  - 兼容 `actionType === 'ultimate'` 特效播放，并为纯增益/削弱/持续治疗类技能补充 `_turnActions` 目标定位记录，确保 108/108 技能特效与调色板零缺失、0 个 404。
- **新增敌我双方受击短暂白光闪烁特效** (`mobile-ui/mobile.css`, `mobile-ui/MobileUI.js`, `mobile-ui/pixelVfx.js`, `style.css`, `src/ui/DebugUI.js`)：
  - 敌方与我方单位承受伤害时同步触发短暂白光闪烁（`.vfx-hit-flash` / 暴击金白 `.vfx-hit-crit` / 护盾蓝白 `.vfx-shield-hit`）+ 轻量受击震退 + `impacts/hit-flash` 像素受击火花，并遵循减弱动态与闪光无障碍设置。

---

## [v8.0.0] - 2026-12-11

### 重大架构重构 (Breaking / Major — 固定 12 角色与职业技能树解耦体系)
- **固定角色系统** (`src/data/characters.js`, `src/data/classes.js`, `src/systems/PartySystem.js`, `src/systems/GachaSystem.js`)：
  - 移除通用勇者、Lv.20 自由专精与 Lv.70 进阶转职（`chooseSpecialization` / `advanceJob` / `jobId` 废弃并拒绝改职业），改为 **12 名固定职业角色**（圣盾骑士、狂战守卫、影刃刺客、连击武者、冰霜法师、烈焰法师、雷霆法师、潮汐法师、生命祭司、圣光主教、诅咒术士、战歌吟游者），每名角色在永久库中全局唯一。
  - 新存档开局拥有 4 名固定角色（圣盾骑士、影刃刺客、烈焰法师、圣光主教）；金币招募升级为**指定角色招募**，10 碎片抽卡改为**从未拥有角色池随机抽取、绝不重复**，集齐全部 12 人后自动关闭且不扣碎片。
  - 独立 12 角色基础属性与成长曲线，解除 `heroBaseStats` 与 `calcItemScore` 对旧职业字符串的硬编码依赖；`PARTY_SYNERGIES` 升级为角色定位/标签（`role` / `roleGroup`）判定。
- **108 专属技能与独立技能等级** (`src/data/skills.js`, `src/data/formulas.js`)：
  - 每名角色配置 1 个固定核心被动（始终生效、不占装配槽）+ 6 个普通主动技能（Lv.1/1/10/20/30/40 自动解锁，最多装配 4 个）+ 2 个终极技能（Lv.15/40 自动解锁，最多装配 1 个，消耗 100 EP），共 **12 核心被动 + 72 主动 + 24 终极 = 108 技能**。
  - 新增独立 `skillLevels`（Lv.1~10，金币升级，倍率公式 `1 + 0.06*(lv-1)`，Lv.10 = 154%，仅缩放伤害/治疗/护盾/持续治疗倍率），彻底与技能树点数解耦。
- **统一战斗效果管线、EP、12 种职业资源与专属 AI** (`src/systems/BattleEffects.js`, `src/systems/BattleAI.js`, `src/systems/CombatSystem.js`)：
  - 实现 19 类轻量级效果处理器与严格护栏（反击 ≤2/周期不递归、追击 ≤1/行动不递归、伤害分担不递归、多段攻击不重复产 EP、同名 Buff/HoT 刷新不无限叠、每场战斗复活 ≤1 次 / 免死 ≤1 次）。
  - 实现 0~100 终极能量 EP 与 12 种职业专属资源统一 API（同关卡多波次保留，新关卡/迷宫/团灭重置）。
  - 实现 12 角色专属自动战斗战术 AI，与手动战斗共享同一套 `canHeroCastSkill` 合法性校验；清理旧 21 条硬编码分支共振。
- **36 分支 / 180 节点数据驱动职业技能树** (`src/data/skillTrees.js`, `src/systems/StatSystem.js`)：
  - 每名角色 3 分支 × 5 节点 × 3 阶（共 36 分支、180 节点），纯数据驱动（11 类标准效果类型，无内嵌可执行代码），节点解锁条件为角色等级 Lv.10/20/30/40/50 + 前置节点满阶 3/3。
  - 新技能树点数公式 `level < 10 ? 0 : min(30, 5 + floor((level - 10) / 2))`（上限 30 点，角色等级无上限），支持免费重置且完全不影响 `skillLevels`。
- **V7 → V8 幂等存档迁移** (`src/core/SaveManager.js`)：
  - `SAVE_VERSION = 8`（新键 `idle_rpg_party_save_v8`），迁移前自动保留原始 V7 备份于 `idle_rpg_party_save_v7_backup`。
  - 优先按旧 `jobId`（21 职业映射表）与旧 `classId` 确定性映射唯一固定角色；超容 (>12) 旧角色精确返还可追溯升级经验至经验池并卸下全部装备（满仓无缝进 `overflow`，零丢装）；二次读取幂等无重复补偿。
- **移动端（402×874 单屏）与桌面端 UI 重构** (`mobile-ui/*`, `index.html`, `src/ui/DebugUI.js`)：
  - 移除所有旧专精/转职与自由被动槽入口；新增 12 角色图鉴与指定招募、核心被动+4主+1终极技能栏、独立技能金币升级、3×5 职业技能树、战斗 HUD 终极能量 EP + 职业资源 + 独立终极技按钮，并配齐全部 108 技能的 Game-icons 矢量图标与 PixelFX 像素特效映射。
- **验证与数值平衡** (`scripts/verify-v8.js`, `scripts/simulate.js`, `scripts/export-data.js`)：
  - 新增 `verify-v8.js` 69 项全量验收测试（69/69 通过）；12 角色同级同预算基准全部命中目标输出区间；12h 模拟 0 团灭、0 NaN/Infinity。

---

## [v7.31.1] - 2026-12-10

### 修复 (Fixed)
- **修复部分英雄连续多回合无法行动 Bug** (`src/systems/CombatSystem.js`, `src/systems/StatSystem.js`, `src/core/SaveManager.js`)：
  - 根因：`v7.28.0` 移除 `atkSpeed` 后，旧存档中装备了含 `atkSpeed` 词条的英雄在 `StatSystem._computeHero` 中因基础值缺失（`base = 0`）被钳制为 `atkSpeed = 0.2`；而 `CombatSystem._advanceToNextActor` 仍沿用 `st?.atkSpeed || 1`（未与 `getTurnOrderPreview` 同步改为 `speed: 1`），导致穿旧词条装备的英雄行动速度变为其余人的 **1/5**（每 5 回合才动 1 次）。
  - 修复：`_advanceToNextActor` 统一改为 `speed: 1` 与行动条预览完全对齐，确保每回合所有存活单位严格各行动 1 次；同时 `StatSystem` 与 `SaveManager.migrate` 将旧存档残余 `atkSpeed` 词条平滑迁移为等价 `critDmg`（暴击伤害）。

---

## [v7.31.0] - 2026-12-10

### 修复与升级 (Fixed & Upgraded — 11 项全量闭环)
1. **修复小关波次推进卡 2/3 → 0/3 不自动进下一关 Bug** (`src/systems/ProgressionSystem.js`, `mobile-ui/battleView.js`)：开启「自动推关」清完 3 波后自动进入下一关（遇到大关时遵循「自动挑大关」与重试冷却门控）；顶栏波次显示改为直观的 `1/3 → 2/3 → 3/3`。
2. **修复托管模式技能真空期偶发跳过回合 / 未调用攻防模块 Bug** (`src/systems/CombatSystem.js`, `src/GameEngine.js`)：抽出统一真空期决策模块 `_selectVacuumAction`（当无技能就绪或就绪治疗/护盾暂无需释放时，统一触发低血防御 / 蓄力备战 / 普攻，绝不空过）；并在暂停与切换托管时重置 `turnStepTimer`，避免切换瞬间单帧连吞多回合。
3. **修复战斗界面 Toast Tips 挤压画面问题** (`mobile-ui/mobile.css`)：移除 `.app-shell.battle-mode > .m-toast` 的 `position: relative` 覆盖，升级为 `position: absolute; pointer-events: none` 半透明毛玻璃悬浮提示条。
4. **同步英雄养成九宫格与实战九宫格排序** (`mobile-ui/MobileUI.js`, `mobile-ui/index.html`)：`NINE_GRID_ORDER` 统一改为行优先 `[0,1,2,3,4,5,6,7,8]`（上=前排 · 中=中排 · 下=后排），与实战 `ALLY_MOBILE_ORDER` 100% 一致并增加敌方朝向指示条。
5. **技能树高阶点数真实强化技能威力** (`src/data/skillTrees.js`, `src/systems/StatSystem.js`)：新增 `getEffectiveSkillForHero`——主动技能自 2 阶起每阶伤害/治疗/护盾/持续伤害倍率 **+14%**、穿甲/减益/吸血 **+2%**，满阶额外冷却 **-1.2 秒（约 -1 回合）**；被动技能每阶数值 **+15%**。
6. **技能树节点详情支持完整技能介绍并直通技能详情二级弹窗** (`mobile-ui/MobileUI.js`, `mobile-ui/index.html`)：将 `#m-skill-detail` 提升至浮层根部，在技能树节点详情中展示成长倍率与可点击技能预览卡，点击直接打开带 PixelFX 特效预览与实时阶数加成的技能详情页。
7. **重设计 7 职业 × 3 分支共 21 套路线技能连动 + 扩充 Lv.1 差异化初始技能池** (`src/data/skills.js`, `src/data/skillTrees.js`, `src/systems/PartySystem.js`, `src/systems/CombatSystem.js`)：
   - 新增 5 个开局可选技能（`守护架势`、`穿隙毒箭`、`余烬火球`、`战地鼓舞`、`灵巧步伐`），开局 4 勇者即拥有差异化战术定位与可自由切换的 5 主动 + 2 被动初始池；
   - 7 大职业 21 条分支各配备独立实战连动机制（如护盾共鸣、嘲讽反震、崩甲连锁、引爆剧毒、连斩节奏、狩猎律动、灼魂爆燃、碎冰连携、救赎奇迹、圣光回响、高潮合奏等），分支投入 ≥2 点即激活并在战斗中实时生效。
8. **战斗操作台新增当前角色血量与护盾条** (`mobile-ui/battleView.js`, `mobile-ui/mobile.css`)：在 `console-hero-focus` 与 `console-basic-cmds` 之间加入实时原地刷新的 `.console-hero-vitals` 血量/护盾条与精准数值显示。
9. **统一全页签顶栏 `top-hud` / `hud-row-top` 美术风格** (`mobile-ui/mobile.css`)：冒险页与英雄/庄园/工坊/集市/迷宫页共享同一套磨砂玻璃顶栏质感、胶囊按钮与字号层级。
10. **合并全功能至全局设置抽屉 `#m-settings-sheet`** (`mobile-ui/index.html`, `mobile-ui/MobileUI.js`)：将托管模式、倍速、场景背景、自动化、PixelFX 视听手感与无障碍开关、统计与存档工具全量收拢至 `#m-settings-sheet`，顶栏 `⚙️` 与战斗菜单「场景背景 & 战斗设置」直通同一完整面板。
11. **新增敌方详细属性与技能情报卡 `#m-enemy-detail`** (`mobile-ui/battleView.js`, `mobile-ui/MobileUI.js`, `mobile-ui/index.html`, `mobile-ui/mobile.css`)：点击敌方头像左上角 `i` 按钮或长按敌方卡片即可查看完整面板属性、阵位增减伤、下回合意图、全主动技能与冷却、当前减益与精英词缀，并支持在卡内一键锁定/取消集火目标。

---

## [v7.30.0] - 2026-12-10

### 变更 (Changed)
- **英雄页与战斗页技能图标视觉 100% 统一 & 6 大装备槽位全量接入同款 Game-icons 发光矢量徽章**：
  - **彻底消除英雄页技能装配的“双重套框”视觉割裂**：移除 `.stage-skill-slot.filled` 多余的外层渐变矩形底框与内联 `border-color`，令英雄页 `技能装配` 的 `.sss-ico` 直接采用与战斗页 `ActionConsole` `.skbtn-frame` 完全一致的径向发光底色、高亮内描边、柔光外晕与粉白混合 SVG 亮度（保留主动圆角方形 / 被动圆形的形态区分）。
  - **全部 6 大装备槽位（武器 / 护甲 / 头盔 / 裤子 / 戒指 / 护符）统一为正版 `Game-icons.net` 矢量发光徽章**：
    - 扩充本地正版矢量库至 **102 枚 512×512 SVG**（新增护甲 6 阶、头盔 5 阶、裤子 4 阶、戒指 4 阶、护符 5 阶专属矢量图标）；
    - `portraits.js` 的 `renderItemIcon` 全面委托 `resolveEquipVisual` 输出 `.wpn-emblem.eq-emblem`，彻底消除英雄立绘两侧「武器为矢量、其余 5 槽为像素图」的风格割裂，空槽按槽位/职业展示柔和清晰的统一剪影，已装备槽按稀有度呈现发光徽章。

---

## [v7.29.0] - 2026-12-10

### 变更 (Changed)
- **英雄养成主界面布局平衡与信息降噪**：
  - 移除「核心战力速览」右侧的「属性详情 ›」，KPI 卡片不再可点击；唯一属性入口保留为立绘下方「属性」按钮，未分配点数时显示金色圆点。
  - 立绘取消实线矩形框，改为底部圆形发光底座；删除重复的职业/品质悬浮徽章，仅保留「名字 · Lv · 职业」一行（可点击进入专精/转职）。
  - 装备槽改为左右对称 **3 + 3**：左（武器/护甲/头盔），右（裤子/戒指/护符）。
  - KPI 改为无框微透明底色，按职业动态展示 4 项：坦克 战力/最大生命/物抗/魔抗；治疗 战力/治疗/法伤/冷却；法系 战力/法伤/爆伤/冷却；物理 战力/物攻/爆伤/DPS。
  - 技能槽用形状区分：主动圆角方形、被动圆形；移除槽内「主/被」与「＋空」，空槽仅显示居中 `+`。
  - 顶部头像栏移除「前排/中心/后排」标签，仅保留等级与提醒黄点。
  - 底部经验灌注栏移除「⚡均分」，保留三个等宽按钮。
- **《角色属性与加点》合并弹窗**：雷达图、核心属性与六维加点合并到同一弹窗，`属性` 按钮为唯一入口。

### 验证 (Verified)
- 402×874 主界面无滚动：`742/742`；
- 属性弹窗：雷达 + 6 维加点一屏显示（524/524），无横向溢出；
- `verify-v7.js` 65/65 通过。

---

## [v7.28.0] - 2026-12-10

### 新增 (Added)
- **六维属性**：八维合并为 力量 / 体质 / 坚韧 / 敏捷 / 感知 / 精神；灵巧并入敏捷、意志并入精神，旧档自动迁移加点。
- **属性图标**：六维与物攻/法伤/物抗/魔抗全部改用 Game-icons.net 同风格图标（剑、心、盾、旋风、准星、奥术；火焰、反伤盾等），属性面板直接展示。
- **物理 / 法术伤害分离**：新增 `magicAtk`（法伤）与 `magicDef`（魔抗）；法师/牧师/辅助按法伤打魔抗，其余职业按物攻打物抗；技能/装备/敌人同步。
- **裤子装备槽**：装备栏新增 `pants`，含像素图标与专属名称池，仓库 6 槽展示。
- **穿透统一**：物穿/魔穿共用 `armorPen`，对两种抗性同时生效。

### 变更 (Changed)
- **移除攻速**：删除攻速属性、装备词条、属性面板与行动条差异；所有单位行动速度固定 1.0，`calcExpectedDps` 不再乘攻速；站位/专精的攻速加成改为冷却缩减，技能/遗物/职业的攻速词条统一改为爆伤。
- 属性面板压缩为一屏 6 格，图标 + 双行描述；核心属性面板改为 生命/物攻/法伤/物抗/魔抗/爆伤/治疗/回血。
- 装备评分与自动换装改为按职业伤害类型选择物攻/法伤，并计入魔抗。

### 验证 (Verified)
- `verify-v7.js` 65/65 通过；`scripts/simulate.js` 12h 仿真正常；
- 物理 vs 法术减伤实测：同攻击下面板 100 物抗/500 魔抗时，法术伤害约为物理的 46%，法伤提高后正常放大；
- 旧档加点迁移、裤子生成/穿戴、六维面板截图均验证。

---

## [v7.27.0] - 2026-12-10

### 变更 (Changed)
- **武器图标风格切换为与技能图标一致的 `Game-icons.net` 暗黑幻想发光矢量徽章 (`mobile-ui/gameIconsData.js`, `mobile-ui/gameIcons.js`, `mobile-ui/portraits.js`, `mobile-ui/mobile.css`)**：
  - 扩充正版 `game-icons.net` 离线矢量库至 **78 枚 512×512 SVG**，新增 **14 枚专属武器矢量图标**：
    - 5 阶稀有度主线武器：`wpn_iron_sword`（铁铸长剑 · `broadsword`）、`wpn_hunter_blade`（猎魔战刃 · `relic-blade`）、`wpn_rune_greatsword`（符文重剑 · `rune-sword`）、`wpn_mithril_katana`（秘银太刀 · `katana`）、`wpn_dawn_greatsword`（破晓巨刃 · `winged-sword`）；
    - 职业与扩展武器库：`wpn_battle_axe`（狂战重斧）、`wpn_twin_daggers`（淬毒双匕）、`wpn_elven_bow`（精灵长弓）、`wpn_arcane_staff`（星辉法杖）、`wpn_holy_mace`（圣光权杖）、`wpn_crystal_wand`（奥术魔杖）、`wpn_halberd`（战戟）、`wpn_greatsword`（双手大剑）、`wpn_shard_sword`（裂晶魔剑）。
  - `renderItemIcon('weapon', item, heroClassId)` 改为输出与 `.sk-cell-emblem` / `.sk-detail-ico` 完全一致的 `.wpn-emblem` 发光径向渐变矢量徽章（按装备品质色自动着色与发光；空槽按角色职业展示柔和矢量剪影），覆盖英雄立绘槽、装备仓库 4 列网格、装备详情弹卡、工坊强化与宝石镶嵌全部界面。

---

## [v7.26.0] - 2026-12-10

### 新增 (Added)
- **按项目现有 32×32 LibreSprite 分层像素美术风格生成全套 10 把武器图标 (`assets/libresprite/generate_weapons.js`)**：
  - 严格沿用 4 独立可编辑图层结构（`Shadow / Base / Detail / Outline`）与统一深紫黑 1px 描边（`[22, 18, 32]`），所有武器均同时输出可编辑 `.ase` 工程（`assets/libresprite/weapons/*.ase`）、游戏用 `.png` 图标（`assets/pixel/items/weapons/*.png`）与总览图 `assets/libresprite/preview_weapons.png`，并新增 `npm run art:weapons` 一键重绘脚本。
  - **5 阶稀有度主线武器**（与 `ITEM_NAME_PREFIXES.weapon` 一一对应）：`iron_sword`（普通·铁铸长剑）、`hunter_blade`（优秀·猎魔战刃）、`rune_greatsword`（精良·符文重剑）、`mithril_katana`（史诗·秘银太刀）、`dawn_greatsword`（传说·破晓巨刃）。
  - **5 把经典职业原型武器**：`battle_axe`（狂战重斧）、`twin_daggers`（淬毒双匕）、`elven_bow`（精灵长弓）、`arcane_staff`（星辉法杖）、`holy_mace`（圣光权杖）。
- **全界面装备武器图标联动 (`mobile-ui/portraits.js`, `mobile-ui/MobileUI.js`)**：
  - `renderItemIcon(slotId, item, heroClassId)` 与 `resolveWeaponSpriteKey` 自动按武器名称、品质与角色职业展示对应专属像素武器图标（英雄立绘武器槽、装备仓库 4 列网格、装备详情弹卡、工坊强化与宝石镶嵌列表全面生效）。

---

## [v7.25.0] - 2026-12-09

### 变更 (Changed)
- **全界面图标统一升级为正版 `Game-icons.net` 矢量图标体系（CC BY 3.0）**：
  - 新增本地离线正版矢量库 [gameIconsData.js](mobile-ui/gameIconsData.js)（收录来自 https://game-icons.net/ 的 64 枚 512×512 矢量 SVG 图标，作者：Lorc / Delapouite / sbed / Skoll，统一 `fill="currentColor"` 支持主题色动态着色与零网络延迟离线加载）。
  - 新增统一图标映射注册表 [gameIcons.js](mobile-ui/gameIcons.js)（`SKILL_ICON_MAP` / `resolveSkillVisual` / `resolveTreeNodeVisual` / `hydrateStaticGameIcons`），为游戏全部 **113 个主/被动技能** 逐一绑定专属 Game-icons 图标与主题强调色。
  - **彻底消除战斗页与技能页两套图标分裂**：
    - 战斗页底部 4 技能按钮、4 基础指令（攻击/防御/蓄力/托管）、敌方下一回合行动意图与 Buff/Debuff 状态角标全部改用正版 `game-icons.net` 矢量图；
    - 英雄立绘页前置 6 格技能槽、技能图标仓库（顶部 6 已装槽 + 4 列网格）、技能详情二级弹卡全部委托同一套 `resolveSkillVisual`，与战斗页完全同图同色；
    - 分支技能树圆形节点改用对应技能/流派的 Game-icons 矢量图替代单字字符；
    - 底部 6 大导航栏（冒险/英雄/庄园/工坊/集市/迷宫）、战场集成菜单、英雄阵型/招募与设置入口统一水合为同风格 Game-icons 矢量图标。

---

## [v7.24.0] - 2026-12-09

### 变更 (Changed)
- **竖屏回合制战斗界面 5 层沉浸毛玻璃 UI/UX 重构 (`mobile-ui/battleView.js`, `mobile-ui/index.html`, `mobile-ui/mobile.css`, `mobile-ui/MobileUI.js`)**：
  - **全屏动态场景背景与玻璃拟态分层 (`backgroundTheme`)**：引入全屏场景背景层 + 顶部/边缘柔光暗角遮罩，支持 4 套内置场景插画（`grassland` 翠绿草原、`forest` 幽暗森林、`fortress` 猩红堡垒、`abyss` 星界迷宫）、随章节自动切换（`auto`）以及在战斗设置中传入任意自定义外部图片 URL；前景面板统一采用深色磨砂玻璃材质（`rgba(15, 20, 30, 0.78)` + `backdrop-filter: blur(12px)` + `1px solid rgba(255,255,255,0.12)` 微光内描边）。
  - **层 1 · 极简单行悬浮顶栏 (`BattleHeader`)**：合并原两行顶栏为单行无框渐变条，左侧仅展示核心进度（如 `20-3 猩红堡垒 (2/3)`）及可点击 `ⓘ`「收益与关卡详情」浮层（折叠 DPS、钱经倍率、刷图系数、敌军词缀与挑战前沿按钮）；右侧紧凑集成托管模式、倍速、扫荡、战场菜单 `☰` 与设置 `⚙️`。
  - **层 2 · 沉浸式无框主战场 (`BattlefieldArena` & `TurnOrderBar`)**：
    - 彻底移除敌我 3×3 九宫格实线边框及空位「前排/中排/后排」文字水印，空位完全透出场景背景；存活单位脚下绘制半透明椭圆地面光圈与投影底座；
    - 删除卡片底部 5 列竖排小字技能栏与冗余职业文字标签，极简保留角色头像 + 高对比度深色描边 HP/MP 双色细条 + 等级角标 + 简短名称 + 头像旁 1~2 枚技能/大招就绪小圆点；
    - 接入真实敌方 AI 下一回合行动预测（`CombatSystem.predictEnemyIntent`），在敌方头像旁挂载下一回合意图矢量图标（红剑=攻击、橙爆=群攻、紫骷髅=减益、蓝盾=防御/增益、绿十字=治疗）；
    - 状态 Buff/Debuff 全面图标化（毒液/破甲/降攻/禁疗/护盾/蓄力矢量图标 + 数字角标，替代 `毒×1` 等文字标签）；
    - 战场右侧边缘新增纵向悬浮紧凑头像行动序列条（`TurnOrderBar`），当前行动者头像高亮放大并指示方向。
  - **层 3 · 无边框居中战报字幕条 (`BattleLogTicker`)**：取消圆角矩形外框，改用渐变黑底居中字幕条，自动剥离多余括号与模式标签（输出如 `[R3] 莉亚 施放 饮血瞬杀`）。
  - **层 4 · 底部磨砂玻璃双栏战术操作台 (`ActionConsole` & `SkillButton`)**：消除原左下角大面积留白——左栏展示当前行动角色大图头像、等级与 4 个紧凑基础指令图标按钮（攻击/防御/蓄力/托管）；右栏横向排列 4 枚 Game-icons 风格矢量大图标技能槽，严格实施去文字化 3 态状态机（**Ready** 全彩外发光无“可放”文字 / **Cooldown** `grayscale(100%)` 暗化遮罩 + 居中大号白色倒计时数字 / **NoMana** 冷蓝半透明遮罩 + 右下角红色水滴禁用图标）。
  - **层 5 · 底部导航栏视觉降权**：战斗进行中柔和半透明化（`opacity: 0.76`），悬停/聚焦恢复高亮，将视觉焦点留给战场与操作台。

---

## [v7.23.0] - 2026-12-09

### 变更 (Changed)
- **竖屏手游战斗页按 `界面重置第一版.png` 重构为「对角错位双九宫格 + 右上集成菜单 + 底部 4 大圆角技能栏」**：
  - **左上敌方 66% vs 右下我方 66% 对角错位阵地**：上半区左侧展示敌方 3×3 九宫格（~66% 宽）、下半区右侧展示我方 3×3 九宫格（~66% 宽），卡片清晰保留头像、名称、延迟白条血条与 CD 标签；`PixelFX` 自动瞄准引擎天然沿「右下 ↗ 左上 / 左上 ↙ 右下」对角线飞射弹道与射线。
  - **右上角 `☰ 菜单` 集成入口**：移至战场右上空区并改为方形圆角玻璃按钮，点击向下展开毛玻璃快捷菜单（战斗日志 / 数据统计 / 章节进度 / 挂机与战斗设置），下方紧凑集成回合胶囊、连破提示与行动顺位，不遮挡双方九宫格。
  - **隐藏消耗品栏 & 左下战术口袋**：按需求隐藏战斗页废弃的 3 格消耗品栏；左下角在全自动态保持简洁留白给像素特效，在手动/半自动等待指令时就地浮现 `⚔️攻击 / 🛡️防御 / ⚡蓄力 / 🤖托管`。
  - **底部常驻 4 枚大圆角技能按钮 (`#m-battle-skill-bar`)**：紧贴底部导航栏上方，常驻展示当前行动（或焦点）英雄的 4 个主动技能图标、名称与实时冷却进度；手操/半自动就绪时金光高亮一键施放，空槽支持一键跳转英雄技能仓库装配。

---

## [v7.22.0] - 2026-12-09

### 新增 (Added)
- **大规模视听打击感、HUD 抛光与无障碍全面升级（遵循 `game-ui-ux / game-feel / juice-scan / juice-apply` 规范）**：
  - **统一手感参数与无障碍控制器 (`mobile-ui/juice.js`)**：集中管理冻结调优常量表 `FEEL_CONSTANTS` 与持久化 `JuiceSettings`，默认尊重系统 `prefers-reduced-motion`。
  - **零依赖 WebAudio 复古奇幻合成音效 (`SoundEngine`)**：首次点击自动解锁音频上下文，为按钮点击（`0.96–1.05` 随机音高）、普攻/暴击命中（`0.90–1.10` 随机音高）、元素技能施放（火/冰/雷/圣/暗/箭矢/斩击）、治疗/护盾、**连杀升调音阶（Combo Pitch Ladder）**、按稀有度分级的装备掉落音效、升级号角与首领警示号角提供全套实时合成音效。
  - **平滑衰减 Trauma 震屏 (`ArenaShaker`) + 频率保护顿帧 (`HitStopController`) + 光敏安全闪光 (`FlashLimiter`)**：
    - 仅偏移视觉战场容器、真实时间平滑衰减（`trauma²` 多正弦叠加，绝不抖动错位）；
    - 暴击/击杀/首领倒地触发 `48–105ms` 真实时间 `PixelFX` 冲击定格（最小间隔 `220ms`，高倍速自动缩放/跳过，绝不阻塞操作）；
    - 边缘柔光冲击闪严格限频 `≤ 3 次/秒`（WCAG 2.3.1 友好）。
  - **战斗可读性与爽感跃升**：
    - **血条延迟白/琥珀掉血尾迹 (`.hp-fill-ghost`)**：敌我双九宫格全量接入，同时将敌方网格升级为签名增量原地刷新，受击震动、面积守恒挤压拉伸、白色受击高光与掉血白条全程 60FPS 流畅不中断；
    - **连破计数胶囊 (`#m-combo-pill`)** + **敌人阵亡像素特效 (`spawn/shatter-death` / `coin-drop`)** + **史诗/传说掉落光柱 (`pickups/loot-beam`) 与专属发光 Toast** + **英雄升级 `ui/level-up` 像素特效**；
    - **HUD 数值平滑滚动与增长弹跳 (`HudCounterAnimator`)**：金币、经验池与实时 DPS 平滑跳字。
  - **HUD 无障碍与操作规范 (`game-ui-ux`)**：
    - 顶部/底部加入 `env(safe-area-inset-*)` 安全区留白；全局按钮触感按压回弹 + 高对比度 `:focus-visible` 焦点环；
    - 新增 **`Esc` 键按浮层栈逐层关闭**（技能/物品/技能树二级弹卡 → 英雄/战场毛玻璃浮层 → 设置抽屉 → 汉堡菜单）；
    - 新增 `@media (prefers-reduced-motion: reduce)` 与 `body.reduce-motion` 全局规则，彻底停止循环呼吸/脉动动画并保留静态终态；
    - `🎛️ 挂机与战斗设置` 新增音效开关、音量滑块、震屏强度滑块（0–100%）、顿帧开关、闪光开关与减弱动态效果总开关；变更与常量同步记录至 `juice-changes.md`。

---

## [v7.21.0] - 2026-12-09

### 新增 (Added)
- **手机端弹道/射线/挥砍竖向重构与镜像选项 (`mobile-ui/pixelVfx.js`)**：
  - **竖向飞行弹道**：箭矢（`arrow`）、激光箭（`laser-bolt`）、星辰狙击（`plasma-shot`）、音刃飞轮（`energy-disc`）、火球（`fireball`）、冰枪（`ice-lance`）、奥术飞弹（`arcane-missiles`）等所有弹道特效按手机端上下双九宫格自动旋转为**竖向飞行**（我方自下而上、敌方自上而下），从施法者卡片沿真实方向向量疾飞至目标卡片，命中瞬间叠加像素受击/暴击火花。
  - **真左右镜像数学支持（`resolveOrientedPlacement`）**：沿任意发射角 `θ` 启用镜像时采用 `angle = θ + π` 配合 `flip: true`，在保持发射方向严格不变的前提下实现垂直于发射轴的真正左右镜像；技能详情预览器同步按旋转后包围盒自适应画布尺寸，竖向弹道与射线零裁切完整居中。
  - **战场设置与技能详情交互控制**：
    - `🎛️ 挂机与战斗设置` 新增 3 档方向切换（**`↕ 竖向瞄准`** 默认 / **`↑↓ 纯垂直`** / **`↔ 横向`**）与 **`⇄ 特效水平镜像翻转`** 开关。
    - 技能详情二级弹窗预览区新增实时 **`↕ 竖向 / ↔ 横向`** 与 **`⇄ 镜像`** 切换按钮，可随时对比预览任意技能的竖向、横向与镜像效果。

---

## [v7.20.0] - 2026-12-09

### 新增 (Added)
- **接入开源像素特效引擎 `patch-gg/pixelfx`（MIT License，完整 244 特效库 + 官方 Skill）**：
  - 安装官方 `pixelfx` Skill 至项目目录 `.agents/skills/pixelfx/SKILL.md` 与全局 `~/.gemini/config/skills/pixelfx/SKILL.md`，并将零依赖核心渲染器与全部特效模块引入 `assets/pixelfx/`。
  - 新增 `mobile-ui/pixelVfx.js`：为全职业 **113 个技能**（勇者 / 坦克 / 战士 / 刺客 / 弓手 / 法师 / 牧师 / 辅助的主动与被动技能）以及敌方技能、普攻、暴击、防御格挡、蓄力聚能与 3 类消耗品配置专属 `pixelfx` 像素特效、调色板与落点策略（单体目标 / 群体质心 / 施法者自身）。
  - **战场透明像素特效叠加层 (`#m-pixel-vfx-canvas`)**：在战斗页双九宫格上方叠加低分辨率 `image-rendering: pixelated` 透明 `<canvas>`（`pointer-events: none`，空闲自动休眠 0 耗电），角色出手时实时在对应目标/施法者卡片或 AOE 质心播放像素帧特效，自适应 `1x / 2x / 5x / 10x` 倍速，并受「🎛️ 挂机与战斗设置」视觉开关控制。
  - **技能详情二级弹窗实时像素预览 (`#m-skill-preview-canvas`)**：打开任意技能（含已解锁、未解锁与被动光环）详情弹卡时，顶部实时循环播放该技能专属像素动画，并支持点击 `↻ 重播` 随时重放。
- `CombatSystem.js`：敌方回合 `COMBAT_TURN` 事件同步补充 `skillId` 字段，使敌方技能也能精准触发对应像素特效。

---

## [v7.19.0] - 2026-12-09

### 变更 (Changed)
- **竖屏手游「技能装配」界面重构为与装备仓库一致的图标网格 + 二级详情底弹菜单 (`mobile-ui/`)**：
  - **顶部 6 格已装技能栏 (`#m-sk-equipped`)**：按 `主1~4 + 被1~2` 一字排开，展示已装配技能图标、名称与定位主题色边框；点击已装技能直接打开详情弹窗查看或卸下，点击空槽自动切换至对应分类筛选。
  - **容量进度条与分类筛选 (`#m-sk-tabs`)**：实时展示 `主 X/4 · 被 Y/2` 进度与当前冷却缩减 `CDR`，支持按 `全部 / 主动 / 被动 / 已装配` 四档一键筛选。
  - **4 列技能图标网格 (`#m-sk-grid`)**：复刻装备仓库的 `.eq-cell` 4 列图标卡片，按技能机制（护盾/治疗/斩杀/连击/毒伤/破甲/群体/单体/全队光环/个人被动）自动匹配专属视觉图标与主题色；左上显示 `装 / 招牌 / 🔒` 角标，右上显示有效冷却回合（`X回`）或范围（`光环 / 被动`），未解锁的本职业技能以半透明虚线格可预览解锁路径。
  - **技能详情二级弹窗 (`#m-skill-detail`)**：复用 `.item-detail-card` 底部半屏毛玻璃弹卡，展示技能图标、类型与目标范围、装配状态与冷却回合、完整技能描述、机制数值标签拆解（倍率/穿甲/吸血/治疗/护盾/控制/被动词条），并提供 **`装配使用`** / **`卸下技能`** / **`🌳 前往技能树解锁`** 操作按钮（满槽或招牌技冲突时自动给出清晰提示）。
  - **英雄主舞台技能条升级**：`.stage-skill-slot` 同步展示技能小图标，点击已装技能直接进入技能详情弹窗，点击空槽直达对应技能分类列表。

---

## [v7.18.0] - 2026-12-08

### 新增 (Added)
- **仓库容量提升**：初始 **120 格**（原 30），扩容 +30 格，上限 240 格；容量条与已满提醒同步。
- **批量领取**：满仓溢出条目在容量条显示「领取全部 (N)」，一键把待处理装备移回仓库。
- **批量分解面板**：点击「批量分解」进入多选模式，支持按稀有度快捷勾选（普通/优秀/精良/史诗/传说）、全选未锁定、取消；确认后按选中分解。
- **装备锁定**：详情弹卡新增「🔒 锁定 / 🔓 解锁」；锁定装备在网格显示锁标，批量分解/稀有度分解/单件分解/融合全部跳过，溢出分解也受保护。
- **装备对比**：详情自动展示「对比 · 已装备」区块（当前装备名称、评分、词条、评分差值）。
- **详情按参考图重排**：评分行 → 主属性 → 随机词条（蓝/紫/橙品质色）→ 宝石槽 → 对比 → 分解价值 → 操作按钮。
- 验收截图：`docs/assets/screenshots/equipment/equip-warehouse.png`、`docs/assets/screenshots/equipment/equip-detail.png`、`docs/assets/screenshots/equipment/equip-batch.png`。

### 变更 (Changed)
- `LOOT_CONFIG.INVENTORY_CAPACITY` 30 → 120；旧档仓库容量自动补到 120。
- `toggleItemLock / salvageItems / salvageByRarity / claimAllOverflow` 新引擎 API；`salvageAllInferior / mergeInventoryByRarity / fuseItems` 增加锁定保护。
- 词条品质色按数值在词条池区间的 roll 比例计算（蓝 <40% / 紫 40–70% / 橙 ≥70%），未改动存档词条数据。

### 验证 (Verified)
- 装备/卸下/锁定/解锁/对比/批量分解（按稀有度选 4 件）/领取全部 均实测通过；
- `verify-v7.js` 65/65 通过；`node --check` 通过。

---

## [v7.17.0] - 2026-12-08

### 新增 (Added)
- **装备与仓库全面改版（mobile-ui）**
  - **移除自动分解**：删除 `autoSalvage` 选项、引擎自动分解分支与两套 UI 开关；未装备掉落不再被自动分解。
  - **4 列图标网格**：背包物品改为 4 列格子，仅显示图标、品质边框、名称与堆叠数量；点击格子打开物品详情弹卡。
  - **一键整理 / 批量分解 / 扩容**：底部拇指热区固定操作条；整理按品质+评分排序，批量分解仅处理低于当前装备的装备，扩容 +10 格（30→60，金币递增）。
  - **仓库容量 30 格**：容量进度条 + 已满提醒；满仓时新掉落进入「待处理区」，可在详情中领取或分解，不丢失。
  - **分类页签**：全部 / 装备 / 材料 / 消耗品 / 碎片，按颜色分级；材料、消耗品、碎片统一进入物品网格。
  - **物品详情弹卡**：大图标、品质/等级区间、词条、评分对比、分解价值；装备支持「装备/卸下/分解」，材料跳转工坊，消耗品直接使用，碎片跳转招募。
- 新增调试入口：`mobile-ui/index.html?dev=equip` 打开带示例物品的仓库页。
- 验收截图：`docs/assets/screenshots/equipment/equip-warehouse.png`、`docs/assets/screenshots/equipment/equip-detail.png`。

### 变更 (Changed)
- 引擎新增 `warehouseCap`、`overflow` 状态与 `getWarehouseInfo / expandWarehouse / sortInventory / salvageOverflowItem / claimOverflowItem / salvageAllOverflow` API。
- 存档合并自动补齐仓库字段；旧档的 `autoSalvage` 选项被白名单丢弃。

### 验证 (Verified)
- 装备/卸下/分解/领取、分类切换、整理、扩容（30→40）、满仓溢出与待处理均实测通过；
- `verify-v7.js` 65/65 通过；`node --check` 通过。

---

## [v7.16.0] - 2026-12-07

### 新增 (Added)
- **英雄页紧凑化（单屏无滚动）**
  - **头像栏修复**：`.hero-top-strip` 增加 padding-top，compact 卡片顶部留出徽章区；`Lv.xx / 上阵` 角标不再被立绘遮挡。
  - **装备环绕立绘**：5 个装备槽从底部横排移到中央立绘两侧（左：武器/护甲/头盔，右：戒指/护符），立绘与底座放大，中央无效留白消除。
  - **技能装配前置**：核心战力速览下方直接展示 4 主动 + 2 被动槽位，点击任意槽位打开技能装配浮层。
  - **拆分悬浮入口**：移除右下角 `≡` 聚合悬浮球；顶部头像栏右侧新增【阵型】【招募】，立绘下方新增【属性（红点提示）】【技能树】，均为独立按钮。
- 验收截图：`docs/assets/screenshots/heroes/hero-compact.png`。

### 验证 (Verified)
- 402×874 无头浏览器实测：`#m-viewport` 740/740，无滚动；
- 阵型 / 招募 / 属性 / 技能树 / 技能槽 / 装备槽 6 个入口均能打开对应半透明浮层；
- `verify-v7.js` 65/65 通过。

---

## [v7.15.0] - 2026-12-07

### 新增 (Added)
- **技能树改版：圆形节点图（mobile-ui）**
  - 布局改为「3 个通用主干 + 3 条流派 × 5 阶」的圆形节点 + 连线箭头，替代原列表卡片；
  - 节点状态：未解锁（灰）/ 可升级（蓝色呼吸光）/ 已投入（蓝）/ 满阶（绿）/ 招牌（金边），环底显示 5 颗进度点；
  - **长按节点**（450ms）打开详情弹卡；**单击**也可查看；**双击节点**直接升级（320ms 内第二次点击）；
  - 详情弹卡：名称/流派/阶数、进度点、描述、解锁技能、升级条件与消耗、「升 1 阶」按钮；
  - 底部操作栏：持有天赋点 / 重置点数 / 自动加点（按阶数从低到高分配）。
- 本地视觉验收钩子：`mobile-ui/index.html?dev=tree` 直接打开满配技能树（仅调试用）。
- 验收截图：`docs/assets/screenshots/heroes/skilltree-mobile.png`、`docs/assets/screenshots/heroes/skilltree-detail.png`。

### 变更 (Changed)
- 技能树在 402px 竖屏下自适应（节点 x 轴按百分比布局，连线 SVG 拉伸适配）；
- 分支标签改为顶部三列（守护 / 壁垒 / 压制 + 投入进度），避免与节点重叠。

---

## [v7.14.0] - 2026-12-07

### 变更 (Changed)
- **战斗页与英雄页统一收束为「右下角单一悬浮汉堡按钮 (`☰`) + 向上弹出半透明毛玻璃菜单卡片」**：
  - **战斗页 (`#mtab-battle`)**：移除四角分散悬浮按钮，顶部行动顺位条恢复全宽舒展展示，双九宫格视野完全无遮挡；右下角单一 `☰` 按钮点击向上弹出毛玻璃快捷菜单，集成 `📜 战斗与掉落日志`、`★ 输出/治疗/承伤统计`、`🗺️ 章节进度 & 玩法解锁`、`🎛️ 挂机与战斗设置` 4 项及其实时角标；半自动/全手动模式在汉堡按钮上显示轻量「半/手」状态角标。
  - **英雄页 (`#mtab-heroes`)**：移除顶部双全局按钮与舞台四角悬浮按钮，顶部英雄横向选择器与中央大尺寸立绘舞台恢复全宽居中（立绘底座放大至 `122px`、核心 KPI 卡与 6 格快捷装备条扩展至 `316px`）；右下角单一 `☰` 按钮点击向上弹出毛玻璃菜单，集成 `🛡️ 装备与背包`、`⚡ 技能装配`、`✨ 自由属性点`、`🌳 分支技能树`、`🧭 九宫格阵型`、`🎴 招募与抽卡` 6 项及实时角标；有可用属性点、天赋点或碎片满 10 可抽卡时，汉堡按钮自动聚合显示红金脉冲数字角标。
  - 支持点击外部区域、切换底栏页签或打开具体浮层时自动收起汉堡菜单，`☰` 与 `✕` 图标旋转平滑切换。

---

## [v7.13.0] - 2026-12-07

### 变更 (Changed)
- **竖屏手游「英雄」页 (`mobile-ui/`) 单屏无滚动全悬浮重构（与战斗页视觉完全统一）**：
  - **严格单屏锁定 (`100dvh / overflow: hidden`) & 精简顶栏**：切至英雄页自动启用 `.app-shell.heroes-mode`，取消整页垂直滚动条；顶栏保留关卡标签、实时 DPS、`⚙️` 设置与 4 项资源货币条，隐藏战斗专属的「托管 / 倍速 / 扫荡」按钮释放空间。
  - **彻底移除 8 个长条手风琴折叠面板**，重构为三大清爽区域：
    - **顶部角色栏 + 全局入口**：精简横向英雄卡片栏右侧常驻 `🧭 阵型`（`4/6·X羁` 角标）与 `🎴 招募`（`X/16` 角标，碎片满 10 自动红金脉冲）双全局按钮。
    - **中央大尺寸英雄立绘舞台 + 四角悬浮按钮**：中央居中展示微光底座英雄立绘（含品质角标 + 角落 `🌟 专精/转职` 按钮）、角色名片、可点击展开详细属性/八维雷达的核心 4 KPI 卡片，以及 **6 格已穿戴装备速览条**（点击任意槽位即弹出对应部位筛选好的毛玻璃背包浮层一键换装）；舞台四角对称悬浮 `🛡️ 装备`、`✨ 加点`、`⚡ 技能`、`🌳 技能树` 4 枚带实时角标/红点脉冲的悬浮按钮。
    - **底部常驻经验升级坞**：共享经验池提示与 `升+1 / 升+5 / 拉满 / ⚡均分` 4 枚快捷按钮固定在底部导航上方，零滚动随时灌注升级。
  - **统一英雄毛玻璃浮层 (`#m-hero-overlay`)**：九宫格阵型、招募抽卡、职业专精与转职、可视化属性与八维雷达图、按部位筛选装备与背包、4主2被技能装配、一屏紧凑 2 列 8 维自由属性点分配、分支技能树全部整合为 `rgba(15, 23, 42, 0.90) + backdrop-filter: blur(10px)` 局部浮层，支持点外部遮罩或右上 `✕` 随时收起。

---

## [v7.12.0] - 2026-12-07

### 新增 (Added)
- **按回合分组的「每人做了什么」结构化战斗日志**：
  - `CombatSystem.js` 升级每次 `COMBAT_TURN` 回合事件载荷，附带完整 `actorId / actionType / skillName / actions[]`（记录每次出手的普攻/技能目标伤害、暴击、护盾吸收、治疗、护盾、防御格挡、蓄力聚能、道具使用明细）。
  - `mobile-ui/` 左上角 `📜 日志` 毛玻璃浮层重构为**按回合分组卡片**（最新回合置顶，展示 `⚔️ 第 X 回合 · 关卡 · 行动数`），清晰列出本回合内我方/敌方每一位角色具体做了什么，并将击杀、装备掉落与升级信息紧凑附于对应回合下方。
- **回合过渡斩击特效与打击/飘字反馈**：
  - 每次回合推进（第 1 → 2 → 3… 回合）或新波次/精英首领登场时，在战场中央触发非阻塞的**全宽回合过渡斩击光带横幅**（`— ROUND X — / 第 X 回合`，首领战自动切换红金警示光效），并联动顶部回合胶囊弹跳与中央交锋线扫光动画，且按倍速（`1x / 2x / 5x / 10x`）自适应时长。
  - 角色出手与受击时新增**卡片前冲（我方上冲 / 敌方下压）+ 受击震动 + 治疗/护盾/蓄力光晕 + 独立飘字层（伤害 / 💥暴击 / +治疗 / 🛡️护盾 / ⚡蓄力）**，所有特效层均 `pointer-events: none` 不阻挡操作。
- **左下角「🎛️ 挂机与战斗设置」独立悬浮按钮与毛玻璃浮层**：
  - 与右下角 `🗺️ 章节` 对称，在战场左下角新增圆形 `🎛️ 挂机` 悬浮按钮（角标实时显示当前托管档位），点击即在战场上方弹出半透明设置浮层。
  - 浮层集中整合：三档战斗托管切换（`🤖 全自动 / ⚡ 半自动 / 🎮 全手动`）、战斗倍速切换（`1x / 2x / 5x / 10x`）、全套挂机自动化勾选（自动换装 / 自动分解 / 自动挑战大关 / 自动推关 / 自动均分升级，与 `⚙️` 设置抽屉双向同步）、**回合动画与飘字特效总开关**，以及快捷 `⏱ 模拟离线 +1h`。

---

## [v7.11.0] - 2026-12-07

### 变更 (Changed)
- **竖屏手游战斗页 (`mobile-ui/`) 单屏无滚动重构（对照线框图做视觉减法）**：
  - **严格单屏锁定 (`100dvh / overflow: hidden`)**：战斗主界面取消内部垂直滚动条，隐藏顶栏 4 项资源货币条（切至英雄/庄园/工坊/集市/迷宫页自动显示），将全部垂直空间释放给中央敌我双 3×3 九宫格，确保敌方后中前排、我方前中后排与 3 个主动消耗品槽同屏完整无遮挡呈现。
  - **顶栏控件整合**：右上角整合「全自动/半自动/全手动托管」、「倍速 (`1x~10x`)」、「一键扫荡 (`⚡扫荡`)」与「设置 (`⚙️`)」按钮组；次行精简为单行关卡信息与前沿推进入口。
  - **底部 4 个折叠条改造为 3 个战场悬浮按钮 + 半透明毛玻璃浮层**：
    - 左上角 `📜 日志`（带实时条数角标）：弹出半透明毛玻璃战斗与掉落日志浮层；
    - 右上角 `★ 统计`：弹出实时输出 / 治疗 / 承伤柱状图浮层；
    - 右下角圆形 `🗺️ 章节`（带最高关卡角标）：弹出合并的「章节进度 (3+1 关卡 + 切关/大关按钮) & 玩法解锁路线 (`X/8`)」浮层。
  - **浮层交互优化**：浮层采用 `rgba(15, 23, 42, 0.86) + backdrop-filter: blur(10px)` 局部叠加于战场之上，不挤压网格、不中断后方实时战斗，支持点遮罩或右上 `✕` 随时收起；手动/半自动等待出招时指令坞悬浮弹起，自动托管态收束为超精简单行状态条。

---

## [v7.10.0] - 2026-12-07

### 新增 (Added)
- **双九宫格对战场地（我方 3×3 vs 敌方 3×3 面对面交锋）**：
  - `CombatSystem.js` 升级敌方站位模型，按职业定位（前排铁卫 / 中排指挥 / 后排法牧）为每名敌方单位分配互不冲突的 `gridIndex` (`0..8`)，完善前→中→后三排索敌权重。
  - **桌面端 (`index.html / style.css / DebugUI.js`)**：左右水平双九宫格对阵（左：我方后→中→前排，中：VS 分隔线，右：敌方前→中→后排，我方前排正对敌方前排），空位显示战术九宫格虚线格。
  - **手机端 (`mobile-ui/`)**：上下垂直双九宫格对阵（上：敌方后→中→前排，中：实时战报交锋线，下：我方前→中→后排）。
- 桌面端同步补齐「异界迷宫」6 层菱形棋盘、灵魂马车与三档战斗模式（全自动/半自动/全手动）+ 防御/蓄力/道具回合行动，并在顶栏新增「📱 竖屏手游版」快捷切换按钮。

### 变更 (Changed)
- **非手机端界面恢复原版桌面控制台 UI**：移除 `style.css` 中 `v7.4` 追加的 460px 竖屏手机壳、底部固定导航与自动折叠卡片覆写，恢复宽屏（1640px）顶部页签与双列/三列控制台布局，同时保留 `mobile-ui/` 独立竖屏手游版。

### 移除 (Removed)
- **彻底移除养成系统中的八格建筑模块**：删除 `src/data/rooms.js`、`src/systems/RoomSystem.js` 及 `31_rooms / 32_crops / 33_rivers` 导出表，移除桌面端与手机端中的八房间建造、农田九宫格、河流与特殊材料面板，保留经典 4 条核心养成产线（农田 / 渔场 / 牧场 / 矿场）；`SaveManager.migrate()` 与 `_mergeWithDefaults()` 自动清理旧档残留字段。

---

## [v7.9.0] - 2026-12-06

### 新增 (Added)
- **LibreSprite 1.3 全量分层像素素材库 (`assets/libresprite/`)**：
  - 使用本机 **LibreSprite 1.3** 通过 [generate_all.js](assets/libresprite/generate_all.js) 在 4 图层模板 `_base32_4layers.ase` 上原生绘制并导出全部 **32 套可编辑 `.ase` 工程文件** 与对应的 32×32 PNG 素材：
    - 8 大职业英雄（`heroes/`：`novice / tank / warrior / assassin / archer / mage / priest / support`）；
    - 6 大敌方怪物（`enemies/`：`vanguard / bruiser / assassin / caster / healer / commander`）；
    - 5 大装备槽位（`items/`：`weapon / armor / helm / ring / amulet`）；
    - 4 大顶栏货币（`ui/`：`gold / exp / stone / shard`，统一 32×32 像素风格与尺寸）；
    - 3 大战斗消耗品（`consumables/`：`potion / bomb / trap`）；
    - 6 大异界迷宫棋盘节点（`labyrinth/`：`battle / elite / boss / fountain / revive / wagon`）。
  - 每个 `.ase` 均包含 **`Shadow / Base / Detail / Outline`** 4 个独立命名图层，支持在 LibreSprite 中直接局部换色、换武器或调整描边。
  - 新增 `assets/libresprite/preview_all.png`（4× 放大总览拼图）、`assets/libresprite/README.md` 及一键再导出脚本 `scripts/export-libresprite.ps1`（`npm run art:export`），修改任意 `.ase` 后一条命令即可同步导出到 `assets/pixel/` 与 `assets/sprites/`。

### 变更 (Changed)
- `mobile-ui/` 消耗品快捷栏、回合指令坞道具栏与异界迷宫 6 层棋盘节点全部接入 LibreSprite 绘制的 32×32 像素 PNG 图标（`portraits.js` 新增 `renderConsumableIcon` 与 `renderLabNodeIcon`）。

---

## [v7.8.1] - 2026-12-06

### 新增 (Added)
- **本机手绘像素立绘（LibreSprite 1.3）**：8 大职业基础人物 + 6 种基础敌人，全部 32×32、统一 1px 深色描边，逐像素绘制并导出 PNG。
  - 绘制脚本 `assets/pixelart/gen.js`，可在任意机器用 LibreSprite 重新生成；
  - 6× 预览拼图 `assets/sprites/preview.png`；
  - 同时输出 `assets/sprites/`（DebugUI）与 `assets/pixel/heroes|enemies/`（mobile-ui 固定路径）。
- **UI 接入**：DebugUI 的英雄选择横滑卡、九宫格上阵位、战斗卡、角色大卡与敌方战斗卡全部改用像素立绘；`mobile-ui/` 自动加载同名新素材。
- 原 CC0 英雄 / 敌人立绘已备份至 `assets/pixel/_cc0_original/`（items / ui 仍沿用 CC0）。

---

## [v7.8.0] - 2026-12-06

### 新增 (Added)
- **试炼塔重做为「异界迷宫」(剑与远征式 Roguelike 棋盘探索)**（`src/systems/TowerSystem.js`、`mobile-ui/`）：
  - **6 层菱形六角分支棋盘**（2-3-2-3-2-1 共 13 格，自下而上推进）：每走一格仅解锁下一行相连格子，分支路线需要策略取舍。
  - **6 类迷宫事件格**：`⚔️守卫营地`、`💀精英首领`、`👑迷宫首领`、`♨️治愈温泉`（存活全员 +50% 血）、`👼神秘圣坛`（复活 1 名阵亡英雄至 80% 血；全员存活则 +40% 血并赠治疗药水）、`🛒灵魂马车`（三选一招募同级专精临时佣兵自动补位上阵，离开迷宫自动遣返并还原原九宫格阵型）。
  - **战损血量跨格继承 + 沿途三选一圣遗物**：每场迷宫战斗胜利后触发三选一圣遗物强化（新增烈阳圣石 / 月华圣石 / 霜火双刃），迷宫小队状态条实时展示各英雄血量与阵亡标记，击败第 6 行首领可跨层进入更深迷宫并按层解锁永久神器。
- **回合制战斗技能真空期完整战术行动 (ACT)**（`src/systems/CombatSystem.js`、`mobile-ui/`）：
  - 补全四大战术行动：**⚔️ 攻击 (`__basic__`)**、**🛡️ 防御 (`__defend__`：+20% 护盾、-40% 承伤、技能 CD-1)**、**⚡ 蓄力 (`__focus__`：下击 +45% 伤 / +20% 暴击、回血 8%、技能 CD-1)**、**🧪 使用道具 (`__item__:potion/bomb/trap`)**。
  - **三档战斗控制模式**：`🤖 全自动` / `⚡ 半自动`（技能真空期自动普攻或低血防御，有就绪技能时暂停由玩家释放） / `🎮 全手动`（每回合自由选技能与战术行动）。

### 修复 (Fixed)
- 修复 `mobile-ui/MobileUI.js` 与 `src/ui/DebugUI.js` 未订阅 `Events.COMBAT_HIT` 事件导致技能冷却期普攻在日志中不可见的问题，并在战报条展示普攻目标与伤害数值。
- 智能自动 AI 在技能真空期低血量时自动执行「防御格挡 + 减 CD」，其余情况稳定执行普攻输出，杜绝原地空等回合。

---

## [v7.7.0] - 2026-12-06

### 新增 (Added)
- **竖屏手游版 (`mobile-ui/`) 全面适配 v7.0–v7.4 玩法体系**：
  - **顶栏 4 货币 HUD & 6 页签底部导航**：顶栏新增「英雄碎片」像素货币徽章（`assets/pixel/ui/shard.png`）；底部导航扩展为 6 大页签（`⚔️冒险 / 🦸英雄 / 🌾庄园 / 🔨工坊 / 🏪集市 / 🗼试炼塔`），支持未解锁锁章角标与试炼塔圣遗物待选红点提示。
  - **冒险页（推关前沿 / 扫荡 / 局外消耗品 / 玩法解锁路线）**：新增「⚔️ 挑战前沿」、「⚡ 一键扫荡（含冷却倒计时）」、「已通刷图 0.8× / 前沿开荒 1.0× / 试炼塔中」状态条、3 槽局外消耗品快捷使用栏（治疗药水 / 烈焰炸弹 / 减速陷阱）、塔内实时浮条（快捷跳转选圣遗物 / 退塔），以及可折叠的「🔓 玩法解锁路线」进度卡。
  - **英雄页（碎片抽卡 + 装等区间 & 孔位显示）**：招募折卡升级为「🎴 英雄碎片抽卡（10 碎片/抽）」与金币招募并存；装备与共享背包卡片展示装备等级要求区间（`Lv.1-10` 等）与宝石孔位圆点（`● ○`）。
  - **庄园页（v7.3 八房间 / 九宫格农田 / 渔场河流 / 特殊材料）**：新增 3 个持久化折叠卡——「🏠 八房间建造与升级（8 类型选择 + 同类递减效率 + 实时进度条）」、「🌱 农田九宫格种植（4 种作物 + 点格种收 + 一键全种/全收）」、「🏞️ 渔场河流切换（静水/激流/深潭）& 6 种特殊材料库存」。
  - **工坊页（v7.1 宝石钻孔镶嵌 + 同部位装备融合）**：新增「💎 宝石钻孔与镶嵌（6 种宝石库存选择 + 钻孔/镶嵌操作）」与「🔗 装备融合（主/材下拉筛选 + 最多 4 条副词条勾选 + 实时成功率与金币预览）」两个折叠卡。
  - **试炼塔页（v7.2 爬塔 / 圣遗物三选一 / 永久神器库）**：全新 `mtab-tower` 页签，支持进入/退出试炼塔、当前层/最高层/诅咒倍率面板、圣遗物三选一高亮卡片以及「✨ 本局圣遗物」与「👑 永久神器库」折叠卡。
  - **玩法解锁横幅**：庄园、工坊、集市、试炼塔及宝石/融合折卡接入 `unlocks.js` 解锁提示横幅，未达对应关卡时清晰展示剩余关卡数，随时可预览。

### 变更 (Changed)
- 设置抽屉中的全局统计新增「试炼塔最高层」与「扫荡 / 碎片抽卡」计数；战斗日志新增扫荡、爬塔通关与碎片抽卡记录。

---

## [v7.6.0] - 2026-12-06

### 新增 (Added)
- **接入 CC0 免费像素风 RPG 素材包 (`assets/pixel/`)**：
  - 引入来自开源项目 **Dungeon Crawl Stone Soup (DCSS) / RLTiles**（CC0 1.0 Public Domain，附 `LICENSE-CC0.txt` 与 `README.md`）的 23 张 32×32 像素精灵 PNG（总大小仅 ~145 KB）：
    - 8 大我方职业立绘（`heroes/`：勇者 / 坦克 / 战士 / 刺客 / 射手 / 法师 / 牧师 / 辅助）；
    - 6 大敌方职业怪物（`enemies/`：铁卫 / 狂徒 / 刺客 / 法师 / 祭司 / 指挥官）；
    - 5 大装备槽位图标（`items/`：武器 / 护甲 / 头盔 / 戒指 / 护符）；
    - 4 大核心资源图标（`ui/`：金币 / 经验书 / 强化石 / 英雄碎片）。
  - `mobile-ui/` 角色立绘卡、敌方怪物卡、装备背包与顶栏货币全面接入像素精灵（`image-rendering: pixelated` 锐利像素缩放 + 职业光环背景 + SSR 金冠边框）。
- **项目 Git 化**：新增 `.gitignore`，初始化本地 Git 仓库（默认分支 `main`）并完成首次规范提交，等待绑定用户 GitHub 远程仓库地址推送。

### 变更 (Changed)
- `scripts/serve.js` 补全 `.png` 与 `.txt` 静态 MIME 类型支持。

---

## [v7.5.0] - 2026-12-06

### 新增 (Added)
- **独立竖屏手游风 UI 目录 (`mobile-ui/`)**：
  - 新建 `mobile-ui/` 独立前端目录（`index.html` / `mobile.css` / `MobileUI.js` / `portraits.js` / `main.js`），直接挂载 Headless 核心引擎与共享本地存档，与根目录页面并存互不干扰。
  - **9:16 竖屏手机壳体验**：顶部常驻 HUD（关卡 / 有效 DPS / 一键倍速循环 / 🪙金币·📘经验池·💎强化石）+ 底部 5 页签手游导航（带养成红点提示）+ 底部抽屉式设置与存档面板。
  - **精致分层 SVG 角色立绘卡 (`portraits.js`)**：为勇者、7 大专精及 Lv.70 进阶职业（SSR 皇冠金边）生成专属矢量角色立绘，提供横向滑动角色卡牌栏与主立绘大卡展示。
  - **18+ 持久化折叠手风琴与展开卡片**：覆盖冒险页（章节 3+1 / 可视化伤害·治疗·承伤横向柱状图 / 战斗日志）、英雄页（点选式九宫格棋盘 / 自由属性点 / 可视化属性面板 / 专精转职 / 技能装配 / 竖屏流派分段技能树 / 配装背包 / 招募替补）、庄园 4 设施、工坊 4 模块、集市 3 模块，折叠状态持久保留且防点击吞事件。
  - **美化可视化数据**：发光八维属性雷达图、6 格核心数值卡片、带上限标记 (`MAX`) 的属性进度条（冷却缩减 / 暴击率 / 穿甲 / 减伤 / 吸血）、以及可切换维度的实时战损比例柱状图。
  - **便捷属性点双向分配**：步长切换器（`+1 / +5 / +10 / 全投`）+ 每维双向「加点 / 退点」按钮 + 按职业权重的「✨ 智能配点」一键分配与「↺ 洗点」。

### 变更 (Changed)
- `scripts/serve.js` 支持目录默认索引与 `.svg` MIME 类型，启动时同时输出 `/` 与 `/mobile-ui/` 两个入口地址。

---

## [v7.4.0] - 2026-12-06

### 新增 (Added)
- **竖屏手游 UI 重构**：页面收束为 460px 手机宽度居中显示，顶部粘性状态栏 + **底部 6 页签导航**（推关/角色/养成/锻造/商店/塔），卡片改为单列流式布局。
- **折叠卡片**：所有 `.card` 标题可点击折叠/展开（按钮、下拉、输入框区域不会误触），次要卡片（背包、数值统计、自动化、神器等）默认收起。
- **角色卡面**：新增 `data/heroArt.js`，按 8 个职业生成配色/徽记不同的内联 SVG 头像；应用于英雄选择横滑卡、九宫格上阵位与选中英雄大卡（姓名/职业/等级/DPS/战力/CDR/生命速览）。
- **属性点快捷分配**：每个维度改为 `−5 / − / + / +5 / 全加` 步进器，新增「推荐分配」按职业权重一键投放。
- **属性条可视化**：角色面板新增攻击/生命/防御/暴击/攻速/冷却 6 条相对全队最大值的进度条。

### 变更 (Changed)
- `PartySystem.allocateStatPoint` 支持负数点数退回（配合 − 按钮），并返回实际退回数量。
- `classes.js` 新增 `CLASS_STAT_PRIORITY`（各职业推荐加点优先级）。
- 导航标签精简为手机底部图标+短标题；战斗页/锻造页/商店页原功能不变。

---

## [v7.3.1] - 2026-12-06

### 平衡 (Balance)
- **1 小时进度校准**：仿真 1h → **5-4（#20）**、2h → 7-4（#28），命中「1 小时到第 5 章左右」目标。
  - 经验曲线系数 45 → **85**（升级更慢，Lv.20 专精约 55 分钟）；
  - 第 5 章起敌方成长加速：生命每节点额外 +6%、攻击 +3%（`s > 16`）。
- 保留 `AUTO_REWARD_MUL = 0.8`（自动推关收益低于手动）。

### 修复 (Fixed)
- **切关白嫖治疗**：`resetEncounter` 新增 `healParty` 参数，手动切关/挑战边境不再回满血。
- **离线房间产出**：离线结算现在包含八房间周期收益（`roomsGold` 并入离线报告）。

### 检查 (Verified)
- 新增 `scripts/verify-v7.js`：67 项回归（初始状态/推关/扫荡/抽卡/消耗品/装备/塔/房间/存档迁移/导出/边界/往返），全部通过。
- `audit-branches.js`：21 条分支招牌技能仍全部可装配并释放。
- UI 引用 id 与 `index.html` 一致性检查通过（95 个引用，仅 2 个动态生成 id）。

---

## [v7.3.0] - 2026-12-06

### 新增 (Added)
- **养成八房间**：8 个可建造槽位，自由选择 8 种房间（农田 / 渔场 / 牧场 / 矿场 / 果园 / 花园 / 工坊 / 神龛），新建消耗金币、可升至 Lv.10。
- **同类型收益递减**：同类房间每多 1 间单间收益 ×(1/(1+0.25×(n−1)))，抑制全堆同一类型。
- **农田九宫格**：9 块地各自播种/成熟/收获，作物 4 种（小麦/玉米/南瓜/月光花），农田等级加速生长。
- **渔场河流**：静水河 / 激流河 / 深潭（+35% / +70%），深潭第 5 章解锁。
- **特殊材料**：房间小概率产出灵种/灵鱼/兽皮/矿石/灵草/神龛尘埃。
- **神龛光环**：按房间等级为全队提供攻击加成（同样递减）。
- 养成页新增「八房间建造 / 农田九宫格 / 渔场河流 & 特殊材料」面板。

### 变更 (Changed)
- 新增 `state.rooms / farmGrid / riverId / specialMaterials`；旧档自动补齐默认值。
- `tick` 与离线仿真均结算房间产出；`StatSystem` 接入神龛光环。
- 导出新增 `31_rooms`、`32_crops`、`33_rivers`（现共 **32 张表**）。

---

## [v7.2.0] - 2026-12-06

### 新增 (Added)
- **试炼塔（主动爬塔）**：无限层，难度锚定当前推关进度（第 1 层 ≈ 最高关，每层 +2 节点）；
  - 每层为一场 4 人精英战，通关奖励英雄碎片；
  - **圣遗物三选一**：每 3 层从 12 件圣遗物中随机 3 件，自选 1 件作为本局增益；
  - **诅咒**：每 5 层 +1 层，敌方生命/攻击 +8%/层；
  - **永久神器**：每 10 层获得，永久全队加成并写入存档；
  - 团灭/超时立即退出，保留历史最高层。
- 新增「🗼 试炼塔」页签（第 6 章解锁）：层数、诅咒、圣遗物候选/已选、神器列表。
- 导出新增 `28_relics`、`29_artifacts`、`30_tower_config`（现共 **29 张表**）。

### 变更 (Changed)
- `CombatSystem` 支持 `towerStage` 虚拟关卡：塔内刷怪/结算走塔逻辑，不影响正常推关进度。
- `StatSystem` 接入圣遗物（当局）与神器（永久）词条。

---

## [v7.1.0] - 2026-12-06

### 新增 (Added)
- **宝石与钻孔系统**：6 种宝石（攻击/生命/暴击/爆伤/穿甲/冷却缩减），装备按稀有度自带 0~3 孔；支持「钻孔 +1」（消耗强化石与金币）与「镶嵌」；大关通关 45% 掉落 1 颗宝石。
- **装备融合**：两件同部位装备融合，成功率 30%~85%（稀有度差越大越低），成功后可保留最多 4 条自选词条；失败只损失材料装备。
- **装备等级区间**：装备名称改为 `Lv.1-10 / 11-20 / 21-30 …` 的等级要求区间展示。

### 变更 (Changed)
- `StatSystem` 接入镶嵌宝石词条（与装备主属性/副词条同管线结算）。
- 锻造页新增「宝石钻孔 / 镶嵌 / 装备融合」面板。
- 导出新增 `27_gems`（现共 **26 张表**）。

---

## [v7.0.0] - 2026-12-06

### 新增 (Added)
- **推关规则重构**：
  - 自动推关**只刷已通关节点**，未通关的下一节必须手动点「挑战下一关」进入；
  - 边境大关通关后原地驻留刷装备，不再自动跳章；
  - 自动推关收益系数 `AUTO_REWARD_MUL = 0.8`（自动 < 手动）；
- **一键扫荡**：仅限已通关节点，冷却 `30 + 1.5×关卡`（上限 300s），收益 0.85×，大关额外掉 1 件装备。
- **英雄招募改为抽卡**：10 英雄碎片 / 抽；大关通关 60% 掉 1~2 碎片，牧场收获 25% +1；抽出为 Lv.1 勇者。
- **局外消耗品**：治疗药水 / 烈焰炸弹 / 减速陷阱，战斗中主动使用（炸弹可清场、陷阱减攻 5 回合）。
- **玩法解锁门槛**（`data/unlocks.js`）：招募(Lv1) / 扫荡(第2章) / 养成(第3章) / 锻造·商店(第4章) / 宝石(第5章) / 试炼塔(第6章) / 融合(第7章)。

### 变更 (Changed)
- 顶栏新增英雄碎片；推关页新增「挑战下一关 / 扫荡」按钮、扫荡冷却与手动推关提示；战斗面板新增消耗品栏。
- 未解锁页签自动禁用并提示所需关卡。
- 存档升级至 **v7**；新增 `currencies.shards`、`consumables`、`sweep`、`tower` 字段。
- 导出新增 `25_unlocks`、`26_consumables`（现共 **25 张表**）。

---

## [v6.0.0] - 2026-12-06

### 新增 (Added)
- **行动条回合制战斗模式 (`CombatSystem`)**：
  - 战斗由即时自动读条全面重构为**行动条回合制 (CTB)**：所有存活我方英雄与敌方单位按行动速度 (`atkSpeed`) 推进 0~100 行动条，严格单人依次出手，并实时计算未来 8 步**行动顺位预览条 (`turnOrder`)**。
  - 新增回合制技能冷却与状态回合结算：技能冷却、护盾、嘲讽、破甲、减攻、禁疗与持续伤害 (DoT) 均改为按角色回合数递减；大关超时改为按动态最大回合数 (`calcBossRoundLimit`) 判定。
- **智能自动托管功能 (`options.autoBattle`)**：
  - 推关页顶部与自动化策略新增**「自动托管」**开关（默认开启以兼容挂机体验，关闭即切换为手动回合操作）。
  - 自动托管内置战局评分 AI (`selectAutoAction`)，自动决定最优技能释放顺序：**危急急救 › 坦克嘲讽/开局护盾 › 禁疗/破甲/减攻/挂持续伤害 › 残血斩杀/群体清场/切后排 › 普攻**。
  - 手动模式下轮到我方英雄行动时自动暂停，支持点选已装备主动技能、普攻、单回合 AI 托管，以及点击敌方卡片锁定集火目标。
- **冷却缩减属性 (`cdr`，硬上限 60%)**：
  - `BALANCE_CONSTANTS.MAX_CDR = 0.60`，`StatSystem` 统一汇总并钳制冷却缩减至 `[0%, 60%]`。
  - 多维获取来源：自由属性点（**精神 +0.35%/点**、**敏捷 +0.2%/点**）、装备随机副词条（`AFFIX_POOL` 新增 `冷却缩减` 并接入边际收益评分）、专精侧重加成（刺客 +6%、法师 +10%、牧师 +10%、辅助 +12%）以及九宫格「后排·下(法阵)」(+8%)。
  - 角色属性表与技能装配栏实时展示当前 CDR 与折算后的回合冷却数。

### 变更 (Changed)
- `SaveManager` 升级至 **`v6`**，旧版 v1~v5 存档加载/导入时自动补齐 `options.autoBattle = true`。
- `calcExpectedDps` 与 `calcItemScore` 同步升级为回合制 + CDR 边际收益口径（达到 60% CDR 上限后溢出词条权重自动归零）。
- `export-data.js` 在 `04_hero_skills` 新增 `baseCooldownTurns` 列，`01_balance_constants` 同步导出 `MAX_CDR`、`TURN_STEP_SECONDS`、`BOSS_ROUND_LIMIT`。

---

## [v5.6.1] - 2026-12-06

### 修复 (Fixed)
- **修复 DoT 击杀最后一名敌人时跳过整波结算与大关掉落的 Bug**（`CombatSystem.update`）：持续伤害（剧毒 / 灼烧）清场后立即触发 `_checkWaveCleared(state)`，确保波次推进、大关通关宝箱与原料箱、倒地复活不再丢失。
- **修复 AOE / 前排多段连击技能只命中 1 轮的 Bug**（`CombatSystem._tryCastHeroSkill`）：`all_enemies` 与 `front_row` 技能分支现已支持 `skill.hits` 多段循环，`天降箭幕` 正确打出 2 轮全体箭雨。
- **修复禁疗 (`healBlockTimer`) 拦截不完整的问题**（`CombatSystem`）：处于禁疗状态的敌人除无法被队友技能治疗外，每秒自然回血 (`hpRegen`)、`self_heal` 技能吸血与普攻吸血现已一并拦截。
- **修复转修专精时未清空旧进阶职业 `hero.jobId` 的问题**（`PartySystem.chooseSpecialization`）：切换专精时同步重置 `hero.jobId = null`，防止跨职业保留原进阶职业属性或锁死新专精转职。
- **修复导入存档时漏掉孤儿天赋节点清理的问题**（`GameEngine.importSave`）：字符串导入存档现与本地读档一致，自动执行 `pruneOrphanRanks(h)` 并校验 `jobId` 与当前专精匹配；`SaveManager` 迁移默认属性表补齐全部 8 维字段。

### 变更 (Changed)
- **角色属性面板补齐「穿甲 (`armorPen`)」展示**（`DebugUI`）：属性明细表新增穿甲行，角色头部概览在转职后显示进阶职业头衔。
- **转职前置提示本地化**（`DebugUI`）：分支 ID 改为显示中文流派名（如 `守护`、`烈焰`）。
- 同步 `package.json` 版本号至 `5.6.1`。

---

## [v5.6.0] - 2026-12-06

### 移除 (Removed)
- **「全队金币训练」养成线彻底移除**：
  - 删除 `TRAINING_UPGRADES` 数据（`data/heroes.js` 仅保留英雄名池）；
  - 删除 `ProgressionSystem.upgradeTraining / autoSpendTraining` 与 `GameEngine.upgradeTraining` API；
  - 删除 `StatSystem` 中的训练属性加成层；
  - 删除存档字段 `state.training` 与选项 `options.autoTrain`；
  - 删除导出表 `07_training_upgrades`（现共 **23 张表**）。
- 旧存档加载 / 导入时自动丢弃 `training` 字段，不再保留任何训练加成（旧档与新档站在同一起跑线）。

### 变更 (Changed)
- 金币出口收敛为：生活设施升级、锻造/强化、商店。
- `simulate.js` 与全部体检脚本移除 `autoTrain` 相关参数与统计。

---

## [v5.5.0] - 2026-12-06

### 变更 (Changed)
- **移除推关页的「全队金币训练 (Gold Sink)」面板**：删除该卡片、训练列表渲染、`data-train` 按钮事件与「自动全队金币训练」开关。
- 旧存档加载 / 导入时自动关闭 `autoTrain`，避免面板移除后仍在后台隐式扣金币。

### 说明 (Note)
- `TRAINING_UPGRADES` 数据与旧档已投入的训练加成暂时保留（不影响旧档强度）；如需彻底退休该养成线，可下一步移除其属性加成与存档字段。

---

## [v5.4.0] - 2026-12-06

### 新增 (Added)
- **八维属性系统**：力量 / 体质 / 坚韧 / 敏捷 / 灵巧 / 感知 / 精神 / 意志，把原来的 5 项拆成 8 条互不重叠的成长轴（攻击 / 生命 / 防御 / 攻速 / 暴击 / 爆伤穿甲 / 治疗 / 回复减伤）。
- **属性雷达图**：属性面板新增内联 SVG 八维雷达图（零依赖），每轴按「该属性投入 / 总投入」归一化——均衡分配是正八边形，偏科会长出尖角；同时显示各轴点数。

### 变更 (Changed)
- 属性点分配表改为 8 项，旧存档加载时自动补齐 `dex/per/wil` 键（已投点数保留）。
- 仿真器自动加点映射更新（射手→灵巧、法师→感知、刺客→敏捷）。
- 导出表 `06_attribute_allocations` 新增 `radarAxis` 字段。

---

## [v5.3.0] - 2026-12-06

### 新增 (Added)
- **通用天赋·单路径主干**：恢复 Lv.5 / 10 / 15 三个共享通用节点，作为所有流派的主干；专精前后都常驻显示。
- **「主干 → 分叉」技能树布局**：技能树顶部横跨三列渲染通用天赋，下方用分叉标记接出 3 条流派，形成真正的树形结构。

### 修复 (Fixed)
- 角色专精后，通用天赋节点虽然仍在数据与点数计算中，但技能树 UI 只渲染 3 条分支、导致"看不到主干、像三条平行的路"的问题。

### 变更 (Changed)
- `getHeroSkillTreeNodes` 为通用节点补齐 `path/tier/costPerRank` 字段，UI 与分支节点同构渲染。

---

## [v5.2.0] - 2026-12-06

### 新增 (Added)
- **剩余 5 个专精全部分支化**（3 分支 × 5 阶 × 5 段）：
  - 刺客：**影袭 / 剧毒 / 疾影**
  - 射手：**狙击 / 箭雨 / 游猎**
  - 法师：**烈焰 / 奥术 / 冰霜**
  - 牧师：**圣愈 / 祷言 / 惩戒**
  - 辅助：**战歌 / 守护 / 丰饶**
- **新机制·持续伤害 (DoT)**：`dotPctAtk / dotSeconds`，无视护甲按秒结算；`瘟疫爆发`、`焰浪` 使用。
- **新机制·禁疗**：`healBlockSeconds`，命中后目标 N 秒内无法被治疗（剧毒流核心）。
- **新机制·连击**：`hits`，一次施放命中多次；`苍穹齐射`（3 段）、`天降箭幕`（2 轮）。
- **21 个进阶职业（转职）**：`data/jobs.js`，前置 = 对应分支点满 5 阶 + **Lv.70**，转职后获得永久加成；技能树面板新增转职横幅与按钮。
- **导出表 `24_job_advancements`**（共 24 张表）。

### 变更 (Changed)
- `处决风暴 / 裂空霸斩 / 苍穹齐射 / 极寒爆裂 / 圣光新星` 按分支定位重做（斩杀 / 群体吸血 / 连击 / 减攻减防 / 伤害转治疗）。
- 技能总数 **90 → 113**；分支节点 **105 个**（7 专精 × 15）。
- 光环/专精加成新增 `armorPen`（穿甲）属性，`calcDamage` 与期望 DPS 全链路支持。

---

## [v5.1.0] - 2026-12-06

### 新增 (Added)
- **战士技能树分支化**：拆为 **狂战 / 嗜血 / 破阵** 三条流派（3 分支 × 5 阶 × 5 段）。
- **新机制·斩杀**：`executeBonus` 按目标已损失生命比例提高伤害，`处决风暴` 满血→残血收益约 **+72%**。
- **新机制·群体吸血**：任意带 `healRatio` 的技能命中即按伤害回血，`裂空霸斩` 因此成为嗜血招牌（AOE 也能吸血）。
- **新技能**：`崩阵践踏`（破阵 capstone，全体破甲 30%）、`破阵专精`（全队穿甲）、`乘胜追击`（全队攻击/攻速）。

### 变更 (Changed)
- 吸血结算统一到 `_heroDealDamage` 伤害管线（原先只对 `self_heal` 单体技能生效）。
- `处决风暴` 与 `裂空霸斩` 按分支定位重做（斩杀 / 群体吸血）。

---

## [v5.0.0] - 2026-12-06

### 新增 (Added)
- **技能树分支化（首个专精：坦克）**：坦克拆为 **守护 / 壁垒 / 压制** 三条流派，每支 5 阶 × 5 段，单支点满 50 点、全树 150 点；满级（Lv.60 共 62 点）只能点满一条分支，**天赋点不再溢出**。
- **分支亲和门槛**：第 T 阶要求"本分支已投入 ≥ (T-1)×10 点"，杜绝三列各点一阶的万金油 build。
- **分支机制技能**（不只是数值）：
  - 守护：`壁垒誓言 / 圣盾脉动 / 泰坦神盾` 提供**护盾吸收**；
  - 壁垒：`堡垒碾压` 造成伤害后**强制嘲讽 6 秒**，单体攻击锁定坦克；
  - 压制：`裂地重压 / 战栗领域` 施加**破甲（防御 -25%~35%）与减攻（攻击 -15%）**，并新增全队`穿甲`属性。
- **新技能**：`战栗领域`（压制 capstone）、`破甲专精`、`战栗威压`。
- **UI 三列分支视图**：显示每条分支的投入进度、capstone 高亮、分支门槛未满足时的具体提示。

### 变更 (Changed)
- 天赋节点支持 `costPerRank`（本分支每段 2 点）与 `branchReq` 门槛。
- 每个角色只能装备 **1 个分支招牌（capstone）技能**。
- 专精转职不再自动点亮首个节点（分支由玩家自行选择）。
- `calcStageTypicalMitigation` 与 `calcDamage` 支持全局穿甲。

### 迁移 (Migration)
- 存档升级至 **v5**：旧线性坦克树节点 id 失效，加载时自动清理孤儿节点并**全额返还天赋点**。

---

## [v4.0.0] - 2026-12-06

### 新增 (Added)
- **Lv.20 七大职业专精系统**：角色到达 `Lv.20` 可在 `坦克 (tank)`、`战士 (warrior)`、`刺客 (assassin)`、`射手 (archer)`、`法师 (mage)`、`牧师/治疗 (priest)`、`辅助 (support)` 七个方向中自由选择专精，各方向具备独立的成长系数与专精强化侧重。
- **90 技能库与「4 主动 + 2 被动」装配机制**：为全部 7 大专精各设计 **8 个主动技能 + 4 个被动技能**（共 84 个专精技能，另含 6 个勇者基础技能）；每名角色最多同时装备 **4 个主动技能与 2 个被动技能**，支持自由装卸。
- **每 5 级技能树系统**：新增 66 个技能树节点（`Lv.5/10/15` 勇者通用根基 + 各专精 `Lv.20~Lv.60` 每 5 级 1 个节点），每个节点含 3~5 个小阶段，消耗天赋点升级并解锁对应主/被动技能，支持一键重置返还天赋点。
- **自由属性点系统**：支持将属性点自由分配至 `力量 / 体质 / 坚韧 / 敏捷 / 精神` 五大维度并支持洗点；规则为每升 1 级 +2 点，**每逢 10 级额外多获得 +5 点**。
- **3×3 九宫格阵型（最多上阵 6 人）**：扩充阵型为 9 格（前/中/后三排），支持最多 6 名角色同时上场；不同格位提供差异化属性加成与削弱（如前排高防减伤但降伤、后排增伤但降低生命/防御），**正中心格位（索引 4）严格无任何加成与削弱**。
- **存档 v4 自动迁移**：`SaveManager` 升级至 `v4`，旧版 v1~v3 存档自动迁移至九宫格、新专精职业与技能/属性点数据结构。
- **新增导出表**：`scripts/export-data.js` 扩展至 23 张 CSV/JSON 表，新增 `06_attribute_allocations` 与 `23_skill_trees`。

### 变更 (Changed)
- **开局与招募机制重构**：开局统一改为 **4 名「勇者」(`novice`)**，新招募角色同样从 Lv.1 勇者起步。
- **取消预设配队**：移除全部预设编队按钮与配置，改由玩家在九宫格中自由编排。
- **三排仇恨与掩护逻辑**：`CombatSystem` 适配 3×3 九宫格（前排掩护中/后排，中排掩护后排，敌方 4 人小队自动映射至九宫格前/后排）。
- **数值仿真脚本重构**：`scripts/simulate.js` 适配 4~6 人九宫格成长、Lv.20 自动专精、属性点与技能树自动加点，支持 `--compare` 对比不同编队规模。

### 移除 (Removed)
- 移除 `PARTY_PRESETS` 预设配队与 `changeHeroClass` 旧版自由转职下拉框。
- 移除废弃导出表 `06_party_presets`。

---

## [v3.2.0] - 2026-12-06

### 新增 (Added)
- **共享经验池 (`currencies.expPool`)**：推关、养成产出、商店经验药与离线收益获得的经验全部汇入共享经验池，玩家可在「角色」界面自由指定给任意英雄升 `+1 / +5 / 一键拉满`，或使用「全队均分升级」及可选自动化开关 `autoLevelUp`。

### 修复 (Fixed)
- **修复全界面按钮偶发无响应/吞点击问题**：`DebugUI` 全面引入 `_renderIfChanged(key, sig, fn)` 签名脏检查，并将战斗血条、养成进度条改为原地 DOM 更新，避免高频 `STATE_CHANGED` 刷新重建按钮导致点击中断。

---

## [v3.1.0] - 2026-12-06

### 变更 (Changed)
- **养成产出资源极简化**：种田（经验池）、钓鱼（金币）、养殖（金币+经验池）、挖矿（强化石）仅产出 3 大核心养成资源，不再混杂锻造原料。
- **独立原料归属**：13 种锻造/商贸原料严格归属「锻造」与「商店」体系，主要来源于大关（`X-4`）通关原料箱与商店置换采购。

---

## [v3.0.0] - 2026-12-06

### 新增 (Added)
- **五大主界面架构**：上线 `推关`、`角色（配装与编队）`、`养成产出`、`锻造`、`商店` 五个独立页签界面。
- **养成产出系统 (`LifeSystem`)**：实现种田、钓鱼、养殖、挖矿四条挂机产线、设施等级升级、作业切换、全队生活光环与离线同步结算。
- **锻造系统 (`ForgeSystem`)**：实现装备 `+1 ~ +20` 强化（失败不降级并叠加保底祝福）、定向装备打造、背包装备三合一升品与副词条洗练。
- **商店系统 (`ShopSystem`)**：实现商贸原料出售、原料置换/经验药炼制与金币百货采购。
- **双格式全量数据导出**：新增 `scripts/export-data.js`（`npm run export`），一键导出 Excel 友好型 CSV（UTF-8 BOM + CRLF + 关卡编号防转日期）与 JSON 分表/总表。

---

## [v2.2.0] - 2026-12-06

### 变更 (Changed)
- **3+1 关卡结构重构**：重构 8 大区域 × 3 章 = 24 章（共 96 节点）；每章 `X-1 / X-2 / X-3` 为小关（专注高额金币与经验产出，不掉装备），`X-4` 为大关（4v4 精英小队攻坚，专注装备与原料箱掉落）。

---

## [v2.1.0] - 2026-12-06

### 变更 (Changed)
- **全链路数值平衡校准**（详见 [docs/BALANCE-AUDIT.md](docs/BALANCE-AUDIT.md)）：
  - 防御常数 `DEF_K` 改为指数缩放（`92 * 1.14^(lv-1)`），减伤区间钳制在 `[5%, 70%]`；
  - 引入显式全局伤害与法强治疗缩放系数 `DAMAGE_SCALE = 0.17`；
  - 大关限时改为动态计算，移除敌方基于最大生命百分比的无限回血机制；
  - 自动换装改为实时边际收益评分（ΔDPS / ΔEHP），已封顶属性自动降权；
  - 离线挂机改为 20 秒宏步长仿真，与实时挂机收益对齐。

---

## [v2.0.0] - 2026-12-06

### 新增 (Added)
- **职业与小队系统**：引入多职业划分、小队羁绊、职业被动光环、英雄招募与替补席管理。
- **敌对势力职业化小队**：重构敌人体系为拥有前/后排站位、职业分工、主动/被动技能、小队羁绊与大关精英词缀的专业敌方小队。

---

## [v1.0.0] - 2026-12-06

### 新增 (Added)
- 建立纯原生 ES Modules、零外部依赖的 Headless Idle RPG 核心框架（`EventBus`、`GameLoop`、`RNG`、`SaveManager`、`StatSystem`、`CombatSystem`、`LootSystem`、`ProgressionSystem`、`OfflineSystem`）与暗色数值控制台 UI。

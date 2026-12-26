# 勇者纪元 · 战棋冒险 — Idle RPG Framework

> **当前版本 v8.2.0**（2026-12-25） · 存档结构 **V8** · 主分支 `main` / 开发分支 `gem-test`
>
> **文档入口**：[文档中心](docs/README.md) · [现行战斗规则](docs/BATTLE_RULES.md) · [当前系统设计](docs/SYSTEMS.md)

一套**纯原生 JavaScript（ES Modules）、零第三方运行时依赖、逻辑与表现分离**的放置 RPG 完整游戏：
6×5 轻战棋、12 名固定角色、六名重做角色的 18 条流派、6×5 战斗与场地机制、桌面网页版与 `402×874` 竖屏手游版双端 UI，以及配套的像素美术、验证脚本和平衡基准。

---

## 快速开始

```bash
# 1. 启动零依赖本地静态服务器
#    桌面网页版：http://127.0.0.1:3000/
#    竖屏手游版：http://127.0.0.1:3000/mobile-ui/
#    Combat Lab（开发工具）：http://127.0.0.1:3000/dev/combat-lab.html
npm run dev

# 2. 核心回归（按改动范围选择；全部 21 个 verify-*.js 均可用 node 直接运行）
node scripts/verify-v8.js            # V8 回归（当前 117 项）
node scripts/verify-v7.js            # V7 历史回归（当前 66 项）
node scripts/verify-shield-knight.js # 圣盾骑士三流派（173 项）
node scripts/verify-assassin.js      # 暗影刺客三流派（190 项）
node scripts/verify-wild-colossus.js # 莽荒巨像三流派
node scripts/verify-gunblade-dancer.js # 铳刃舞者三流派
node scripts/verify-flame-mage.js    # 烈焰法师三流派
node scripts/verify-tide-mage.js     # 潮汐法师三流派
node scripts/verify-field-roster.js  # 12 人阵容 + 81 种四人流派组合 + 旧档迁移
node scripts/verify-tactics-grid.js  # 6×5 棋盘、范围、位移与碰撞（104 项）
node scripts/verify-desktop-ui.js    # 桌面网页版冒烟/结构回归
node scripts/verify-shield-bash.js   # 盾牌冲击 24 帧特效/朝向/命中帧
node scripts/verify-battle-docs.js   # 现行规则与设计稿一致性
node scripts/verify-passives.js      # 核心被动（63 项）
node scripts/verify-gear.js          # 装备与锻造（71 模板）

# 3. 720 场战斗基准（详见 docs/BATTLE_RETEST_720.md）
node scripts/benchmark-battle-720.js

# 4. 12 小时成长仿真 / 平衡基准
npm run sim
npm run sim:benchmark

# 5. 导出策划数据表到 exports/（CSV + JSON）
npm run export
```

---

## 当前 12 名固定角色

初始队伍：**圣盾骑士、暗影刺客、烈焰法师、圣光主教**。角色库全局唯一，可通过金币指定招募或 10 碎片不重复抽卡获得。

| 英雄 | 定位 | 当前构筑 |
|---|---|---|
| 圣盾骑士 | 坦克 / 物理 | **圣盾流 · 铁壁流 · 守护流** |
| 莽荒巨像 | 坦克 / 物理 | **碎骨流 · 血怒流 · 泰坦流** |
| 暗影刺客 | 物理输出 | **放血流 · 刺杀流 · 分身流** |
| 铳刃舞者 | 物理输出 | **华尔兹流 · 猎杀流 · 重炮流** |
| 冰霜法师 | 法术输出 | 冰霜控场（旧版单套技能） |
| 烈焰法师 | 法术输出 | **业火流 · 爆裂流 · 焦土流** |
| 雷霆法师 | 法术输出 | 连锁雷击（旧版单套技能） |
| 潮汐法师 | 法术输出 | **喷涌流 · 潮汐流 · 浸润流** |
| 生命祭司 | 治疗 | 持续治疗（旧版单套技能） |
| 圣光主教 | 治疗 | 爆发治疗 / 复活（旧版单套技能） |
| 诅咒术士 | 辅助 | 削弱 / 诅咒（旧版单套技能） |
| 战歌吟游者 | 辅助 | 增益 / 充能（旧版单套技能） |

- 六名重做角色（圣盾骑士、暗影刺客、莽荒巨像、铳刃舞者、烈焰法师、潮汐法师）从 **1 级**起可在战斗外一键切换整套流派：每套 = 1 被动 + 1 核心 + 4 主动，三流派不能混装。
- 旧角色 **狂战守卫** 与 **连击武者** 已移除；旧档按英雄实例/武器模板迁移为 **莽荒巨像** / **铳刃舞者**，并保留队伍槽位、背包和溢出装备。
- 旧六名角色保留原有技能、终极技能与 EP / 职业资源体系；**旧技能树数据仍留存但已停用**（技能点获取/加点已关闭）。六名重做角色使用各自的三流派核心与独立资源。
- 全库当前 `SKILLS` 共 **162 条记录**（108 主动 / 12 终极 / 42 被动与核心）。

---

## 当前核心玩法

### 6×5 轻战棋战斗

- 共享棋盘 **6 行 × 5 列**（行 0–5、列 0–4）；我方初始 **4–5 行**，敌方初始 **0–1 行**，2–3 行为中立区；我方朝上、敌方朝下。
- 每个单位行动前可向上/下/左/右的空格**免费移动 1 格**（含角色技能/地形带来的移动强化）。
- 范围统一按格子计算：单体、十字、九宫格、整行、整列、正面 1×3、身前半圈、正面/身后、整行/整列等。
- 击退 / 拉拽 / 冲锋 / 换位与**撞墙/撞人碰撞**；碰撞造成固定比例伤害并施加【失衡】。
- 特色流派机制：圣盾/铁壁/守护、放血/刺杀/分身、碎骨/血怒/泰坦、华尔兹/猎杀/重炮、业火/爆裂/焦土、喷涌/潮汐/浸润。
- 全自动 / 半自动 / 全手动；手动支持点击/拖拽走位、撤回移动、技能瞄准、范围/落点预览和确认释放。

完整规则、范围定义、路径机制与统计口径见 **[docs/BATTLE_RULES.md](docs/BATTLE_RULES.md)**。

### 角色养成与外围系统

- 六维自由加点、技能等级 Lv.1–10、六名重做英雄的 18 条流派核心与被动；旧六名英雄保留原技能与终极技能，旧技能树数据已停用。
- 6 槽装备（武器/护甲/头盔/裤子/戒指/护符）、71 个装备模板、品质与词条、宝石、强化、洗练、三合一升品。
- 庄园（4 条产线）、工坊、集市、异界迷宫、离线收益与扫荡。
- 8 大区域、24 章（每章 3 小关 + 1 精英大关）= 96 个主线节点，以及无尽遭遇。
- 存档版本 **V8**；新增字段对旧档保持兼容，读档时自动迁移旧角色与旧技能等级。

---

## 双端界面

| 端 | 入口 | 说明 |
|---|---|---|
| **桌面网页版**（正式版） | [index.html](index.html) | 暗色像素奇幻风、桌面宽屏单屏战斗、像素选关地图、6×5 棋盘、右侧战报/统计/策略栏、完整英雄/庄园/工坊/集市/迷宫/设置与存档；窄屏自动折叠 |
| 竖屏手游版 | [mobile-ui/index.html](mobile-ui/index.html) | 402×874 单屏无滚动、毛玻璃 HUD、6×5 棋盘、三流派切换条与范围预览 |
| Combat Lab（开发工具） | [dev/combat-lab.html](dev/combat-lab.html) | 隔离状态的伤害/状态/资源实验台，不属于正式玩法 |

桌面网页版由 `src/ui/DesktopBattle.js`、`DesktopHeroes.js`、`DesktopModules.js` 与 `DebugUI.js`（桌面主控制器，保留 `DebugUI` 导出兼容）组成；两套 UI 共享 `src/` 引擎、快照与事件，不复制战斗逻辑。像素立绘、图标、地图与特效组件由两端共用。

---

## 目录结构

```text
idle-rpg-framework/
├── index.html / style.css / src/main.js   # 桌面网页版入口与样式
├── mobile-ui/                            # 竖屏手游版（402×874）
├── src/
│   ├── core/                             # EventBus / GameLoop / RNG / SaveManager
│   ├── data/                             # 角色、流派、技能、敌人、装备、数值与美术配置
│   │   ├── characters.js                 # 12 名固定角色
│   │   ├── knight.js / assassin.js       # 圣盾骑士 / 暗影刺客 三流派
│   │   ├── fieldPaths.js                 # 巨像 / 铳刃 / 烈焰 / 潮汐 三流派
│   │   ├── skills.js / skillTrees.js     # 162 条技能记录；旧技能树数据（已停用）
│   │   ├── formulas.js                   # 伤害/治疗/护盾公式与 DAMAGE_SCALE
│   │   └── statusEffects.js              # 32 项异常状态配置
│   ├── systems/                          # 20 个子系统文件（CombatSystem、BattleGrid、FieldCombat 等）
│   ├── ui/                               # 桌面 UI 控制器与视图（DesktopBattle/Heroes/Modules）
│   └── GameEngine.js                     # 顶层 API、快照与存档编排
├── assets/                               # 像素素材、LibreSprite 工程、PixelFX 特效与预览图
├── scripts/                              # 21 个 verify-*.js、720 场基准、导出/仿真/美术工具
├── docs/                                 # 入口：docs/README.md
│   ├── design/                           # 12 份角色设计理念（docs/design/）
│   ├── assets/                           # 文档截图与图表：screenshots/、diagrams/、previews/
│   └── archive/                          # 历史系统设计归档
└── exports/                              # 策划数据表（CSV + JSON）
```

---

## 验证与基准

- **21 个 `verify-*.js`** 覆盖：12 角色与 81 种流派组合、三流派技能/自动战斗、6×5 战棋、盾牌冲击 24 帧特效、装备/锻造、被动、战役、Combat Lab、技能动画双向映射、桌面网页版结构冒烟、文档一致性。
- **720 场复测**：`docs/BATTLE_RETEST_720.md`（2026-12-24 基线，记录 P0–P2 战斗修复后的 180 常规 + 360 对照 + 180 骑士高压组；范围早于 Field 四角色重做，现行规则仍以 `docs/BATTLE_RULES.md` 为准）。
- 战斗修复清单与验收结论：见 [战斗修复清单.md](战斗修复清单.md)；待定规则 A–F 保持原样，未擅自改数值。

> 历史资料（V8.0 系统设计、V8 重构报告、V3 评审、旧 Combat Lab 记录等）已保留在仓库中并在[文档中心](docs/README.md)标明时效；旧版 `SHIELD_KNIGHT_SKILL_TREE.md` 与 `TACTICAL_GRID_4X5.md` 为历史版本，现行规则见 [BATTLE_RULES.md](docs/BATTLE_RULES.md)。

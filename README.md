> [现行战斗规则](docs/BATTLE_RULES.md) 覆盖 6×5 棋盘和六名重做角色的 18 条流派。以下 V8.0 内容保留作历史参考。

# Idle RPG Framework (V8.0 — 12 固定角色、职业技能树与九宫格小队框架)

一套**纯原生 JavaScript (ES Modules)、零第三方运行时依赖、逻辑与表现彻底分离**的放置 RPG 完整游戏框架。
当前版本 **v8.0.0** 内置 **12 名固定职业角色、108 专属技能（12 核心被动 + 72 主动 + 24 终极）、36 分支 180 节点数据驱动职业技能树、独立技能等级升级、终极能量 EP 与 12 种职业资源、九宫格最多 6 人编队、异界迷宫、完整 V7→V8 幂等存档迁移**，并提供桌面调试版与 `402×874` 竖屏手游版双端 UI。

> **Combat Lab（开发者工具，v8.0.3）**：`npm run dev` 后访问 [`/dev/combat-lab.html`](dev/combat-lab.html)，或从桌面调试版顶部「🧪 Combat Lab」进入。直接复用真实 `GameEngine / StatSystem / CombatSystem / StatusSystem`，使用隔离状态，不读写正式存档；支持伤害、多段、DoT、治疗、护盾、异常状态、资源、完整战斗、A/B、属性曲线。说明见 [COMBAT_LAB.md](COMBAT_LAB.md)。

## 快速开始

```bash
# 1. 启动零依赖本地静态开发服务器
#    桌面调试版: http://127.0.0.1:3000/
#    竖屏手游版: http://127.0.0.1:3000/mobile-ui/
npm run dev

# 2. 运行 V8.0 全量回归测试（69 项验收断言）
npm run verify:v8

# 3. 运行 12 小时小队成长仿真（含在线 vs 离线 1h 对比）
npm run sim

# 4. 运行 12 固定角色同级同预算单目标 + 多目标平衡基准测试
npm run sim:benchmark

# 5. 横向对比多套 4/6 人队伍组合
node scripts/simulate.js --compare --hours=6

# 6. 导出全部 29 张策划配置表（CSV + JSON 到 exports/）
npm run export
```

## 核心架构模块

```text
idle-rpg-framework/
├── index.html                   # 桌面端数值调试与养成控制台
├── mobile-ui/                   # 竖屏手游版 (402×874 单屏无滚动、毛玻璃战斗 HUD、Game-icons + PixelFX)
├── src/
│   ├── core/                    # 引擎内核（EventBus / GameLoop / RNG / SaveManager v8）
│   ├── data/                    # ★ 数值策划数据驱动配置区
│   │   ├── characters.js        # 12 名固定角色基础属性、成长、职业资源与资源映射
│   │   ├── classes.js           # 角色桥接、九宫格阵型、六维属性、定位羁绊、技能树点数公式
│   │   ├── skills.js            # 108 专属技能（12 核心被动 + 72 主动 + 24 终极）
│   │   ├── skillTrees.js        # 36 分支 × 5 节点 = 180 数据驱动技能树节点
│   │   ├── formulas.js          # 物法双系公式、治疗/护盾、技能等级倍率与费用、12 定位装备评分
│   │   ├── enemyClasses.js      # 敌方 6 职业与小队羁绊
│   │   ├── monsters.js          # 8 势力 × 24 章（96 关 3+1 推关结构）
│   │   ├── items.js / forge.js / shop.js / lifeSkills.js / relics.js / unlocks.js
│   ├── systems/                 # 业务子系统
│   │   ├── PartySystem.js       # 固定角色唯一库、指定招募、技能等级升级、解耦技能树加点与重置
│   │   ├── GachaSystem.js       # 10 碎片不重复抽卡（集齐 12 人自动停用不扣碎片）
│   │   ├── StatSystem.js        # 分层属性管线（含 talentRanks 与核心被动加成）
│   │   ├── BattleEffects.js     # EP / 职业资源 API、19 类统一效果处理器、12 核心被动与护栏
│   │   ├── BattleAI.js          # 12 角色专属自动战斗战术 AI（与手操共享合法性校验）
│   │   ├── CombatSystem.js      # 等速 CTB 双九宫格战斗（全自动 / 半自动 / 全手动）
│   │   ├── LootSystem.js / ForgeSystem.js / LifeSkillSystem.js / ShopSystem.js
│   │   ├── ProgressionSystem.js / OfflineSystem.js / TowerSystem.js / ConsumableSystem.js
│   ├── GameEngine.js            # 顶层统一 API 与状态快照
│   └── ui/DebugUI.js            # 桌面端 UI 控制器
└── scripts/
    ├── verify-v8.js             # V8.0 全量 69 项验收测试
    ├── verify-v7.js             # 历史 V7 回归参照
    ├── simulate.js              # 12h 成长仿真 / 队伍对比 / 12 职业平衡基准
    ├── export-data.js           # 29 张策划数据表导出脚本
    └── serve.js                 # 零依赖本地静态服务器
```

## V8.0 首批 12 名固定角色

| 角色 | 定位 | 核心机制 / 职业资源 |
|---|---|---|
| 圣盾骑士 *(初始)* | 防御坦克 | 守护值 (0~5) · 团队护盾、嘲讽与伤害分担 |
| 狂战守卫 | 反击坦克 | 怒气 (0~100) · 损血积怒、血怒反击与高额自疗 |
| 影刃刺客 *(初始)* | 爆发刺客 | 杀意 (0~3) · 单次高爆发、切后排与残血斩杀 |
| 连击武者 | 多段物攻 | 蓄势 (0~6) · 蓄势节奏与 3~10 段高频连打 |
| 冰霜法师 | 控场法攻 | 寒能 (0~3) · 稳定法伤、魔抗穿透、降攻与冰盾 |
| 烈焰法师 *(初始)* | 爆发法攻 | 热能 (0~5) · 蓄热放大爆炎与范围火雨清场 |
| 雷霆法师 | 连锁法攻 | 电荷 (0~3) · 连锁闪电弹射与超载追加雷击 |
| 潮汐法师 | 功能法攻 | 潮汐值 (0~3) · 3 层满潮强化伤害/护盾/轻疗 |
| 生命祭司 | 持续治疗 | 生机 (0~5) · 持续治疗铺设、扩散与延展续航 |
| 圣光主教 *(初始)* | 爆发治疗 | 圣辉 (0~3) · 危急高额抬血、战地复活与免死 |
| 诅咒术士 | 削弱术士 | 咒力 (0~5) · 双攻/双抗/易伤削弱与诅咒扩散 |
| 战歌吟游者 | 增幅吟游 | 音符 (0~3) · 攻防暴击增益、队友充能与减冷却 |

更多架构细节请参阅 [docs/SYSTEMS.md](docs/SYSTEMS.md) 与 [REFACTOR_V8_REPORT.md](REFACTOR_V8_REPORT.md)。

# 测试与基准指南

> 最后同步：2026-12-25 · v8.2.0 · 文档入口：[README.md](README.md)
>
> 所有 `verify-*.js` 都可在仓库根目录用 `node scripts/<name>.js` 直接运行；退出码 0 即通过。当前 21 个脚本全部通过。

---

## 1. 快速回归

```bash
# 战斗核心与三流派
node scripts/verify-shield-knight.js     # 173 项
node scripts/verify-assassin.js          # 190 项
node scripts/verify-wild-colossus.js
node scripts/verify-gunblade-dancer.js
node scripts/verify-flame-mage.js
node scripts/verify-tide-mage.js

# 棋盘 / 被动 / 盾击 / 文档
node scripts/verify-tactics-grid.js      # 104 项
node scripts/verify-shield-bash.js       # 24 帧特效
node scripts/verify-passives.js          # 63 项
node scripts/verify-battle-docs.js       # 规则与设计稿一致性

# 阵容 / 养成 / 经济 / 关卡
node scripts/verify-field-roster.js      # 12 人 + 81 组合 + 旧档迁移
node scripts/verify-v8.js                # 117 项
node scripts/verify-v7.js                # 66 项
node scripts/verify-campaign.js
node scripts/verify-gear.js
node scripts/verify-forge.js
node scripts/verify-inventory-art.js
node scripts/verify-monster-themes.js
node scripts/verify-combat-lab.js        # 23 项
node scripts/verify-skill-actor.js       # 280 条双向映射
node scripts/verify-desktop-ui.js        # 桌面网页版
```

## 2. 脚本清单与覆盖

| 脚本 | 当前计数 | 主要覆盖 |
|---|---:|---|
| `verify-v8.js` | 117 | 核心回归：数据完整性、角色养成、技能/技能树、状态/元素、战斗/资源、存档迁移、UI 预留接口 |
| `verify-v7.js` | 66 | V7 历史行为、旧档迁移与兼容（含全角色/存档往返） |
| `verify-shield-knight.js` | 173 | 圣盾骑士三流派；P0–P2 修复（击杀清场、目标减伤/公式、自动战斗、嘲讽、着装冲击、守护空挥、统计）；自动三路线 |
| `verify-assassin.js` | 190 | 暗影刺客放血/刺杀/分身；猎手暴伤、通用增伤、烟雾/隐身、终极一击、分身/幻象、复活与 720 相关行为 |
| `verify-wild-colossus.js` | — | 莽荒巨像三流派、12 技能、图标、FX、自动战斗 |
| `verify-gunblade-dancer.js` | — | 铳刃舞者三流派、12 技能、图标、FX、自动战斗 |
| `verify-flame-mage.js` | — | 烈焰法师三流派（业火/爆裂/焦土）、火海/火山/炼狱领域 |
| `verify-tide-mage.js` | — | 潮汐法师三流派（喷涌/潮汐/浸润）、水雾/暗流/细雨/洪流 |
| `verify-field-roster.js` | 12 人 / 81 组合 | 固定名册、旧英雄迁移、12 套装备、81 种四人流派组合与终局棋盘清理 |
| `verify-tactics-grid.js` | 104 | 6×5 坐标/初始站位、范围形状、位移、碰撞/失衡、手动/自动移动、预览与快照 |
| `verify-shield-bash.js` | — | 盾击 24 帧、朝向/镜像、命中帧 7、200ms 接触时间、单目标 |
| `verify-desktop-ui.js` | — | 桌面网页版 DOM 锚点、图标/资源存在性、旧调试台/九宫格防回流、静态 `this.engine.*` 审计、12 角色图鉴、campaign 循环 |
| `verify-battle-docs.js` | — | `docs/BATTLE_RULES.md` 关键规则 token、历史文档入口、设计稿/技能描述一致性 |
| `verify-passives.js` | 63 | 12 核心被动的常驻属性、触发事件、资源产出与面板/详情一致性 |
| `verify-gear.js` | 71 模板 | 装备模板/词条、71 模板、装等/评分、掉落、穿戴、洗练、融合与技能倍率 |
| `verify-inventory-art.js` | 72 | 72 张四层素材（56 装备图 + 14 材料 + 2 新英雄图）的 `.ase` 源与 PNG 导出逐层对齐 |
| `verify-monster-themes.js` | — | 12 英雄/24 怪物/24 精英首领、96 战役 + 96 无尽遭遇配置 |
| `verify-campaign.js` | — | 战役结算、解锁、超时/失败、Boss、存档往返 |
| `verify-forge.js` | — | 护甲/洗练/融合/三合一/宝石孔 |
| `verify-combat-lab.js` | 23 | Combat Lab 伤害/治疗/护盾/状态/资源/完整战斗一致性 |
| `verify-skill-actor.js` | 280 | 技能 ↔ 动作/特效映射双向覆盖 |

## 3. 基准与工具

```bash
node scripts/benchmark-battle-720.js    # 720 场战斗基准 → docs/BATTLE_RETEST_720.md
node scripts/simulate.js                # 12h 成长仿真 / 队伍对比
node scripts/simulate.js --benchmark    # 12 职业平衡基准
node scripts/export-data.js             # 导出 CSV + JSON 数据表
```

- **720 场基准**：180 场常规战役 + 360 场单敌/三敌对照 + 180 场骑士高压组；当前记录为 2026-12-24 的历史基线，范围早于 Field 四角色重做。详见 [BATTLE_RETEST_720.md](BATTLE_RETEST_720.md)。
- **数据库导出**：`npm run export` → `exports/`。
- **LibreSprite 工具**：`scripts/export-libresprite.ps1`、`prepare-shield-sheet.js`、`export-field-art.ps1` 等；规范见 [assets/libresprite/README.md](../assets/libresprite/README.md)。

## 4. 文档依赖（改文档/测试时注意）

只有 `verify-battle-docs.js` 直接读取文档，约束如下：

- `docs/SHIELD_KNIGHT_SKILL_TREE.md`、`docs/TACTICAL_GRID_4X5.md` 必须保留原路径；**前 200 字符**需包含 `历史版本` 与 `BATTLE_RULES.md`。
- `docs/BATTLE_RULES.md` 需包含精确 token：`6×5`、`1 级`、`10 回合`、`4 回合`、`50%`、`15%`、`莽荒巨像`。
- `docs/design/` 下的设计稿：`暗影刺客设计理念.txt` 需包含 `暗影标记` + `4 回合`；`莽荒巨像设计理念.txt` 以 `莽荒巨像` 开头并包含 `碎骨流`+`5 层`、`血怒流`+`三环`、`泰坦流`+`4 次`。
- 其余 20 个 `verify-*.js` 不读取 README / CHANGELOG / package 版本。

## 5. 当前状态（2026-12-25）

- 21/21 个 `verify-*.js` 通过；`verify-desktop-ui.js` 通过；`verify-battle-docs.js` 通过。
- 最近一次全量回归：`verify-v8` 117/117、`verify-v7` 66/66、`verify-shield-knight` 173、`verify-assassin` 190、`verify-tactics-grid` 104、`verify-skill-actor` 280、`verify-combat-lab` 23、`verify-passives` 63、`verify-inventory-art` 72、`verify-field-roster` 81 组合。
- 尚未重新跑 720 场基准来覆盖 Field 四角色重做后的 18 条路线；现有 720 数据是 6 条路线的历史基准。

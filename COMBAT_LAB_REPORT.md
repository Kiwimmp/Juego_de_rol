# Combat Lab 开发报告

> **历史开发记录（v8.0.3 交付）**：仅用于追溯 Combat Lab 的实现过程；当前使用说明见 [COMBAT_LAB.md](COMBAT_LAB.md)，项目现状见 [README.md](README.md)。

> 工程基线：v8.0.2；交付版本：v8.0.3（`gem-test`）
> 完成日期：2026-12-11
> 范围：开发者工具；未修改正式玩法数值、未实现元素反应、未提前做 V9/V10/V11 重构。

---

## 1. 实际完成的功能

| 功能 | 状态 | 说明 |
|---|---|---|
| 真实数据读取 | ✅ | `GameEngine / StatSystem / CHARACTERS / SKILLS / skillTrees / statusEffects` |
| 独立测试状态 | ✅ | 每实例独立 `GameEngine({enablePersistence:false})`，不写正式存档 |
| 直接伤害 | ✅ | 真实 `calcDamage`，非暴击/暴击/期望/分布/计算过程 |
| 多段攻击 | ✅ | 逐段独立随机、停手、明细、暴击统计 |
| 持续伤害 | ✅ | 真实 `StatusSystem.processTurnStart`，逐回合与生命曲线 |
| 治疗 | ✅ | 真实 `calcHeal`，有效/过量/效率 |
| 护盾承伤 | ✅ | 真实 `calcShieldAmount` + 逐次受击序列 |
| 异常状态 | ✅ | 理论概率、实测成功率、抵抗/免疫、时间轴、控制保护 |
| 增益减益 | ✅ | 真实 `getEffectiveModifiers` + `computeHeroRuntimeModifiers` |
| 职业资源 | ✅ | 真实 `gain/consumeResource`、`gain/consumeEp` |
| 角色与技能树 | ✅ | 12 角色、等级、技能等级、技能树查看/开发者强制加点、装备只读 |
| 完整战斗 | ✅ | 隔离引擎 + `CombatSystem`，开始/单步 +5/+1/停止/跑满 |
| 战斗日志 | ✅ | `CombatRecorder` 订阅 EventBus，筛选、TXT/CSV 导出 |
| A/B 对比 | ✅ | 双角色/等级/技能、同目标同种子、绝对值/百分比 |
| 随机模拟 | ✅ | 固定种子、1/100/1000/10000、统计指标 |
| 属性曲线 | ✅ | 单属性扫描、边际收益、暴击×爆伤热力图 |
| 双变量热力图 | ✅ | 任意注册属性作为 X/Y 轴；内置范围按属性类型自动选择 |
| 测试预设 | ✅ | 独立 localStorage key，保存/加载/导入/导出 |
| 数据导出 | ✅ | JSON 结果、TXT 日志、CSV 事件 |
| 自动化测试 | ✅ | `scripts/verify-combat-lab.js` 23 项 |
| 桌面入口 | ✅ | 桌面开发者导航新增 `🧪 Combat Lab` |
| 元素系统 | ⚠️ | 只读展示标签/附着基础；元素反应明确未启用 |
| 移动端 | ✅ | 纵向单列，402×874 无横向溢出 |

---

## 2. 新增文件

```text
dev/
  combat-lab.html
  combat-lab/
    main.js
    CombatLab.js
    TestStateFactory.js
    SimulationRunner.js
    CombatRecorder.js
    Statistics.js
    PresetManager.js
    styles.css
scripts/
  verify-combat-lab.js
COMBAT_LAB_PLAN.md
COMBAT_LAB.md
COMBAT_LAB_REPORT.md
docs/
  assets/screenshots/combat-lab/
    combat-lab-damage.png
    combat-lab-battle.png
    combat-lab-mobile.png
    combat-lab-status.png
    combat-lab-curve.png
```

## 3. 修改文件

| 文件 | 修改 |
|---|---|
| `src/data/formulas.js` | `calcDamage` 增加 `breakdown` 返回；`calcHeal` 增加 `breakdown`；新增 `calcShieldAmount` 纯函数 |
| `src/systems/BattleEffects.js` | 护盾计算改为调用 `calcShieldAmount`（行为不变） |
| `index.html` | 桌面开发者导航新增 Combat Lab 外链 |
| `package.json` | 版本 8.0.3 |
| `CHANGELOG.md` | v8.0.3 记录 |
| `docs/SYSTEMS.md` | 追加 V8.0 与 Combat Lab 章节 |
| `README.md` | 增加 Combat Lab 入口与数据隔离说明 |

> `calcDamage/calcHeal` 的数值逻辑未改变，仅增加返回字段；`calcShieldAmount` 是从 `BattleEffects` 原样提取的纯函数。

---

## 4. 复用的真实游戏接口

- `engine.stats.getHeroStats / getHeroBreakdown / getEquippedActiveSkills / getEquippedUltimateSkill / getCorePassiveSkill`
- `getEffectiveSkillForHero(hero, baseSkill)`
- `calcDamage / calcHeal / calcMitigation / DAMAGE_SCALE`
- `StatusSystem.applyStatus / processTurnStart / processTurnEnd / getEffectiveModifiers / getUnitStatusSnapshots`
- `calcStatusApplyChance / calcControlDuration`
- `getResourceConfig / gainResource / consumeResource / gainEp / consumeEp / canConsumeResource / canConsumeEp`
- `computeHeroRuntimeModifiers`
- `GameEngine.startBattle / CombatSystem.update / heroRuntime / heroMeters`
- `EventBus` 战斗/状态/护盾/资源事件

---

## 5. 未支持 / 限制

1. **元素反应未实现**：只显示元素标签与附着基础；页面不产生反应伤害、不消耗附着。
2. **装备修改**：角色页只读展示装备；没有装备生成/换装（属 V9.0）。
3. **目标状态编辑器**：没有逐状态勾选；状态模块单独模拟。
4. **A/B 只比较直接伤害**：未综合治疗/承伤/控制覆盖率排名。
6. **状态模拟 10000 次**：主线程同步/分批；无取消按钮（10000 次实测约 86ms，暂可接受）。
7. **完整战斗**：是引擎战斗循环的隔离运行，不是 V10 关卡奖励结算；最大行动数用于防无限。
8. **开发者强制加点**：技能树 +/− 不校验点数/前置，仅隔离实例生效。
9. **`verify-v7.js` 基线失败**：见第 7 节。

---

## 6. 实际测试命令与结果

### 6.1 Combat Lab 自动化

```bash
node scripts/verify-combat-lab.js
```

结果：**通过 23，失败 0**。

覆盖：

- 数据隔离（两实例互不影响、不写 localStorage、重算只影响本实例）
- 公式一致性（伤害/治疗/护盾与正式函数一致）
- 可复现（同种子相同、不同种子不同）
- 状态理论概率与实测有限
- DoT 真实结算、生命不为负
- 边界（零攻击保底、高防御、暴击钳制、目标死亡停手）
- 资源不为负/不超上限/EP 0..100
- 真实战斗不写正式资源、生命无 NaN
- 技能等级改变有效倍率

### 6.2 现有回归

```bash
node scripts/verify-v7.js
```

结果：**通过 63，失败 2**。

失败项：

1. `CSV 表数量 = 29 — 实际 31`（V8 新增导出表，旧断言未同步）
2. `角色库满时抽卡拒绝`（V8 角色库/抽卡入口变化，旧断言未同步）

这两项在 Combat Lab 改动前即存在，与本次公式提取/UI 无关；未擅自修改旧测试或玩法。

### 6.3 浏览器验收

- 桌面 1440×1000：13 个模块全部渲染，`Runtime.exceptionThrown = 0`。
- 完整战斗：默认队伍 Stage 30，40 行动 / 112 事件；英雄 HP 无 NaN。
- 单步：开始 → 单步 +5 → 行动 0→5；+1 → 1；停止后会话结束。
- 移动端 402×874：`scrollWidth/innerWidth = 402/402`，无横向溢出；模块导航横向滚动。

### 6.4 性能实测（Node，v8.0.2）

| 测试 | 耗时 |
|---|---|
| 10000 次直接伤害 | 8.7 ms |
| 1000 次状态判定 | 12.8 ms |
| 10000 次状态判定 | 86.5 ms |
| 8 回合 DoT | 0.6 ms |
| 40 行动完整战斗 | 16.1 ms |

页面无长任务阻塞；10000 次状态模拟仍在主线程，但实测低于 100ms。

---

## 7. 已知问题

1. **V8.0 基线回归 2 项失败**：`verify-v7.js` 的 CSV 数量与抽卡满库断言已过期；建议后续单独更新测试预期，不在本工具任务中改动。
2. `runDamage` 的“理论期望”按解析公式计算，实测均值受随机浮动影响，二者会有小差异（属于预期）。
3. 治疗模块未单独模拟 HoT；HoT 需在完整战斗/状态模块观察。
4. 护盾模块的受击序列是固定 1.2×目标物攻，不是敌人 AI。
5. 状态模块的“控制覆盖率”未单列图表，时间轴 + 成功率可间接观察。
6. `CombatRecorder` 的 `parentEventId` 目前为 `null`；按行动/事件类型可追踪，但未建立父子链。
7. 预设导入仅做 schema/类型基础校验，未逐项校验角色/技能/状态 ID（页面加载时会自然回退/禁用）。
8. 页面未使用 Web Worker；10 万次级别模拟需要后续迁移。

---

## 8. 后续扩展建议

- 接入 V9.0 装备随机词条生成/边际收益扫描。
- 将元素附着/反应面板做成能力检测开关；反应未实现前保持禁用。
- 为 A/B 增加治疗、承伤、控制覆盖率、资源利用率并列指标。
- 将 10000+ 次蒙特卡洛迁移到 Web Worker，并加入进度/取消。
- 为 `CombatRecorder` 增加 `parentEventId`（多段/追击/反击/被动触发）。
- 增加逐状态目标编辑器与“当前状态快照导入”。
- 将 Combat Lab 的公式一致性测试接入 CI，并同步更新 `verify-v7.js` 的 V8 基线。

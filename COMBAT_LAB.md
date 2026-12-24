# Combat Lab 使用说明

> 入口：`/dev/combat-lab.html`（开发服务器 `npm run dev` 后访问）
> 版本：v8.2.0 工程 / Combat Lab v1（V8.0.2 引入，工具仍可用）
> 性质：开发者工具，不属于玩家正式玩法，不在移动端玩家导航中提供入口。

---

## 1. 它是什么

Combat Lab 是一个**直接复用正式游戏引擎与公式**的可视化战斗测试台：

- 真实 `GameEngine`（隔离实例）
- 真实 `StatSystem` 面板
- 真实 `calcDamage / calcHeal / calcShieldAmount`
- 真实 `StatusSystem`（异常/控制/DoT/HoT/免疫/抵抗）
- 真实 `BattleEffects` 职业资源与 EP
- 真实 `CombatSystem` 完整战斗
- 真实事件总线 `EventBus`

不复制第二套伤害/治疗/护盾公式；测试结果与正式游戏同源。

---

## 2. 快速开始

```bash
npm run dev
# 浏览器打开
http://127.0.0.1:3000/dev/combat-lab.html
```

桌面网页版（`index.html`）已在 v8.2.0 重构为正式玩家界面，导航不再暴露 Combat Lab；仍可通过上方 `/dev/combat-lab.html` 直链使用。Combat Lab 是开发工具，不属于玩家玩法。

### 第一次测试建议

1. 顶部选择模块「直接伤害」。
2. 左侧保持「真实角色」→ 圣盾骑士，等级 30。
3. 右侧目标选「自定义木桩」，物抗/魔抗设为 500。
4. 点击「重新计算」，查看非暴击/暴击/期望/分布。
5. 切换「异常状态」→ 冻结，观察理论概率与 1000 次实测。
6. 切「完整战斗」→ 开始 → 单步 +5，观察日志与资源。

---

## 3. 界面结构

```text
┌──────────────────────────────────────────────────────────────┐
│ 顶部：预设保存/加载/导入/导出/恢复默认/导出结果              │
├──────────────────────────────────────────────────────────────┤
│ 模块导航：伤害 / 多段 / DoT / 治疗 / 护盾 / 状态 / 增益 ...  │
├───────────────┬──────────────────────────┬───────────────────┤
│ 左：攻击者/技能│ 中：指标、图表、计算过程  │ 右：目标/抗性/状态 │
│ 属性/参数      │ 日志/事件/时间轴          │ 木桩/敌人/Boss     │
├───────────────┴──────────────────────────┴───────────────────┤
│ 底部：事件 / 公式记录                                         │
└──────────────────────────────────────────────────────────────┘
```

移动端自动变为纵向单列；模块导航可横向滚动，页面无横向溢出（402×874 实测）。

---

## 4. 模块说明

| 模块 | 能力 | 真实来源 |
|---|---|---|
| 直接伤害 | 技能/倍率、非暴击/暴击/期望、分布、计算过程、护盾吸收 | `calcDamage` |
| 多段攻击 | 段数、每段独立暴击、停手规则、逐段明细 | `calcDamage` + 循环 |
| 持续伤害 | 灼烧/中毒/流血等 DoT、层数、持续、逐回合、生命曲线 | `StatusSystem.processTurnStart` |
| 治疗 | 即时治疗、有效/过量/效率、治疗拆分 | `calcHeal` |
| 护盾承伤 | 技能护盾、护盾强度、上限、逐次受击 | `calcShieldAmount` |
| 异常状态 | 冻结/眩晕/沉默等、命中/抵抗/免疫、理论 vs 实测、时间轴 | `calcStatusApplyChance` + `StatusSystem` |
| 增益减益 | 多状态叠加、有效修正、属性前后对比、伤害变化 | `StatusSystem.getEffectiveModifiers` + `computeHeroRuntimeModifiers` |
| 职业资源 | 资源/EP 阶梯、技能消耗、终极释放、失败原因 | `BattleEffects` |
| 角色与技能树 | 12 角色、等级、技能等级、技能树、装备只读 | `StatSystem` + `getEffectiveSkillForHero` |
| 完整战斗 | 隔离引擎、真实战斗、开始/单步/停止/跑满、事件日志 | `CombatSystem` + `EventBus` |
| A/B 对比 | 双角色/等级/技能、同目标同种子、差值/百分比 | `calcDamage` |
| 属性曲线 | 单属性扫描、边际收益、任意双属性热力图 | `calcDamage` |
| 战斗日志 | 事件筛选、TXT/CSV 导出 | `CombatRecorder` |

### 尚未提供的能力（明确标记）

- 元素反应：V8 仅提供元素标签与附着基础，**未实现反应**；页面不生成反应伤害。
- 目标当前异常状态可视化编辑：状态模块可以施加/模拟，但目标面板没有逐状态勾选器。
- 装备**修改**：角色页仅只读展示当前装备；装备生成/换装属于 V9.0。
- A/B 目前只比较直接伤害，不综合治疗/承伤/控制排名。
- 曲线热力图支持任意注册属性作为 X/Y 轴，范围按属性类型自动选择；也可手动改单属性范围。
- 大量蒙特卡洛当前为同步分批执行（10000 次级别），不是 Web Worker。

---

## 5. 数据隔离

- 每个测试实例：`new GameEngine({ enablePersistence: false, seed })`。
- 不调用引擎 `start()`，不启动自动战斗/生活循环。
- 不读写正式存档 key `idle_rpg_party_save_v8`。
- 角色修改只发生在隔离 `state.roster/party` 上。
- 预设使用独立 key：`idle_rpg_combat_lab_presets_v1`。
- 关闭页面后正式游戏不受影响。

验证脚本 `scripts/verify-combat-lab.js` 包含隔离断言。

---

## 6. 随机与复现

- 引擎自带 `RNG(seed)`；Combat Lab 的每个测试显示种子输入。
- 同配置 + 同种子 → 同结果（伤害样本逐项相同）。
- 不覆盖 `Math.random`。
- 不同技能会改变随机数消耗顺序，因此 A/B 同种子不保证逐事件一一对应。

---

## 7. 预设与导出

- 保存预设：顶部输入名称 → 保存预设。
- 加载/导出/导入：JSON；导入会检查 schema 版本、名称、数据类型。
- 导出结果：JSON（游戏版本、模块、时间、种子、配置、结果）。
- 战斗日志：TXT 或 CSV（UTF-8 BOM，Excel 可直接打开）。
- 预设包含：模块、攻击者、目标、技能、种子、次数、测试参数。

---

## 8. 开发者接口

新增模块时复用：

```js
import { calcDamage, calcHeal, calcShieldAmount } from '../../src/data/formulas.js';
import { StatusSystem, calcStatusApplyChance } from '../../src/systems/StatusSystem.js';
import { getEffectiveSkillForHero } from '../../src/data/skillTrees.js';
import { createCharacterEngine } from './TestStateFactory.js';
```

- 不要复制公式；需要新公式时先抽到 `formulas.js`，再让正式 `CombatSystem/BattleEffects` 与 Lab 共用。
- 测试状态必须通过 `TestStateFactory` 创建，禁止直接使用 `window.engine`（正式实例）。
- 新增随机测试必须接受 `seed` 参数，禁止 `Math.random`。
- 新事件追踪优先复用 `EventBus`，不足时增加结构化调试事件，默认关闭。

---

## 9. 限制与已知问题

1. V8.0.2 时期 `verify-v7.js` 曾有 2 个既有失败（CSV 表数量、角色库满抽卡拒绝）；当前版本已修复，`verify-v7.js` 66/66 通过。
2. 状态模块的 10000 次模拟目前在主线程分批执行，可能短暂卡顿；没有取消按钮。
3. 完整战斗的最大行动数是硬上限，用于防止无限循环；不是完整 V10 关卡结算。
4. 治疗模块只测即时治疗；HoT 需在完整战斗或 DoT 状态中观察。
5. 护盾承伤使用固定 1.2×目标物攻受击序列，不是完整敌人 AI。
6. 角色页面的技能树「强制加点」是开发者模式，不检查点数/前置；正式游戏仍受真实引擎限制。
7. 目标面板不支持逐条状态编辑；状态模块单独模拟。

---

## 10. 相关文档

- 开发计划：`COMBAT_LAB_PLAN.md`
- 开发报告：`COMBAT_LAB_REPORT.md`
- 文档中心：`docs/README.md`
- 当前系统总览：`docs/SYSTEMS.md`
- 回归：`node scripts/verify-combat-lab.js`、`node scripts/verify-v7.js`

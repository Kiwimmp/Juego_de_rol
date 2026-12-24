# 统一战斗属性注册表文档 (`COMBAT_STATS.md`)

> **时效说明（2026-12-25）**：本文为 V8.0 引入扩展战斗属性时的基线设计，字段定义仍适用；当前实际属性以 `src/data/combatStats.js` 为准。旧 `talentRanks` 技能树现已停用（数据留存、不可加点），扩展属性当前主要来自角色模板、核心被动、装备/宝石与临时状态；现行系统见 [docs/SYSTEMS.md](docs/SYSTEMS.md)，文档入口见 [docs/README.md](docs/README.md)。

> 源码位置：[src/data/combatStats.js](src/data/combatStats.js) · [src/systems/StatSystem.js](src/systems/StatSystem.js)
> 导出数据表：`exports/csv/31_combat_stats.csv` · `exports/json/31_combat_stats.json`
> 适用版本：**V8.0（正式注册接入） · V9.0（装备词条扩展预留）**

---

## 1. 设计目标

1. 将全部基础战斗属性与 **14 项 V8.0 扩展战斗属性**统一纳入 `COMBAT_STATS_REGISTRY` 数据注册表；
2. 每项属性声明 `id`、`name`、`defaultValue`、`valueType`、`min`、`max`、`stackMode`、`displayFormat`、`category`、`isExtended`；
3. `StatSystem` 直接读取注册表执行初始化、修正叠加（`flat` / `pct` / `mult`）与边界钳制，**严禁为未来装备词条重复编写独立属性分支**；
4. 所有 14 项扩展属性默认值为 `0`，确保不改变旧物理/法术伤害与治疗公式基线；**本版本不加入装备随机词条池 (`AFFIX_POOL`)**。

---

## 2. V8.0 新增 14 项扩展战斗属性注册表

| 属性 ID | 中文名称 | 默认值 | 数值类型 | 最小值 | 最大值 | 显示格式 | 分类 | 当前 V8.0 生效点 |
|---|---|---:|---|---:|---:|---|---|---|
| `effectHit` | 效果命中 | `0` | `percent` | `0` | `1.50` | `pct1` | `status` | `StatusSystem.calcStatusApplyChance` |
| `effectResist` | 效果抵抗 | `0` | `percent` | `0` | `0.85` | `pct1` | `status` | `StatusSystem.calcStatusApplyChance` |
| `controlPower` | 控制强度 | `0` | `percent` | `0` | `1.50` | `pct1` | `control` | `StatusSystem.calcStatusApplyChance`（控制类） |
| `controlResist` | 控制抗性 | `0` | `percent` | `0` | `0.85` | `pct1` | `control` | `StatusSystem.calcStatusApplyChance`（控制类） |
| `controlDurationBonus` | 控制时间加成 | `0` | `percent` | `0` | `1.00` | `pct1` | `control` | `StatusSystem.calcControlDuration`（离散阈值） |
| `controlDurationReduction` | 控制时间减免 | `0` | `percent` | `0` | `0.75` | `pct1` | `control` | `StatusSystem.calcControlDuration` |
| `dotDamageBonus` | 持续伤害加成 | `0` | `percent` | `0` | `2.00` | `pct1` | `status` | `StatusSystem.processTurnStart`（DoT）与灼烧引爆 |
| `dotDamageReduction` | 持续伤害减免 | `0` | `percent` | `0` | `0.75` | `pct1` | `status` | `StatusSystem.processTurnStart`（承受 DoT） |
| `debuffPower` | 减益强度 | `0` | `percent` | `0` | `1.00` | `pct1` | `buff_debuff` | `StatusSystem.calcEffectiveDebuffValue` |
| `debuffResist` | 减益抗性 | `0` | `percent` | `0` | `0.75` | `pct1` | `buff_debuff` | `StatusSystem.calcEffectiveDebuffValue` |
| `buffPower` | 增益强度 | `0` | `percent` | `0` | `1.00` | `pct1` | `buff_debuff` | `StatusSystem.calcEffectiveBuffValue` |
| `buffDurationBonus` | 增益时间加成 | `0` | `percent` | `0` | `1.00` | `pct1` | `buff_debuff` | `StatusSystem.calcEffectiveBuffDuration` |
| `shieldPower` | 护盾强度 | `0` | `percent` | `0` | `1.50` | `pct1` | `sustain` | `CombatSystem._applyHeroShieldValue` |
| `hotPower` | 持续治疗加成 | `0` | `percent` | `0` | `1.50` | `pct1` | `sustain` | `CombatSystem._beginHeroTurn`（HoT）与生命绽放 |

---

## 3. 属性来源与 V9.0 装备扩展接口说明

- **当前 V8.0 来源**：角色静态模板 `extendedStats`（可选）、固定核心被动 `modifiers`、技能树节点（`stat_modifier` / `control_power` / `control_resist` / `dot_multiplier` / `hot_multiplier` / `debuff_strength` / `buff_strength`）、战斗中临时状态（如战歌吟游者 `resist_up`）。
- **V9.0 装备词条对接方式（已预留，未启用）**：
  - V9.0 只需在装备部位基础属性或 `AFFIX_POOL` 中直接添加 `{ stat: 'effectHit', mode: 'flat', value: ... }` 等标准 modifier；
  - `StatSystem._computeHero` 会自动识别并在 `COMBAT_STATS_REGISTRY` 中完成聚合与上下限钳制，无需修改核心属性计算代码；
  - 装备条件触发词条（如「施加灼烧时回复 EP」「抵抗控制时获得护盾」「护盾破碎时反击」）可直接订阅 `EventBus` 上已广播的 10 项状态/控制/护盾事件（详见 [STATUS_SYSTEM.md](STATUS_SYSTEM.md)）。

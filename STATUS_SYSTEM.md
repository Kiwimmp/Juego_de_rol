# 通用异常状态系统设计文档 (`STATUS_SYSTEM.md`)

> **时效说明（2026-12-25）**：本文主体为 **V8.0 基线**（27 项状态）的设计；当前 `src/data/statusEffects.js` 共 **32 项**，在 V8.0 基础上新增 5 项：`weakness`（虚弱，伤害 −35%）、`gunblade_imbalance`（失衡，重装冲锋失手判定）、`imbalance`（失衡，碰撞：造成伤害 −15%、受到伤害 +10%，1 回合）、`shadow_mark`（暗影标记，持续 4 回合、最多 3 层，每层使分身/影子增伤 10%）、`stealth`（隐身，不可被敌方单体选中）。当前状态数值以 `src/data/statusEffects.js` 与 [BATTLE_RULES.md](docs/BATTLE_RULES.md) 为准。
>
> 文档入口：[docs/README.md](docs/README.md) · [现行系统设计](docs/SYSTEMS.md)

> 源码位置：[src/data/statusEffects.js](src/data/statusEffects.js) · [src/systems/StatusSystem.js](src/systems/StatusSystem.js) · [src/core/EventBus.js](src/core/EventBus.js)
> 适用版本：**V8.0（正式实现）**

---

## 1. 架构定位与设计原则

- **单一结算引擎**：我方英雄与敌方单位共享同一个 `CombatSystem.statusSystem` 实例，不建立重复结算管线。
- **静动分离**：所有状态定义冻结存放在 `STATUS_EFFECTS`，运行时实例由 `StatusSystem` 独立管理（`Map<unitId, StatusInstance[]>`），严禁修改静态配置。
- **只读快照**：UI 仅通过 `GameEngine.getSnapshot()` 中的 `statuses` 只读数组渲染状态徽章与剩余回合，禁止直接改写运行时状态实例。

---

## 2. 8 大效果分类与 5 种叠加策略

- **效果分类 (`STATUS_CATEGORIES`)**：`buff`、`debuff`、`hard_control`、`soft_control`、`dot`、`hot`、`elemental_aura`、`special`（支持多 `tags` 与 `element` 标注）。
- **叠加策略 (`STACK_POLICIES`，由静态配置决定)**：
  1. `refresh`：保持单实例，取较大剩余回合刷新持续时间；
  2. `stack`：在 `maxStacks`（可受技能树扩展）上限内叠加层数并刷新持续时间与施法者快照；
  3. `replace`：移除旧实例并替换为最新施加实例；
  4. `strongest`：仅当新效果强度 `>=` 现有强度时更新数值，同时刷新持续时间；
  5. `independent`：不同来源独立共存并分别结算。

---

## 3. 完整状态配置表（V8.0 基线 27 项；当前 32 项，新增 5 项见文首）

| statusId | 名称 | 分类 | 元素 | 叠加策略 | 最大层数 | 默认回合 | 基础概率 | 可驱散 | 命中/抗性/控强/控抗 | 核心效果 |
|---|---|---|---|---|---:|---:|---:|---|---|---|
| `freeze` | 冻结 | `hard_control` | `ice` | `refresh` | 1 | 1 | 0.70 | 是 | 效命/效抗/控强/控抗 | 跳过下一次正常行动 |
| `stun` | 眩晕 | `hard_control` | `none` | `refresh` | 1 | 1 | 0.65 | 是 | 效命/效抗/控强/控抗 | 跳过下一次正常行动 |
| `paralysis` | 麻痹 | `soft_control` | `lightning` | `refresh` | 1 | 2 | 0.75 | 是 | 效命/效抗/控强/控抗 | 直接伤害 -20%（不改速度） |
| `silence` | 沉默 | `soft_control` | `none` | `refresh` | 1 | 2 | 0.75 | 是 | 效命/效抗/控强/控抗 | 限制法术/功能主动技能 |
| `disarm` | 缴械 | `soft_control` | `none` | `refresh` | 1 | 2 | 0.75 | 是 | 效命/效抗/控强/控抗 | 限制物理攻击主动技能 |
| `taunt` | 嘲讽 | `soft_control` | `none` | `replace` | 1 | 2 | 0.90 | 是 | 效命/效抗/控强/控抗 | 强制单体攻击锁定施放者 |
| `burn` | 灼烧 | `dot` | `fire` | `stack` | 5 | 3 | 0.85 | 是 | 效命/效抗 | 法术火系 DoT（每层 24% 法伤×`DAMAGE_SCALE`），可蔓延/引爆 |
| `poison` | 中毒 | `dot` | `none` | `stack` | 5 | 3 | 0.85 | 是 | 效命/效抗 | 通用法术 DoT（每层 28% 法伤×`DAMAGE_SCALE`） |
| `bleed` | 流血 | `dot` | `none` | `stack` | 5 | 3 | 0.80 | 是 | 效命/效抗 | 物理 DoT（每层 30% 物攻×`DAMAGE_SCALE`） |
| `grievous_wound` | 重伤 | `debuff` | `none` | `strongest` | 1 | 2 | 0.85 | 是 | 效命/效抗 | 受治疗效果降低 40% |
| `atk_down` | 攻击削弱 | `debuff` | `none` | `strongest` | 1 | 2 | 0.90 | 是 | 效命/效抗 | 物理与魔法攻击降低 |
| `def_down` | 防御削弱 | `debuff` | `none` | `strongest` | 1 | 2 | 0.90 | 是 | 效命/效抗 | 物理防御降低 |
| `magic_def_down` | 魔抗削弱 | `debuff` | `none` | `strongest` | 1 | 2 | 0.90 | 是 | 效命/效抗 | 魔法防御降低 |
| `vulnerability` | 易伤 | `debuff` | `none` | `strongest` | 1 | 2 | 0.90 | 是 | 效命/效抗 | 受到的所有伤害提高 |
| `dmg_dealt_down` | 伤害削弱 | `debuff` | `none` | `strongest` | 1 | 2 | 0.90 | 是 | 效命/效抗 | 造成的伤害降低 |
| `wet` | 潮湿 | `elemental_aura` | `water` | `refresh` | 1 | 3 | 1.00 | 是 | 否（附着） | 水元素附着（预留反应接口） |
| `frost` | 寒霜 | `elemental_aura` | `ice` | `stack` | 3 | 3 | 1.00 | 是 | 否（附着） | 冰元素附着（供冰封术/冰晶爆裂消耗） |
| `heal_over_time` | 持续治疗 | `hot` | `none` | `refresh` | 1 | 3 | 1.00 | 否 | 否（友方） | 回合开始结算 HoT，支持扩散/绽放/延长 |
| `hunting_mark` | 猎杀标记 | `special` | `none` | `replace` | 1 | 3 | 1.00 | 是 | 否（职业机制） | 影刃刺客攻击标记目标增伤 +12% 且额外产杀意 |
| `hard_control_protection` | 控场保护 | `special` | `none` | `refresh` | 1 | 1 | 1.00 | 否 | 否（保护） | 免疫 `hard_control` 防止无限连控 |
| `atk_up` | 攻击提升 | `buff` | `none` | `strongest` | 1 | 3 | 1.00 | 是 | 否（友方） | 提高物攻/法伤 |
| `def_up` | 防御提升 | `buff` | `none` | `strongest` | 1 | 3 | 1.00 | 是 | 否（友方） | 提高物抗/魔抗 |
| `crit_up` | 暴击提升 | `buff` | `none` | `strongest` | 1 | 3 | 1.00 | 是 | 否（友方） | 提高暴击率 |
| `dmg_reduction_up` | 伤害减免 | `buff` | `none` | `strongest` | 1 | 2 | 1.00 | 是 | 否（友方） | 提高伤害减免 |
| `dmg_amp_up` | 伤害增幅 | `buff` | `none` | `strongest` | 1 | 2 | 1.00 | 是 | 否（友方） | 提高造成伤害（支持 `consumeOnAttack`） |
| `heal_received_up` | 受疗提升 | `buff` | `none` | `strongest` | 1 | 3 | 1.00 | 是 | 否（友方） | 提高受到的治疗量 |
| `resist_up` | 抗性守护 | `buff` | `none` | `strongest` | 1 | 3 | 1.00 | 是 | 否（友方） | 提高效果抵抗与控制抗性 |

---

## 4. 等速 CTB 10 步回合生命周期

1. 检查单位存活；
2. `processTurnStart()` 结算持续伤害（DoT）与持续治疗（HoT），使用实例内施法者属性快照（来源死亡仍正常结算）；
3. 再次检查存活（DoT 击杀立即中止行动）；
4. 技能冷却 `-1` 与周期护栏重置；
5. 判断硬控制（`freeze` / `stun`）；
6. 若被硬控则跳过正常行动（输出 `actionType: 'skipped'`，普通/精英单位自动获得 1 回合 `hard_control_protection`）；否则受 `silence` / `disarm` / `taunt` 合法性约束执行行动；
7. 处理行动结束被动与 `consumeOnAttack` 增益清理；
8. `processTurnEnd()` 更新该单位状态持续时间（带有 `justApplied` 标记的本回合新施加状态仅清除标记，不提前扣回合）；
9. 移除已到期状态（`remainingTurns <= 0`）；
10. 广播 `STATUS_EXPIRE` / `STATUS_REMOVE` 与 `COMBAT_TURN`。

---

## 5. 命中、控制时长与防无限控规则

- **普通异常状态命中**：`clamp(baseChance * (1 + effectHit) * (1 - effectResist), 0, 1)`
- **控制状态命中**：`clamp(baseChance * (1 + effectHit) * (1 + controlPower) * (1 - effectResist) * (1 - controlResist), 0, 1)`
- **离散控制时长公式**：`clamp(Math.max(1, Math.floor(baseDuration * (1 + controlDurationBonus) * (1 - controlDurationReduction) + 1e-6)), 1, cap)`
  - 硬控全局上限 `MAX_HARD_CONTROL_DURATION = 2` 回合，软控上限 `3` 回合；少量 `+20%~+50%` 加成不会把 1 回合冻结直接翻倍为 2 回合。
- **结果精准区分**：`applied` / `failed_roll` / `resisted` / `immune` / `invalid_target`。
- **Boss 与精英规则**：普通敌人跳过行动后获 1 回合硬控保护；精英默认 `effectResist=0.15 / controlResist=0.35`；Boss 默认 `effectResist=0.20 / controlResist=0.50` 且 `statusImmunities=['freeze','stun']`（仍可受减益/附着/DoT，无 Boss 韧性条）。

---

## 6. 公共 API 与 V9.0 装备扩展事件钩子

- **StatusSystem API**：`applyStatus`、`removeStatus`、`hasStatus`、`getStatus`、`getStatuses`、`getStatusStacks`、`consumeStatusStacks`、`refreshStatus`、`dispelStatuses`、`spreadStatuses`、`processTurnStart`、`processTurnEnd`、`clearUnitStatuses`、`clearBattleStatuses`、`getEffectiveModifiers`、`getUnitStatusSnapshots`。
- **10 项 EventBus 标准事件（已广播，供 V9.0 装备触发词条直接订阅）**：
  - `status:apply` (`Events.STATUS_APPLY`)
  - `status:resist` (`Events.STATUS_RESIST`)
  - `status:remove` (`Events.STATUS_REMOVE`)
  - `status:expire` (`Events.STATUS_EXPIRE`)
  - `status:dispel` (`Events.STATUS_DISPEL`)
  - `status:tick` (`Events.STATUS_TICK`)
  - `control:applied` (`Events.CONTROL_APPLIED`)
  - `control:resisted` (`Events.CONTROL_RESISTED`)
  - `shield:applied` (`Events.SHIELD_APPLIED`)
  - `shield:broken` (`Events.SHIELD_BROKEN`)

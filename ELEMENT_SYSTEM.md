# 元素系统底层接口文档 (`ELEMENT_SYSTEM.md`)

> **时效说明（2026-12-25）**：本文为 V8.0 元素标签/反应预留接口的基线设计；当前 `reactionsEnabled` 仍默认关闭，反应玩法尚未启用。现行战斗规则见 [docs/BATTLE_RULES.md](docs/BATTLE_RULES.md)，系统总览见 [docs/SYSTEMS.md](docs/SYSTEMS.md)。

> 源码位置：[src/data/elements.js](src/data/elements.js)
> 适用版本：**V8.0 基线（底层标签与接口预留 · 元素反应未启用）**；当前 v8.2.0 沿用

---

## 1. 元素定义与伤害类型正交原则

V8.0 支持 5 种元素标签（`ELEMENTS`）：

| elementId | 名称 | 关联附着状态 | 归属职业 |
|---|---|---|---|
| `none` | 无元素 | 无 | 圣盾骑士、莽荒巨像、暗影刺客、铳刃舞者、生命祭司、圣光主教、诅咒术士、战歌吟游者 |
| `ice` | 冰霜 | `frost`（寒霜，可叠 3 层） | 冰霜法师 |
| `fire` | 烈焰 | `burn`（灼烧，可叠 5 层） | 烈焰法师 |
| `lightning` | 雷霆 | 无（雷系标签 + `paralysis` 麻痹） | 雷霆法师 |
| `water` | 潮汐 | `wet`（潮湿，1 层刷新） | 潮汐法师 |

- **正交独立**：`element` 与 `damageType`（`physical` / `magic`）完全独立。当前版本继续沿用现有物理与法术伤害公式，**不新增元素抗性伤害计算**。
- **附着与异常分离**：`frost` 与 `wet` 属于 `elemental_aura` 分类；`burn` 同时携带 `dot` 与 `elemental_aura` 标签；单个技能可独立施加异常状态与元素附着（例如冰霜法师的寒霜技能、潮汐法师的潮湿技能均可在施加附着的同时附加减益）。
- **职业内部联动不等于元素反应**：冰霜法师的「消耗寒霜尝试冻结 / 冰晶爆裂」与烈焰法师的「灼烧蔓延 / 爆炎引爆」均为职业内部机制，可在元素反应关闭态独立完整运行。

---

## 2. 全局开关与预留反应处理器

```js
export const ELEMENT_CONFIG = {
  reactionsEnabled: false,
};

export function resolveElementReaction({
  source,
  target,
  incomingElement,
  actionContext,
})
```

### V8.0 关闭态严格契约（已纳入自动化测试 `verify-v8.js` 17.8）
当 `ELEMENT_CONFIG.reactionsEnabled === false` 时：
1. 返回 `{ triggered: false, reactionId: null, incomingElement, bonusDamage: 0, consumedAuras: [], appliedStatuses: [], reason: 'reactions_disabled' }`；
2. **不产生任何额外伤害**；
3. **不消耗目标身上的 `frost` / `burn` / `wet` 附着层数**；
4. **不自动生成任何新异常状态**；
5. **不改变技能原有伤害、职业资源、EP 或战斗统计**。

### 未来扩展方向（计划于 V9.0 装备重构后的独立版本）
开启 `ELEMENT_CONFIG.reactionsEnabled = true` 后，可在 `resolveElementReaction()` 内统一接入融化（`fire + frost`）、蒸发（`fire + wet`）、感电（`lightning + wet`）、冻结（`ice + wet`）等跨元素反应公式，无需改动全部技能的基础调用管线。

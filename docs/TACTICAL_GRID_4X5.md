> 历史版本。当前棋盘和重制流派请查阅[现行战斗规则](BATTLE_RULES.md)。

# 4×5 轻战棋与轻位移设计（历史 v8.1.0）

> **现行棋盘（v8.2.0）**：**6 行 × 5 列**（行 0–5、列 0–4；我方 4–5 行、敌方 0–1 行、中立 2–3 行；我方朝上、敌方朝下），并加入地形、烟雾、分身与 18 条流派。详见 [BATTLE_RULES.md](BATTLE_RULES.md) 与 [SYSTEMS.md](SYSTEMS.md#53-范围位移与碰撞)。
> 本文的 4×5、旧目标类型与旧技能示例仅作历史设计追溯。

> 目标：在不破坏既有 9 格布阵/阵型加成、12 英雄技能与存档结构的前提下，把战斗站位从「布阵槽位」升级为共享的 4×5 战棋棋盘，并提供可选的免费轻移动、技能范围标准化、击退/拉拽/冲锋/换位与碰撞反馈。

## 1. 为什么保留 9 格布阵

`FORMATION_SLOTS`（9 格）继续表示**战斗外的编队与阵型加成**（`src/data/classes.js`）。`GRID_SIZE=9` 同时被存档迁移、塔/布阵 UI 与旧测试依赖。

战斗中的实际站位改为运行时坐标 `gridRow/gridCol/facing`：

- 布阵槽位 `slotIndex` → 4×5 的初始格（`BattleGrid.pickAllyInitialCell`），保留 slot 的阵型属性倍率与数据库字段；
- 敌方保留旧 `gridIndex/formation` 作为阵型/兼容字段，同时获得唯一 `gridRow/gridCol`；
- 坐标不写入 `state.party.slots`、不进入存档；每次 `spawnWave` 重新落位，避免旧档/塔临时换位被污染。

## 2. 坐标系与初始布阵

```
         col0  col1  col2       col3  col4
row0   [ 我方 ][ 我方 ][ 中立 ][ 敌方 ][ 敌方 ]
row1   [ 我方 ][ 我方 ][ 中立 ][ 敌方 ][ 敌方 ]
row2   [ 我方 ][ 我方 ][ 中立 ][ 敌方 ][ 敌方 ]
row3   [ 我方 ][ 我方 ][ 中立 ][ 敌方 ][ 敌方 ]
```

- `row 0→3` 从上到下，`col 0→4` 从左到右；一格同一时间最多 1 个存活单位。
- 我方初始 `col 0..1`，中立 `col 2` 开局为空，敌方初始 `col 3..4`。
- 我方 `facing=+1`（向右），敌方 `facing=-1`（向左）。所有形状、位移向量与「正面/身后」都使用这一套朝向。
- 我方 4 个初始槽位按 `slotIndex` 的偏好落位，并在 zone 内回退；6 人满编可唯一占 8 格。敌方按职业/队长偏好落位（治疗/后排靠 col4，坦克/前排靠 col3），并保持旧 UI/测试所依赖的 `gridIndex` 唯一 0..8 不变。

**单位数据约定**

| 位置 | 持有字段 |
|---|---|
| 敌方对象 `combat.enemies[i]` | `gridRow`, `gridCol`, `facing`, `moveUsed`（旧 `gridIndex/formation` 保留） |
| 我方运行时 `combat.heroRuntime[heroId]` | `gridRow`, `gridCol`, `facing`, `moveUsed`（`_ensureRuntime` 默认值） |
| `GameEngine.getSnapshot().grid` | `{rows:4, cols:5, allyCols:[0,1], neutralCol:2, enemyCols:[3,4], units:[{side,id,row,col,facing}], movableCells, events, revision}` |
| `snapshot.tactical` | `{turnPhase:'idle'|'move'|'action', activeHeroId, moveUsed, movableCells, canMove}` |
| `activeSlots[i]` / `enemies[i]` 快照 | 追加 `gridRow/gridCol/facing`，我方另有 `moveUsed` |

## 3. 轻移动

### 3.1 规则

- 每个单位**自己回合**有 1 次免费移动：向上下左右相邻的**空格**移动 1 格；也可以原地不动。
- 移动是**行动前**的可选步骤，不结束回合/不推进 CTB。
- 每回合开始重置 `moveUsed=false`（`_beginHeroTurn` / 敌方回合开始）。
- 直接执行攻击/技能即视为放弃本回合移动；每回合只能移动 1 次。
- 被硬控制跳过回合时不移动（`moveUsed` 置为 true）。

### 3.2 手动流程

1. `_shouldPauseForPlayer` 返回 true → `awaitingPlayerAction=true`，`turnPhase='move'`，快照亮起蓝色相邻空格。
2. 玩家点蓝格 → `engine.moveActiveHero(row,col)` → `CombatSystem.performPlayerMove`：
   - 校验当前是我方回合、手动模式、格子相邻且为空、未移动过；
   - `moveUnit` 写回坐标、`rt.moveUsed=true`、记录 `gridEvents`；
   - **不结束回合**，`awaitingPlayerAction` 保持 true，`turnPhase` 变为 `action`。
3. 玩家直接点技能/普攻/防御/蓄力 → `performPlayerAction`；若尚未移动则直接标记 `moveUsed=true`（放弃移动）。
4. `performPlayerAction('__auto__')`：先让 AI 尝试自动移动，再按原 AI 计划行动。

未进入手动暂停（自动/半自动非暂停时）走自动路径，不显示蓝格。

### 3.3 自动/敌方移动

- 我方近战（`CLASSES.roleGroup` 为 `tank/dps` 且 `CHARACTERS.damageType==='physical'`）：向当前选定/加权目标缩短曼哈顿距离 1 格；已相邻或无法缩短则原地。
- 敌方物理近战（非 `healer/support`）：向当前目标（嘲讽来源优先）缩短 1 格；远程/治疗/辅助原地。
- 只从 `getMovableCells`（相邻空格）中选格；不穿人、不叠格。
- 位置变化通过 `COMBAT_GRID_MOVE` 事件与 `grid.events` 暴露给 UI。

## 4. 范围标准化

### 4.1 标准形状

`shapeCells(shape, center, { facing, steps, sameRow })` 为纯函数：

| `gridShape` | 定义 | 说明 |
|---|---|---|
| `single` | 目标格 | 单体 |
| `cross` | 目标格 + 上下左右 4 格（曼哈顿≤1） | 十字 |
| `square` | 目标 3×3（切比雪夫≤1） | 九宫格，边界自动裁切 |
| `row` | 目标所在整行 5 格 | 整行 |
| `column` | 目标所在整列 4 格 | 整列 |
| `front` | 以施法者为原点，朝向前方 `steps` 格 | `sameRow:false` 时取前方 `steps` 列的整列带 |
| `behind` | 以施法者为原点，朝向后方 `steps` 格 | 例：`sk_a4` 骑士援护保护身后同行队友 |
| `all` | 目标侧全体存活单位 | 全敌/全友 |
| `front_column` | 目标侧最靠近施法者的一列 | 旧 `front_row` 的默认新语义 |
| `back_column_single` | 目标侧最远列的一个单位 | 旧 `back_row_single` 的新语义 |

所有范围都**从网格坐标计算**；旧 `formation.row/lane` 不再参与范围判定。

### 4.2 旧 `targetType` → 新形状

| 旧目标 | 默认新形状 | 当前技能示例 |
|---|---|---|
| `single_enemy` | `single` | 普攻、盾牌打击 |
| `all_enemies` | `all` | 挑衅、圣光裁决 |
| `front_row` + `row_damage` 标签 | `row`（整行） | 地狱之火、深海漩涡 |
| `front_row`（其他） | `front_column`（敌方前排整列） | 战吼（另见覆盖） |
| `back_row_single` | `back_column_single` | 背刺、无影绝杀 |
| `same_column` | `column`（整列） | 贯穿连击、水流贯穿 |
| `chain_enemies` | `square`（3×3 弹射） | 连锁闪电 |
| 友方 `lowest_ally/single_ally/...` | 原有选人逻辑 | 治疗、援护、护盾 |

### 4.3 技能级覆盖（`BattleGrid.SKILL_GRID_SHAPES`）

| 技能 | 覆盖 | 语义 |
|---|---|---|
| `sk_i2` 震地猛击 | `cross` | 目标及其上下左右 |
| `tm_a2` 连锁闪电 | `square` | 目标周围 3×3 |
| `bg_a2` 战吼 | `front`（`steps:2`, `sameRow:false`，回退 `front_column`） | 前方两列；无目标时回退敌方前排整列 |
| `sk_a4` 骑士援护 | `behind`（`steps:2`, `sameRow:true`） | 优先身后同行队友；没有则回退常规选人，不空放 |

技能/装备表仍可加 `gridShape / gridSteps / gridSameRow / gridRange`。**`gridRange` 缺省 `Infinity`**，旧技能与直接 `cast()` 测试仍可用任意目标；需要时再逐技能收紧射程（`resolveHeroGridTargets` / `resolveEnemyGridTargets` 会按曼哈顿距离过滤）。

### 4.4 敌方技能

`_tryCastEnemySkill` 的敌对分支统一通过 `resolveEnemyGridTargets`；`all_enemies`、`front_row`、`back_row_single`、`single_enemy` 等全部走网格形状；治疗分支保持原样。敌方 `front_row` 现在命中我方最靠近敌方的整列。

## 5. 强制位移、碰撞与失衡

### 5.1 四种模式（`resolveDisplacement` / `previewDisplacement`）

| 模式 | 被移动者 | 方向 | 技能示例 |
|---|---|---|---|
| `push` 击退 | 目标 | 默认 `away`（施法者→目标延长线） | `sk_a1` 盾牌打击 1 格；`sk_i2` 震地猛击 1 格 |
| `pull` 拉拽 | 目标 | 默认 `toward`（目标→施法者） | `tdm_a6` 深海漩涡 1 格 |
| `charge` 冲锋 | 施法者 | 朝目标方向，最多 `distance` 格 | `sa_a1` 暗影突袭 1 格 |
| `swap` 换位 | 施法者与目标 | 双方交换坐标 | `sa_a3` 背刺 |

方向可按主/副轴自动取主轴（行列差绝对值大者；相同优先水平）；也支持显式 `up/down/left/right/forward/backward/away/toward`。`distance` 限制 0..4。

### 5.2 逐格碰撞

每前进一步依次检查：

1. 下一格越界 → **撞墙**：停在当前格（碰撞前最后一格），`collided.wall=true`。
2. 下一格已有存活单位 → **撞人**：停在当前格，`collided.blocker={side,id,row,col}`。
3. 否则继续下一格。

结果返回：

```js
{
  ok: true,
  mode: 'push',
  moved: [{ side, id, from:{row,col}, to:{row,col} }],
  displaced: { side, id, from, to, steps },
  collided: { side, id, row, col, blocker: {side,id,row,col}|null, wall: boolean } | null,
  path: [{row,col}, ...],
  direction: { dr, dc }
}
```

`dryRun:true` 不改坐标，供瞄准预览使用；`resolveDisplacement` 仅更新坐标，伤害/状态由 `CombatSystem._applyGridCollision` 统一处理。

### 5.3 碰撞伤害与【失衡】

- **固定比例**：`COLLISION_DAMAGE_RATIO = 0.35`。伤害取施法者 `max(ATK, DEF)`（敌方取 `ATK`）的 35%，四舍五入至少 1。英雄侧走既有 `_applyFinalHeroDamage` / 敌方侧走 `_heroDealDamage`（或直接结算），不绕过护盾/减伤/死亡处理。
- 撞墙：仅被位移者受伤 + 失衡。
- 撞人：被位移者与阻挡者**都**受伤 + 失衡。
- **【失衡】`imbalance`**：`src/data/statusEffects.js` 新状态，持续 1 回合；`造成伤害 -15%`、`受到伤害 +10%`；可驱散/可净化；每次碰撞刷新。属于 debuff，不是硬控，因此不会进入冻结/眩晕的强控免疫/保护逻辑。
- 盾骑士旧 WIP 的 `enemy.stagger`（失衡层数 → 眩晕/打断）保留不动；碰撞失衡是通用状态，二者不要混用。
- 碰撞/位移写入 `grid.events`（`kind:'push'|'pull'|'charge'|'swap'`，含 `moved/path/collided/collisionDamage`）并派发 `Events.COMBAT_GRID_MOVE`。

### 5.4 结算时机

英雄技能：`executeSkillEffects` 完成伤害/治疗/资源结算 → `_applySkillGridEffects` 读取 `GRID_SKILL_EFFECTS` 并执行位移/碰撞（`_tryCastHeroSkill`）。敌方技能同理。因位移在伤害之后，若主目标已被击杀则不会对尸体击退；UI 预览中的落点仅按**当前存活单位**计算。

## 6. 接口与文件

| 文件 | 职责 |
|---|---|
| `src/systems/BattleGrid.js` | 常量、形状、初始落位、占位、移动、目标解析、位移/碰撞纯函数、`SKILL_GRID_SHAPES`、`GRID_SKILL_EFFECTS` |
| `src/systems/CombatSystem.js` | 初始化坐标、每回合移动权、手动/自动移动、技能目标接入、碰撞伤害与失衡、`getSkillGridPreview`、`getMovableCells` 快照 |
| `src/systems/BattleEffects.js` | `resolveSkillTargets` 敌对分支统一走 `resolveHeroGridTargets`；友方 `front/behind` 形状支持 |
| `src/systems/KnightCombat.js` | `sk_a4` 骑士援护优先身后同行；无命中回退 |
| `src/GameEngine.js` | `moveActiveHero(row,col)`、`getSkillPreview(skillId,targetUid,allyId)`；快照 `grid/tactical` |
| `src/core/EventBus.js` | `COMBAT_GRID_MOVE` |
| `src/data/statusEffects.js` | 失衡状态 |
| `mobile-ui/index.html`, `mobile-ui/battleView.js`, `mobile-ui/MobileUI.js`, `mobile-ui/mobile.css` | 4×5 共享棋盘、持久单位节点、移动/范围/落点高亮、点击路由、过渡动画、碰撞反馈 |
| `scripts/verify-tactics-grid.js` | 92 项战棋/位移/碰撞/失衡/预览测试 |

### 快照示例

```js
snap.grid = {
  rows: 4, cols: 5, allyCols: [0, 1], neutralCol: 2, enemyCols: [3, 4],
  units: [
    { side: 'enemy', id: 'enemy_1', row: 1, col: 3, facing: -1 },
    { side: 'hero', id: 'hero_1', row: 1, col: 1, facing: 1 },
  ],
  movableCells: [{ row: 0, col: 1 }, { row: 2, col: 1 }, { row: 1, col: 2 }],
  events: [{ seq: 7, kind: 'push', target: { side: 'enemy', id: 'enemy_1' }, collided: {...}, collisionDamage: 410 }],
  revision: 7,
};
```

### 手动移动与预览调用

```js
const snap = engine.getSnapshot();
if (snap.tactical.canMove) {
  const r = engine.moveActiveHero(1, 2); // 不结束回合
}
const preview = engine.getSkillPreview('sk_i2', targetUid);
// preview: { ok, shape, caster, center, cells, areaCells, targets, targetUid, displacement:{path, displaced, collided} }
```

## 7. 移动端交互与动画

- **棋盘**：替换原双 3×3 阵列，`#m-tactics-board` 内含 20 个持久 `.tactic-cell` 按钮 + 敌/我两个绝对定位单位层；坐标统一为 `row0..3 × col0..4`，不再镜像敌方。
- **单位节点**：`enemyRosterSig` 只含身份，不包含坐标；移动时仅更新 CSS `--row/--col`。`.tactic-unit-slot` 的 `left/top` 使用 240ms 缓动transition，保持 `.arena-unit` 原有受击/突刺 transform 动画。
- **状态机**：
  1. 手动暂停且 `moveUsed=false`：`snap.grid.movableCells` → 蓝色呼吸格 + 点击提示；点击调用 `engine.moveActiveHero`。
  2. 点可释放的敌对技能：不立即施放，进入 `_pendingSkillId` 瞄准态；`engine.getSkillPreview` 给出 `cells/areaCells/targets/displacement`；红 = 目标格、黄 = 实际影响格、绿 = 落点、橙 = 碰撞格（含阻挡者所在格，格上有「落点/碰撞」小标签）。
  3. 点另一个敌人只切换 `selectedTargetEnemyUid` 并刷新预览；再点同一敌人执行 `performPlayerAction(skillId, uid)`；点空格/再次点技能取消。
  4. 友方技能沿用原有选人弹窗/`chooseAlly`；自身技能立即执行。
  5. 行动、回合切换、切页会清理瞄准态；`presentationPaused` / 回合进行中不处理棋盘输入。
- **碰撞反馈**：`grid.events` 新事件触发 `.grid-hit`（抖动）与 `.grid-collision`（“碰撞!”飘字）；碰撞格闪亮 `.cell-collision`；伤害数字继续走既有 `COMBAT_HIT` 反馈。
- **无障碍/减动**：`prefers-reduced-motion` 与 `body.reduce-motion` 下禁用棋子滑动、蓝格呼吸和碰撞抖动。

预览态示例（震地猛击的十字范围、红色目标格与绿色/橙色落点提示）：

![4×5 轻战棋移动端预览](assets/screenshots/battle/tactics-board-preview.png)

## 8. 兼容与迁移

- **存档**：坐标、`moveUsed`、`gridEvents` 均为战斗运行时，不写入 `SaveManager`；读档/进塔/新波次重新落位，存档版本无需变化。
- **旧测试/旧 UI**：`verify-v7` 依赖的 `gridIndex` 唯一 0..8 与 `activeSlots.length===9` 不变；`FORMATION_SLOTS`/`GRID_SIZE=9` 不变；`verify-v8` 的目标类型白名单不变。
- **阵型属性**：仍由 `StatSystem` 从 `formation` 计算（`formation` 字段保留）；移动只改战斗坐标，**不**在战斗中改 `state.party.slots`。
- **兼容回退**：`collectUnits` 对缺失坐标的单位使用初始布阵格；`resolveHeroGridTargets` 的 `gridRange` 缺省无限；`sk_a4` 无身后目标自动回退；`bg_a2` 无正面目标回退前方整列；旧 9 格布阵 UI 保持不变。
- **PC 调试台**：`src/ui/DebugUI.js` 的布阵/战斗卡片仍按 9 格展示（开发用旧 UI）；战斗坐标/快照已为 4×5。后续可复用 `renderTacticsArena` 或给调试台加坐标徽标。

## 9. 验证

```bash
node scripts/verify-tactics-grid.js   # 92 项
node scripts/verify-v8.js              # 116/116
node scripts/verify-shield-knight.js   # 110
node scripts/verify-passives.js        # 63
node scripts/verify-combat-lab.js      # 23/23
node scripts/verify-campaign.js
node scripts/verify-assassin.js
```

覆盖点：初始区域/占位、十字/九宫/整行/整列/正面/身后、旧类型映射、手动移动不结束回合、自动/敌方移动、击退撞墙/撞人、拉拽、冲锋、换位、碰撞比例伤害、失衡、敌方撞我方、`sk_a4` 身后援护回退、预览不改状态、失衡快照。

## 10. 后续可扩展

1. 为每个技能标注 `gridRange`（近战 1、远程 2~4）与 `gridShape` 编辑器和详情页文案生成。
2. 敌方技能加位移（`GRID_SKILL_EFFECTS` 支持敌人 ID）与更聪明的 AI：利用十字/九宫/行列选择站位，而不只是接近目标。
3. 地形/障碍/危险格（中立区目标点、掩体）。
4. 用 `gridRevision/gridEvents` 驱动更细的位移轨迹（逐格等待、同时换位、碰撞 bounce）与镜头震动。
5. 将 PC 调试台/旧 9 格布阵预览迁到同一棋盘渲染器。

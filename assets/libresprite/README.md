# LibreSprite 可分层编辑像素素材库 (`assets/libresprite/`)

> 当前同步版本：v8.2.0（2026-12-25）。美术与特效规则见 [docs/BATTLE_RULES.md](../../docs/BATTLE_RULES.md) 与 [docs/SYSTEMS.md](../../docs/SYSTEMS.md) 第 8 节；文档入口见 [docs/README.md](../../docs/README.md)。

本目录存放项目的 **32×32 英雄、装备及其他像素素材**，以及单独尺寸的战斗特效工程，使用本机 **LibreSprite 1.3** 绘制并生成。

## 1. 统一 4 图层结构（方便后续局部修改）

用 LibreSprite 双击打开任意 `.ase` 文件，右侧时间轴均包含以下 **4 个独立图层**：

| 图层索引 | 图层名 | 内容说明 | 修改建议 |
|---|---|---|---|
| Layer 0 | **`Shadow`** | 底部半透明阴影 | 调整阴影大小、透明度或隐藏 |
| Layer 1 | **`Base`** | 角色躯干/主体剪影与基础明暗色 | 改肤色、衣服主色调、体型 |
| Layer 2 | **`Detail`** | 武器、头盔、护盾、宝石高光、特效 | 换武器/头饰、改配色而不破坏身体底稿 |
| Layer 3 | **`Outline`** | 统一 1px 深色像素描边 | 可随时隐藏、改描边色或随轮廓补描 |

## 2. 现行角色与装备

- 12 名英雄的工程与其角色 ID 同名，见 [hero-roster.png](hero-roster.png)。
- [field-preview.png](field-preview.png) 展示莽荒巨像和铳刃舞者。每行从左到右为英雄与三条流派的专武。gear 文件名采用角色 ID 加 _1、_2、_3。
- [shield-bash-preview.png](shield-bash-preview.png) 按行展示 fx/shield-bash.ase 的 24 帧。每帧 112×80，接触点 (56,48)，第 7 帧命中。Shadow 为裂纹，Base 为挥砸弧线和尘烟，Detail 为盾身，Outline 为高光、碎石和星芒。
- 修改工程后，在项目根目录执行下方命令。导出同时更新 PNG、帧表、PixelFX 像素数据和预览图。

    powershell -ExecutionPolicy Bypass -File scripts/export-libresprite.ps1 -Filter "wild_colossus|gunblade_dancer|shield-bash"

如需从头生成盾击工程，先运行 node scripts/prepare-shield-sheet.js，再用 LibreSprite 批处理打开 fx/_timeline.ase 并运行 generate_bash.js。这一步会覆盖手动修改。英雄和专武的生成脚本分别是 generate_heroes.js 和 inventory.js。

### 早期基础模板（历史清单）

- `heroes/`（8 个）：`novice / tank / warrior / assassin / archer / mage / priest / support.ase`
- `enemies/`（6 个）：`vanguard / bruiser / assassin / caster / healer / commander.ase`
- `items/`（5 个）：`weapon / armor / helm / ring / amulet.ase`
- `ui/`（4 个）：`gold / exp / stone / shard.ase`
- `consumables/`（3 个）：`potion / bomb / trap.ase`
- `labyrinth/`（6 个）：`battle / elite / boss / fountain / revive / wagon.ase`
- `preview_all.png`：全部 32 张素材的 4× 放大总览拼图。

## 3. 修改素材后如何一键同步到游戏？

1. 用 **LibreSprite** 直接打开 `assets/libresprite/<分类>/<素材>.ase`，编辑任意图层并保存（`Ctrl+S`）。
2. 在项目根目录执行一键导出脚本：
   ```powershell
   npm run art:export
   ```
   脚本会自动调用 LibreSprite 批处理，将所有 `.ase` 重新合成导出为 32×32 PNG，并同步写入 `assets/pixel/` 与 `assets/sprites/`，刷新浏览器即可看到最新效果！

如需从脚本全量重绘全部初始模板，可执行：
```powershell
npm run art:gen
```

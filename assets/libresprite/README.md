# LibreSprite 可分层编辑像素素材库 (`assets/libresprite/`)

本目录存放项目全部 **32 个 32×32 像素素材的 LibreSprite 原生分层工程文件 (`.ase`)**，使用本机 **LibreSprite 1.3** 绘制并生成。

## 1. 统一 4 图层结构（方便后续局部修改）

用 LibreSprite 双击打开任意 `.ase` 文件，右侧时间轴均包含以下 **4 个独立图层**：

| 图层索引 | 图层名 | 内容说明 | 修改建议 |
|---|---|---|---|
| Layer 0 | **`Shadow`** | 底部半透明阴影 | 调整阴影大小、透明度或隐藏 |
| Layer 1 | **`Base`** | 角色躯干/主体剪影与基础明暗色 | 改肤色、衣服主色调、体型 |
| Layer 2 | **`Detail`** | 武器、头盔、护盾、宝石高光、特效 | 换武器/头饰、改配色而不破坏身体底稿 |
| Layer 3 | **`Outline`** | 统一 1px 深色像素描边 | 可随时隐藏、改描边色或随轮廓补描 |

## 2. 目录清单（共 32 个 `.ase`）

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

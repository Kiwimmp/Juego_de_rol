# 像素立绘（基础人物 & 敌人）

由本机 **LibreSprite 1.3** 通过 JS 脚本逐像素绘制（32×32 PNG，统一 1px 描边）。

生成脚本会同时输出两套：

- `assets/sprites/`（桌面 DebugUI 使用）
- `assets/pixel/heroes|enemies/`（`mobile-ui/` 竖屏 UI 使用，文件名按职业/敌方职业对应）

## 重新生成

```powershell
& "D:\Descargas\libresprite-v1.3-windows-x86_64\libresprite.exe" -b assets/sprites/_base32.png --script assets/pixelart/gen.js
```

- `_base32.png`：32×32 透明底图（脚本以它为画布）
- `assets/pixelart/gen.js`：全部像素绘制逻辑
- `assets/pixelart/preview.py`：生成 6× 预览拼图 `preview.png`

## 文件

| 文件 | 用途 |
|---|---|
| `hero_novice / tank / warrior / assassin / archer / mage / priest / support.png` | 8 个职业的基础人物 |
| `enemy_goblin / wolf / boar / treant / slime / skeleton.png` | 6 种基础敌人 |
| `preview.png` | 6× 放大拼图预览 |

## 游戏内映射

- 英雄：`hero_<classId>.png`（英雄选择、九宫格、战斗卡、角色大卡）
- 敌人：按职业映射 `vanguard→boar，bruiser→goblin，assassin→wolf，arcanist→treant，acolyte→slime，warlord→skeleton`（见 `src/data/heroArt.js`）

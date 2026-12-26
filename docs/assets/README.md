# 文档媒体资源

> 最后同步：2026-12-26 · 从 `docs/` 根目录集中整理。所有路径引用已同步更新。
>
> 返回：[文档中心](../README.md)

## 目录结构

```text
docs/assets/
├── screenshots/
│   ├── battle/        # 战斗界面与选关地图
│   ├── heroes/        # 英雄页、属性、技能树与天赋树
│   ├── equipment/     # 装备仓库、详情与批量操作
│   ├── combat-lab/    # Combat Lab 各模块截图
│   └── ui/            # 属性图标、资源图标与 HUD
├── diagrams/          # 雷达图等 SVG 图表
└── previews/          # 可直接在浏览器打开的交互预览页
```

## 分类内容

| 目录 | 文件 |
|---|---|
| `screenshots/battle/` | `battle-after.png`、`battle-before.png`、`battle-inbattle-before.png`、`battle-map-after.png`、`reward-after.png`、`tactics-board-preview.png` |
| `screenshots/heroes/` | `hero-compact.png`、`hero-layout.png`、`hero-v2.png`、`passive-detail-after.png`、`skilltree-detail.png`、`skilltree-mobile.png`、`tree-402.png`、`tree-after.png` |
| `screenshots/equipment/` | `equip-batch.png`、`equip-detail.png`、`equip-warehouse.png` |
| `screenshots/combat-lab/` | `combat-lab-battle.png`、`combat-lab-curve.png`、`combat-lab-damage.png`、`combat-lab-mobile.png`、`combat-lab-status.png` |
| `screenshots/ui/` | `attribute-alloc.png`、`attribute-icons.png`、`resource-icons-hud.png`、`resource-icons-preview.png` |
| `diagrams/` | `stat-radar-balanced.svg`、`stat-radar-focused.svg` |
| `previews/` | `attribute-icons.html`（图标预览页，复用 `mobile-ui/gameIcons.js`） |

## 使用说明

- 文档中的图片链接统一使用相对路径；移动/重命名图片时，请同步修改对应 Markdown。
- 交互预览页：运行 `npm run dev` 后打开 `http://127.0.0.1:3000/docs/assets/previews/attribute-icons.html`（页面内通过相对路径导入 `mobile-ui/gameIcons.js`）。
- 这些是**文档与验收用截图**；游戏运行时实际使用 `assets/`（根目录）下的像素、LibreSprite 与 PixelFX 资源，二者不要混放。
- 历史文档（如 `docs/archive/SYSTEMS_V8.0.md`、`docs/TACTICAL_GRID_4X5.md`）引用的旧截图也已迁入此处并更新链接。

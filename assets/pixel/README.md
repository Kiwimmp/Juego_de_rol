# Pixel Art Assets

本目录包含 **两类** 32×32 像素素材：

## 1. 本项目手绘（LibreSprite）

- `heroes/`：8 大职业像素立绘（勇者 / 坦克 / 战士 / 刺客 / 射手 / 法师 / 牧师 / 辅助）
- `enemies/`：6 大敌方职业像素怪物（铁卫 / 狂徒 / 刺客 / 法师 / 祭司 / 指挥官）

由本机 **LibreSprite 1.3** 通过 `assets/pixelart/gen.js` 逐像素绘制并导出，
统一 1px 深色描边，32×32 PNG。重新生成命令见 `assets/sprites/README.md`。

## 2. CC0 公共素材（DCSS / RLTiles）

- `items/`：5 大装备槽位像素图标（武器 / 护甲 / 头盔 / 戒指 / 护符）
- `ui/`：核心资源图标（金币 / 经验书 / 强化石 / 英雄碎片）
- `_cc0_original/`：替换前的 CC0 英雄 / 敌人立绘备份（可直接还原）

CC0 来源：https://github.com/crawl/crawl/tree/master/crawl-ref/source/rltiles
完整声明见同目录 `LICENSE-CC0.txt`。

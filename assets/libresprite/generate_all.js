// ============================================================================
// LibreSprite 1.3 全量分层像素素材生成脚本（32×32 · 4 独立可编辑图层）
// ----------------------------------------------------------------------------
// 图层结构（在 LibreSprite 中打开任意 .ase 均可独立开关/修改）：
//   Layer 0: Shadow  — 底部投影（半透明）
//   Layer 1: Base    — 角色躯干/主体剪影与基础明暗
//   Layer 2: Detail  — 武器、护甲、头饰、宝石高光、魔法特效
//   Layer 3: Outline — 自动生成的 1px 统一深色描边
//
// 运行方式：
//   libresprite.exe -b assets/libresprite/_base32_4layers.ase --script assets/libresprite/generate_all.js
// ============================================================================

const W = 32;
const H = 32;
const sprite = app.activeSprite;
const col = app.pixelColor;

const L_SHADOW = 0;
const L_BASE = 1;
const L_DETAIL = 2;
const L_OUTLINE = 3;

const imgs = [
  sprite.layer(L_SHADOW).cel(0).image,
  sprite.layer(L_BASE).cel(0).image,
  sprite.layer(L_DETAIL).cel(0).image,
  sprite.layer(L_OUTLINE).cel(0).image,
];

let curLayer = L_BASE;
function useLayer(idx) { curLayer = idx; }

function put(x, y, c, layerIdx) {
  const xi = x | 0, yi = y | 0;
  if (xi < 0 || yi < 0 || xi >= W || yi >= H) return;
  const target = imgs[layerIdx === undefined ? curLayer : layerIdx];
  target.putPixel(xi, yi, col.rgba(c[0], c[1], c[2], c[3] === undefined ? 255 : c[3]));
}

function rect(x, y, w, h, c, layerIdx) {
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) put(x + i, y + j, c, layerIdx);
  }
}

function ell(cx, cy, rx, ry, c, layerIdx) {
  for (let y = -ry; y <= ry; y++) {
    for (let x = -rx; x <= rx; x++) {
      if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1.04) {
        put(cx + x, cy + y, c, layerIdx);
      }
    }
  }
}

function line(x0, y0, x1, y1, c, thick, layerIdx) {
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0, y = y0;
  const t = thick || 1;
  for (;;) {
    for (let i = 0; i < t; i++) put(x + i, y, c, layerIdx);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
}

function clearAll() {
  const zero = col.rgba(0, 0, 0, 0);
  for (let l = 0; l < 4; l++) {
    const im = imgs[l];
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) im.putPixel(x, y, zero);
    }
  }
  curLayer = L_BASE;
}

function shadow(cx, cy, rx, ry) {
  ell(cx === undefined ? 16 : cx, cy === undefined ? 29 : cy, rx || 8, ry || 2, [16, 12, 28, 125], L_SHADOW);
}

// 统一 1px 描边生成到独立的 Outline 图层（只描 Base + Detail 不透明像素，方便单独隐藏/改色）
function buildOutline(outlineCol) {
  const oc = outlineCol || [22, 18, 32, 255];
  const opaque = new Set();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const a1 = col.rgbaA(imgs[L_BASE].getPixel(x, y));
      const a2 = col.rgbaA(imgs[L_DETAIL].getPixel(x, y));
      if (a1 >= 180 || a2 >= 180) opaque.add(x + ',' + y);
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (opaque.has(x + ',' + y)) continue;
      if (
        opaque.has((x - 1) + ',' + y) ||
        opaque.has((x + 1) + ',' + y) ||
        opaque.has(x + ',' + (y - 1)) ||
        opaque.has(x + ',' + (y + 1))
      ) {
        put(x, y, oc, L_OUTLINE);
      }
    }
  }
}

function exportAsset(asePath, pngPaths, outlineCol) {
  buildOutline(outlineCol);
  sprite.saveAs(asePath);
  for (const p of pngPaths) sprite.saveAs(p);
}

// 通用人形英雄底稿（绘制到 Base 层，方便在 Detail 层自由换装/武器）
function humanoidBase(o) {
  const skin = o.skin || [236, 194, 154];
  const skinD = o.skinD || [198, 148, 110];
  const cloth = o.cloth || [139, 90, 43];
  const clothH = o.clothH || [Math.min(255, cloth[0] + 28), Math.min(255, cloth[1] + 28), Math.min(255, cloth[2] + 28)];
  const clothD = o.clothD || [Math.max(0, cloth[0] - 40), Math.max(0, cloth[1] - 35), Math.max(0, cloth[2] - 30)];
  const boots = o.boots || [62, 46, 36];

  shadow(16, 29, o.shadowRx || 8, 2);
  useLayer(L_BASE);
  // 腿与战靴
  rect(12, 25, 3, 4, boots);
  rect(17, 25, 3, 4, boots);
  rect(11, 28, 4, 2, [34, 26, 24]);
  rect(17, 28, 4, 2, [34, 26, 24]);
  // 躯干与明暗带
  rect(10, 16, 12, 10, cloth);
  rect(11, 17, 5, 6, clothH);
  rect(10, 16, 12, 1, clothD);
  rect(10, 23, 12, 2, clothD);
  rect(15, 23, 2, 2, [235, 190, 70]); // 腰带扣
  // 手臂与手
  rect(8, 17, 2, 7, clothD);
  rect(22, 17, 2, 7, clothD);
  rect(8, 24, 2, 2, skin);
  rect(22, 24, 2, 2, skin);
  // 头部与五官
  ell(16, 9, 5, 5, skin);
  ell(16, 11, 4, 2, skinD);
  put(14, 9, [28, 24, 38]);
  put(18, 9, [28, 24, 38]);
  put(14, 8, [255, 255, 255]);
  put(18, 8, [255, 255, 255]);
}

// ============================================================================
// 1. 8 大我方职业英雄 (assets/libresprite/heroes/*.ase)
// ============================================================================
function heroNovice() {
  humanoidBase({ cloth: [148, 96, 48], clothD: [98, 60, 30], boots: [72, 52, 36] });
  useLayer(L_DETAIL);
  // 棕色碎发 + 红色头带
  ell(16, 5, 5, 3, [104, 68, 42]);
  rect(11, 4, 10, 2, [126, 84, 52]);
  rect(11, 7, 10, 1, [205, 52, 52]);
  // 披肩与新手短剑
  rect(10, 15, 12, 2, [196, 54, 54]);
  line(25, 11, 25, 21, [224, 232, 244]);
  line(24, 12, 24, 21, [175, 188, 204]);
  rect(22, 21, 6, 1, [235, 188, 66]);
  rect(24, 22, 2, 3, [118, 76, 42]);
  exportAsset('assets/libresprite/heroes/novice.ase', ['assets/pixel/heroes/novice.png', 'assets/sprites/hero_novice.png']);
}

function heroTank() {
  humanoidBase({ cloth: [66, 108, 168], clothD: [42, 72, 118], boots: [44, 52, 66], shadowRx: 9 });
  useLayer(L_DETAIL);
  // 骑士重盔 + 金羽冠
  ell(16, 7, 6, 4, [156, 172, 194]);
  rect(11, 6, 10, 2, [204, 216, 232]);
  rect(11, 8, 10, 2, [74, 88, 108]);
  rect(13, 9, 6, 1, [30, 42, 62]);
  rect(14, 1, 4, 4, [59, 130, 246]);
  rect(15, 0, 2, 3, [250, 204, 21]);
  // 塔盾（左手大面积铁盾 + 金十字）
  rect(2, 13, 9, 13, [160, 176, 198]);
  rect(3, 14, 7, 11, [54, 94, 154]);
  rect(2, 13, 9, 1, [226, 234, 244]);
  rect(6, 15, 1, 9, [250, 204, 21]);
  rect(4, 18, 5, 2, [250, 204, 21]);
  // 铁肩甲
  rect(20, 15, 4, 3, [176, 192, 214]);
  exportAsset('assets/libresprite/heroes/tank.ase', ['assets/pixel/heroes/tank.png', 'assets/sprites/hero_tank.png']);
}

function heroWarrior() {
  humanoidBase({ cloth: [188, 34, 34], clothD: [122, 20, 20], boots: [54, 40, 40], shadowRx: 8 });
  useLayer(L_DETAIL);
  // 维京角盔
  ell(16, 6, 6, 4, [132, 144, 160]);
  rect(12, 5, 8, 2, [186, 198, 212]);
  line(10, 5, 7, 1, [242, 238, 224], 2);
  line(21, 5, 24, 1, [242, 238, 224], 2);
  // 尖刺铁肩甲
  rect(8, 15, 4, 3, [156, 168, 184]);
  rect(20, 15, 4, 3, [156, 168, 184]);
  put(8, 14, [224, 232, 240]);
  put(23, 14, [224, 232, 240]);
  // 炽炎巨剑
  rect(24, 3, 2, 15, [228, 236, 246]);
  rect(25, 4, 1, 13, [255, 255, 255]);
  rect(21, 18, 8, 2, [250, 204, 21]);
  rect(24, 20, 2, 4, [96, 62, 34]);
  exportAsset('assets/libresprite/heroes/warrior.ase', ['assets/pixel/heroes/warrior.png', 'assets/sprites/hero_warrior.png']);
}

function heroAssassin() {
  humanoidBase({ cloth: [84, 34, 158], clothD: [48, 18, 96], boots: [32, 24, 44], shadowRx: 7 });
  useLayer(L_DETAIL);
  // 暗影兜帽与面罩
  ell(16, 6, 6, 5, [54, 20, 108]);
  rect(11, 5, 10, 2, [88, 38, 168]);
  rect(11, 10, 10, 3, [28, 18, 48]);
  // 金光双目
  put(14, 9, [250, 212, 42]);
  put(18, 9, [250, 212, 42]);
  // 绯红围巾飘带
  rect(10, 14, 12, 2, [190, 24, 93]);
  rect(21, 15, 2, 6, [157, 23, 77]);
  rect(22, 19, 2, 3, [219, 39, 119]);
  // 毒影双匕首
  line(4, 16, 6, 22, [206, 216, 232]);
  put(4, 16, [74, 222, 128]);
  line(26, 13, 25, 21, [206, 216, 232]);
  put(26, 13, [74, 222, 128]);
  rect(24, 21, 3, 1, [160, 120, 60]);
  exportAsset('assets/libresprite/heroes/assassin.ase', ['assets/pixel/heroes/assassin.png', 'assets/sprites/hero_assassin.png']);
}

function heroArcher() {
  humanoidBase({ cloth: [26, 114, 58], clothD: [16, 72, 36], boots: [66, 48, 30] });
  useLayer(L_DETAIL);
  // 游侠尖帽 + 翠羽
  ell(16, 6, 6, 4, [34, 148, 76]);
  rect(10, 7, 12, 2, [22, 101, 52]);
  line(20, 4, 24, 1, [250, 204, 21]);
  // 精灵长弓 + 弓弦
  for (let y = 5; y <= 23; y++) {
    const dx = Math.round(3.2 * Math.sin(((y - 5) / 18) * Math.PI));
    put(6 - dx, y, [168, 114, 58]);
    put(7 - dx, y, [132, 86, 42]);
  }
  line(6, 5, 6, 23, [228, 234, 240]);
  // 背箭筒与羽箭
  rect(22, 14, 4, 9, [128, 82, 42]);
  line(23, 10, 23, 14, [238, 242, 248]);
  line(25, 11, 25, 14, [238, 242, 248]);
  put(23, 9, [239, 68, 68]);
  put(25, 10, [250, 204, 21]);
  exportAsset('assets/libresprite/heroes/archer.ase', ['assets/pixel/heroes/archer.png', 'assets/sprites/hero_archer.png']);
}

function heroMage() {
  humanoidBase({ cloth: [34, 86, 224], clothD: [22, 54, 152], boots: [42, 42, 78] });
  useLayer(L_DETAIL);
  // 巫师尖顶帽 + 金带
  for (let y = 0; y <= 7; y++) {
    const half = Math.floor((y / 7) * 5);
    rect(16 - half, y, half * 2 + 1, 1, [59, 130, 246]);
  }
  rect(15, 1, 2, 5, [96, 165, 250]);
  rect(8, 8, 16, 2, [37, 99, 235]);
  rect(10, 7, 12, 1, [250, 204, 21]);
  // 奥术法杖 + 悬浮秘法球
  line(25, 9, 25, 28, [132, 86, 46]);
  ell(25, 7, 3, 3, [56, 189, 248]);
  ell(25, 7, 2, 2, [186, 230, 253]);
  put(24, 6, [255, 255, 255]);
  exportAsset('assets/libresprite/heroes/mage.ase', ['assets/pixel/heroes/mage.png', 'assets/sprites/hero_mage.png']);
}

function heroPriest() {
  humanoidBase({ cloth: [226, 232, 240], clothD: [168, 178, 194], boots: [132, 104, 58] });
  useLayer(L_DETAIL);
  // 圣袍金纹 + 白兜帽
  ell(16, 6, 6, 4, [248, 250, 252]);
  rect(10, 8, 12, 2, [226, 232, 240]);
  rect(11, 16, 10, 1, [250, 204, 21]);
  rect(15, 16, 2, 9, [250, 204, 21]);
  // 天使光环
  ell(16, 2, 5, 1, [250, 204, 21]);
  rect(14, 1, 4, 1, [254, 249, 195]);
  // 圣光十字权杖
  line(25, 6, 25, 28, [196, 152, 68]);
  rect(22, 8, 7, 2, [250, 204, 21]);
  rect(24, 5, 3, 7, [250, 204, 21]);
  put(25, 8, [255, 255, 255]);
  exportAsset('assets/libresprite/heroes/priest.ase', ['assets/pixel/heroes/priest.png', 'assets/sprites/hero_priest.png']);
}

function heroSupport() {
  humanoidBase({ cloth: [15, 156, 144], clothD: [10, 104, 96], boots: [42, 74, 74] });
  useLayer(L_DETAIL);
  // 吟游诗人发饰 + 侧披风
  ell(16, 5, 5, 3, [120, 78, 44]);
  rect(11, 4, 10, 2, [146, 98, 56]);
  rect(8, 16, 3, 10, [13, 118, 108]);
  rect(21, 16, 2, 9, [13, 118, 108]);
  // 鲁特琴
  ell(25, 20, 3, 4, [196, 134, 58]);
  ell(25, 20, 1, 2, [120, 78, 32]);
  line(25, 16, 25, 9, [168, 112, 48]);
  rect(23, 8, 5, 2, [250, 204, 21]);
  // 飘浮金色音符
  rect(4, 9, 2, 2, [250, 204, 21]);
  line(6, 5, 6, 10, [250, 204, 21]);
  rect(6, 5, 3, 1, [254, 240, 138]);
  exportAsset('assets/libresprite/heroes/support.ase', ['assets/pixel/heroes/support.png', 'assets/sprites/hero_support.png']);
}

// ============================================================================
// 2. 6 大敌方怪物 (assets/libresprite/enemies/*.ase)
// ============================================================================
function enemyBruiser() {
  shadow(16, 29, 8, 2);
  useLayer(L_BASE);
  rect(11, 25, 4, 5, [48, 82, 34]);
  rect(17, 25, 4, 5, [48, 82, 34]);
  rect(10, 16, 12, 10, [106, 172, 22]);
  rect(10, 22, 12, 3, [94, 62, 36]); // 兽皮腰布
  rect(8, 17, 2, 8, [96, 158, 18]);
  rect(22, 17, 2, 8, [96, 158, 18]);
  ell(16, 10, 6, 5, [132, 204, 28]);
  line(10, 9, 3, 5, [132, 204, 28], 2);
  line(22, 9, 28, 5, [132, 204, 28], 2);
  useLayer(L_DETAIL);
  put(13, 9, [239, 68, 68]);
  put(19, 9, [239, 68, 68]);
  rect(14, 13, 4, 1, [255, 255, 255]);
  // 狼牙棒
  line(25, 13, 25, 27, [126, 82, 42], 2);
  ell(25, 12, 3, 3, [92, 60, 32]);
  put(23, 11, [203, 213, 225]);
  put(27, 12, [203, 213, 225]);
  exportAsset('assets/libresprite/enemies/bruiser.ase', ['assets/pixel/enemies/bruiser.png', 'assets/sprites/enemy_goblin.png']);
}

function enemyAssassin() {
  shadow(15, 27, 10, 2);
  useLayer(L_BASE);
  ell(14, 19, 8, 4, [118, 126, 140]);
  ell(14, 21, 8, 2, [84, 92, 106]);
  ell(23, 14, 4, 4, [124, 132, 148]);
  rect(26, 14, 4, 2, [148, 156, 170]);
  rect(8, 22, 3, 6, [88, 96, 110]);
  rect(13, 22, 3, 6, [88, 96, 110]);
  rect(18, 22, 3, 6, [88, 96, 110]);
  line(7, 18, 2, 13, [96, 104, 118], 2);
  useLayer(L_DETAIL);
  line(21, 11, 20, 7, [84, 92, 106], 2);
  line(25, 11, 26, 7, [84, 92, 106], 2);
  put(24, 13, [250, 204, 21]);
  put(29, 14, [24, 24, 30]);
  put(27, 16, [255, 255, 255]); // 尖牙
  exportAsset('assets/libresprite/enemies/assassin.ase', ['assets/pixel/enemies/assassin.png', 'assets/sprites/enemy_wolf.png']);
}

function enemyVanguard() {
  shadow(16, 27, 10, 2);
  useLayer(L_BASE);
  ell(14, 19, 9, 5, [128, 84, 52]);
  ell(14, 21, 9, 3, [94, 60, 36]);
  ell(24, 18, 4, 4, [144, 98, 62]);
  rect(8, 23, 3, 5, [92, 58, 36]);
  rect(13, 23, 3, 5, [92, 58, 36]);
  rect(17, 23, 3, 5, [92, 58, 36]);
  useLayer(L_DETAIL);
  line(27, 19, 30, 15, [250, 248, 232], 1);
  line(26, 21, 29, 21, [250, 248, 232], 1);
  put(25, 16, [239, 68, 68]);
  line(22, 14, 21, 11, [94, 60, 36], 2);
  // 铁甲护背 + 骨刺
  rect(10, 15, 8, 3, [148, 163, 184]);
  line(10, 15, 12, 12, [245, 245, 230]);
  line(15, 14, 17, 11, [245, 245, 230]);
  exportAsset('assets/libresprite/enemies/vanguard.ase', ['assets/pixel/enemies/vanguard.png', 'assets/sprites/enemy_boar.png']);
}

function enemyCaster() {
  shadow(16, 29, 9, 2);
  useLayer(L_BASE);
  rect(12, 14, 8, 16, [98, 68, 42]);
  rect(13, 16, 2, 12, [70, 48, 30]);
  rect(18, 18, 1, 10, [70, 48, 30]);
  line(12, 18, 4, 24, [98, 68, 42], 2);
  line(20, 18, 27, 24, [98, 68, 42], 2);
  useLayer(L_DETAIL);
  ell(16, 9, 9, 6, [34, 146, 78]);
  ell(12, 7, 5, 4, [52, 184, 104]);
  ell(20, 7, 4, 4, [52, 184, 104]);
  rect(13, 12, 2, 2, [250, 204, 21]);
  rect(18, 12, 2, 2, [250, 204, 21]);
  put(10, 6, [168, 85, 247]); // 魔力花苞
  put(22, 8, [168, 85, 247]);
  exportAsset('assets/libresprite/enemies/caster.ase', ['assets/pixel/enemies/caster.png', 'assets/sprites/enemy_treant.png']);
}

function enemyHealer() {
  shadow(16, 28, 9, 2);
  useLayer(L_BASE);
  ell(16, 21, 10, 7, [74, 222, 128]);
  ell(16, 24, 10, 4, [34, 197, 94]);
  useLayer(L_DETAIL);
  ell(12, 17, 3, 2, [187, 247, 208]);
  put(11, 16, [255, 255, 255]);
  rect(12, 20, 2, 2, [20, 24, 30]);
  rect(18, 20, 2, 2, [20, 24, 30]);
  put(12, 20, [255, 255, 255]);
  put(18, 20, [255, 255, 255]);
  rect(14, 24, 4, 1, [20, 74, 38]);
  // 治疗光十字
  rect(15, 8, 2, 5, [134, 239, 172]);
  rect(14, 9, 4, 2, [134, 239, 172]);
  exportAsset('assets/libresprite/enemies/healer.ase', ['assets/pixel/enemies/healer.png', 'assets/sprites/enemy_slime.png']);
}

function enemyCommander() {
  shadow(16, 29, 8, 2);
  useLayer(L_BASE);
  rect(12, 25, 2, 5, [226, 226, 212]);
  rect(18, 25, 2, 5, [226, 226, 212]);
  rect(11, 22, 10, 3, [196, 196, 182]);
  for (let y = 16; y <= 20; y += 2) rect(11, y, 10, 1, [226, 226, 212]);
  rect(11, 15, 2, 8, [196, 196, 182]);
  rect(19, 15, 2, 8, [196, 196, 182]);
  ell(16, 10, 5, 5, [238, 238, 224]);
  rect(14, 13, 4, 2, [200, 200, 185]);
  useLayer(L_DETAIL);
  // 猩红皇冠 + 猩红眼窝
  rect(11, 4, 10, 2, [250, 204, 21]);
  put(11, 3, [250, 204, 21]);
  put(16, 2, [239, 68, 68]);
  put(20, 3, [250, 204, 21]);
  rect(13, 9, 2, 2, [220, 38, 38]);
  rect(17, 9, 2, 2, [220, 38, 38]);
  // 幽冥重剑
  rect(25, 7, 2, 17, [196, 208, 224]);
  rect(22, 23, 8, 2, [250, 204, 21]);
  rect(25, 25, 2, 3, [120, 60, 40]);
  exportAsset('assets/libresprite/enemies/commander.ase', ['assets/pixel/enemies/commander.png', 'assets/sprites/enemy_skeleton.png']);
}

// ============================================================================
// 3. 5 大装备槽位图标 (assets/libresprite/items/*.ase)
// ============================================================================
function itemWeapon() {
  shadow(16, 28, 8, 2);
  useLayer(L_BASE);
  line(25, 5, 11, 19, [196, 210, 228], 3);
  line(26, 5, 12, 19, [238, 244, 252], 1);
  useLayer(L_DETAIL);
  line(8, 17, 15, 24, [245, 188, 52], 2);
  line(10, 21, 6, 25, [132, 82, 42], 2);
  ell(5, 26, 2, 2, [250, 204, 21]);
  put(18, 12, [56, 189, 248]);
  put(21, 9, [56, 189, 248]);
  exportAsset('assets/libresprite/items/weapon.ase', ['assets/pixel/items/weapon.png']);
}

function itemArmor() {
  shadow(16, 28, 9, 2);
  useLayer(L_BASE);
  rect(8, 8, 16, 17, [100, 122, 154]);
  rect(5, 9, 4, 8, [82, 102, 134]);
  rect(23, 9, 4, 8, [82, 102, 134]);
  rect(10, 10, 6, 12, [148, 168, 198]);
  useLayer(L_DETAIL);
  rect(12, 7, 8, 3, [30, 41, 59]);
  rect(8, 20, 16, 2, [245, 188, 52]);
  rect(15, 12, 2, 11, [250, 204, 21]);
  rect(11, 14, 10, 2, [250, 204, 21]);
  exportAsset('assets/libresprite/items/armor.ase', ['assets/pixel/items/armor.png']);
}

function itemHelm() {
  shadow(16, 28, 9, 2);
  useLayer(L_BASE);
  ell(16, 15, 9, 9, [132, 148, 172]);
  rect(7, 15, 18, 9, [106, 122, 146]);
  ell(14, 12, 5, 4, [186, 200, 218]);
  useLayer(L_DETAIL);
  rect(14, 3, 4, 5, [220, 38, 38]);
  rect(15, 2, 2, 4, [248, 113, 113]);
  rect(10, 16, 12, 2, [24, 30, 44]);
  rect(15, 16, 2, 8, [250, 204, 21]);
  rect(8, 23, 16, 2, [245, 188, 52]);
  exportAsset('assets/libresprite/items/helm.ase', ['assets/pixel/items/helm.png']);
}

function itemRing() {
  shadow(16, 28, 8, 2);
  useLayer(L_BASE);
  ell(16, 18, 9, 8, [235, 180, 42]);
  ell(16, 18, 5, 4, [0, 0, 0, 0]);
  useLayer(L_DETAIL);
  ell(16, 10, 4, 4, [220, 38, 38]);
  ell(15, 9, 2, 2, [252, 165, 165]);
  put(14, 8, [255, 255, 255]);
  rect(12, 24, 8, 1, [254, 240, 138]);
  exportAsset('assets/libresprite/items/ring.ase', ['assets/pixel/items/ring.png']);
}

function itemAmulet() {
  shadow(16, 28, 7, 2);
  useLayer(L_BASE);
  line(10, 6, 16, 14, [235, 185, 52]);
  line(22, 6, 16, 14, [235, 185, 52]);
  ell(16, 20, 7, 7, [235, 185, 52]);
  useLayer(L_DETAIL);
  ell(16, 20, 4, 4, [147, 51, 234]);
  ell(15, 19, 2, 2, [216, 180, 254]);
  put(14, 18, [255, 255, 255]);
  exportAsset('assets/libresprite/items/amulet.ase', ['assets/pixel/items/amulet.png']);
}

// ============================================================================
// 4. 4 大顶栏货币图标 (assets/libresprite/ui/*.ase)
// ============================================================================
function uiGold() {
  shadow(16, 28, 10, 2);
  useLayer(L_BASE);
  ell(12, 22, 7, 5, [217, 149, 16]);
  ell(20, 21, 7, 5, [245, 180, 24]);
  ell(16, 14, 8, 7, [250, 204, 21]);
  useLayer(L_DETAIL);
  ell(15, 13, 5, 4, [254, 240, 138]);
  rect(15, 11, 2, 6, [180, 110, 12]);
  put(13, 11, [255, 255, 255]);
  exportAsset('assets/libresprite/ui/gold.ase', ['assets/pixel/ui/gold.png']);
}

function uiExp() {
  shadow(16, 28, 9, 2);
  useLayer(L_BASE);
  rect(7, 6, 18, 20, [37, 99, 235]);
  rect(9, 8, 14, 16, [59, 130, 246]);
  rect(7, 23, 18, 3, [226, 232, 240]);
  useLayer(L_DETAIL);
  rect(7, 6, 3, 20, [29, 78, 216]);
  rect(15, 11, 2, 8, [250, 204, 21]);
  rect(12, 14, 8, 2, [250, 204, 21]);
  put(15, 14, [255, 255, 255]);
  exportAsset('assets/libresprite/ui/exp.ase', ['assets/pixel/ui/exp.png']);
}

function uiStone() {
  shadow(16, 28, 8, 2);
  useLayer(L_BASE);
  // 六棱水晶强化石
  for (let y = 5; y <= 26; y++) {
    const half = y < 12 ? Math.round(((y - 4) / 8) * 7) : y > 20 ? Math.round(((27 - y) / 7) * 7) : 7;
    rect(16 - half, y, half * 2, 1, [6, 182, 212]);
  }
  useLayer(L_DETAIL);
  for (let y = 7; y <= 23; y++) {
    const half = y < 12 ? Math.round(((y - 6) / 6) * 4) : y > 20 ? Math.round(((24 - y) / 4) * 4) : 4;
    rect(13, y, Math.max(1, half), 1, [103, 232, 249]);
  }
  rect(14, 9, 2, 4, [255, 255, 255]);
  exportAsset('assets/libresprite/ui/stone.ase', ['assets/pixel/ui/stone.png']);
}

function uiShard() {
  shadow(16, 28, 8, 2);
  useLayer(L_BASE);
  // 菱形紫晶英雄碎片
  for (let y = 4; y <= 26; y++) {
    const half = y <= 15 ? Math.round(((y - 3) / 12) * 8) : Math.round(((27 - y) / 12) * 8);
    rect(16 - half, y, Math.max(2, half * 2), 1, [192, 38, 211]);
  }
  useLayer(L_DETAIL);
  for (let y = 7; y <= 22; y++) {
    const half = y <= 15 ? Math.round(((y - 6) / 9) * 4) : Math.round(((23 - y) / 8) * 4);
    rect(13, y, Math.max(1, half), 1, [240, 171, 252]);
  }
  rect(14, 10, 2, 3, [255, 255, 255]);
  put(24, 7, [250, 204, 21]);
  put(7, 22, [250, 204, 21]);
  exportAsset('assets/libresprite/ui/shard.ase', ['assets/pixel/ui/shard.png']);
}

// ============================================================================
// 5. 3 大局外消耗品图标 (assets/libresprite/consumables/*.ase)
// ============================================================================
function consPotion() {
  shadow(16, 28, 8, 2);
  useLayer(L_BASE);
  rect(13, 6, 6, 4, [186, 230, 253]);
  ell(16, 19, 8, 8, [220, 38, 38]);
  ell(16, 16, 7, 4, [248, 113, 113]);
  useLayer(L_DETAIL);
  rect(14, 4, 4, 3, [146, 98, 56]); // 软木塞
  rect(12, 9, 8, 2, [224, 242, 254]);
  rect(12, 16, 2, 5, [255, 255, 255]);
  put(18, 22, [254, 202, 202]);
  exportAsset('assets/libresprite/consumables/potion.ase', ['assets/pixel/consumables/potion.png']);
}

function consBomb() {
  shadow(16, 28, 8, 2);
  useLayer(L_BASE);
  ell(16, 19, 8, 8, [51, 65, 85]);
  ell(14, 16, 4, 3, [100, 116, 139]);
  useLayer(L_DETAIL);
  rect(14, 9, 4, 3, [148, 163, 184]);
  line(16, 9, 21, 5, [196, 152, 82]);
  // 引信火花
  ell(23, 5, 3, 3, [249, 115, 22]);
  ell(23, 5, 1, 1, [254, 240, 138]);
  put(12, 16, [226, 232, 240]);
  exportAsset('assets/libresprite/consumables/bomb.ase', ['assets/pixel/consumables/bomb.png']);
}

function consTrap() {
  shadow(16, 27, 10, 2);
  useLayer(L_BASE);
  ell(16, 19, 10, 6, [100, 116, 139]);
  ell(16, 19, 6, 3, [30, 41, 59]);
  useLayer(L_DETAIL);
  // 金属锯齿与触发盘
  for (let x = 8; x <= 24; x += 4) {
    rect(x, 12, 2, 3, [226, 232, 240]);
  }
  ell(16, 19, 3, 2, [245, 158, 11]);
  put(16, 19, [254, 240, 138]);
  exportAsset('assets/libresprite/consumables/trap.ase', ['assets/pixel/consumables/trap.png']);
}

// ============================================================================
// 6. 6 大异界迷宫棋盘格图标 (assets/libresprite/labyrinth/*.ase)
// ============================================================================
function labBattle() {
  shadow(16, 28, 9, 2);
  useLayer(L_BASE);
  // 交叉双剑
  line(7, 7, 23, 23, [203, 213, 225], 2);
  line(24, 7, 8, 23, [203, 213, 225], 2);
  useLayer(L_DETAIL);
  line(8, 7, 23, 22, [248, 250, 252], 1);
  line(23, 7, 8, 22, [248, 250, 252], 1);
  rect(6, 21, 5, 2, [245, 188, 52]);
  rect(21, 21, 5, 2, [245, 188, 52]);
  rect(5, 23, 3, 3, [146, 92, 46]);
  rect(24, 23, 3, 3, [146, 92, 46]);
  exportAsset('assets/libresprite/labyrinth/battle.ase', ['assets/pixel/labyrinth/battle.png']);
}

function labElite() {
  shadow(16, 28, 9, 2);
  useLayer(L_BASE);
  // 紫焰精英骷髅
  ell(16, 14, 8, 7, [226, 232, 240]);
  rect(11, 20, 10, 5, [203, 213, 225]);
  useLayer(L_DETAIL);
  rect(11, 13, 3, 3, [168, 85, 247]);
  rect(18, 13, 3, 3, [168, 85, 247]);
  put(12, 14, [240, 171, 252]);
  put(19, 14, [240, 171, 252]);
  rect(15, 17, 2, 2, [30, 27, 75]);
  for (let x = 12; x <= 19; x += 2) rect(x, 22, 1, 3, [30, 27, 75]);
  line(7, 8, 10, 4, [192, 132, 252], 2);
  line(24, 8, 21, 4, [192, 132, 252], 2);
  exportAsset('assets/libresprite/labyrinth/elite.ase', ['assets/pixel/labyrinth/elite.png']);
}

function labBoss() {
  shadow(16, 28, 10, 2);
  useLayer(L_BASE);
  // 猩红魔王金冠
  rect(6, 15, 20, 10, [235, 178, 32]);
  line(6, 15, 6, 7, [250, 204, 21], 2);
  line(16, 15, 16, 5, [250, 204, 21], 2);
  line(25, 15, 25, 7, [250, 204, 21], 2);
  line(6, 7, 11, 14, [245, 188, 52], 2);
  line(16, 5, 11, 14, [245, 188, 52], 2);
  line(16, 5, 21, 14, [245, 188, 52], 2);
  line(25, 7, 21, 14, [245, 188, 52], 2);
  useLayer(L_DETAIL);
  rect(6, 22, 20, 3, [185, 28, 28]);
  ell(16, 18, 2, 2, [239, 68, 68]);
  put(15, 17, [255, 255, 255]);
  put(9, 18, [56, 189, 248]);
  put(22, 18, [56, 189, 248]);
  exportAsset('assets/libresprite/labyrinth/boss.ase', ['assets/pixel/labyrinth/boss.png']);
}

function labFountain() {
  shadow(16, 28, 10, 2);
  useLayer(L_BASE);
  // 碧水治愈温泉
  ell(16, 22, 11, 5, [148, 163, 184]);
  ell(16, 21, 9, 4, [16, 185, 129]);
  ell(16, 20, 7, 3, [52, 211, 153]);
  useLayer(L_DETAIL);
  // 泉柱与治愈水汽
  rect(14, 10, 4, 10, [110, 231, 183]);
  rect(15, 8, 2, 10, [209, 250, 229]);
  put(11, 11, [167, 243, 208]);
  put(20, 12, [167, 243, 208]);
  put(16, 6, [255, 255, 255]);
  exportAsset('assets/libresprite/labyrinth/fountain.ase', ['assets/pixel/labyrinth/fountain.png']);
}

function labRevive() {
  shadow(16, 28, 9, 2);
  useLayer(L_BASE);
  // 金辉复活圣坛
  rect(8, 22, 16, 5, [203, 213, 225]);
  rect(11, 13, 10, 9, [226, 232, 240]);
  useLayer(L_DETAIL);
  // 天使羽翼 + 圣光十字
  line(11, 14, 4, 9, [254, 240, 138], 2);
  line(11, 17, 5, 14, [250, 204, 21], 2);
  line(20, 14, 27, 9, [254, 240, 138], 2);
  line(20, 17, 26, 14, [250, 204, 21], 2);
  rect(15, 5, 2, 9, [250, 204, 21]);
  rect(12, 7, 8, 2, [250, 204, 21]);
  put(15, 7, [255, 255, 255]);
  exportAsset('assets/libresprite/labyrinth/revive.ase', ['assets/pixel/labyrinth/revive.png']);
}

function labWagon() {
  shadow(16, 28, 11, 2);
  useLayer(L_BASE);
  // 蓝篷灵魂马车
  ell(16, 13, 9, 7, [37, 99, 235]);
  rect(7, 13, 18, 9, [132, 84, 44]);
  rect(8, 14, 16, 6, [164, 106, 56]);
  useLayer(L_DETAIL);
  // 车篷高光条纹 + 双木轮
  rect(11, 8, 2, 5, [96, 165, 250]);
  rect(16, 7, 2, 6, [147, 197, 253]);
  rect(21, 8, 2, 5, [96, 165, 250]);
  ell(11, 24, 4, 4, [92, 58, 32]);
  ell(11, 24, 1, 1, [250, 204, 21]);
  ell(21, 24, 4, 4, [92, 58, 32]);
  ell(21, 24, 1, 1, [250, 204, 21]);
  rect(24, 18, 4, 2, [146, 98, 56]); // 拉杆
  exportAsset('assets/libresprite/labyrinth/wagon.ase', ['assets/pixel/labyrinth/wagon.png']);
}

// ============================================================================
// 批量绘制并导出全部 32 个 .ase 分层工程与 .png 游戏素材
// ============================================================================
const JOBS = [
  heroNovice, heroTank, heroWarrior, heroAssassin,
  heroArcher, heroMage, heroPriest, heroSupport,
  enemyVanguard, enemyBruiser, enemyAssassin, enemyCaster,
  enemyHealer, enemyCommander,
  itemWeapon, itemArmor, itemHelm, itemRing, itemAmulet,
  uiGold, uiExp, uiStone, uiShard,
  consPotion, consBomb, consTrap,
  labBattle, labElite, labBoss, labFountain, labRevive, labWagon,
];

for (const fn of JOBS) {
  clearAll();
  fn();
}

// ============================================================================
// LibreSprite 像素画生成脚本（32×32 基础人物与敌人）
// 运行：libresprite.exe -b assets/sprites/_base32.png --script assets/pixelart/gen.js
// 说明：全部像素在 LibreSprite 内通过 putPixel 绘制，再 saveAs 导出 PNG。
// ============================================================================
const W = 32;
const H = 32;
const sprite = app.activeSprite;
const cel = sprite.layer(0).cel(0);
const img = cel.image;
const col = app.pixelColor;

function put(x, y, c) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  img.putPixel(x | 0, y | 0, col.rgba(c[0], c[1], c[2], c[3] === undefined ? 255 : c[3]));
}
function rect(x, y, w, h, c) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c);
}
function ell(cx, cy, rx, ry, c) {
  for (let y = -ry; y <= ry; y++) {
    for (let x = -rx; x <= rx; x++) {
      if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1.02) put(cx + x, cy + y, c);
    }
  }
}
function line(x0, y0, x1, y1, c, thick) {
  const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  let x = x0, y = y0;
  const t = thick || 1;
  for (;;) {
    for (let i = 0; i < t; i++) put(x + i, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
}
function clear() {
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, [0, 0, 0, 0]);
}
function shadow(rx) {
  ell(16, 29, rx || 7, 2, [20, 16, 30, 110]);
}
function save(name, pixelPath) {
  outline();
  sprite.saveAs("assets/sprites/" + name + ".png");
  if (pixelPath) sprite.saveAs(pixelPath);
}

// 统一 1px 深色描边（只描不透明主体，阴影不描）
function outline() {
  const opaque = new Set();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (col.rgbaA(img.getPixel(x, y)) >= 200) opaque.add(x + ',' + y);
    }
  }
  const adds = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (col.rgbaA(img.getPixel(x, y)) >= 10) continue;
      if (opaque.has((x - 1) + ',' + y) || opaque.has((x + 1) + ',' + y) ||
          opaque.has(x + ',' + (y - 1)) || opaque.has(x + ',' + (y + 1))) {
        adds.push([x, y]);
      }
    }
  }
  for (const p of adds) put(p[0], p[1], [24, 20, 32, 255]);
}

// 通用人形底稿
function humanoid(o) {
  const skin = o.skin || [232, 190, 150];
  const skinD = o.skinD || [198, 150, 112];
  const cloth = o.cloth || [139, 90, 43];
  const clothD = o.clothD || [99, 60, 30];
  const boots = o.boots || [63, 45, 34];
  shadow(o.shadowRx || 7);

  // 腿与靴子
  rect(12, 26, 4, 4, boots);
  rect(17, 26, 4, 4, boots);
  rect(12, 29, 4, 2, [30, 24, 20]);
  rect(17, 29, 4, 2, [30, 24, 20]);

  // 躯干
  rect(10, 16, 12, 10, cloth);
  rect(10, 16, 12, 2, clothD);
  rect(10, 23, 12, 2, clothD);
  // 手臂
  rect(8, 17, 2, 8, clothD);
  rect(22, 17, 2, 8, clothD);
  rect(8, 24, 2, 2, skin);
  rect(22, 24, 2, 2, skin);
  // 头
  ell(16, 9, 5, 5, skin);
  ell(16, 11, 4, 3, skinD);
  put(14, 9, [35, 30, 40]);
  put(18, 9, [35, 30, 40]);
  put(16, 12, [160, 90, 80]);
}

// ---------------------------- 基础人物 ----------------------------
function heroNovice() {
  humanoid({ cloth: [139, 90, 43], clothD: [99, 60, 30], boots: [70, 50, 35] });
  // 棕发
  rect(11, 4, 10, 2, [92, 64, 40]);
  ell(16, 5, 5, 3, [92, 64, 40]);
  // 短剑
  line(24, 12, 24, 21, [200, 205, 215]);
  put(25, 12, [200, 205, 215]);
  rect(22, 21, 5, 1, [180, 140, 60]);
  rect(24, 22, 1, 2, [110, 70, 40]);
  save('hero_novice', 'assets/pixel/heroes/novice.png');
}

function heroTank() {
  humanoid({ cloth: [71, 110, 165], clothD: [47, 78, 120], boots: [40, 45, 55], shadowRx: 9 });
  // 头盔
  ell(16, 7, 6, 4, [148, 163, 184]);
  rect(10, 7, 12, 2, [100, 116, 139]);
  rect(11, 2, 10, 3, [59, 130, 246]);
  rect(15, 0, 2, 3, [250, 204, 21]);
  // 盾牌
  rect(3, 14, 8, 12, [148, 163, 184]);
  rect(4, 15, 6, 10, [71, 110, 165]);
  rect(6, 17, 2, 6, [250, 204, 21]);
  rect(3, 14, 8, 1, [203, 213, 225]);
  save('hero_tank', 'assets/pixel/heroes/tank.png');
}

function heroWarrior() {
  humanoid({ cloth: [185, 28, 28], clothD: [120, 20, 20], boots: [50, 40, 40], shadowRx: 8 });
  // 角盔
  ell(16, 6, 6, 4, [120, 130, 145]);
  line(10, 4, 8, 1, [230, 230, 230]);
  line(22, 4, 24, 1, [230, 230, 230]);
  // 长剑高举
  line(25, 4, 25, 16, [220, 225, 235], 2);
  rect(22, 16, 6, 1, [250, 204, 21]);
  rect(24, 17, 2, 3, [90, 60, 35]);
  // 肩甲
  rect(9, 16, 3, 2, [148, 163, 184]);
  rect(20, 16, 3, 2, [148, 163, 184]);
  save('hero_warrior', 'assets/pixel/heroes/warrior.png');
}

function heroAssassin() {
  humanoid({ cloth: [76, 29, 149], clothD: [45, 16, 92], boots: [30, 25, 40], shadowRx: 7 });
  // 兜帽
  ell(16, 7, 6, 5, [45, 16, 92]);
  rect(10, 9, 12, 2, [45, 16, 92]);
  // 面罩
  rect(12, 10, 8, 3, [30, 20, 50]);
  // 眼睛发光
  put(14, 10, [250, 204, 21]);
  put(18, 10, [250, 204, 21]);
  // 匕首
  line(24, 14, 24, 21, [180, 190, 205]);
  rect(23, 21, 3, 1, [120, 90, 50]);
  // 围巾（颈间 + 垂下的飘带）
  rect(10, 13, 12, 1, [120, 20, 60]);
  rect(21, 14, 2, 5, [120, 20, 60]);
  rect(20, 18, 1, 2, [160, 30, 80]);
  save('hero_assassin', 'assets/pixel/heroes/assassin.png');
}

function heroArcher() {
  humanoid({ cloth: [22, 101, 52], clothD: [14, 66, 34], boots: [60, 45, 30] });
  // 兜帽
  ell(16, 6, 6, 4, [34, 139, 74]);
  rect(10, 8, 12, 2, [34, 139, 74]);
  // 弓
  for (let y = 4; y <= 22; y++) {
    const dx = Math.round(3 * Math.sin(((y - 4) / 18) * Math.PI));
    put(5 - dx, y, [160, 110, 60]);
    put(6 - dx, y, [160, 110, 60]);
  }
  line(2, 4, 2, 22, [220, 220, 220]);
  // 箭袋
  rect(23, 14, 3, 8, [120, 80, 40]);
  line(24, 10, 24, 14, [220, 220, 220]);
  save('hero_archer', 'assets/pixel/heroes/archer.png');
}

function heroMage() {
  humanoid({ cloth: [29, 78, 216], clothD: [20, 50, 150], boots: [40, 40, 70] });
  // 尖帽（三角帽身 + 帽檐 + 金带）
  for (let y = 0; y <= 7; y++) {
    const half = Math.floor((y / 7) * 5);
    rect(16 - half, y, half * 2 + 1, 1, [59, 130, 246]);
  }
  rect(9, 8, 14, 2, [37, 99, 235]);
  rect(10, 7, 12, 1, [250, 204, 21]);
  // 法杖
  line(25, 8, 25, 28, [120, 80, 40]);
  ell(25, 7, 2, 2, [250, 204, 21]);
  put(25, 6, [255, 255, 255]);
  save('hero_mage', 'assets/pixel/heroes/mage.png');
}

function heroPriest() {
  humanoid({ cloth: [226, 232, 240], clothD: [170, 180, 195], boots: [120, 100, 60] });
  // 兜帽 + 金边
  ell(16, 6, 6, 4, [248, 248, 240]);
  rect(10, 8, 12, 2, [248, 248, 240]);
  rect(11, 15, 10, 1, [250, 204, 21]);
  rect(15, 16, 2, 8, [250, 204, 21]);
  // 光环
  ell(16, 2, 4, 2, [250, 204, 21]);
  ell(16, 2, 2, 1, [255, 255, 255]);
  // 十字杖
  line(24, 6, 24, 28, [180, 140, 70]);
  rect(21, 8, 7, 2, [250, 204, 21]);
  rect(24, 6, 2, 7, [250, 204, 21]);
  save('hero_priest', 'assets/pixel/heroes/priest.png');
}

function heroSupport() {
  humanoid({ cloth: [13, 148, 136], clothD: [8, 100, 92], boots: [40, 70, 70] });
  // 短发
  ell(16, 5, 5, 3, [92, 64, 40]);
  rect(11, 4, 10, 1, [92, 64, 40]);
  // 斗篷
  rect(9, 16, 3, 10, [8, 100, 92]);
  rect(20, 16, 3, 10, [8, 100, 92]);
  // 琴
  ell(25, 19, 3, 4, [180, 120, 50]);
  ell(25, 19, 1, 2, [120, 80, 30]);
  line(25, 15, 25, 9, [160, 110, 50]);
  rect(23, 8, 5, 2, [160, 110, 50]);
  // 音符
  put(5, 6, [250, 204, 21]);
  put(5, 7, [250, 204, 21]);
  line(6, 7, 6, 12, [250, 204, 21]);
  save('hero_support', 'assets/pixel/heroes/support.png');
}

// ---------------------------- 敌人 ----------------------------
function enemyGoblin() {
  shadow(7);
  // 腿
  rect(11, 26, 4, 4, [40, 70, 30]);
  rect(17, 26, 4, 4, [40, 70, 30]);
  // 身体
  rect(10, 16, 12, 10, [101, 163, 13]);
  rect(10, 23, 12, 2, [70, 120, 10]);
  // 手臂
  rect(8, 17, 2, 8, [101, 163, 13]);
  rect(22, 17, 2, 8, [101, 163, 13]);
  // 头
  ell(16, 10, 6, 5, [132, 204, 22]);
  // 耳朵
  line(10, 9, 4, 5, [132, 204, 22], 2);
  line(22, 9, 28, 5, [132, 204, 22], 2);
  // 眼睛与牙
  put(13, 9, [220, 30, 30]);
  put(19, 9, [220, 30, 30]);
  rect(14, 13, 4, 1, [255, 255, 255]);
  // 木棒
  line(25, 14, 25, 27, [120, 80, 40], 2);
  ell(25, 13, 2, 2, [90, 60, 30]);
  save('enemy_goblin', 'assets/pixel/enemies/bruiser.png');
}

function enemyWolf() {
  ell(15, 26, 10, 2, [20, 16, 30, 110]);
  // 身体
  ell(14, 19, 8, 4, [120, 125, 135]);
  ell(14, 20, 8, 2, [95, 100, 110]);
  // 头
  ell(23, 14, 4, 4, [120, 125, 135]);
  // 吻
  rect(26, 14, 4, 2, [140, 145, 155]);
  put(29, 14, [30, 30, 30]);
  // 耳朵
  line(21, 11, 20, 8, [95, 100, 110], 2);
  line(25, 11, 26, 8, [95, 100, 110], 2);
  // 眼睛
  put(24, 13, [250, 204, 21]);
  // 腿
  rect(8, 22, 3, 6, [95, 100, 110]);
  rect(13, 22, 3, 6, [95, 100, 110]);
  rect(18, 22, 3, 6, [95, 100, 110]);
  // 尾巴
  line(7, 18, 2, 14, [95, 100, 110], 2);
  save('enemy_wolf', 'assets/pixel/enemies/assassin.png');
}

function enemyBoar() {
  ell(16, 26, 10, 2, [20, 16, 30, 110]);
  // 身体
  ell(14, 19, 9, 5, [120, 80, 50]);
  ell(14, 21, 9, 3, [95, 60, 35]);
  // 头
  ell(24, 18, 4, 4, [140, 95, 60]);
  // 獠牙
  line(27, 19, 29, 16, [245, 245, 230], 1);
  line(26, 21, 29, 21, [245, 245, 230], 1);
  // 眼睛
  put(25, 16, [220, 40, 40]);
  // 耳朵
  line(22, 14, 21, 11, [95, 60, 35], 2);
  // 腿
  rect(8, 23, 3, 5, [95, 60, 35]);
  rect(13, 23, 3, 5, [95, 60, 35]);
  rect(17, 23, 3, 5, [95, 60, 35]);
  // 背刺
  line(10, 15, 12, 12, [245, 245, 230]);
  line(14, 14, 16, 11, [245, 245, 230]);
  save('enemy_boar', 'assets/pixel/enemies/vanguard.png');
}

function enemyTreant() {
  shadow(9);
  // 树干
  rect(12, 14, 8, 16, [92, 64, 40]);
  rect(13, 16, 2, 12, [70, 48, 30]);
  rect(18, 18, 1, 10, [70, 48, 30]);
  // 手臂
  line(12, 18, 4, 24, [92, 64, 40], 2);
  line(20, 18, 28, 24, [92, 64, 40], 2);
  // 树冠
  ell(16, 9, 9, 6, [34, 139, 74]);
  ell(12, 7, 5, 4, [52, 168, 96]);
  ell(20, 7, 4, 4, [52, 168, 96]);
  // 眼睛
  put(13, 12, [250, 204, 21]);
  put(19, 12, [250, 204, 21]);
  put(13, 13, [250, 204, 21]);
  put(19, 13, [250, 204, 21]);
  save('enemy_treant', 'assets/pixel/enemies/caster.png');
}

function enemySlime() {
  shadow(9);
  ell(16, 22, 10, 7, [74, 222, 128]);
  ell(16, 24, 10, 5, [34, 197, 94]);
  ell(12, 18, 3, 2, [134, 239, 172]);
  // 眼睛
  rect(12, 20, 2, 2, [20, 20, 20]);
  rect(18, 20, 2, 2, [20, 20, 20]);
  put(12, 20, [255, 255, 255]);
  put(18, 20, [255, 255, 255]);
  // 嘴
  rect(14, 24, 4, 1, [20, 60, 30]);
  save('enemy_slime', 'assets/pixel/enemies/healer.png');
}

function enemySkeleton() {
  shadow(7);
  // 腿骨
  rect(12, 26, 2, 5, [225, 225, 210]);
  rect(18, 26, 2, 5, [225, 225, 210]);
  // 骨盆与肋骨
  rect(11, 23, 10, 3, [200, 200, 185]);
  for (let y = 17; y <= 21; y += 2) rect(11, y, 10, 1, [225, 225, 210]);
  rect(11, 16, 2, 8, [200, 200, 185]);
  rect(19, 16, 2, 8, [200, 200, 185]);
  // 头骨
  ell(16, 10, 5, 5, [235, 235, 220]);
  rect(14, 13, 4, 2, [200, 200, 185]);
  // 眼窝
  rect(13, 9, 2, 2, [20, 20, 20]);
  rect(17, 9, 2, 2, [20, 20, 20]);
  // 剑
  line(25, 8, 25, 24, [190, 200, 215], 1);
  rect(22, 24, 7, 1, [120, 90, 50]);
  save('enemy_skeleton', 'assets/pixel/enemies/commander.png');
}

// ---------------------------- 导出 ----------------------------
const jobs = [
  heroNovice, heroTank, heroWarrior, heroAssassin,
  heroArcher, heroMage, heroPriest, heroSupport,
  enemyGoblin, enemyWolf, enemyBoar, enemyTreant,
  enemySlime, enemySkeleton,
];
for (const fn of jobs) {
  clear();
  fn();
  console.log("drawn " + fn.name);
}
console.log("all sprites exported");

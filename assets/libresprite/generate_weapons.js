// ============================================================================
// LibreSprite 1.3 武器图标全套分层像素生成脚本（32×32 · 4 独立可编辑图层）
// ----------------------------------------------------------------------------
// 严格沿用 assets/libresprite/generate_all.js 的美术风格与色板：
//   Layer 0: Shadow  — 底部半透明阴影 [16, 12, 28, 125]
//   Layer 1: Base    — 武器主体刃身/柄干与基础明暗体积
//   Layer 2: Detail  — 刃口高光、护手/宝石、符文流光、毒素/圣焰特效
//   Layer 3: Outline — 统一 1px 深紫黑描边 [22, 18, 32, 255]
//
// 包含 10 把武器：
//   5 阶稀有度主线武器（与 src/data/items.js ITEM_NAME_PREFIXES.weapon 一一对应）：
//     1. iron_sword      — 普通·铁铸长剑
//     2. hunter_blade    — 优秀·猎魔战刃
//     3. rune_greatsword — 精良·符文重剑
//     4. mithril_katana  — 史诗·秘银太刀
//     5. dawn_greatsword — 传说·破晓巨刃
//   5 把经典职业原型武器（匹配 8 大职业立绘风格）：
//     6. battle_axe      — 狂战重斧（战士）
//     7. twin_daggers    — 淬毒双匕（刺客）
//     8. elven_bow       — 精灵长弓（射手）
//     9. arcane_staff    — 星辉法杖（法师）
//    10. holy_mace       — 圣光权杖（牧师/辅助）
//
// 运行方式：
//   libresprite.exe -b assets/libresprite/_base32_4layers.ase --script assets/libresprite/generate_weapons.js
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

// 绘制斜向粗线（上下左右同时扩展，避免斜刃锯齿过瘦）
function diagStroke(x0, y0, x1, y1, c, radius, layerIdx) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  const r = radius || 0;
  for (let s = 0; s <= steps; s++) {
    const cx = Math.round(x0 + ((x1 - x0) * s) / steps);
    const cy = Math.round(y0 + ((y1 - y0) * s) / steps);
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) + Math.abs(dy) <= r * 1.45) {
          put(cx + dx, cy + dy, c, layerIdx);
        }
      }
    }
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
  ell(cx === undefined ? 16 : cx, cy === undefined ? 28 : cy, rx || 8, ry || 2, [16, 12, 28, 125], L_SHADOW);
}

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

function exportWeapon(name) {
  buildOutline();
  sprite.saveAs('assets/libresprite/weapons/' + name + '.ase');
  sprite.saveAs('assets/pixel/items/weapons/' + name + '.png');
}

// ----------------------------------------------------------------------------
// 1. 普通·铁铸长剑 (iron_sword) — 经典锻铁直剑，古铜护手与皮质剑柄
// ----------------------------------------------------------------------------
function weaponIronSword() {
  shadow(16, 28, 8, 2);
  useLayer(L_BASE);
  // 剑刃主体（暗钢+亮钢脊线）
  diagStroke(25, 5, 11, 19, [142, 156, 176], 1);
  line(25, 5, 11, 19, [196, 210, 228], 2);
  // 剑尖
  put(26, 4, [238, 244, 252]);
  put(25, 4, [196, 210, 228]);
  put(26, 5, [196, 210, 228]);
  // 剑柄
  diagStroke(10, 20, 6, 24, [120, 74, 38], 1);
  useLayer(L_DETAIL);
  // 刃面高光与血槽
  line(25, 5, 13, 17, [242, 248, 255], 1);
  line(21, 10, 14, 17, [104, 118, 138], 1);
  // 古铜十字护手与剑首
  line(7, 16, 15, 24, [198, 148, 62], 2);
  line(8, 16, 15, 23, [240, 196, 88], 1);
  ell(5, 25, 2, 2, [218, 164, 62]);
  put(5, 25, [252, 232, 138]);
  exportWeapon('iron_sword');
}

// ----------------------------------------------------------------------------
// 2. 优秀·猎魔战刃 (hunter_blade) — 锯齿宽锋猎魔刀，翠绿魔晶护手与银刃
// ----------------------------------------------------------------------------
function weaponHunterBlade() {
  shadow(16, 28, 9, 2);
  useLayer(L_BASE);
  // 宽弧斩马刃（微弯厚重背脊）
  diagStroke(26, 5, 12, 19, [126, 148, 162], 2);
  diagStroke(25, 4, 13, 16, [194, 216, 226], 1);
  // 刀尖与锯齿缺口
  rect(24, 4, 3, 2, [224, 244, 248]);
  put(27, 4, [255, 255, 255]);
  // 墨绿缠皮长柄
  diagStroke(10, 20, 5, 25, [42, 92, 62], 1);
  useLayer(L_DETAIL);
  // 翠绿淬魔刃缘
  line(26, 5, 14, 17, [74, 222, 128], 1);
  put(22, 7, [187, 247, 208]);
  put(18, 11, [187, 247, 208]);
  // 刀背猎魔锯齿
  put(22, 11, [22, 18, 32]);
  put(19, 14, [22, 18, 32]);
  // 银雕护手 + 翡翠宝石
  line(7, 15, 16, 24, [168, 186, 204], 2);
  ell(11, 19, 2, 2, [22, 163, 74]);
  put(11, 19, [134, 239, 172]);
  ell(5, 25, 2, 2, [186, 202, 218]);
  exportWeapon('hunter_blade');
}

// ----------------------------------------------------------------------------
// 3. 精良·符文重剑 (rune_greatsword) — 湛蓝符文双手巨剑，冰蓝能量剑槽
// ----------------------------------------------------------------------------
function weaponRuneGreatsword() {
  shadow(16, 28, 9, 2);
  useLayer(L_BASE);
  // 宽厚双手重剑刃身
  diagStroke(26, 5, 11, 20, [118, 144, 186], 2);
  diagStroke(25, 5, 12, 18, [186, 210, 240], 1);
  put(27, 4, [238, 248, 255]);
  put(26, 4, [224, 240, 255]);
  put(27, 5, [224, 240, 255]);
  // 长剑柄
  diagStroke(9, 21, 5, 25, [48, 68, 112], 1);
  useLayer(L_DETAIL);
  // 刃口冷银反光
  line(26, 4, 13, 17, [235, 246, 255], 1);
  // 冰蓝发光符文刻槽
  put(23, 8, [56, 189, 248]);
  put(21, 10, [125, 211, 252]);
  put(19, 12, [56, 189, 248]);
  put(17, 14, [125, 211, 252]);
  put(15, 16, [56, 189, 248]);
  // 翼状厚重精钢护手 + 蓝宝石核
  line(6, 15, 16, 25, [148, 174, 214], 2);
  line(7, 15, 16, 24, [214, 232, 252], 1);
  ell(11, 20, 2, 2, [37, 99, 235]);
  put(11, 19, [147, 197, 253]);
  // 剑首菱晶
  ell(5, 26, 2, 2, [56, 189, 248]);
  put(5, 25, [224, 242, 254]);
  exportWeapon('rune_greatsword');
}

// ----------------------------------------------------------------------------
// 4. 史诗·秘银太刀 (mithril_katana) — 修长微弯秘银名刀，紫晶锷与秘法剑气
// ----------------------------------------------------------------------------
function weaponMithrilKatana() {
  shadow(16, 28, 9, 2);
  useLayer(L_BASE);
  // 顺滑单调微弯太刀刃（手工调校平滑曲线，无锯齿折断）
  const pts = [
    [11, 19], [12, 18], [13, 17], [14, 15], [15, 14], [16, 13],
    [17, 11], [18, 10], [19, 9], [20, 8], [21, 7], [22, 6],
    [24, 5], [25, 5], [26, 4], [27, 4],
  ];
  for (let i = 0; i < pts.length; i++) {
    const [x, y] = pts[i];
    put(x, y, [242, 246, 255]);
    put(x + 1, y + 1, [168, 186, 232]);
    if (i < pts.length - 3) put(x, y + 1, [198, 212, 248]);
  }
  // 紫缎菱格缠柄
  diagStroke(9, 21, 5, 25, [96, 36, 148], 1);
  useLayer(L_DETAIL);
  // 秘银霜白刃口与紫晶微光
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    put(x, y, i % 4 === 0 ? [245, 208, 254] : [255, 255, 255]);
  }
  // 精巧紫金刀锷（Tsuba）
  line(8, 17, 13, 22, [245, 188, 52], 2);
  put(11, 20, [192, 38, 211]);
  put(10, 19, [240, 171, 252]);
  // 刀柄金丝菱格 + 刀首
  put(8, 22, [232, 121, 249]);
  put(6, 24, [232, 121, 249]);
  ell(5, 26, 1, 1, [250, 204, 21]);
  // 秘法星芒点缀
  put(19, 5, [216, 180, 254]);
  put(26, 9, [192, 132, 252]);
  exportWeapon('mithril_katana');
}

// ----------------------------------------------------------------------------
// 5. 传说·破晓巨刃 (dawn_greatsword) — 圣金烈日传说巨剑，羽翼金护手与灼日红晶
// ----------------------------------------------------------------------------
function weaponDawnGreatsword() {
  shadow(16, 28, 10, 2);
  useLayer(L_BASE);
  // 宏伟烈焰巨剑宽刃
  diagStroke(26, 5, 12, 19, [234, 152, 28], 2);
  diagStroke(25, 4, 13, 16, [253, 224, 71], 1);
  // 剑尖破晓金芒
  rect(25, 3, 3, 3, [254, 249, 195]);
  put(27, 3, [255, 255, 255]);
  // 绯红天鹅绒剑柄
  diagStroke(9, 21, 5, 25, [153, 27, 27], 1);
  useLayer(L_DETAIL);
  // 炙热白金刃脊与赤焰刃缘
  line(26, 4, 14, 16, [255, 255, 255], 1);
  line(25, 8, 15, 18, [239, 68, 68], 1);
  line(24, 8, 15, 17, [249, 115, 22], 1);
  // 展翼黄金圣护手
  line(5, 14, 17, 26, [245, 188, 52], 2);
  line(6, 14, 17, 25, [254, 240, 138], 1);
  put(5, 13, [254, 240, 138]);
  put(18, 26, [254, 240, 138]);
  // 护手中央赤红太阳宝石
  ell(11, 20, 2, 2, [220, 38, 38]);
  put(10, 19, [254, 202, 202]);
  put(11, 20, [255, 255, 255]);
  // 金冠剑首 + 破晓火花
  ell(5, 26, 2, 2, [250, 204, 21]);
  put(5, 25, [255, 255, 255]);
  put(21, 4, [254, 240, 138]);
  put(27, 10, [251, 146, 60]);
  exportWeapon('dawn_greatsword');
}

// ----------------------------------------------------------------------------
// 6. 狂战重斧 (battle_axe) — 双刃月牙猩红金边战斧
// ----------------------------------------------------------------------------
function weaponBattleAxe() {
  shadow(16, 28, 9, 2);
  useLayer(L_BASE);
  // 斜向坚木铁柄
  diagStroke(24, 7, 6, 25, [132, 82, 42], 1);
  // 左上斧刃 + 右下斧刃（对称双月牙剪影）
  ell(16, 9, 5, 4, [148, 163, 184]);
  ell(22, 15, 4, 5, [132, 148, 172]);
  // 挖出清晰月牙内弧
  ell(13, 12, 2, 2, [0, 0, 0, 0]);
  ell(19, 18, 2, 2, [0, 0, 0, 0]);
  // 补齐穿过斧心的坚木柄
  diagStroke(23, 8, 15, 16, [132, 82, 42], 1);
  useLayer(L_DETAIL);
  // 双斧雪亮锋口高光
  line(12, 6, 19, 5, [242, 248, 255], 1);
  line(11, 7, 13, 6, [226, 232, 240], 1);
  line(26, 12, 25, 19, [242, 248, 255], 1);
  line(25, 19, 24, 20, [226, 232, 240], 1);
  // 猩红金镶斧头中心套环
  rect(17, 10, 4, 4, [185, 28, 28]);
  rect(18, 11, 2, 2, [250, 204, 21]);
  // 斧顶锐尖 + 柄尾金箍
  put(24, 7, [203, 213, 225]);
  put(25, 6, [248, 250, 252]);
  put(26, 5, [255, 255, 255]);
  ell(6, 25, 2, 2, [235, 180, 42]);
  put(6, 25, [254, 240, 138]);
  exportWeapon('battle_axe');
}

// ----------------------------------------------------------------------------
// 7. 淬毒双匕 (twin_daggers) — 交叉暗影双匕首，刃尖滴落翠绿剧毒
// ----------------------------------------------------------------------------
function weaponTwinDaggers() {
  shadow(16, 28, 9, 2);
  useLayer(L_BASE);
  // 左上→右下匕首
  diagStroke(7, 6, 21, 20, [148, 160, 188], 1);
  // 右上→左下匕首
  diagStroke(24, 6, 10, 20, [176, 188, 214], 1);
  useLayer(L_DETAIL);
  // 淬毒碧绿锋尖
  line(7, 6, 12, 11, [74, 222, 128], 1);
  put(6, 5, [187, 247, 208]);
  line(24, 6, 19, 11, [74, 222, 128], 1);
  put(25, 5, [187, 247, 208]);
  // 紫金匕首护手与短柄
  line(6, 18, 12, 24, [168, 85, 247], 2);
  line(25, 18, 19, 24, [168, 85, 247], 2);
  diagStroke(9, 21, 6, 24, [68, 32, 112], 1);
  diagStroke(22, 21, 25, 24, [68, 32, 112], 1);
  put(6, 25, [250, 204, 21]);
  put(25, 25, [250, 204, 21]);
  // 悬浮毒滴
  put(8, 12, [34, 197, 94]);
  put(23, 12, [34, 197, 94]);
  exportWeapon('twin_daggers');
}

// ----------------------------------------------------------------------------
// 8. 精灵长弓 (elven_bow) — 反曲金饰精灵弓 + 搭弦翡翠羽箭
// ----------------------------------------------------------------------------
function weaponElvenBow() {
  shadow(16, 28, 9, 2);
  useLayer(L_BASE);
  // 清晰 D 形斜置反曲精灵弓臂（向外饱满张开）
  for (let i = 0; i <= 22; i++) {
    const t = i / 22;
    const bx = Math.round(9 + 14 * t - Math.sin(t * Math.PI) * 7.2);
    const by = Math.round(5 + 19 * t - Math.sin(t * Math.PI) * 3.4);
    put(bx, by, [156, 102, 46]);
    put(bx + 1, by, [196, 138, 66]);
    put(bx, by + 1, [118, 74, 34]);
  }
  useLayer(L_DETAIL);
  // 绷紧银白弓弦（与弓臂留出清晰弧形空隙）
  line(10, 6, 23, 24, [216, 226, 238], 1);
  // 金色弓梢与翡翠中握
  rect(8, 4, 3, 2, [250, 204, 21]);
  rect(21, 23, 3, 2, [250, 204, 21]);
  ell(9, 12, 2, 2, [16, 185, 129]);
  put(9, 12, [110, 231, 183]);
  // 搭弦银羽箭（清晰贯穿弓弦与弓臂）
  line(10, 20, 26, 6, [236, 242, 250], 1);
  // 冰银破甲箭头
  rect(24, 6, 3, 2, [248, 250, 252]);
  put(26, 5, [56, 189, 248]);
  // 翠绿与赤金箭羽
  line(8, 20, 11, 22, [34, 197, 94], 1);
  line(9, 19, 12, 21, [250, 204, 21], 1);
  exportWeapon('elven_bow');
}

// ----------------------------------------------------------------------------
// 9. 星辉法杖 (arcane_staff) — 秘木弯月杖托 + 悬浮炽蓝奥术法球
// ----------------------------------------------------------------------------
function weaponArcaneStaff() {
  shadow(16, 28, 8, 2);
  useLayer(L_BASE);
  // 斜向魔木长杖
  diagStroke(20, 11, 6, 25, [112, 72, 42], 1);
  line(20, 11, 7, 24, [156, 104, 60], 1);
  // 金铜月牙杖冠
  ell(22, 9, 6, 6, [235, 180, 42]);
  ell(23, 8, 4, 4, [0, 0, 0, 0]);
  useLayer(L_DETAIL);
  // 悬浮亮青奥术星核
  ell(23, 8, 3, 3, [56, 189, 248]);
  ell(23, 8, 2, 2, [186, 230, 253]);
  put(22, 7, [255, 255, 255]);
  // 杖身紫金箍环与底部宝石
  line(16, 13, 18, 15, [250, 204, 21], 2);
  line(11, 18, 13, 20, [168, 85, 247], 2);
  ell(6, 25, 2, 2, [235, 180, 42]);
  // 环绕奥术星尘
  put(16, 5, [125, 211, 252]);
  put(27, 13, [192, 132, 252]);
  exportWeapon('arcane_staff');
}

// ----------------------------------------------------------------------------
// 10. 圣光权杖 (holy_mace) — 象牙黄金圣十字权杖，顶部绽放圣光羽翼
// ----------------------------------------------------------------------------
function weaponHolyMace() {
  shadow(16, 28, 8, 2);
  useLayer(L_BASE);
  // 象牙白银圣柄
  diagStroke(19, 12, 6, 25, [203, 213, 225], 1);
  line(19, 12, 7, 24, [241, 245, 249], 1);
  // 黄金太阳锤头/权杖首
  ell(22, 9, 5, 5, [235, 178, 32]);
  useLayer(L_DETAIL);
  // 璀璨圣光十字与羽翼尖刺
  rect(21, 3, 2, 12, [254, 240, 138]);
  rect(16, 8, 12, 2, [254, 240, 138]);
  ell(22, 9, 2, 2, [255, 255, 255]);
  // 金环与底部圣蓝宝石
  line(15, 14, 17, 16, [250, 204, 21], 2);
  line(10, 19, 12, 21, [250, 204, 21], 2);
  ell(6, 25, 2, 2, [56, 189, 248]);
  put(6, 24, [224, 242, 254]);
  exportWeapon('holy_mace');
}

const WEAPON_JOBS = [
  weaponIronSword,
  weaponHunterBlade,
  weaponRuneGreatsword,
  weaponMithrilKatana,
  weaponDawnGreatsword,
  weaponBattleAxe,
  weaponTwinDaggers,
  weaponElvenBow,
  weaponArcaneStaff,
  weaponHolyMace,
];

for (const fn of WEAPON_JOBS) {
  clearAll();
  fn();
}

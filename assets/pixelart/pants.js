// 32×32 裤子图标（LibreSprite 绘制）
const W = 32, H = 32;
const sprite = app.activeSprite;
const img = sprite.layer(0).cel(0).image;
const col = app.pixelColor;

function put(x, y, c) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  img.putPixel(x | 0, y | 0, col.rgba(c[0], c[1], c[2], 255));
}
function rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c); }

for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) put(x, y, [0, 0, 0, 0]);

// 腰带
rect(9, 6, 14, 3, [120, 80, 45]);
rect(9, 6, 14, 1, [160, 110, 60]);
rect(15, 6, 2, 3, [220, 180, 80]);
// 裤身
rect(10, 9, 12, 9, [70, 100, 160]);
rect(10, 9, 12, 1, [90, 125, 190]);
// 两条裤腿
rect(10, 18, 5, 9, [70, 100, 160]);
rect(17, 18, 5, 9, [70, 100, 160]);
rect(10, 25, 5, 2, [50, 75, 125]);
rect(17, 25, 5, 2, [50, 75, 125]);
// 缝线
rect(15, 9, 1, 9, [50, 75, 125]);
// 描边
const opaque = new Set();
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (col.rgbaA(img.getPixel(x, y)) >= 200) opaque.add(x + ',' + y);
const adds = [];
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  if (col.rgbaA(img.getPixel(x, y)) >= 10) continue;
  if (opaque.has((x - 1) + ',' + y) || opaque.has((x + 1) + ',' + y) || opaque.has(x + ',' + (y - 1)) || opaque.has(x + ',' + (y + 1))) adds.push([x, y]);
}
for (const p of adds) put(p[0], p[1], [24, 20, 32]);
sprite.saveAs('assets/pixel/items/pants.png');
console.log('pants icon saved');

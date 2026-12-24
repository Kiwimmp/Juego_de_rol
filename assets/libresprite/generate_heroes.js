// ============================================================================
// LibreSprite 1.3 十二职业英雄素材生成脚本（32×32 · 4 独立可编辑图层）
// ----------------------------------------------------------------------------
// 图层结构（在 LibreSprite 中打开任意 .ase 均可独立开关/修改）：
//   Layer 0: Shadow  — 底部投影（半透明）
//   Layer 1: Base    — 角色躯干/主体剪影与基础明暗
//   Layer 2: Detail  — 武器、护甲、头饰、宝石高光、魔法特效
//   Layer 3: Outline — 自动生成的 1px 统一深色描边
//
// 运行方式：
//   libresprite.exe -b assets/libresprite/_base32_4layers.ase --script assets/libresprite/generate_heroes.js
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

// Layered 32 px portraits. Each row is a pixel run; dots leave the layer untouched.
let ink;
function stamp(x,y,rows) {
  rows.split('/').forEach((row,j)=>{
    for(let i=0;i<row.length;i++) if(row[i]!=='.') put(x+i,y+j,ink[row[i]]);
  });
}
function start(cloth,hair,robe,mask) {
  clearAll();shadow(15,29,10,1);
  ink={};
  const hex='151329 30243d 824338 d88040 ffcd65 fff1ad 404268 7c87ae c0dbec f8ffff b95f53 eb9971 ffce97 ffe9bb '+cloth+' '+hair;
  hex.split(' ').forEach((h,i)=>{ink['kxrgGYstuwmfpP1234abcd'[i]]=[0,2,4].map(n=>parseInt(h.substr(n,2),16));});
  stamp(6,16,'...111111111111/...1222333222111/..12223333222111/.1222233322222111/.1222333322222211/122333222222222211/123322222211122221/132221111111112221/12211111..11111221/12111.......111121/11..............11');
  stamp(9,24,'..sssx..xsss./.sttsx..xtts./.xsssx..xsssx/.grxxx..xrgxx/ssxxxk..kxxsss/kkkkkk..kkkkkk');
  if(robe) stamp(7,17,'....222222222/...332u333u222/..3322tu3ut2211/..32221tGt12211/..22111xgx11111/..1rrgGGYGGgr11/..22221gGg12221/.233321gGg122221/.343321gGg122321/3433221gYg122232/3GGggggGYGggggGG2/g221111gGg111122g');
  else stamp(8,17,'..sttttttttts/.tuuutssstuuut/tuutts222sttuts/tststt333ttssts/ssxs.stttsx.sss/.xx..2sss2..xx/.ss.rrgYGgr.ss/.tx.22rgr22.xt/.xx332111233xx/...gg1...1gg');
  stamp(7,6,'.....aaaaaaa/...abcccccbbba/..abccccccccbba/.abcccccccccbbba/.abccccccccccbbb/abbbffpppppppbbba/abbfmfffffffpfbba/abcfmkkppppkkfbba/abcpPkwpPPpkwpfba/abcpPkkPPPPkkpfba/.abfmfpPPPPpfmba/..abffppppppfba/...aaamffffmaa');
  if(mask)stamp(9,12,'1111111111111/1kkk44kkkk44kk/1kkk3wkkkk3wkk/1kkkkkkkkkkkkk/.122222222221/..1333333221/...12222221');
  useLayer(2);
}
function done(id){
  exportAsset('assets/libresprite/heroes/'+id+'.ase',['assets/pixel/heroes/'+id+'.png'],[15,13,35]);
}
function fringe(){
 stamp(7,5,'......bbbbbbb/....bccddddccb/...bcdccccccccb/..bcdccccccccccb/.bcdcccbcccbbcccb/.bcccbcbccbbabbcb/abccbbcbcbba..abc/abcbabbcba.....ab/aba..aba........b');
}
function staff(){
 stamp(24,12,'.Gr/.Gr/.gr/.gr/.gr/.gr/.gr/.gr/.gr/.gr/ffr/pPr/mfr/.gr/.gr/.Gr/.g');
}
function spark(x,y){stamp(x,y,'.4/4w4/.4');}
// Azure warden
start('202e68 2854ae 468afa 89e9ff','442430 87323a d55339 ff9453',false,true);
stamp(6,2,'..22222333/...3444333332/..333222223332/.32......12232/2.........1GGg');
stamp(7,6,'.....stuuutss/...stuwGGYGuuts/..tuwutgYGgttuts/.tuuttugYGgttsuts/.utttttgGgtttttss/ttsssssGGGssssssst/uuggGGGYYYGGGgggtt/tskkkkksGskkkkkkst/tskk44ksGskk44kksst/stskk3ksGs3kkksst/ststsssgGgssststs/.stststgGgtststs/..ststtgGgttsts/....ssttgttss');
stamp(20,15,'....YG/...YG3G/..YG334G/.YG33333G/YG3332222G/G22GGYG22g/G222gG222g/g222gG222r/.g21gG112r/.g21gG11r/..g1gG1r/...gGGr/....gr');
stamp(4,12,'.w/.wu/uwt/utt/utt/utt/utt/utt/utt/utt/YGGGG/.g/.r/.G');
done('shield_knight');
// Obsidian colossus, lava seams and stone gauntlets
start('402339 8f3442 e6552f ffba47','241d37 473952 796579 b99493',false,true);
stamp(6,3,'....bccbb...cb/...bccdddcbccdb/..bccbbcccccbbcb/.bcbbbaccccaaabcb/bcbaaaab44baaaaacb/bbaabcba33abccbaab/abcdddcb33bcdddcb/aabbbbbcGGcbbbbba');
stamp(3,3,'Y......................Y/YG....................GY/.Yg..................gY/.YGGg..............gGGY/..rGGGg..........gGGGr/...rgGg..........gGgr');
stamp(9,14,'a33b..b44b..b33a/.abbcck33kccbba/..bcdcb33bcdcb/..abcbbggbbcba/...aba3GG3aba/....a34YY43a/.....a3443a/......a33a');
stamp(2,12,'...bcddcb/..bccbcddc/.bcba33abc/bcba3443ab/aba33bb3a/.a3a..aa');
stamp(21,12,'..bcddcb/.bcdcbccb/.cba33abcb/.ba3443abc/..a3bb33aa/...aa..a3');
stamp(1,18,'..bbbbbb/.cdc3cdcbb/bcb343bccb/ba33b33bab/aa3bcb3aaa/bba343abba/aba33aabba/.abbbbbba/..aa..aa');
stamp(21,18,'.bbbbbbb/bcd3cdcdcb/cb343bcbcb/ba33b33bab/aa3bcb3aaa/bba343abba/aba33aabba/.abbbbbba/..aa..aa');
done('wild_colossus');
// Violet night
start('291846 4d2985 8d47d7 f994ff','241239 49265b 8b438e c370d0',false,true);
stamp(5,3,'........33333/......334433322/.....34433332222/....3433322222222/...343322222222222/..34332211111222222/..33221123332112222/.3322133gGYGg3311222/.32213gGgrrrgGg31122/32213gr.......rg3112/3211.............112/321...............12/221...............12/221...............11/21.................1');
stamp(7,17,'...3443333333332/..33333222222222/.3322222111111/3322/32');
stamp(1,17,'w/uw/uwu/.uwu/..uwt/...utt/....utG/....Gggg/.....ggx/......x');
stamp(21,17,'........w/.......wu/......wut/.....wut/....wut/...wut/..Gut/.gggG/.xgg/.x');
done('shadow_assassin');
// Gunblade dancer, sweeping silver braid and paired pistols
start('171f44 18486b 10adb4 90fff5','484064 807eb0 c1c4e6 fff8f2',false,false);
stamp(2,2,'..bccccc/.bcdcccdcb/bdccbbbcbbba/bcb....aabGg/bba......gYG/ba......abcc/a.......aa');
fringe();
stamp(5,5,'.....3444333332/...33322222222111/..2211111111111111/.1111gYYYYYYYYggggg/gggGGGGGGGGGggggggr/..............gG/...............Y');
stamp(19,2,'.......4/......44/....4343/...3433/..3432/..33/.32/G');
stamp(8,17,'...3333344433/...1222333321/..uut2gYg2tuu/.sssttgGgttsss/....t2222t/....ggYGgg/...321ggr23/...32....123/..32......123/.34........123/34..........13');
stamp(1,9,'w/uw/uw/ut/utgG/utst/utst/utst/u4st/.4st/.3sg/.gGGgg/..ggkG/..pPf/..mf/..rg');
stamp(23,9,'......w/.....wu/.....ut/....utt/....ut/..Ggut/..stu/...tu/..stu/..s4u/.gs4/.G3g/GGGg/Gkgg/.pPf/..mf/..gr');
spark(4,6);
done('gunblade_dancer');

// Winter diadem
start('173571 2563b2 42b8ee b1faff','394690 688cca b9eafe f5ffff',true,false);
fringe();
stamp(5,10,'.dc/ccb/ccb/ccb/ccb/ccb/ccb/ccb/cdb/cdb/cdb/cbb/cbb/bb/b');
stamp(6,2,'.........w/........w43/..w.....443.....w/..43...44332...34/..443..43332..343/...443.33223.343/...u4433ww43343u/....uu34w4333uu/.....stu43uuts/.......s3ss');
staff();stamp(22,4,'...w/..w43/.w4433/w444332/u443332/.43332/..332/..u3u/.tuut');
spark(3,10);spark(27,15);spark(3,21);
done('frost_mage');
// Ember witch
start('681532 b42d28 fa601e ffd14e','8b2728 d54520 ff812b ffd25c',true,false);
fringe();
stamp(2,1,'.............11111111/...........1222222221/..........12333221.12/.........12333221...3/........123332221...4/.......1233322221/......12rrgGGYGGg/.....1gGGYgggrrgg1/..22222222222222222111/333333333333333322222221/..1111111111111111111');
stamp(5,12,'bcc..............cb/ccb..............cc/ccb..............bc/ccb..............bc/ccb..............bc/.ccb............bc/.cdc............bc/..cdc..........cbc/...cc..........cb');
stamp(21,8,'.....3/....33/...343..3/...3433.3/.3.344333/.33344433/.3344Y432/.234YY432/..234432/...2222/..gGGGGg/...xssx/...tuuut/...ssst');
spark(3,19);spark(27,5);
done('flame_mage');
// Stormcaller
start('39264d 785031 e8aa22 fff24e','251b42 443373 705ac0 bab2fe',true,true);
stamp(5,2,'......s....s/...s..ts..st..s/...tt.stssts.tt/...tutsttttstut/....tutuuuutut/....stttttttts/...ssgGGYYGGgss/..sttGg3443gGtts/.stuugGg44gGguuts/sttts..g33g..sttts/stts....3.....stts/tts............sts/tss............sss/ss..............ss/s................s');
stamp(10,14,'kk4wkk3kk4wk/kk33kkkkk33k');
stamp(22,2,'......44/.....443/....443/...443/..443/.4433333/4444443/...443/..443/.443/.43/43');
stamp(21,15,'...Y/..G3G/.G343G/..G3G/...G/..sss/.tuuut/.sttts');
stamp(2,14,'..4/.43/43/4444/..43/.43/.3');
done('thunder_mage');
// Sea oracle
start('123362 135f97 07c7c7 81fff6','192b68 25569e 128eca 75f5ef',true,false);
fringe();
stamp(4,4,'.....ccccccc/...cdccddddcc/..cdccbbccdddc/..cccbbb..cccdc/.ccbbb.....ccdc/cdcb........ccb/cdb.........ccb/cbb.........bc/cba.........b/cba/cba/cba/cbb/cdb/cdcb/.cdcb/...ccc..c/....cccc/.....bb');
stamp(16,6,'......4../.....43.4/....44343/...34433/..uYuw33/..GwwY3333/...uGu33/....G.333/....4/....3');
stamp(21,13,'....444/...4www4/..4w44334/.4w4333324/.443332222/.433322442/.332224w42/..2222442/...22222/..tuuuut/...tstt');
stamp(2,21,'..4......4/.434....43/.343333343/..23343332/....2222');
spark(3,6);spark(26,3);
done('tide_mage');
// Spring druid
start('164139 238349 71cc52 deff97','72392f b96732 eb9851 ffdd83',true,false);
fringe();
stamp(4,2,'.g...g..........g...g/.G..gG..........Gg..G/.Gg.G............G.gG/..GGG............GGG/....G3..........3G/..33433........33433/...33332..Y...23333/....2233GYwYG3322/.......22YGY22/..........Y');
stamp(6,16,'bc...............cb/cc...............cc/bdb.............bdb/.cbb...........bbc/.bcb...........bcb/..Gg...........gG/..cb...........bc/..bc...........cb');
staff();
stamp(22,6,'...4/..343/.43433/.34332/..232/33.g.433/243g3322/.23332/..2G2');
spark(3,15);spark(27,17);
done('life_priest');
// Sun mitre
start('735067 9d91b0 cdd6ef ffffee','744442 d68b55 ffca67 fff2ac',true,false);
fringe();
stamp(8,1,'.......Y/.....GGYGG/...GGwwYwwGG/..GwwwwGwwwwG/.GwwwwGGGwwwwG/.GwwwwwGwwwwwG/.GuwwwwGwwwwuG/.GuuuuuGuuuuuG/.GGGGGYwYGGGGG/.rrrrrgGgrrrrr');
stamp(6,11,'wu..............uw/wu..............uw/wu..............uw/wu..............uw/wu..............uw/wu..............uw/wu..............uw/wGu............uGw/wuG............Guw/uuG............Guu');
staff();
stamp(22,4,'...Y/..GYG/.G.Y.G/GYYwYYG/.G.Y.G/..GYG/...G/..GYG');
stamp(3,18,'Gggggg/Gwwwwu/Grrrgr/GrrYgr/GrYYYr/GrrYgr/Grrrrr/Gggggg');
done('holy_bishop');
// Eclipse seer
start('211533 47206c 9239b8 ea86ff','171531 26194d 522975 a161d9',true,true);
stamp(3,2,'..3...................3/.32.......33333.......23/.32.....334433333.....23/.32....34333333222....23/.332..3433333322222..233/..332332222222222222233/..233333333333333333332/...2222gggggYggggg2222/....22....g4w4g....22/...221.....g4g.....122/...221......g......122/...221.............122/...221.............122/...21...............12/..221...............122/..21.................12/.221.................122');
stamp(20,16,'....333/...34443/..3433343/.3431w1333/..3433343/...34443/....333/..stttts/..sssss');
stamp(10,19,'g.......g/.G.....G/..gg.gg/...YwY/...sks');
spark(3,21);spark(27,13);
done('curse_warlock');
// Minstrel
start('103543 116760 20b691 80f4bb','5e2437 953939 d46537 ffbd56',true,false);
fringe();
stamp(3,3,'...23333333333/..23334444333333/.2333333333333322/233322222222222222/22222ggGGGGGGgg2222/.21gGGrrrrrrrrGGg221/..3333333333333333333/33332222222222222222222');
stamp(17,1,'.........wwu/.......wwwu/.....wwwwu/....wwuwu/...wwuwu/...wuut/..uut/.Gu/gG');
stamp(7,17,'....gGGGGGGGGG/....rgrrrrgrrr/.....GrrggG/...grrgggg/..grr');
stamp(14,15,'...........GYG/..........GGgG/.........GGgr/........GGgr/.......GGgr/..ggggGGgr/.GYGGGGgr/GGrrgggrr/Ggrxxrgrg/GgrxxrgGG/.GgrrrGG/..GGGGG');
stamp(3,13,'...YYY/...G.G/...G.G/.GGgGG/.GG.GG');
done('war_bard');


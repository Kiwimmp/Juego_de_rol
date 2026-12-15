// ============================================================================
// LibreSprite 1.3 六阵营怪物素材生成脚本（32×32 · 4 独立可编辑图层）
// ----------------------------------------------------------------------------
// 图层结构（在 LibreSprite 中打开任意 .ase 均可独立开关/修改）：
//   Layer 0: Shadow  — 底部投影（半透明）
//   Layer 1: Base    — 角色躯干/主体剪影与基础明暗
//   Layer 2: Detail  — 武器、护甲、头饰、宝石高光、魔法特效
//   Layer 3: Outline — 自动生成的 1px 统一深色描边
//
// 运行方式：
//   libresprite.exe -b assets/libresprite/_base32_4layers.ase --script assets/libresprite/generate_monsters.js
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
// Skin a-d, cloth 1-4, magic e-f, metal s-w, brass r-Y.
const palettes = {
 bandit:'743534 bb6041 ef9a5d ffd390 531833 a82138 e63c39 ff8252 ff771b fff078',
 goblin:'27533b 519536 95d947 e0fc85 38204e 632e83 ab52bb f496f7 65ff5a e5ff78',
 orc:'124039 20735c 37ae76 87ed98 541e26 a3401d f78220 ffd65a ff4420 ffdf4a',
 undead:'49516d 828e9e c4cdbf fff7da 20244d 354099 6554db ac96ff 00dcdf 86fffc'
};
function prepare(race,colors){
 clearAll();shadow(15,29,race==='orc'?12:9,1);
 ink={};
 const hex='121023 342032 723430 be672c ffc14b fff2ac 3c405d 687698 a8c6dc f5fcff '+colors;
 hex.split(' ').forEach((h,i)=>{ink['kxrgGYstuwabcd1234ef'[i]]=[0,2,4].map(n=>parseInt(h.substr(n,2),16));});
}
function begin(race,job){
 prepare(race,palettes[race]);
 const lean=job==='assassin';
 stamp(7,22,'...11111..11111/...bbbaa..abbba/...xxrrx..xrrxx/..xgggrx..xrgggx/..xsxxxk..kxxxsx/.xstssx....xsstsx/.xxxxxk....kxxxxx');
 if(job==='arcanist'){
 stamp(6,16,'....33333333333/...3422111112223/..3422g33333g2223/.342221g333g122223/34222211gYg11222223/32212111GeG11121222/22112111rgr11121122/21.231112g211132..1/1..231132g2311321.1/..2321132G2311232/.23321232Y23212332/233221232G232122332/3gggggggGYGggggggg3');
 } else {
 stamp(7,16,'...111111111111/..23333333333221/.33222g22222g2221/.332221g222g12221/abca2211g2g112acba/bcca22211G1122accb/xxrx.222g1g22.xrxx/gggr.rrgGYGgr.rggg/xxrx.11rGGGr1.xrxx/...233322122333/..22221....12222');
 if(!lean) stamp(5,16,'..tttt...........tttt/.uwwwut.........tuwwwu/utttttts.......sttttttu/tssGsssx.......xsssGsst/sssssss.........sssssss');
 else stamp(2,17,'..333333333333333333/34333222222222222222/3322111111111133333/22...........22222/1...........22222');
 }
 if(race==='bandit'){
 stamp(8,6,'...xxxxxxxxx/..xrrgggrrrxx/.xrrggrrrrrrxx/xrrrrrrrrrrrxxx/xrrbbbbbbbbbrxx/xrbbccccccccbrx/xxbxxcccccxxbxx/bbcddxxcxxddcbb/bbckwkcccwkkcbb/abckkkcdckkkcba/.abcccbbbcccba/..abbcccccbbx/...xaaabbbax');
 stamp(8,15,'..33333333333/.3443332222222/.2333322222211/..22222221111/...111111111');
 }else if(race==='goblin'){
 stamp(3,9,'..........bbbbb/.......bbccccccbb/d.....bccddddccccb.....d/cdb..bccddccccccccb..bdc/bccbbccccccccccccccbbccb/.brgbbxcccccccccxbbgrb/.bggrbcxxxcccxxxcbrggb/..bgbcYYekcckeYYcbgb/...abcGGkkcdkkGGcba/....abcccbcdcbccba/.....abccbcdbccba/......awxxbbxxwa/.......awxxxxwa/........abbbba');
 stamp(5,17,'G...................G/g...................g');
 }else if(race==='orc'){
 stamp(5,5,'......bbbbbbb/....bbcccccccbb/..bbccddddcccccbb/.bccddccccccccccbb/.bcccccccccccccccb/bbbcccccccccccccbbb/bccbbbbbcccbbbbbccb/abccxxxbbbbbxxxccba/abcbkYYkxxxkYYkbcba/.abbkGGkcbckGGkbba/..abccccaaaccccba/.bccccccGbGccccccb/.bwccbbbrgrbbbccwb/.buwxxxxxxxxxxxwub/.bcuwbcccccccbwucb/..bbcccccccccccbb/....abbbbbbbbba');
 stamp(3,10,'dc...................cd/bcb.................bcb/.bba...............abb/..aa...............aa');
 }else{
 stamp(8,6,'....ccccccc/..ccdddddddcc/.cdddddddddccc/.cdddcdddddccb/cdddcccdddcccbb/cddccccccccccbb/cdckkkcccckkkcb/cckkkkkcckkkkkb/bckkffkcckffkkb/bckkeekcckeekkb/.bckkkckkckkkb/.bcccbckkcbccb/...bcxxxxxcb/...cxcxcxcxc/...bcccccccb/....bbbbbbb');
 }
 useLayer(2);
}
function save(race,job){
 const id=race+'_'+job;
 exportAsset('assets/libresprite/enemies/'+id+'.ase',['assets/pixel/enemies/'+id+'.png'],[14,12,30]);
}
function spark(x,y){stamp(x,y,'.e/efe/.e');}
function shield(race){
 stamp(17,16,'.....GGG/...GGYYYGG/.GG3322233GG/G33222222233G/G32111111123g/g22111111122g/g22111111122g/r22111111122r/.g221111122g/.g322111223g/..g3221223g/...g32223g/....g333g/.....ggg');
 const mark={
 bandit:'G.....G/.G...G/..G.G/...Y/..G.G/.G...G/G.....G',
 goblin:'..uuu../.uwwwu./uwxwxwu/utxwxtu/.tuuut./..t.t..',
 orc:'Y..Y..Y/YG.Y.GY/.G.Y.G./.G.Y.G./.g.G.g./...G.../...g...',
 undead:'...e/..efe/.ef.fe/ef...fe/.ef.fe/..efe/...e'
 };
 stamp(20,20,mark[race]);
 stamp(3,9,'..w/.wu/.wu/.wu/.wu/.wu/.wu/.wu/.wu/.wu/.wu/.wu/GYYG/.gr/.xx/.xx/.gr/.G');
}
function axe(race){
 stamp(1,3,'.....G/....GYg/.w..rgr..w/.uwwrgrwwu/.uutGGGttu/wutssGssstu/utssgGgrsst/uts.rgr..st/ts..rgr...s/s...rgr/....rgr/....rgr/....rgr/....rgr/....rgr/....rgr/....rgr/....rgr/....rgr/....bcb/....abb/....xrx/....rgr/....rgr/....rGr/.....G');
 stamp(5,8,race==='undead'?'efe/.f':'.Y/.G');
 stamp(22,20,'..suss/.uttstt/ssGGGss/.ssssss/.bcccba/.abbbba/..aaaa');
}
function blades(){
 stamp(1,15,'w/wu/uwt/.uwt/..uwt/...uwt/....uwt/.....uwG/.....Gggg/......Grx/.......xx/........g');
 stamp(21,15,'........w/.......uw/......twu/.....twu/....twu/...twu/..twu/.Gwu/gggG/xrG/xx/g');
}
function staff(){
 stamp(24,12,'GGr/.Gr/.gr/.gr/.gr/.gr/.gr/.gr/.gr/.gr/bcb/abb/xxx/.gr/.gr/.Gr/.G');
 spark(3,18);
 stamp(3,22,'..cbb/.abbb/..xxr/..ggr');
}


// Red sash outlaws
begin('bandit','vanguard');
stamp(6,4,'.......stttss/.....stuwutttss/...sttuGGGGGttss/..stuutgtttgtttts/..tuuutgtttgtttts/.stttttgtttgttttss/ssGGssssGGGssssGGss/ttttttttttttttttttt');
stamp(17,12,'....x/...xx/kkkx/kkkx/.kk');
shield('bandit');save('bandit','vanguard');

begin('bandit','bruiser');
stamp(9,4,'....33333333/..334444433333/.34433333333332/343333322222222333/33322222ww2222232233/2222222wkkw22111.2233/11111111ww11111...2222/...............32....2/................32/.................2');
stamp(18,13,'...r/..r/..r/.r');
axe('bandit');save('bandit','bruiser');

begin('bandit','assassin');
stamp(5,3,'..........3333333/.......334433322/.....34433333222/....3433322222222/...343322111122222/..3432211xxx1112222/..33221xxxxxxx11222/.33211..........1222/.3221............1222/3321..............122/3211..............112/321................12/221................12/21..................1');
stamp(10,15,'334433333333/222233333222/111122222221');
blades();save('bandit','assassin');

begin('bandit','arcanist');
stamp(5,3,'.........rgggggr/.......rgggGrgrr/......rggggrrrr/.....rggggrrrrx/....gggggrrrrrr/...r333333333333/.rggGGGGGGGGGGGGgr/ggggggggggggggggggrr/rrrrrrrrrrrrrrrrrrrrr');
staff();
stamp(22,4,'...G/..ggg/.gGGGg/ggggggg/.GefeG/.GfffG/.GefeG/ggggggg/..GGG');
spark(1,11);save('bandit','arcanist');

// Moss-ear raiders
begin('goblin','vanguard');
stamp(6,5,'..........G/.........gGg/......stttttts/....stwwuutttts/...stuutttttttts/..stttstttttsttts/..ssGsGssGssGsGss/.ttttttttttttttttt');
shield('goblin');save('goblin','vanguard');

begin('goblin','bruiser');
stamp(10,3,'......4/.....443..4/..4.4433343/..44333333/..34333332/.433332222/..3322222/.22222222/..1111111');
stamp(18,19,'..w...w/.wut.wut/uttttttts/tssGssGss');
axe('goblin');save('goblin','bruiser');

begin('goblin','assassin');
stamp(6,6,'.......22222222222233/.....234443332211...32/....233333222221.....2/...23322222111122/..2332211111222222/.2332211......11222/.33221..........122/33221............12');
stamp(9,18,'..2222233322222/.2333333322222/..22222222111/...111111111');
blades();save('goblin','assassin');

begin('goblin','arcanist');
stamp(4,4,'......333333/....33444433333/...344ww43333333/..3333ww3333ww333/.33ww3333322ww2222/333ww33332222222222/22222222222222111111/.YYgGGGGGGGGgggrrrr');
staff();
stamp(22,4,'...G/..grg/..eee/..efe/.effee/efffeee/efeeeee/.eeeee/..ggg');
spark(28,15);save('goblin','arcanist');

// Iron tusk clan
begin('orc','vanguard');
stamp(3,3,'w......................w/uw.......sssss........wu/.uw....stttuttts.....wu/.uut..sttttGtttts...tuu/..tuuttttttGtttttttuut/...stttssssGsssstttss/....ssGssGGYGGssGsss/....ttttttgGgttttttt/..........sGs/...........g');
shield('orc');save('orc','vanguard');

begin('orc','bruiser');
stamp(10,1,'.....3...3/..3.343.43/..34344343/..34333332/.3333222222/..22211111/...11...11');
stamp(9,13,'2............2/.3..........3/..3........3/..2........2');
stamp(21,15,'..u....u/..tu..ut/.sttsttts/tuutttttts/tsGssGssss/sssssssss');
axe('orc');save('orc','bruiser');

begin('orc','assassin');
stamp(4,5,'.....22222222222/...233334443333322/..23333333333332222/..22222222222222222222/1111111111111111111..22/3.....................2/33/..33/...2');
stamp(8,12,'.xxx.......xxx/..xx.......xx/...x.......x');
blades();save('orc','assassin');

begin('orc','arcanist');
stamp(3,1,'...w...3...4...3...w/...uw..43.343.34..wu/....uw.343343343.wu/....uu33333333333uu/.....t3322www2233t/......22uwuuuwu22/.......uwwkxkwwu/.......uwwkxkwwu/........utwwwtu/.........wkwkw');
staff();
stamp(22,3,'u......u/tu....ut/.tueeut/.geffeg/.geffeg/..geeg/..gggg/..uggu/.u.GG.u');
spark(4,11);save('orc','arcanist');

// Drowned legion
begin('undead','vanguard');
stamp(6,2,'.......33333333/......3433222222/......32.....122/.....sttttts...2/...stuutttttts/..stuuttttsstts/.stuttsss..sttts/.ttttttttttttsss/ssGeeGsssGssGssss/sttttttssstttttss/ss.....sts.....ss/ss......s......ss');
shield('undead');save('undead','vanguard');

begin('undead','bruiser');
stamp(11,2,'..e...f...e/.efe.ef..ef/.efeefe.eef/.effeffeffe/..eeeeeeeee');
stamp(17,6,'..x/.x./..x/..x/..xx');
stamp(10,21,'u........u/.ucbbbbcu/..xccbcx/.ucbbbbcu/u...c....u');
axe('undead');save('undead','bruiser');

begin('undead','assassin');
stamp(4,3,'....2222222222/.....23344433322/.....223333333322/....22332222222222/...2332211111112222/..233221.......12222/..33221.........1122/.33221............122/.3221..............12/33221..............122/3221...............122/3211...............112/321.................12/22..................12/21...................2');
blades();stamp(2,17,'e/.e/..e/...e');stamp(26,17,'...e/..e/.e/e');
save('undead','assassin');

begin('undead','arcanist');
stamp(7,1,'........e/..G....efe....G/..gG..GefeG..Gg/..ggGGGGfGGGGgg/..gGgggGfGgggGg/..gGggGefeGggGg/..gGGGGGeGGGGGg/..rrrrrrrrrrrrr');
stamp(7,19,'G...............G/.G.............G/..GG.........GG/....GG..e..GG/......GefeG/........e');
staff();stamp(22,3,'..u..e/.u..ef/.u.efe/u..effe/ueeffee/uefeee/.ueee.u/.uuuut/..tut');
spark(4,8);spark(27,16);
save('undead','arcanist');

// Wild beasts
function beast(colors){
 prepare('beast',colors);
 stamp(5,16,'.....abbbbbbbba/...abcccccccccbba/..abccbbbbbcccccba/.abccbbbaaaabbccbba/abccbcbbddddbbcbccba/abcbccbbdccdbbccbcba/abbcccbbdccdbbcccbba/abbcccbabddbabcccbba/.abccba..bb..abccba/.abccba......abccba/.abbbba......abbbba/abbbbbba....abbbbbba/actctcba....abctctca/aaaaaaa......aaaaaaa');
}
beast('372033 64333a 9c4e3b e7894a 26304b 455779 7c9aba bde1ef ff7832 fff69b');
stamp(4,7,'ccc.....cccccc.....ccc/bdcc..ccdddddccc..ccdb/bbbdcccdccccccccccdbbb/.abbccccbbbbbbccccbba/..abccbbbbbbbbbbccba/..abbbccbbbbbbccbbba/.abbbabbccbbccbbabbba/.abbbakkffbbffkkabbba/.abbbbakkcccckkabbbba/..abbccccddddccccbba/..abbbccggggggccbbba/...abbbgrkrrkrgbbba/....abbgrkrrkrgbba/.....abbrrrrrrbba/.......abbbbbba');
useLayer(2);
stamp(5,4,'........3333/......34444333/....344333333222/...34333222222222/..3432222111122222/.3322211gGGg1122222/3222111gGYYGg1111222/1111...1gGGg1...1111/........1gg1/.........11');
stamp(8,14,'kffk......kffk/.e..........e');
stamp(4,15,'w....................w/wu..................uw/.wu................uw/.uwwu............uwwu/..uuwwu........uwwuu/....uuu........uuu');
stamp(2,20,'..34433..........33443/.3433221........1223343/3322G221........122G2233/22111111........11111122');
save('beast','vanguard');

beast('421e30 803135 c25434 ffa344 522133 a43921 f57521 ffd462 ff4a21 ffff8c');
stamp(5,5,'..ccc..........ccc/.cdddc..cccc..cdddc/.cbabccddddddccbabc/.cbbccccccccccccbbc/..bccddccccccddccb/..bccccbbccbbccccb/.bccbbbccbbccbbbccb/.bcbkkffbbbbffkkbcb/.bccaeecccccceeaccb/.bcccccddddddcccccb/..bccddxxxxxxddccb/..bbcdxxkkkkxxdcbb/...bckwkkkkkkwkcb/...bcukkkkkkkkucb/....bkkk3333kkkb/.....bbccccccbb/.......bbbbbb');
useLayer(2);
stamp(12,15,'dddddd/.kxxk/..kk');
stamp(10,2,'.....3/...3.43..3/..34344343/.343333332/..3332222/..2211111');
function paw(x,y){
 stamp(x,y,'..ddcc/.dccccc/ccbbcbcb/cbdbdbdb/bbbbbbbb/baaabaab/awawawa/.u.u.u');
}
paw(1,16);paw(21,16);
stamp(11,21,'g.......g/.Gg...gG/..ggGgg/...gfg/....g');
save('beast','bruiser');

beast('1d1b3c 3e3665 7363ae b1a1f7 261552 512493 9945e3 f285ff 1df9b5 caff70');
stamp(20,6,'.......ccc/......cdccc/......ccabb/.......a.bbc/.........bc/........bbc/.......bbcc/......bbc/.....bbc/....bbc/...bbc/..bbc');
stamp(4,7,'dc.............cd/cccb.........bccc/c33cb.......bc33c/cb33ccdddddcc33bc/.bccbcccccccbccb/.bbbbcccccccbbbb/.bccbbbbcbbbbccb/bbbcccbbbbbcccbbb/bbbkkkccbcckkkbbb/abbkffekbkeffkbba/.abbkekcbckekbba/.bbccccxxxccccbb/..abccbbkbbccba/...abbbcccbbba/.....aaaaaaa');
useLayer(2);
stamp(3,19,'..233333333333333/....22233333222223333/......22222222....223333/.....................22233');
stamp(1,22,'...ccc..............ccc/..ccbbb............bbbcc/.bbbbbba..........abbbbbb/..ueueu............ueueu/.u.u.u..............u.u.u');
save('beast','assassin');

beast('503365 9c5e93 e39bbc fff1ef 2545a6 2876d6 45d2ff ccffff 43f2ff ffffff');
stamp(1,11,'.d.........................d/.dd..........d............dd/.dcd........ddd..........dcd/.dccd......d33dd........dccd/..dccd....d3333d.......dccd/..dcccd..d333333d.....dcccd/...dcccd.d333333d....dcccd/...dbbccd33333333d..dccbbd/....dbbbcd3333333d.dccbbd/.....dbbbcdddddddddccbbd/......dbbbbbbbbbbbbbbbd/.......ddddddddddddddd');
stamp(6,3,'d................d/dcd............dcd/dcbd..........dbcd/dcbcd........dcbcd/.dbbcd......dcbbd/.dcbccddddddccbcd/..dccddddddddccd/..cddddddddddddc/..ddccddddddccdd/.dddxkccddcckxd dd/ddddx3fxxxxf3xddd/.dddd22dddd22ddd/..ddddddxxddddd/...ddddddddddd/.....ccddddcc/.......cccc'.replace(" ",""));
useLayer(2);
stamp(13,9,'..e/.efe/efffe/.efe/..e');
stamp(9,18,'G..........G/.Ggg....ggG/...gGYYGg/....G33G/....3ff3/.....33');
spark(2,8);spark(26,7);
save('beast','arcanist');

// Treants
function tree(colors){
 prepare('treant',colors);
 stamp(5,9,'....cccbcccbbccbc/...bcddcbdccbcdbba/..bcbcccbcccbbccba/..bcbcccbcccbbccba/..bccccbbcccbcccba/..bcaxxxbbcbxxxaca/..bcakffexcxeffkab/..acbkeekcbckeekbb/..abccbbcccbabbcba/...bbbcaxxxxxabbb/...abccbbbbbbbcba/..bcbabccbbccbabcb/.bccbbaccccbbabbccb/.bcbabccbeecbbabacb/.abbabcbcffcbabaabb/bccabccbaeeabccbabcb/aba.bcbbaaaabcbba.aa/...bcbcb....abbcb/..bcacba....abbacb/.bcaacba....abbaacb/bba.baa......aba.abb');
 useLayer(2);
}
function crown(x,y){
 stamp(x,y,'......33433/...33444333333/..3443332233443/.343323333223333/34322444332333222/33324333322222332/232332223322122221/12222111222111121/.11..1...11....1');
}
tree('432436 754031 b26e36 f8c86b 174639 328041 82ba39 c5ed59 91eb34 ffff89');
crown(3,4);crown(11,2);
stamp(18,16,'....33333/..332222233/.32cdddddc23/32cdgggggdc23/32dcbbbbbcd23/22dg bdddbgd22/22dgbdgbbgd22/22dgbdddbgd22/12dcbbbbbc d21/.12cdgggdc21/..12cdddc21/...1222221/.....111'.replace(/ /g,''));
stamp(1,13,'...4/..43/..32.3/3.22.3/23bb32/.2cb2/..cb/..cb/..cb/.bccb/.abb a/..cb/..cb/..cb/..bb'.replace(' ',''));
save('treant','vanguard');

tree('391c30 7d3430 c3552a f19b4f 651831 b53420 f47922 ffda4a ff591c fff77a');
stamp(3,2,'..c...................c/..dc...c.........c...cd/..dc..dc.........cd..cd/c.cb..cb.........bc..bc.c/dccbbccb.........bccbbccd/.bbcccb...........bcc cbb/....ccb..4...4....bcc/.....bc33434343333cb/.....233433333332332/....33233222222333223/....22221111111122222'.replace(' ',''));
function logFist(x){
 stamp(x,16,'...4..4/..43.43/.3333333/322232222/bcddcddcb/cdgggggdc/dgbbbbbgd/dgbdddbgd/dgbdgbbgd/dgbdddbgd/cdbbbbbdc/bcdddddcb/.aaaaaaa');
}
logFist(1);logFist(21);
save('treant','bruiser');

tree('241b35 432745 79435a b97970 113242 13605b 1caa7b 83ffc4 ff3075 ffdd54');
stamp(4,4,'...........33333334444/.........344433333322/......3344333222222/....3443332223333/...3433222233332222/..34322234433222222/.3432234333221122222/.33223332211...112222/332232211.........122/322221.............12/2211................1');
stamp(6,18,'..3343333333333332/..2222333332222222/...11122222222111/....2221111112/....221.....21');
stamp(1,12,'4...........................4/43.........................34/43..3...................3..34/34232...................23243/.3432...................2343/.343.....................343/..3423.................3243/..2342.................2432/...234.................432/....232...............232/.....32...............23/.....bbb.............bbb/......bb.............bb');
save('treant','assassin');

tree('402341 77405b b36c74 ffb388 76285c c43d79 ff79ac ffd7d1 32ffd5 d9ff98');
crown(2,5);crown(12,5);crown(7,2);
function flower(x,y){stamp(x,y,'.44.4/433434/.3YG3/433334/.33.3');}
flower(6,5);flower(16,3);flower(21,8);
stamp(24,12,'..cc/..cb/..cb/..cb/.cc/.cb/.cb/.cb/.cb/.cb/bcc b/abba/.cb/.cb/.cb/.cb/.cb'.replace(' ',''));
stamp(22,9,'...e/..efe/.efffe/..efe/3..e..3/4333334/.33333/..222');
spark(2,17);spark(8,21);
save('treant','arcanist');

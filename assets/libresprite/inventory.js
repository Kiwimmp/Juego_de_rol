// LibreSprite -b assets/libresprite/_base32_4layers.ase --script assets/libresprite/inventory.js
// Paint 32px inventory sprites directly on the four native cels.
const S=app.activeSprite, C=app.pixelColor, layers=[0,1,2,3].map(i=>S.layer(i).cel(0).image);
const ink=0x100f24, white=0xfffbea;
function ramp(str){return str.split(' ').map(h=>parseInt(h,16))}
const steel=ramp('29304c 475777 879cba c5dbeb f5ffff'), gold=ramp('64312b a55726 e99429 ffcc53 fff4ad'),
 red=ramp('561938 a52b44 ed4841 ff893c ffd67c'), blue=ramp('16255e 244da7 278fee 69deff e2ffff'),
 cyan=ramp('113b59 136f93 14bad3 71fff6 efffff'), green=ramp('153b3e 20744a 65b349 a9ec60 f7ffb0'),
 violet=ramp('321953 6328a0 a04ded e68fff fff0ff'), wood=ramp('492339 843d2b bb6b38 e8a459 ffe1a2'),
 bone=ramp('684052 a26f68 dca583 ffe1b4 fffff2'), dark=ramp('17162e 282748 464774 777aaa c5ccff');
let plane=1;
function dot(x,y,c,l){
 x=Math.round(x);y=Math.round(y);if(x<1||x>30||y<1||y>30)return;
 layers[l===undefined?plane:l].putPixel(x,y,C.rgba(c>>16,(c>>8)&255,c&255,255))
}
function line(x,y,u,v,c,r){
 const n=Math.max(Math.abs(x-u),Math.abs(y-v),1);r=r||0;
 for(let i=0;i<=n;i++)for(let j=-r;j<=r;j++)for(let k=-r;k<=r;k++)
 if(j*j+k*k<=r*r+0.1)dot(x+(u-x)*i/n+j,y+(v-y)*i/n+k,c)
}
function path(a,c,r){for(let i=2;i<a.length;i+=2)line(a[i-2],a[i-1],a[i],a[i+1],c,r)}
function poly(a,p){
 let top=32,bot=0;
 for(let i=1;i<a.length;i+=2){top=Math.min(top,a[i]);bot=Math.max(bot,a[i])}
 for(let y=top;y<=bot;y++){
  let xs=[];
  for(let i=0,j=a.length-2;i<a.length;j=i,i+=2){
   if((a[i+1]>y)!=(a[j+1]>y))xs.push(Math.round(a[i]+(y-a[i+1])*(a[j]-a[i])/(a[j+1]-a[i+1])))
  }
  xs.sort((a,b)=>a-b);
  for(let i=0;i<xs.length;i+=2)for(let x=xs[i];x<=xs[i+1];x++){
   const h=(y-top)/(bot-top+1), w=(x-xs[i])/(xs[i+1]-xs[i]+1);
   dot(x,y,typeof p==='number'?p:p[w<.14?3:w>.76?1:h<.24?3:h>.78?1:2])
  }
 }
 path(a.concat(a.slice(0,2)),typeof p==='number'?p:p[0])
}
function ball(x,y,w,h,p){
 for(let j=-h;j<=h;j++)for(let i=-w;i<=w;i++){
  const a=i/w,b=j/h,d=a*a+b*b;if(d>1.05)continue;
  const light=(a+.34)*(a+.34)+(b+.4)*(b+.4);
  dot(x+i,y+j,typeof p==='number'?p:p[d>.81?0:light<.06?4:light<.35?3:light<1?2:1])
 }
}
function bar(x,y,u,v,p,r){
 line(x,y,u,v,p[0],r+1);line(x,y,u,v,p[2],r);line(x,y-1,u,v-1,p[4])
}
function gem(x,y,r,p){
 poly([x,y-r,x+r,y,x,y+r,x-r,y],p);
 path([x-r+1,y,x,y-r+1,x+1,y-1],p[4]);line(x,y+r-1,x+r-1,y,p[1])
}
function shine(x,y){plane=2;line(x,y-2,x,y+2,white);line(x-1,y,x+1,y,white);plane=1}
function mirror(a){return a.map((n,i)=>i%2?n:31-n)}
function pair(a,p){poly(a,p);poly(mirror(a),p)}
function emit(dir,id){
 for(let y=1;y<31;y++)for(let x=1;x<31;x++){
  if(!C.rgbaA(layers[1].getPixel(x,y))&&!C.rgbaA(layers[2].getPixel(x,y)))continue;
  for(let k=0;k<4;k++){
   let u=x+[1,0,-1,0][k],v=y+[0,1,0,-1][k];
   if(!C.rgbaA(layers[1].getPixel(u,v))&&!C.rgbaA(layers[2].getPixel(u,v)))
    layers[3].putPixel(u,v,C.rgba(13,11,30,255))
  }
  if(y<29)layers[0].putPixel(x,y+2,C.rgba(8,7,21,130))
 }
 S.saveAs('assets/libresprite/'+dir+'/'+id+'.ase');
 S.saveAs('assets/pixel/'+dir+'/'+id+'.png');
 for(const im of layers)for(let y=0;y<32;y++)for(let x=0;x<32;x++)im.putPixel(x,y,0)
}
function mat(id){emit('materials',id)}
function gear(id){emit('gear',id)}
function crystal(x,y,w,h,p){
 poly([x-w,y-h+4,x,y-h,x+w,y-h+4,x+w,y-2,x,y,x-w,y-2],p);
 poly([x-w+1,y-h+4,x,y-h+1,x+1,y-h+5],p[4]);
 line(x+1,y-h+5,x,y-2,p[1]);line(x+2,y-h+5,x+w-1,y-h+4,p[3])
}
function rock(p){
 poly([2,20,6,12,11,10,16,4,23,5,28,12,29,21,22,27,9,27,3,24],dark);
 poly([3,20,7,13,13,12,10,18,8,24],p);
 poly([11,19,17,13,23,13,19,20,12,23],p);
 poly([13,11,17,5,22,6,19,10],p);
 poly([20,24,24,15,28,14,27,21,23,25],p);
 path([6,15,10,12,13,12],white);line(14,17,18,14,p[4])
}
rock(steel);mat('iron_ore');
rock(blue);crystal(18,23,5,19,cyan);shine(22,5);mat('mithril_ore');
poly([4,12,11,4,22,3,27,9,27,23,20,28,7,26,4,22],steel);
poly([8,12,13,7,21,6,24,10,23,21,17,25,9,23],dark);
for(const y of [10,16]){path([10,y+5,16,y,21,y+5],cyan[2],1);path([10,y+5,16,y,21,y+5],cyan[4])}
shine(8,7);mat('enhance_stone');
crystal(8,26,5,14,violet);crystal(23,26,5,17,violet);crystal(15,28,6,25,violet);shine(11,7);shine(26,6);mat('refine_crystal');
for(let i=0;i<3;i++){
 const x=7+i*9,y=i===1?2:6;
 line(x,y+3,16,28,gold[1],1);
 for(let j=3;j>=0;j--){ball(x-2,y+5+j*3,2,3,gold);ball(x+2,y+4+j*3,2,3,gold)}
 line(x,y,x,y+4,gold[4])
}
path([11,23,20,22,12,25,20,24],red[2],1);mat('wheat');
function leaves(){
 bar(9,27,20,7,green,1);
 for(const a of [[12,23,4,21,2,15,9,16],[15,17,8,14,7,7,13,10],[14,21,18,15,28,14,24,20],[10,26,18,22,23,24,17,27]])poly(a,green)
}
leaves();poly([22,2,18,7,22,11,28,10,24,14,17,13,14,8,16,4],cyan);shine(24,5);mat('herb');
ball(12,17,10,11,red);ball(20,17,9,11,red);poly([15,10,5,6,4,3,13,3,18,7],green);poly([16,10,23,3,29,5,25,9],green);
path([13,26,22,19,22,15,19,14,17,17,19,18],gold[3],1);shine(8,13);mat('spirit_fruit');
function fish(p,f){
 poly([19,16,29,7,27,16,29,24],f);poly([10,11,19,4,22,13],f);poly([11,20,18,26,21,19],f);
 ball(13,16,11,7,p);poly([4,18,12,19,22,17,17,21,9,21],steel[3]);
 path([10,12,11,16,9,20],p[0]);ball(7,15,2,2,ink);dot(6,14,white);
 poly([12,16,18,15,16,19],f);for(let i=0;i<3;i++)line(13+i*3,12,14+i*3,13,p[4])
}
fish(steel,red);mat('fish');poly([9,13,20,2,18,12],blue);fish(blue,cyan);path([21,13,26,10,29,4],cyan[3]);mat('deep_fish');
for(let i=-2;i<=2;i++){ball(16+i*4,11+i*i,5,8,red);line(16+i*5,6+i*i,16,22,bone[3])}
ball(16,23,13,5,bone);ball(16,17,8,8,steel);ball(14,15,5,5,bone[4]);shine(10,11);mat('pearl');
for(let i=0;i<8;i++){const a=i*.7854;gem(Math.round(16+10*Math.cos(a)),Math.round(16+10*Math.sin(a)),4,cyan)}
ball(16,16,10,10,blue);ball(16,16,8,8,dark[0]);
for(let i=0;i<95;i++)dot(16+Math.cos(i/10)*i/12,16+Math.sin(i/10)*i/12,cyan[3],1);
gem(16,16,3,cyan);shine(9,8);mat('abyss_core');
for(const a of [[9,12],[16,8],[23,11],[23,20],[15,23],[8,20],[15,15]]){ball(a[0],a[1],6,6,bone);ball(a[0]-1,a[1]-1,4,4,bone[4]);path([a[0]-3,a[1],a[0],a[1]-3,a[0]+2,a[1]-2],bone[2])}
mat('wool');
poly([3,8,7,3,12,7,20,7,25,3,29,8,24,13,24,20,28,24,24,28,19,24,12,24,7,28,3,24,8,19,8,13],wood);
path([7,9,10,12,10,19,7,23],wood[4]);path([13,10,19,10,22,13,20,21,14,22],wood[1]);mat('leather');
for(let j=2;j>=0;j--)for(let i=0;i<3;i++){let x=7+i*8+j,y=4+j*6;poly([x-5,y+4,x,y,x+4,y+3,x+4,y+9,x,y+12,x-5,y+9],wood);path([x-4,y+8,x,y+10,x+3,y+8],gold[3]);if(!j)poly([x-2,9,x+2,2,x+2,9],bone)}
mat('thick_hide');

// Armory
function blade(x,y,p){
 bar(x,y,x+7,y-7,wood,1);
 poly([x+4,y-10,x+15,y-21,x+22,y-22,x+20,y-15,x+9,y-5],p);
 path([x+6,y-10,x+16,y-20,x+21,y-21],white);
 line(x+8,y-7,x+20,y-19,p[1]);bar(x+2,y-12,x+11,y-3,gold,1);
 gem(x+7,y-7,3,p);gem(x,y,2,gold)
}
function shield(p,q,n){
 poly([5,6,16,2,27,6,26,19,23,24,16,29,9,24,6,19],q);
 poly([8,8,16,5,24,8,23,18,16,25,9,18],p);
 path([7,7,16,4,25,7],q[4]);line(16,6,16,24,q[3],1);
 if(n===0){for(let i=0;i<3;i++)line(11+i*5,10,11+i*5,14,q[4],1);line(10,15,22,15,q[3],1)}
 if(n===1){bar(7,25,24,8,steel,1);bar(7,16,16,25,gold,1)}
 if(n===2){line(9,14,23,14,q[4],1);gem(16,14,5,cyan);shine(22,4)}
}
shield(dark,steel,0);gear('shield_knight_1');shield(blue,gold,1);gear('shield_knight_2');shield(steel,gold,2);gear('shield_knight_3');
function shaft(){bar(5,27,22,10,wood,1);gem(5,27,2,gold);line(11,19,13,21,gold[3])}
blade(4,26,violet);for(let y=1;y<31;y++)for(let x=1;x<16;x++){let v=layers[1].getPixel(x,y);layers[1].putPixel(x,y,layers[1].getPixel(31-x,y));layers[1].putPixel(31-x,y,v)}
blade(5,27,cyan);gear('shadow_assassin_1');
blade(4,27,dark);path([12,17,19,12,21,8,25,6],violet[3]);shine(27,4);gear('shadow_assassin_2');
blade(5,26,steel);path([13,15,20,8,24,8],red[2],1);gem(12,19,3,red);gear('shadow_assassin_3');
function glove(p,q,n){
 if(n===2)pair([6,18,2,6,10,13,12,18],gold);
 if(n===1)for(let i=0;i<3;i++)poly([6+i*6,16,12+i*6,2,11+i*6,16],steel);
 poly([6,11,23,10,27,16,21,27,10,27,5,19],p);
 for(let i=0;i<4;i++){let x=5+i*5,y=(n===1?10:4)+Math.abs(i-2);poly([x,y+1,x+3,y,x+5,y+2,x+4,y+9,x,y+8],p)}
 ball(23,16,4,5,p);bar(10,25,21,25,q,2);plane=2;gem(16,20,4,q);plane=1
}
glove(dark,gold,1);gear('wild_colossus_1');
shaft();poly([9,9,16,2,29,15,22,22],red);bar(11,9,16,4,gold,1);bar(22,20,27,15,gold,1);plane=2;gem(19,12,4,red);plane=1;gear('wild_colossus_2');
bar(7,25,24,8,dark,5);bar(3,22,10,29,gold,1);bar(20,4,27,11,gold,1);plane=2;gem(16,16,4,red);plane=1;gear('wild_colossus_3');
function firearm(x,y,p,n){
 bar(x,y,x+4,y-8,wood,1);bar(x+2,y-10,x+12,y-20,dark,n);bar(x+4,y-8,x+14,y-18,steel,1);
 bar(x+10,y-21,x+15,y-16,gold,1);plane=2;gem(x+4,y-11,3,p);plane=1;
}
firearm(3,25,cyan,2);firearm(13,29,cyan,2);gear('gunblade_dancer_1');
firearm(8,28,violet,2);poly([14,21,29,5,26,15,17,22],steel);line(14,21,29,5,white);gear('gunblade_dancer_2');
firearm(7,29,red,4);bar(13,6,25,18,gold,1);ball(21,9,6,6,steel);ball(21,9,4,4,dark);plane=2;gem(21,9,2,red);plane=1;gear('gunblade_dancer_3');
function orb(p,q){
 ball(16,15,11,11,p);
 pair([2,13,8,19,14,22,15,28,6,24],q);gem(16,25,4,q);shine(10,8)
}
function bolt(x,y){poly([x+2,y-8,x-5,y+1,x,y+1,x-3,y+8,x+6,y-2,x+1,y-2],gold[4])}
function staff(p,q,n){
 shaft();
 if(n===0){crystal(14,15,4,10,p);crystal(24,18,4,10,p);crystal(20,15,5,13,p)}
 if(n===1){ball(20,10,9,8,q);ball(20,10,6,6,p);gem(20,10,4,gold)}
 if(n===2){gem(20,10,9,p);bolt(20,10)}
 if(n===3){poly([27,3,18,9,22,13,28,9,24,18,14,17,12,10,17,4],p);gem(21,9,4,cyan)}
 if(n===4){poly([16,13,10,9,9,3,17,6],green);poly([20,13,23,5,29,4,26,11],green);gem(20,9,5,p)}
 if(n===5){path([16,13,11,10,12,3,17,8,24,12,28,7],q[2],2);ball(20,10,6,6,bone);ball(18,10,2,2,ink);ball(23,10,2,2,ink)}
 if(n===6){ball(20,11,9,9,gold);ball(20,11,7,7,p);line(20,3,20,18,white,1);line(14,9,26,9,white,1)}
 bar(12,14,18,20,q,1);gem(15,17,3,p);shine(15,5)
}
function book(p,q,n){
 poly([6,4,27,7,25,27,4,24],wood);poly([6,18,24,20,24,25,5,22],bone);
 poly([7,3,28,6,24,23,4,20],p);line(10,5,7,20,q[3],1);line(12,6,25,8,q[4]);line(10,18,22,20,q[3]);
 if(n===0)gem(17,13,5,cyan);
 if(n===1)poly([12,15,18,7,18,12,22,10,20,17,15,17],gold);
 if(n===2){line(17,8,16,17,white,1);line(13,11,21,12,white,1)}
 if(n===3){ball(17,12,5,4,bone);dot(15,12,ink);dot(19,12,ink);line(16,16,18,16,white,1)}
 if(n===4){ball(17,13,7,4,violet);ball(17,13,2,3,ink);dot(17,12,white);pair([6,10,2,2,10,6],gold)}
 shine(8,5)
}
orb(blue,steel);for(let i=0;i<3;i++){let x=[7,0,6][i],y=[4,8,-4][i];line(16-x,15-y,16+x,15+y,white)}gear('frost_mage_1');
staff(cyan,steel,0);gear('frost_mage_2');book(blue,steel,0);gear('frost_mage_3');
book(red,gold,1);gear('flame_mage_1');staff(red,dark,1);gear('flame_mage_2');
poly([4,18,7,5,10,10,18,2,20,8,28,5,25,18],red);orb(red,gold);gem(16,14,6,gold);gear('flame_mage_3');
staff(violet,gold,2);gear('thunder_mage_1');orb(violet,gold);bolt(16,14);gear('thunder_mage_2');staff(violet,steel,6);gear('thunder_mage_3');
staff(blue,gold,3);gear('tide_mage_1');orb(cyan,blue);path([2,19,5,21,14,19,27,11,29,7,24,6],white,1);gear('tide_mage_2');
ball(16,19,10,10,steel);ball(16,20,8,7,cyan);bar(16,5,16,11,cyan,3);bar(11,6,21,6,gold,1);gem(16,18,4,blue);shine(9,15);gear('tide_mage_3');
staff(green,wood,4);gear('life_priest_1');
ball(16,25,3,3,gold);poly([4,23,8,18,10,9,16,6,22,9,24,18,28,23],gold);bar(5,23,27,23,gold,1);
pair([16,11,5,9,3,5,11,5],green);for(let i=0;i<3;i++)ball(10+i*6,8-i%2*4,4,4,red);gem(16,13,3,green);gear('life_priest_2');
leaves();bar(7,28,22,5,wood,1);ball(23,6,4,4,green);gem(15,18,3,gold);gear('life_priest_3');
staff(gold,steel,6);gear('holy_bishop_1');book(steel,gold,2);gear('holy_bishop_2');
pair([15,12,2,5,4,15,11,21,15,20],bone);bar(16,4,16,27,gold,2);bar(7,12,25,12,gold,2);gem(16,12,5,blue);shine(14,10);gear('holy_bishop_3');
book(green,wood,3);gear('curse_warlock_1');staff(violet,dark,5);gear('curse_warlock_2');book(dark,gold,4);gear('curse_warlock_3');
poly([4,10,27,10,26,24,16,28,5,24],red);path([5,13,10,24,16,14,21,25,27,12],gold[3],1);ball(16,10,12,5,bone);bar(6,4,20,11,wood,1);bar(26,3,14,10,gold,1);gear('war_bard_1');
for(let i=0;i<5;i++)line(10+i*3,9,11+i*2,22,steel[4]);
pair([12,26,4,17,3,6,9,3,12,5,7,10,9,16,15,21],gold);bar(8,9,23,9,wood,1);bar(11,25,20,25,gold,2);gem(16,22,4,blue);gear('war_bard_2');
bar(5,26,26,5,bone,2);for(let i=0;i<5;i++)ball(9+i*3,22-i*3,1,1,ink);line(23,5,27,9,gold[1],1);path([24,10,26,17,23,24],red[2],1);gem(23,24,3,gold);gear('war_bard_3');

// Four matching armor families, each with its own cut and insignia.
function suit(id,p,q,n){
 const cloth=n===3;
 poly([9,4,13,7,18,7,22,4,27,9,23,17,cloth?28:23,26,16,29,cloth?3:8,26,9,17,5,9],p);
 pair([3,8,9,4,13,7,10,14,2,13],q);
 path([11,5,15,10,20,5],q[4],1);
 if(n===0)pair([6,14,14,17,14,20,7,18],steel);
 if(n===1)for(let y=13;y<=19;y+=3)path([9,y,15,y+3,22,y],steel[3]);
 if(n===2){line(9,8,21,21,wood[2],1);line(10,8,22,20,wood[3])}
 if(cloth){pair([3,14,7,14,6,24,2,21],violet);line(16,12,16,27,gold[3]);shine(19,23)}
 bar(10,22,21,22,wood,1);gem(16,22,2,gold);gem(16,13,3,q);gear(id+'_armor');
 if(n===2){
 poly([2,26,5,12,13,3,20,5,27,14,29,26,16,22],dark);
 poly([8,20,11,14,18,10,24,18,20,25,11,24],ink);line(11,17,14,18,green[3]);line(18,18,21,17,green[3]);
 path([5,23,10,13,18,8,24,14],wood[3])
 }else if(cloth){
 pair([2,5,11,12,14,5,15,24,6,20],violet);path([3,8,7,18,16,23,25,18,28,8],gold[3],1);gem(16,14,7,q);shine(14,12)
 }else{
 if(n===1)poly([12,10,12,4,21,2,28,5,29,12,22,7,18,12],red);
 ball(16,15,11,10,p);pair([5,14,13,17,13,28,6,24],p);
 poly([6,14,15,17,25,14,21,20,16,25,10,20],ink);
 path([5,14,16,17,26,14],q[3],1);bar(16,7,16,24,q,1);
 if(n===1)pair([7,17,2,6,10,12],gold);
 else for(let i=0;i<5;i++)line(11+i*2,21,11+i*2,25,p[3])
 }
 gear(id+'_helm');
 pair([6,6,15,7,15,15,12,27,4,26,6,17],p);
 bar(7,6,24,6,wood,2);gem(16,6,3,q);
 for(let i=0;i<2;i++){
  const x=i?23:8;
  if(cloth){line(x-2,10,x-2,24,q[3]);gem(x,18,3,violet)}
  else{ball(x,17,5,4,p);gem(x,17,n===2?2:3,q);line(x-3,12,x+3,12,q[3])}
  bar(x-3,25,x+3,25,q,1)
 }
 gear(id+'_pants')
}
suit('plate',steel,blue,0);suit('mail',dark,gold,1);suit('hide',wood,green,2);suit('robe',violet,gold,3);
function loop(p,r){
 for(let y=-r;y<=r;y++)for(let x=-r;x<=r;x++){
 let d=Math.sqrt(x*x+y*y);if(d<=r+.4&&d>r-4)dot(16+x,18+y,p[d<r-3||d>r?0:y<0?3:x<0?4:2])
 }
}
loop(gold,10);pair([14,12,3,11,7,5,14,8],steel);gem(16,8,6,red);gear('ring_fire');
loop(steel,10);gem(16,9,7,violet);shine(13,6);gear('ring_gem');
loop(steel,10);poly([8,6,23,6,21,14,16,17,10,14],gold);gem(16,11,4,blue);gear('ring_plain');
loop(gold,10);ball(11,9,6,5,cyan);ball(21,9,6,5,cyan);ball(11,9,2,2,ink);ball(21,9,2,2,ink);gem(16,9,4,gold);gear('ring_eternal');
function chain(p){
 for(let i=0;i<7;i++){ball(3+i*2,3+i*2,2,2,p);ball(29-i*2,3+i*2,2,2,p)}
 ball(16,16,3,3,p)
}
chain(steel);pair([14,15,5,11,8,23,14,27],bone);gem(16,20,7,red);line(16,17,16,23,ink);gear('amulet_soul');
chain(gold);poly([6,14,16,11,26,14,23,23,16,29,9,23],gold);gem(16,19,6,blue);shine(14,17);gear('amulet_pendant');
chain(steel);ball(16,19,10,10,gold);ball(16,19,8,8,dark);path([11,13,21,13,12,25,20,25,11,13],gold[3]);gem(16,19,2,cyan);gear('amulet_oracle');
chain(gold);pair([14,17,2,12,6,22,13,25],bone);ball(12,18,5,5,red);ball(20,18,5,5,red);poly([8,19,16,28,24,19],red[2]);shine(12,17);gear('amulet_necklace');


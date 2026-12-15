// LibreSprite batch extension for generate_monsters.js. Entries follow chapter order.
// Each crest has its own pixel mask, fabric shadow, midtone, highlight and magic glow.
const crests=[
 [4,2,'694328 b97737 f1b749 fff1a0','G.........F.........G/YG.......FYF.......GY/.YG..G..FYGYF..G..GY./.gYG.GGFYGGGYFGG.GYg/..gYYGGGGeeeGGGGYYg/...ggggGGefeGGgggg/.......ggGeGgg'],
 [4,1,'681529 b12e28 ff5a1f ffca4c','Y...G.....4.....G...Y/YG.GG..4.4F4.4..GG.GY/.YGg..4344F4434..gGY/..YG.4334FFF4334.GY/...YYGGGGGeGGGGGYY/...ggrrrGef eGrrrgg'.replace(" ","")],
 [6,1,'572342 af2936 fc5025 ffd25e','.........4/......4.4F4...4/..4..434FF4..43/..34.344FF43443/.G3344GFFF G433G/..GGGGGYGYGGGG/...rrrrGeGrrrr'.replace(" ","")],
 [6,1,'502364 a13987 f83a8b ffafd5','..Y.............Y/.Yg......F......gY/.Yg..G..FeF..G..gY/..YG.GGFeeeFGG.GY/...YGGGYGeGYGGGY/....GGggFYFggGG/.....rrrGeGrrr'],
 [3,2,'193456 265e86 33c3b9 8bffdf','4.....................4/34.....4.......4.....43/.34....34.....43....43/..34...334...433...43/...34...334.433...43/....3GGGGGFeFGGGGG3/.......rrGeFeGrr'],
 [3,1,'504562 918495 e2ddd0 fffff2','Y..........F..........Y/YG..Y.....FGF.....Y..GY/.YG.YG...FGGGF...GY.GY/..YGGYG.GGYFYGG.GYGGY/...ggYGGGGeeeGGGGYgg/.....gGGGGeFeGGGGg/.........rGeGr'],
 [5,4,'342153 902774 e94588 ffff72','...444......444/...434..FF..434/..433344ee443334/.4333334444333334/333GGGGGGGGGGGG333/22gggggGfeGggggg22/.......gGGg'],
 [4,1,'155260 178c8b 64d9b8 feffbe','.......4.....4/....44.34.F.43.44/..4433443FeF3443344/...3344334F4334433/...G33333GYG33333G/....GGGGGGeGGGGGG'],
 [6,4,'233d32 47621e 9bb51b e7ff48','..............FF/............FFe3/.........FFFee3/.......FFeee33/.....FGGGG3333/...GGGefeGGGGG/.GGgrrGeGrrrgg'],
 [4,1,'263d7f 487fc1 72dafa eaffff','..........F/...4.....F4F.....4/...34...F434F...43/.4.334.F43334F.433.4/.34.3344333334433.43/..34433344F44333443/...3GGGGGefeGGGGG3'],
 [6,1,'203450 345883 80c7dd eaffff','F................F/F4.....444......4F/.F4..44FFF44...4F/..F44FFFFFFF444F/...333GGGGG3333/...22GGeFeGG222'],
 [3,1,'21407a 346cdc 76bfff deffff','...F.......F.......F/...4F..F..F4F..F..F4/F..34FF4.F434F.4FF43..F/4F.33443F43334F34433.F4/.44G334GGGeFeGGG433G44/..gGGGGggGeFeGggGGGGg'],
 [4,1,'691327 b52e23 fa6417 ffce46','....4.....F.....4/4...34...4F4...43...4/34..334.34F43.433..43/.34.G33GG4F4GG33G.43/..3GGGGGGeFeGGGGG33/...ggrrrrGeGrrrrgg'],
 [4,1,'772544 bd4136 f88024 ffff6c','........44444/.....444FF444344/...44FF4333333444/..4333333444333334/.4334F4334F4334F434/33333433333333343333/2222GGGGGeGGGGG22222'],
 [3,1,'6f1926 c72e22 ff8e1c fff895','4.....................4/34.4...............4.43/33434.............43433/.33334.....F.....43333/...3334...4e4...4333/....3GGGGGGeGGGGGG3/.......ggGeFeGgg'],
 [4,1,'8b4827 ce8b22 ffd243 ffffd4','..........F/....F..F.GYG.F..F/.....GGGGYYYGGGG/...FGG...GYG...GGF/...GG.4..4F4..4.GG/..FG.4344FFF4434.GF/...GGGGGGGeGGGGGGG'],
 [5,1,'603674 94478f f39840 fff79b','.........F/........FYF/........FYF/....F.FYYYYYF.F/.....GGGFYFGGG/......GGeFeGG/....GGGGGeGGGGG/..GGGggggGggggGGG'],
 [2,1,'273765 5e68be b1c4ff ffffff','F.......................F/4F.....................F4/.44FF...............FF44/.3444FF...........FF4443/..33344F....F....F44333/....334GGGGGeGGGGG433/.....33gggGef eGggg33'.replace(" ","")],
 [5,1,'601735 a91636 f23543 ffa68b','.......44444/.....443333344/....4333...3334/....433.....334/....433..F..334/.....33GGeGG33/......GGefeGG'],
 [3,1,'551536 a02143 ee3239 ffd066','F.....................F/4F...................F4/34F....G.......G....F43/.34F...GG..F..GG...F43/..34F..GGGGeGGGG..F43/...GGGGGGGefeGGGGGGG/......rrrGGeGGrrr'],
 [4,1,'591431 982037 dc2c48 ff6671','G.........F.........G/GG..G....FeF....G..GG/.GG.GG..FeeeF..GG.GG/..GGG33GGefeGG33GGG/...gg333GGeGG333gg/....2222222222222'],
 [5,1,'242253 514895 895afb e1bcff','.........F/........F4F/....4..F434F..4/..4..4F43334F4..4/...44GGGGeGGGG44/..GGGggGef eGggGGG'.replace(" ","")],
 [5,1,'302160 6236b2 a852ea f4abff','.......FFFFF/.....FF3...3FF/...FF3...F...3FF/..F3....FeF....3F/..F3..GGGeGGG..3F/...GGGGGefeGGGGG/....ggggGeGgggg'],
 [4,1,'35134d 6f216b c62a94 ff5fc6','.........FFF/.......FF333FF/......F33...33F/..F..F3.......3F..F/..34.F3...F...3F.43/...34F3..FeF..3F43/....3GGGGefeGGGG3/......rrrGeGrrr']
];
function save(race,job){
 const ids=jobs[race+'_'+job];
 if(!ids) return;
 const original=imgs.map(im=>{
   const pixels=[];
   for(let y=0;y<32;y++)for(let x=0;x<32;x++)pixels.push(im.getPixel(x,y));
   return pixels;
 });
 const code=c=>col.rgba(c[0],c[1],c[2],255);
 for(const id of ids){
   const [x,y,hex,mask]=crests[id-1];
   const pal=hex.split(' ').map(h=>[0,2,4].map(n=>parseInt(h.substr(n,2),16)));
   const swaps=new Map();
   for(let i=0;i<4;i++)swaps.set(code(ink[i+1]),code(pal[i]));
   swaps.set(code(ink.e),code(pal[2]));
   swaps.set(code(ink.f),code(pal[3]));
   for(let l=0;l<4;l++)for(let j=0;j<1024;j++){
     const px=original[l][j];
     imgs[l].putPixel(j%32,j>>5,swaps.get(px)||px);
   }
   const old=ink;
   ink=Object.assign({},old,{'1':pal[0],'2':pal[1],'3':pal[2],'4':pal[3],e:pal[2],F:pal[3],f:[255,255,255]});
   useLayer(2);
   stamp(x,y,mask);
   spark(1,9);spark(27,4);
   stamp(12,21,'G.....G/.GG.GG/..GFG/..GeG/...G');
   const name='elite_'+(id<10?'0':'')+id;
   exportAsset('assets/libresprite/enemies/'+name+'.ase',['assets/pixel/enemies/'+name+'.png'],[14,12,30]);
   ink=old;
 }
}


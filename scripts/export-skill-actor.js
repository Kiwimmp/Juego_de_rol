import { readFileSync, writeFileSync } from 'node:fs';
import { crc32,deflateSync } from 'node:zlib';
import { createFrame, clearFrame, composite } from '../assets/pixelfx/core/fx.js';
import { poseAt } from '../assets/pixelfx/core/act.js';
import { drawSkillActor, castTrack, createPerformance } from '../mobile-ui/skillActor.js';
import { SKILL_VFX_MAP, getFxMotionKind,loadPixelfxModule } from '../mobile-ui/pixelVfx.js';
const root='assets/skill-actor/';
function int(v){const b=Buffer.alloc(4);b.writeUInt32BE(v);return b;}
function chunk(type,bytes){
 const b=Buffer.concat([Buffer.from(type),bytes]);
 return Buffer.concat([int(bytes.length),b,int(crc32(b))]);
}
function png(w,h,bytes){
 const data=Buffer.alloc((w*4+1)*h);
 for(let y=0;y<h;y++)bytes.copy(data,(w*4+1)*y+1,w*4*y,w*4*(y+1));
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
 chunk('IHDR',Buffer.concat([int(w),int(h),Buffer.from([8,6,0,0,0])])),
 chunk('IDAT',deflateSync(data)),chunk('IEND',Buffer.alloc(0))]);
}
function atlas(images,w,h,cols,scale=1){
 const W=w*cols*scale,H=h*Math.ceil(images.length/cols)*scale;
 const out=Buffer.alloc(W*H*4);
 images.forEach((b,i)=>{
   for(let y=0;y<h*scale;y++)for(let x=0;x<w*scale;x++){
    const src=4*(Math.floor(y/scale)*w+Math.floor(x/scale));
    const dst=4*((Math.floor(i/cols)*h*scale+y)*W+(i%cols)*w*scale+x);
    out.writeUInt32LE(b.readUInt32LE(src),dst);
   }
 });
 return png(W,H,out);
}
const frames=[];
for(const style of ['cast','aura','guard']){
 const track=castTrack(style);
 const f=createFrame(64,64);
 for(let i=0;i<16;i++){
   const t=(i-7)/12;
   drawSkillActor(clearFrame(f),32,54,poseAt(track,t),t);
   const b=Buffer.alloc(64*64*4);
   composite(f,b);frames.push(b);
 }
}
writeFileSync(root+'actor.png',atlas(frames,64,64,16));
writeFileSync(root+'poses.png',atlas([0,5,7,10,23,39].map(i=>frames[i]),64,64,3,4));
const samples=[];
for(const [id,title] of [['fl_i1','火球术'],['fm_a1','冰霜'],['sk_aegis_passive','守护'],['sa_b1','影刃']]){
 const s=SKILL_VFX_MAP[id],mod=await loadPixelfxModule(s.fx);
 const scene=createPerformance(mod,s,getFxMotionKind(s.fx)),{width:w,height:h}=scene;
 const f=createFrame(w,h),seq=[];
 while(!scene.done){
   for(let j=0;j<2;j++)scene.draw(clearFrame(f),1/40);
   const b=Buffer.alloc(w*h*4);composite(f,b);seq.push(b);
 }
 samples.push({title,w,h,n:seq.length,img:atlas(seq,w,h,8).toString('base64')});
 if(id==='fl_i1'){
   const picks=[1,8,12,16,21,28].map(i=>Buffer.from(seq[i]));
   for(const b of picks)for(let j=0;j<b.length;j+=4){
     const a=b[j+3]/255;
     for(let c=0;c<3;c++)b[j+c]=b[j+c]*a+[12,21,42][c]*(1-a);
     b[j+3]=255;
   }
   writeFileSync(root+'cast.png',atlas(picks,w,h,2,3));
 }
}
const html=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>星纹使 · 技能演示</title>
<style>*{box-sizing:border-box}body{margin:0;min-height:100dvh;background:#080e1d;color:#eef6ff;font:16px system-ui;display:grid;place-items:center}main{width:min(92vw,760px)}h1{font-size:23px}small{color:#8edfff;font-size:13px;font-weight:400;margin-left:12px}canvas{width:100%;image-rendering:pixelated;background:radial-gradient(ellipse at 40% 70%,#1e3457,#0b1226 80%);border:1px solid #324769;border-radius:16px}nav{display:flex;gap:6px;flex-wrap:wrap;margin:15px 0}button{font:inherit;background:#162542;color:inherit;border:1px solid #344d76;padding:8px 14px;border-radius:9px;cursor:pointer}button.active{background:#3457d7;border-color:#79d3ff}</style>
<main><h1>星纹使<small>技能演示</small></h1><canvas width="224" height="108"></canvas><nav></nav></main>
<script>const samples=${JSON.stringify(samples)},ctx=document.querySelector('canvas').getContext('2d');ctx.imageSmoothingEnabled=false;
let index=0,frame=0,mirror=false,playing=true;
function button(label,fn){let b=document.createElement('button');b.textContent=label;b.onclick=fn;document.querySelector('nav').append(b);return b}
samples.forEach((s,i)=>{s.image=new Image();s.image.src='data:image/png;base64,'+s.img;s.b=button(s.title,()=>{samples[index].b.className='';index=i;frame=0;s.b.className='active'})});
samples[0].b.click();button('镜像',()=>mirror=!mirror);const play=button('暂停',()=>{playing=!playing;play.textContent=playing?'暂停':'继续'});button('逐帧',()=>{playing=false;play.textContent='继续';frame++});
setInterval(()=>{let {w,h,n,image}=samples[index];if(!image.complete)return;frame%=n;ctx.clearRect(0,0,224,108);ctx.save();if(mirror){ctx.translate(224,0);ctx.scale(-1,1)}ctx.drawImage(image,frame%8*w,Math.floor(frame/8)*h,w,h,Math.floor((224-w)/2),Math.floor((108-h)/2),w,h);ctx.restore();if(playing)frame++},50)</script></html>`;
const credits=['LICENSE','NOTICE.md'].map(f=>readFileSync('assets/pixelfx/'+f,'utf8')).join('\n');
writeFileSync(root+'skill-actor.html',html+'\n<!-- PixelFX\n'+credits+'\n-->');

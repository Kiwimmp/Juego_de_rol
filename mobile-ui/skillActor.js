import { posed, skeleton } from '../assets/pixelfx/core/rig.js';
import { poseAt } from '../assets/pixelfx/core/act.js';
import { DUMMY_PAL } from '../assets/pixelfx/core/actor.js';
import { hex, PAL } from '../assets/pixelfx/core/color.js';
import { createFx, painterFor } from '../assets/pixelfx/core/fx.js';

// A neutral traveller. All poses are relative to the feet and face right.
const idle = { crouch:2, fx:0, fy:-16, bx:9, by:-21, ffx:6, fbx:-6 };
const coil = { ...idle, crouch:6, lean:-3, fx:2, fy:-22, bx:10, by:-26, turn:0.65 };
const push = { ...idle, lean:5, crouch:4, fx:18, fy:-25, bx:10, by:-20, ffx:9, fbx:-8 };
const lift = { ...idle, crouch:0, lean:-1, fx:-10, fy:-37, bx:12, by:-38, turn:1.2 };
const block = { ...idle, crouch:5, lean:3, fx:12, fy:-29, bx:12, by:-22 };
const hood = [
 '....kkkkkk.....',
 '..kkhhhlllk....',
 '.khllhhhhhdk...',
 'khhhdhhgYghdk..',
 'khdhhhggYggddk.',
 'kdhdhdddgdddddk',
 'khdhdkxxxxxxxxk',
 'kdddkxxccxxxcck',
 'kdddkxxwwxxxwwk',
 '.kdddkxxxxxxxxk',
 '.kdddhkkkkkkkk.',
 '..ksssssSSSSk..',
 '...kssSSggsk...',
 '....kkkdYgk....',
];
const colors = Object.fromEntries(Object.entries({
 k:'#0b0c21', x:'#141630', l:'#a7c7ff', h:'#526dc3', d:'#283a79',
 s:'#8d303e', S:'#ff6851', g:'#d98d32', Y:'#ffe699', w:'#ffffff',
}).map(([k,v])=>[k,hex(v)]));
const armor = { A:'#fff1d2', B:'#b5d5ff', C:'#667fc1', D:'#344573', E:'#4c5486',
 F:'#383967', G:'#22203e', J:'#16152d', k:'#0b0c21', m:'#ffc750' };
const tints = new Map(Object.entries(armor).map(([k,v])=>[hex(DUMMY_PAL[k])>>>0,hex(v)]));

export function castTrack(style='cast', hold=0.16) {
  const end = style==='aura' ? lift : style==='guard' ? block : push;
  return [[-0.60,idle],[-0.24,coil,'out'],[-0.10,{...coil,crouch:7}],
    [0,end,'in'],[hold,end],[hold+0.20,{...idle,lean:2,crouch:4,fx:9,fy:-21}],[hold+0.48,idle]];
}

// Draw the scarf behind the skeleton, then its armour and hood. Preserve the rig's weapon pixels.
export function drawSkillActor(frame, x, y, q, time, accent='#60ecff', mirror=false, charging=false) {
  const sign=mirror?-1:1, body=posed(q), {joints}=skeleton(q);
  const X=Math.round(x+sign*(q.x||0)), Y=Math.round(y+(q.y||0));
  const put=(dx,dy,c)=>{
    const u=X+sign*dx,v=Y+dy;
    if(u>=0 && u<frame.w && v>=0 && v<frame.h) frame.color[v*frame.w+u]=c;
  };
  const [hx,hy]=joints.head.map(Math.round);
  const phase=Math.floor(time*12)/12;
  for(let i=0;i<19;i++){
    const v=hy+4+Math.round(1.7*Math.sin(i*0.37-phase*10)+i*(time>=0&&time<0.24?-0.26:0.16));
    for(let j=0;j<5;j++) if(i<16+Math.abs(j-2)) put(hx-i-2,v+j,[colors.k,colors.S,colors.S,colors.s,colors.k][j]);
  }
  for(let i=0;i<body.n;i++){
    const c=body.color[i];
    put(body.xs[i],body.ys[i],tints.get(c>>>0)??c);
  }
  // Clasp and split tunic stay attached to the hips while the torso leans.
  const [hip,waist]=joints.pelvis.map(Math.round);
  const sash=['ddddddddd','hhdhhdhhd','hdhhddhhd','dhd...dhd','dd.....dd'];
  sash.forEach((row,j)=>{
    for(let i=0;i<row.length;i++) if(row[i]!=='.') put(hip+i-4,waist+j,colors[row[i]]);
  });
  for(let i=-4;i<=4;i++) put(hip+i,waist-1,i===1?colors.Y:colors.g);
  put(hip+1,waist,colors.g);
  const light=hex(accent);
  hood.forEach((row,j)=>{
    for(let i=0;i<row.length;i++){
      const ch=row[i];
      if(ch!=='.') put(hx+i-8,hy+j-8,ch==='c'?light:colors[ch]);
    }
  });
  const hand={x:X+sign*Math.round(joints.handN[0]),y:Y+Math.round(joints.handN[1])};
  if(charging && time<0 && time> -0.5){
    const t=1+time*2, p=painterFor(frame).place(hand.x+sign*3,hand.y-2,false);
    p.glow(0,0,6+9*t,light,t*0.8);
    for(let i=0;i<6;i++){
      const theta=i*Math.PI/3+phase*6, r=14-11*t;
      put(sign*(hand.x-X)+sign*3+Math.round(r*Math.cos(theta)),hand.y-Y-2+Math.round(r*Math.sin(theta)),light);
    }
    for(let i=-2;i<=2;i++){
      put(sign*(hand.x-X)+sign*3+i,hand.y-Y-2,colors.w);
      put(sign*(hand.x-X)+sign*3,hand.y-Y-2+i,colors.w);
    }
  }
  return hand;
}

export function createPerformance(mod,spec,kind,mirror=false) {
  const {size:[w,h],origin:[ox,oy],duration=1,loop,actor}=mod.meta;
  const shot=kind==='projectile' && !actor;
  const self=spec.place==='caster' || kind==='guard';
  const native=(kind==='slash' || spec.fx==='melee/spin-slash') && mod.act?.poses;
  const ground=actor || ['ice/ice-spikes','nature/thorns','shadow/soul-drain'].includes(spec.fx);
  const beam=kind==='beam' && !ground;
  const style=kind==='guard'?'guard':self?'aura':'cast';
  const track=native || castTrack(style,kind==='beam'?0.68:0.18);
  const ramp=PAL[spec.pal] || PAL.arcane;
  const accent=ramp[Math.floor(ramp.length*0.65)];
  const length=loop ? (shot?0.86:1.42) : duration;
  const end=Math.max(length+(loop?0.31:0),track.at(-1)[0])+0.32;
  // The actor-based effects already use feet as their origin. Other origins are
  // either the palm, a separate impact point, or a travelling projectile.
  const remote=actor && kind==='burst' && spec.place==='target' && !native;
  const dx=remote?68:ground?0:beam?19:self?0:kind==='burst'?66:20;
  const dy=ground?0:beam?-25:self?-22:oy>h*0.7?0:-22;
  const left=shot?36:Math.max(36,ox-dx+4);
  const width=shot?176:Math.max(120,left+dx+w-ox+6);
  const top=shot?54:Math.max(55,oy-dy+4);
  const height=shot?72:top+Math.max(9,dy+h-oy+4);
  const X=mirror?width-left-1:left, sign=mirror?-1:1;
  const fx=createFx(mod,{x:X+sign*dx,y:top+dy,flip:mirror,palette:ramp,seed:7});
  let time=track[0][0],stopped=false;
  const orb=spec.fx==='water/water-orb';
  return {width,height,get done(){return time>=end;},
    draw(frame,dt) {
      const prev=time;
      time+=dt;
      const pose=poseAt(track,time);
      const active=time>=0 && !fx.done();
      if(active){
        if(loop && time>=length && !stopped){fx.stop();stopped=true;}
        if(shot){
          fx.options.x=X+sign*(21+Math.round(104*Math.min(1,time/length)));
          fx.options.y=top-25+(orb?oy-h/2:0);
        }
        fx.update(time-Math.max(0,prev));
      }
      const p=painterFor(frame);

      if(active) fx.draw(frame,'back');
      if(active && shot) {
        fx.draw(frame,'front');
        // A looping missile already has a long wake at t=0. Only reveal the
        // distance it has flown, so the trail never emerges behind the caster.
        const palm=X+sign*17;
        for(let y=0;y<height;y++) {
          const start=y*width+(mirror?palm+1:0), stop=y*width+(mirror?width:palm);
          frame.color.fill(0,start,stop);
          for(let j=start;j<stop;j++){
            const l=frame.light[j], fade=Math.max(0,1-Math.abs(j-y*width-palm)/15);
            frame.light[j]=((l&255)*fade|0)|(((l>>8)&255)*fade<<8)|(((l>>16)&255)*fade<<16);
          }
        }
      }
      p.place(X+sign*Math.round(pose.x||0),top+1,false).glow(0,0,10,hex(accent),0.16);
      drawSkillActor(frame,X,top,pose,time,accent,mirror,!native && kind!=='guard');
      if(active && !shot) fx.draw(frame,'front');
    }};
}

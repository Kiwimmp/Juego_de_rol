import { colors, durations, frames } from './_shield-frames.js';
import { hex } from '../../core/index.js';

// The hit and the combat HUD share the timeline exported by LibreSprite.
export const impactFrame = 6;
const ends = durations.map((_,i)=>durations.slice(0,i+1).reduce((a,b)=>a+b)/1000);
export const contact = ends[impactFrame-1];
export const meta = {
  name:'Shield bash', desc:'Holy arc, shield slam, cracked ground and rolling dust.',
  size:[112,80], origin:[56,48], duration:ends.at(-1), fps:30, loop:false,
  tags:['melee','shield','impact','directional','one-shot'],
  options:{palette:['#ff982e','#ffdf77','#ffffff']},
};
export function create(o) {
  const [ember,gold,white]=(o.palette||meta.options.palette).map(hex);
  return {draw(p,t){
    const i=ends.findIndex(end=>t+1e-8<end);
    if(i<0)return;
    const runs=frames[i];
    for(let n=0;n<runs.length;n+=4){
      const x=runs[n],y=runs[n+1],len=runs[n+2],color=colors[runs[n+3]];
      for(let j=0;j<len;j++)p.put(p.cellX(x+j,y),p.cellY(x+j,y),color,(color>>>24)/255);
    }
    if(i<4)p.glow(-32,-9,16,white,[.15,.42,.8,.25][i]);
    if(i>=3&&i<6)p.glow(-23+(i-3)*10,-18,18,gold,.4);
    if(i>=impactFrame){
      const age=t-contact;
      if(age<.14)p.glow(0,0,31,white,1.3*(1-age/.14));
      if(age<.42)p.glow(0,6,25,ember,.52*(1-age/.42));
    }
  }};
}

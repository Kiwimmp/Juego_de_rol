import { Rng, TAU, fit, hex, smooth, seg, bump } from "../../core/index.js";

// Local +X is the direction of attack. The origin is the point of contact.
export const contact = 0.19;
export const meta = {
  name: "Shield bash", desc: "A gilded tower shield drives through a blue wake and strikes a shower of sparks.",
  tags: ["melee", "shield", "impact", "directional", "one-shot"],
  size: [104, 96], origin: [52, 48], duration: 0.8, fps: 30, loop: false,
  options: {
    palette: ["#101634","#193870","#2458a6","#328cef","#64d9ff","#c9faff","#ffffff"],
    seed: 17,
  },
};

const gold = ["#70362b","#c37628","#ffbf42","#ffed99","#ffffec"].map(hex);
const rim = [[0,-15],[13,-10],[12,3],[9,9],[0,16],[-9,9],[-12,3],[-13,-10]];

export function create(o) {
  const c = fit(o.palette, 7), rng = new Rng(o.seed);
  const sparks = Array.from({length: 24}, (_,i) => {
    const a = (i + rng.range(-0.3,0.3)) * TAU / 24;
    return { dx: Math.cos(a), dy: Math.sin(a), reach: rng.range(22,42),
      life: rng.range(0.26,0.57), warm: i%3 !== 0 };
  });

  // Keep the crest upright even on diagonal attacks. Only the charge and
  // shock front rotate with the line from the knight to the target.
  function shield(p, x, scale, alpha, flash) {
    const ox = p.toX(x,0), oy = p.toY(x,0);
    const tx=p.tx, ty=p.ty, flip=p.fx<0, angle=Math.atan2(p.sn,p.cs);
    p.place(Math.round(ox),Math.round(oy),flip,0);
    const fill = (pts, color, k=1) => p.poly(pts.map(([u,v])=>[u*scale*k,v*scale*k]),color,alpha);
    fill(rim,c[0],1.09);
    fill(rim,gold[1]);
    fill([[0,-15],[13,-10],[0,-6],[-9,9],[-12,3],[-13,-10]],gold[3]);
    fill(rim,gold[2],0.92);
    fill(rim,c[0],0.81);
    fill(rim,c[2],0.73);
    fill([[0,-11],[9,-7],[8,2],[0,11]],c[1]);
    fill([[-9,-7],[0,-11],[7,-8],[-8,1]],c[3]);
    fill([[-9,-6],[0,-10],[-9,-3]],c[5]);
    fill([[-10,-4],[10,-4],[6,-1],[2,0],[0,11],[-2,0],[-6,-1]],gold[2]);
    fill([[0,-10],[5,-3],[0,4],[-5,-3]],gold[4]);
    fill([[0,-8],[3,-3],[0,1],[-3,-3]],c[3]);
    fill([[0,-7],[0,-2],[-2,-3]],c[5]);
    if (flash>0) p.glow(0,-2,19,c[5],flash*0.52);
    p.place(tx,ty,flip,angle);
  }

  return {
    draw(p,t) {
      const age=t-contact, charge=seg(t,0.075,contact);
      const x=-22-6*smooth(0,0.075,t)+28*charge*charge
        + 2*bump(age,0,0.07)-11*smooth(0.07,0.38,age);
      const opacity=smooth(0,0.055,t)*(1-smooth(0.16,0.39,age));
      const flash=age<0?0:1-smooth(0.015,0.13,age);
      const wake=bump(t,0.07,0.36);
      if (wake>0) {
        for(let i=-3;i<=3;i++) {
          const y=i*3, tail=x-10-wake*(i%2===0?16:9);
          p.tri(tail,y,x,y-2,x,y+2,c[i%2===0?4:3],wake*0.68);
          p.line(tail+3,y,x,y,c[5],wake);
        }
      }
      if (age>=0 && age<0.37) {
        const u=seg(age,0,0.37), radius=7+30*(1-(1-u)**3);
        p.glowRing(0,0,radius,5,c[3],0.55*(1-u));
        p.ring(0,0,radius,1,c[4],0.8*(1-u));
        p.arc(0,0,radius,3-2*u,-1.27,1.27,c[5],1-u);
        p.arc(0,0,radius*0.8,1,-1.02,1.02,gold[3],1-u);
      }
      if (opacity>0) {
        p.glow(x,0,22,c[3],0.55*opacity);
        shield(p,x,0.68+0.32*smooth(0,contact,t)+0.12*flash,opacity,flash);
      }
      if(age<0) return;
      if(flash>0) {
        p.glow(3,0,29,gold[2],flash*0.52);
        for(let i=0;i<8;i++){
          const a=i*TAU/8, cs=Math.cos(a), sn=Math.sin(a), length=(i%2?18:32)*flash;
          p.tri(3-3*sn,3*cs,3+3*sn,-3*cs,3+cs*length,sn*length,gold[4],flash);
        }
      }
      for (const s of sparks) {
        const u=age/s.life;
        if(u>=1) continue;
        const r=6+s.reach*u*(2-u), tail=r-9*(1-u)**2;
        const ramp=s.warm?gold:c, k=1-smooth(0.46,1,u);
        const ex=s.dx*r, ey=s.dy*r;
        p.line(s.dx*tail,s.dy*tail,ex,ey,ramp[2],k);
        p.disc(ex,ey,u<0.33?1.3:0.75,ramp[4],k);
        p.glow(ex,ey,4,ramp[2],0.55*k);
      }
    },
  };
}

import assert from 'node:assert/strict';
import { BattlePixelVfxStage, getSkillVfxSpec, loadPixelfxModule, resolveOrientedPlacement } from '../mobile-ui/pixelVfx.js';
import { createFrame, createFx, clearFrame } from '../assets/pixelfx/core/fx.js';

const spec = getSkillVfxSpec('sk_a1');
assert.equal(spec.fx, 'melee/shield-bash');
assert.equal(getSkillVfxSpec(null,'盾牌打击'),spec);
const mod = await loadPixelfxModule(spec.fx);
for (const angle of [0,-Math.PI/2,-1.2]) for (const mirror of [false,true]) {
  const placement = resolveOrientedPlacement(mod,70,70,{angle,mirror,anchorAtOrigin:true});
  const fx = createFx(mod,placement);
  const frame = createFrame(140,140);
  for(let i=1;i<=48;i++) {
    fx.update(1/60);
    clearFrame(frame);
    fx.draw(frame,'back');
    fx.draw(frame,'front');
    if (i===5) {
      const x=Math.round(70-28*Math.cos(placement.angle)*(mirror?-1:1));
      const y=Math.round(70-28*Math.sin(placement.angle)*(mirror?-1:1));
      assert.ok(frame.color[y*140+x]);
    }
    if (i===12) assert.ok(frame.light[70*140+70]);
  }
  assert.ok(fx.done() && !frame.color.some(Boolean) && !frame.light.some(Boolean));
}

const stage = new BattlePixelVfxStage({
  getContext:()=>({ createImageData:()=>({}) }),
  getBoundingClientRect:()=>({left:0,top:0,width:220,height:260}),
});
const spawns=[];
stage.spawnAt=(...args)=>spawns.push(args);
const delay=stage.playTurn({
  skillId:'sk_a1',side:'hero',actionType:'skill',
  actions:[{kind:'resource_gain',targetSide:'hero'}, {kind:'damage',targetSide:'enemy',amount:125}],
},side=>({left:90,top:side==='hero'?180:40,width:40,height:40}));
assert.equal(spawns.length,1);
assert.deepEqual(spawns[0].slice(0,3),[spec,110,60]);
assert.equal(spawns[0][3].angle,-Math.PI/2);
assert.equal(delay,1000*mod.contact/spawns[0][3].speedMul);
console.log('Shield bash: orientation, mirror, impact timing and single target passed');

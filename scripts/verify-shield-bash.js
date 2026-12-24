import assert from 'node:assert/strict';
import { BattlePixelVfxStage, getSkillVfxSpec, loadPixelfxModule, resolveOrientedPlacement } from '../mobile-ui/pixelVfx.js';
import { createFrame, createFx, clearFrame } from '../assets/pixelfx/core/fx.js';

const spec = getSkillVfxSpec('sk_s1');
assert.equal(spec.fx, 'melee/shield-bash');
assert.equal(getSkillVfxSpec(null,'盾牌猛击'),spec);
import {readFileSync} from 'node:fs';
import {frames,durations} from '../assets/pixelfx/fx/melee/_shield-frames.js';
const sheet=JSON.parse(readFileSync(new URL('../assets/pixel/fx/shield-bash.json',import.meta.url)));
assert.equal(getSkillVfxSpec(null,'盾牌冲击'),spec);
assert.deepEqual(sheet.frames.map(f=>f.duration),durations);
assert.equal(frames.length,24);
assert.equal(new Set(frames.map(f=>f.join(','))).size,24);
const mod = await loadPixelfxModule(spec.fx);
assert.equal(mod.contact,.2);
assert.equal(mod.impactFrame,6);
assert.ok(frames[6].length>frames[2].length);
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
  skillId:'sk_s1',side:'hero',actionType:'skill',
  actions:[{kind:'resource_gain',targetSide:'hero'}, {kind:'damage',targetSide:'enemy',amount:125}],
},side=>({left:90,top:side==='hero'?180:40,width:40,height:40}));
assert.equal(spawns.length,1);
assert.deepEqual(spawns[0].slice(0,3),[spec,110,60]);
assert.equal(spawns[0][3].angle,-Math.PI/2);
assert.equal(delay,1000*mod.contact/spawns[0][3].speedMul);
console.log('Shield bash: orientation, mirror, impact timing and single target passed');

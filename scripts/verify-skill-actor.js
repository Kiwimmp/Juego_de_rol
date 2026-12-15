import assert from 'node:assert/strict';
import { createPerformance } from '../mobile-ui/skillActor.js';
import { SKILL_VFX_MAP, getFxMotionKind,loadPixelfxModule } from '../mobile-ui/pixelVfx.js';
import { createFrame,clearFrame } from '../assets/pixelfx/core/fx.js';
for(const [id,s] of Object.entries(SKILL_VFX_MAP)){
  const mod=await loadPixelfxModule(s.fx);
  assert(mod,id);
  for(const mirror of [true,false]){
    const a=createPerformance(mod,s,getFxMotionKind(s.fx),mirror);
    const frame=createFrame(a.width,a.height);
    for(let n=0;n<250&&!a.done;n++){
      a.draw(clearFrame(frame),0.05);
      assert(frame.color.some(Boolean),id);
    }
    assert(a.done,id);
  }
}
console.log(Object.keys(SKILL_VFX_MAP).length,'skill mappings passed in both directions');

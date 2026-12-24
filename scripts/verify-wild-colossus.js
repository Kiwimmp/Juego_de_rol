import assert from 'node:assert/strict';
import { make,verify } from './field-fixture.js';
import { getMovableCells, resolveDisplacement } from '../src/systems/BattleGrid.js';
{
  const {c,h,ms,a,cast,basic,take}=make('wc_b');
  assert.equal(c.statusSystem.applyStatus(h,'stun',{guaranteed:true}).outcome,'immune');
  assert.equal(resolveDisplacement(c,ms,{actorSide:'enemy',actorId:a.uid,targetSide:'hero',targetId:h.id,mode:'swap'}).ok,false);
  cast(1,a.uid);assert.equal(a.marks.bone.count,2);
  cast(2);take();take();assert.equal(a.marks.bone.count,3);
  basic();h.hp=1;cast(4);assert.ok(a.marks.weaken&&!a.marks.bone&&h.hp>1);
  cast(3);assert.ok(c.gridEvents.some(e=>e.kind==='charge'));
}
{
  const {g,c,s,h,m,rt,st,a,cast}=make('wc_r');
  const hp=h.hp;
  assert.ok(g.performPlayerAction('wc_r2').freeAction);
  assert.ok(h.hp<hp&&c.activeTurnActor.id===h.id&&!rt.moveUsed);
  cast(1);assert.equal(a.marks.blood.count,2);
  cast(4);assert.ok(h.hp>hp*.88);
  c._applyFinalHeroDamage(s,m,st,999999,'test');
  assert.equal(h.hp,1);
  assert.equal(c.statusSystem.applyStatus(h,'freeze',{guaranteed:true}).outcome,'immune');
  cast(3);assert.equal(a.gridRow,1);
}
{
  const {c,h,ms,st,a,f,cast,begin,end,take}=make('wc_t');
  const base=st.maxHp;
  for(let i=0;i<4;i++){begin();end();}
  assert.equal(st.maxHp,Math.round(base*1.24));
  for(let i=0;i<4;i++)take();
  assert.ok(f.recovery&&a.hp<a.maxHp);
  cast(1);cast(4);cast(2);
  assert.equal(getMovableCells(c,ms,'enemy',a.uid).length,0);
  begin();begin();cast(3,{row:2,col:1});
  assert.ok(c.statusSystem.hasStatus(a.uid,'imbalance'));
  c.finishBattle(c.fieldState);assert.equal(st.maxHp,base);assert.ok(h.hp<=base);
}
await verify('wild_colossus');

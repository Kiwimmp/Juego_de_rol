import assert from 'node:assert/strict';
import { make,verify } from './field-fixture.js';
{
  const {a,cast,preview,rt,f,h,st}=make('td_s');
  h.hp=Math.floor(st.maxHp/2);
  cast(1,a.uid);cast(2,h.id);
  assert.ok(rt.shield&&a.marks.mist&&h.hp>st.maxHp/2);
  cast(3,{row:1,col:2});assert.equal(f.flow,3);
  assert.equal(preview(4,{row:2,col:2}).areaCells.length,13);
  h.hp=st.maxHp;const old=rt.shield;
  cast(4,{row:2,col:2});assert.ok(!f.flow&&rt.skillCooldowns.td_s4<=4&&rt.shield>old);
}
{
  const {a,b,cast,rt,take,c,begin,end}=make('td_t');
  cast(2);take();assert.equal(a.marks.drown.count,1);
  cast(1);assert.equal(a.gridRow,0);
  cast(3,{row:2,col:3,axis:'column'});assert.equal(c.terrain.length,6);
  begin();assert.ok(b.marks.drown);const hp=b.hp;
  c._finishActorTurn(b,b.uid);assert.ok(b.hp<hp);
  cast(4);assert.equal(b.gridRow,0);assert.ok(b.marks.drown);
  const sum=()=>Object.values(rt.skillCooldowns).reduce((a,b)=>a+b,0);
  const before=sum();end();assert.equal(sum(),before-1);
}
{
  const {cast,a,b,c,h,f,rt,begin}=make('td_m');
  h.hp=1;cast(1,a.uid);assert.equal(a.marks.wet.count,2);
  cast(2,{row:3,col:2});assert.equal(a.marks.wet.count,4);
  assert.ok(rt.shield&&f.spring>=2);
  cast(3,a.uid);assert.equal(c.terrain.length,9);
  const hp=h.hp;begin();assert.ok(h.hp>hp&&a.marks.wet.count===5);
  cast(4,a.uid);
  assert.ok(f.reduced&&rt.skillCooldowns.td_m4<=5&&b.marks.wet);
  assert.equal(c._turnActions.filter(e=>e.kind==='damage'&&e.targetId===a.uid).length,6);
}
await verify('tide_mage');

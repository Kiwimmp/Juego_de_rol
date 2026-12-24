import assert from 'node:assert/strict';
import { make,verify } from './field-fixture.js';
import { getMovableCells } from '../src/systems/BattleGrid.js';
{
  const {c,rt,f,a,cast,preview}=make('gd_w');
  cast(1,{row:4,col:2,targetId:a.uid});
  assert.equal(f.combo,2);assert.equal(a.marks.flaw.count,2);
  assert.equal(preview(3).range,4);
  rt.skillCooldowns.gd_w4=5;
  cast(3,a.uid);
  assert.equal(f.combo,3);assert.equal(rt.skillCooldowns.gd_w4,4);
  assert.equal(f.followUp,2);assert.equal(rt.gridRow,1);
  cast(2,a.uid);assert.equal(rt.gridRow,0);assert.equal(a.gridRow,3);
  assert.ok(c.gridEvents.some(e=>e.kind==='recoil'));
}
{
  const {a,cast,preview,c}=make('gd_w');
  const points=[{row:2,col:1},{row:1,col:2},{row:3,col:1}];
  assert.ok(!preview(4,{points:[points[0],points[0]]}).ok);
  cast(4,{points});assert.ok(a.hp<a.maxHp);assert.equal(c.gridEvents.filter(e=>e.kind==='charge').length,3);
}
{
  const {g,c,a,b,rt,cast,basic,f}=make('gd_h');
  cast(1,a.uid);assert.equal(a.marks.lock.count,2);assert.ok(rt.shield);
  assert.ok(g.performPlayerAction('gd_h2',a.uid).freeAction);
  assert.equal(c.awaitingPlayerAction,true);
  basic();assert.equal(a.marks.lock.count,4);
  basic(b);assert.ok(!a.marks.lock&&b.marks.lock);
  Object.assign(rt,{gridCol:3,gridRow:4});
  basic(b);cast(3,b.uid);assert.ok(c.statusSystem.hasStatus(b.uid,'gunblade_imbalance'));
  cast(4,b.uid);assert.ok(f.followUp&&b.marks.lock.count===5);
}
{
  const {c,ms,h,rt,cast,preview,begin,a,b,f}=make('gd_c');
  cast(2,{row:4,col:2});assert.ok(rt.shield&&f.shell);
  assert.equal(preview(1).range,5);
  cast(1,a.uid);assert.ok(!f.shell&&b.hp<b.maxHp);
  cast(4,a.uid);assert.equal(f.mobile,2);
  begin();assert.ok(getMovableCells(c,ms,'hero',h.id).some(p=>Math.abs(p.row-rt.gridRow)+Math.abs(p.col-rt.gridCol)===2));
  Object.assign(rt,{gridRow:3,gridCol:2});cast(3);assert.equal(a.gridRow,1);assert.equal(f.followUp,'side');
}
{
  const {cast,rt,a}=make('gd_c');Object.assign(rt,{gridRow:5,gridCol:4});
  a.gridRow=1;a.gridCol=4;
  cast(1,a.uid);assert.ok(rt.shield>0&&rt.gridRow===5);
}
await verify('gunblade_dancer');

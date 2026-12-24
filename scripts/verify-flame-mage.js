import assert from 'node:assert/strict';
import { make,verify } from './field-fixture.js';
import { moveUnit,getMovableCells } from '../src/systems/BattleGrid.js';
{
  const {a,b,cast,c,begin}=make('fl_i');
  cast(1,a.uid);assert.equal(a.marks.burn.count,1);
  const hp=a.hp;cast(2,a.uid);assert.ok(a.hp<hp&&a.marks.burn.turns===4);
  cast(3,a.uid);assert.equal(c.terrain.length,9);
  begin();begin();begin();assert.equal(c.terrain.length,0);
  assert.equal(a.marks.burn.count,5);assert.equal(b.marks.burn.count,5);
  cast(1,a.uid);assert.equal(b.marks.burn.count,5);
  cast(4,a.uid);assert.ok(!a.marks.burn&&!b.marks.burn);
  a.hp=1;cast(1,b.uid);assert.ok(!a.alive);
}
{
  const {a,cast,preview,rt,f,begin,ms,c,h}=make('fl_b');
  assert.equal(preview(1).range,4);rt.movedThisTurn=true;
  assert.equal(preview(1).range,3);rt.movedThisTurn=false;
  cast(2);assert.ok(f.pen&&f.heat===3);cast(1,a.uid);assert.ok(!f.pen&&f.heat===5);
  cast(4,a.uid);assert.ok(f.overload&&!f.heat);
  assert.ok(Object.values(rt.skillCooldowns).every(n=>!n));
  begin();assert.deepEqual(getMovableCells(c,ms,'hero',h.id),[]);
  assert.equal(moveUnit(c,ms,'hero',h.id,4,2).ok,false);
  cast(3,a.uid);assert.equal(a.gridRow,1);
}
{
  const {a,cast,rt,begin,c,s,ms,h,preview}=make('fl_s');
  cast(1,a.uid);assert.equal(c.terrain.length,3);begin();
  cast(1,{row:3,col:2});assert.ok(c.terrain.every(t=>t.turns===2));
  const hp=a.hp;c._finishActorTurn(a,a.uid);assert.ok(a.hp<hp);
  cast(2);assert.equal(c.terrain.length,3);assert.ok(rt.shield);
  cast(4);assert.equal(c.terrain.length,0);
  assert.ok(!preview(3,{row:2,col:2}).ok);
  cast(3,{row:4,col:2});
  assert.equal(moveUnit(c,ms,'hero',h.id,4,2).ok,false);
  begin();assert.equal(c.terrain.filter(t=>t.kind==='fire').length,2);
  c.spawnWave(s);assert.deepEqual(c.terrain,[]);
}
await verify('flame_mage');

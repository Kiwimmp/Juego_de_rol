// Verify the specific four-cel, 32px RGBA format produced by inventory.js.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { gearById } from '../src/data/gear.js';
import { MATERIALS } from '../src/data/lifeSkills.js';

function composite(b) {
  assert.equal(b.readUInt32LE(0), b.length);
  assert.equal(b.readUInt16LE(4), 0xa5e0);
  assert.deepEqual([6,8,10,12].map(i=>b.readUInt16LE(i)), [1,32,32,32]);
  const out = Buffer.alloc(4096);
  let count = 0;
  const layers=[];
  for (let i=144; i<b.length;) {
    const size=b.readUInt32LE(i);
    assert.ok(size>=6 && i+size<=b.length);
    if(b.readUInt16LE(i+4)===0x2004)layers.push(b.subarray(i+24,i+size).toString());
    if (b.readUInt16LE(i+4)===0x2005) {
      assert.deepEqual([6,8,10,13,22,24].map(k=>b.readUInt16LE(i+k)),[count++,0,0,2,32,32]);
      const data=inflateSync(b.subarray(i+26,i+size));
      assert.equal(data.length,out.length);
      for (let j=0;j<data.length;j+=4) {
        if (!data[j+3]) continue;
        if (count>1) assert.equal(data[j+3],255);
        data.copy(out,j,j,j+4);
      }
    }
    i+=size;
  }
  assert.equal(count,4);
  assert.deepEqual(layers,['Shadow','Base','Detail','Outline']);
  return out;
}

function decode(b) {
  assert.deepEqual([b.readUInt32BE(16),b.readUInt32BE(20),b[24],b[25],b[28]],[32,32,8,6,0]);
  const parts=[];
  for (let i=8;i<b.length;) {
    const n=b.readUInt32BE(i);
    if (b.toString('ascii',i+4,i+8)==='IDAT') parts.push(b.subarray(i+8,i+8+n));
    i+=n+12;
  }
  const data=inflateSync(Buffer.concat(parts)), out=Buffer.alloc(4096);
  assert.equal(data.length,4128);
  for(let y=0;y<32;y++) for(let x=0;x<128;x++) {
    const i=y*128+x, a=x>=4?out[i-4]:0, b=out[i-128]||0, c=x>=4?out[i-132]||0:0;
    const p=a+b-c, pa=Math.abs(p-a), pb=Math.abs(p-b), pc=Math.abs(p-c);
    const paeth=pa<=pb && pa<=pc?a:pb<=pc?b:c;
    const filter=data[y*129];
    assert.ok(filter<=4);
    out[i]=data[i+y+1]+[0,a,b,(a+b)>>1,paeth][filter];
  }
  return out;
}

const seen=new Set();
for (const [dir,items] of Object.entries({gear:gearById,materials:MATERIALS,heroes:{wild_colossus:{},gunblade_dancer:{}}})) {
  for(const id of new Set(Object.keys(items).map(k=>items[k].artId||k))) {
    const read=path=>readFileSync(new URL('../assets/'+path,import.meta.url));
    const pixels=composite(read('libresprite/'+dir+'/'+id+'.ase'));
    assert.ok(pixels.equals(decode(read('pixel/'+dir+'/'+id+'.png'))),id);
    assert.ok(pixels.some(v=>v!==0),id);
    assert.ok(!seen.has(pixels.toString('base64')),id);
    seen.add(pixels.toString('base64'));
  }
}
console.log(seen.size,'distinct four-layer sources match their PNG exports');

// Create empty editable cels for LibreSprite 1.3, which exposes no JS timeline builder.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
const dir='assets/libresprite/fx';
mkdirSync(dir,{recursive:true});
mkdirSync('assets/pixel/fx',{recursive:true});
const base=readFileSync('assets/libresprite/_base32_4layers.ase');
const header=Buffer.from(base.subarray(0,128)), chunks=[header];
const w=112,h=80,count=24;
header.writeUInt16LE(count,6);header.writeUInt16LE(w,8);header.writeUInt16LE(h,10);
for(let f=0;f<count;f++){
  const frame=Buffer.from(base.subarray(128,144));
  frame.writeUInt16LE(f?4:8,6);frame.writeUInt32LE(f?4:8,12);
  frame.writeUInt16LE(Math.round((f+1)*1000/30)-Math.round(f*1000/30),8);
  const parts=[frame];
  if(!f)parts.push(base.subarray(144,263));
  for(let i=0;i<4;i++){
    const cel=Buffer.concat([base.subarray(263,289),deflateSync(Buffer.alloc(w*h*4))]);
    cel.writeUInt32LE(cel.length);cel.writeUInt16LE(i,6);
    cel.writeUInt16LE(w,22);cel.writeUInt16LE(h,24);parts.push(cel);
  }
  frame.writeUInt32LE(parts.reduce((n,b)=>n+b.length,0));chunks.push(...parts);
}
const file=Buffer.concat(chunks);file.writeUInt32LE(file.length);
writeFileSync(dir+'/_timeline.ase',file);

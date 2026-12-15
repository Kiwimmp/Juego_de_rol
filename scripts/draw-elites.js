import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { STAGES } from '../src/data/monsters.js';
import { monsterSprite } from '../src/data/monsterThemes.js';

// Build only elite variants in LibreSprite. Base portraits on disk stay untouched.
const root = 'assets/libresprite/';
const jobs = {};
for (const stage of STAGES.filter(s => s.isMajor)) {
  const boss = stage.eliteSquad.members.find(m => m.isCaptain);
  const base = monsterSprite(boss.theme,boss.classId);
  (jobs[base] ??= []).push(boss.eliteId);
}
const base = readFileSync(root+'generate_monsters.js','utf8');
const art = readFileSync(root+'elite_details.js','utf8');
const tmp = root+'_elite_batch.js';
writeFileSync(tmp, 'const jobs = '+JSON.stringify(jobs)+';\n'+base.slice(0,base.indexOf('function save('))+art+'\n'+base.slice(base.indexOf('function spark(')));
try {
  const result = spawnSync(process.argv[2] || 'D:/Descargas/libresprite-v1.3-windows-x86_64/libresprite.exe',
    ['-b',root+'_base32_4layers.ase','--script',tmp], {windowsHide:true,stdio:'inherit',env:{...process.env,APPDATA:tmpdir()}});
  if(result.status !== 0) throw result.error || new Error('LibreSprite exit '+result.status);
} finally { unlinkSync(tmp); }

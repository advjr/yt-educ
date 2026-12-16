// Time each shot to the narration: shots.draft.json ("cue": the words where the shot starts) + words.json -> shots.json.
//   node scripts/time-shots.mjs output/day-03
// Cues are matched in order, so a cue only needs to be unique after the previous one. The first shot starts at 0.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const dir = process.argv[2];
if (!dir) throw new Error('Usage: node scripts/time-shots.mjs <video dir>');
const draft = JSON.parse(await readFile(path.join(dir, 'shots.draft.json'), 'utf8'));
const words = JSON.parse(await readFile(path.join(dir, 'words.json'), 'utf8'));
const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const W = words.map(w => norm(w.w));

let from = 0;
draft.shots.forEach((s, i) => {
  if (i === 0) { s.start = 0; delete s.cue; return; }
  const cue = s.cue.split(/\s+/).map(norm).filter(Boolean);
  let hit = -1;
  for (let j = from; j <= W.length - cue.length && hit < 0; j++) {
    if (cue.every((c, k) => W[j + k] === c)) hit = j;
  }
  if (hit < 0) throw new Error(`Shot ${s.id}: cue "${s.cue}" not found after word ${from} ("${words[from]?.w}")`);
  s.start = Math.max(0, +(words[hit].s - 0.05).toFixed(2));
  from = hit + cue.length;
  delete s.cue;
});
await writeFile(path.join(dir, 'shots.json'), JSON.stringify(draft, null, 2) + '\n');
console.log(draft.shots.map(s => `${s.id}@${s.start}`).join(' '));

// Clean up words.json before captions: rejoin split tokens ("3" ",000", "nine" "-year"), US spellings,
// and any misheard words given as from=to.
//   node scripts/fix-words.mjs output/day-04 Gote=Goat Senate=senet
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [dir, ...pairs] = process.argv.slice(2);
if (!dir) throw new Error('Usage: node scripts/fix-words.mjs <video dir> [from=to ...]');
const file = path.join(dir, 'words.json');
const words = JSON.parse(await readFile(file, 'utf8'));
const US = { harbour: 'harbor', neighbours: 'neighbors', neighbour: 'neighbor', colour: 'color', favourite: 'favorite', centre: 'center', metres: 'meters', advisors: 'advisers' };
const fix = Object.fromEntries(pairs.map(p => p.split('=')));

const out = [];
for (const w of words) {
  if (out.length && /^[,\-.][0-9a-z]/i.test(w.w)) { const prev = out.at(-1); prev.w += w.w; prev.e = w.e; continue; }
  out.push({ ...w });
}
for (const w of out) {
  const m = /^([^A-Za-z0-9]*)([A-Za-z0-9'’,\-]+?)([^A-Za-z0-9]*)$/.exec(w.w);
  if (!m) continue;
  const [, pre, core, post] = m;
  const key = core.toLowerCase().replace(/['’]$/, '');
  const rep = fix[core] ?? fix[key] ?? US[key];
  if (rep) w.w = pre + (US[key] && core[0] === core[0].toUpperCase() ? rep[0].toUpperCase() + rep.slice(1) : rep) + (core.endsWith("'") ? "'" : '') + post;
}
await writeFile(file, JSON.stringify(out, null, 0) + '\n');
console.log(`${dir}: ${words.length} -> ${out.length} words`);

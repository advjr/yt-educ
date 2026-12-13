// Animate the shots that have an "animate" prompt in shots.json (Kling 4.0 Flash, image-to-video, 5 s).
//   node scripts/gen-clips.mjs output/day-01 [--only 1,2] [--force]
// Clips land in <dir>/clips/C01.mp4 ... using the still <dir>/shots/S01.png as the first frame.
import { readFile, mkdir, writeFile, access } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { parseArgs } from 'node:util';
import path from 'node:path';
import os from 'node:os';

const HF = process.env.HF_BIN || (process.platform === 'win32'
  ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'npm', 'node_modules', '@higgsfield', 'cli', 'vendor', 'hf.exe')
  : 'higgsfield');
const { values: a, positionals } = parseArgs({ allowPositionals: true, options: {
  only: { type: 'string' }, force: { type: 'boolean', default: false }, model: { type: 'string', default: 'kling_4_0_flash' },
} });
const dir = positionals[0];
const plan = JSON.parse(await readFile(path.join(dir, 'shots.json'), 'utf8'));
const { styles } = JSON.parse(await readFile('content/styles.json', 'utf8'));
const motion = styles[plan.style || 'toytown']?.motion || '';
const pad = n => String(n).padStart(2, '0');
const exists = p => access(p).then(() => true, () => false);
await mkdir(path.join(dir, 'clips'), { recursive: true });
const only = a.only ? a.only.split(',').map(Number) : null;
const todo = plan.shots.filter(s => s.animate && (!only || only.includes(s.id)));

const run = args => new Promise((resolve, reject) =>
  execFile(HF, args, { maxBuffer: 1 << 20, timeout: 25 * 60e3 }, (err, out, errOut) =>
    err ? reject(new Error((errOut || err.message).trim().slice(0, 400))) : resolve(out.trim())));

await Promise.all(todo.map(async s => {
  const out = path.join(dir, 'clips', `C${pad(s.id)}.mp4`);
  if (!a.force && await exists(out)) return console.log(`C${pad(s.id)} skipped (exists)`);
  try {
    const res = await run(['generate', 'create', a.model, '--mode', 'image-to-video',
      '--start-image', path.resolve(dir, 'shots', `S${pad(s.id)}.png`), '--prompt', [s.animate, motion].filter(Boolean).join(' '),
      '--duration', '5', '--aspect_ratio', '9:16', '--wait', '--wait-timeout', '20m']);
    const url = res.match(/https:\/\/\S+/)?.[0];
    if (!url) throw new Error(`no URL in output: ${res.slice(0, 200)}`);
    await writeFile(out, Buffer.from(await (await fetch(url)).arrayBuffer()));
    console.log(`C${pad(s.id)} done`);
  } catch (e) { console.log(`C${pad(s.id)} FAILED: ${e.message}`); }
}));

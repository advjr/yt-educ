// Narration for one or more videos: narration.txt -> dialogue.json -> narration.mp3 (Arthur, ElevenLabs v4) -> words.json.
//   node scripts/gen-narration.mjs output/day-02 [output/day-03 ...] [--force]
// Videos run in parallel. Word timings come from scripts/words.py (faster-whisper).
import { spawn, execFile } from 'node:child_process';
import { readFile, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const HF = process.env.HF_BIN || (process.platform === 'win32'
  ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'npm', 'node_modules', '@higgsfield', 'cli', 'vendor', 'hf.exe')
  : 'higgsfield');
const VOICE = '30fc8796-ceb6-4a66-b3a7-4a145ef7f346'; // Arthur
const args = process.argv.slice(2);
const force = args.includes('--force');
const dirs = args.filter(a => !a.startsWith('--'));
if (!dirs.length) throw new Error('Usage: node scripts/gen-narration.mjs <video dir>... [--force]');
const exists = p => access(p).then(() => true, () => false);

// stdin must be closed: with no --prompt the CLI waits to read a prompt from stdin.
const hf = argv => new Promise((resolve, reject) => {
  const p = spawn(HF, argv, { stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '';
  p.stdout.on('data', d => { out += d; });
  p.stderr.on('data', d => { err += d; });
  const timer = setTimeout(() => p.kill(), 20 * 60e3);
  p.on('close', code => { clearTimeout(timer); code === 0 ? resolve(out) : reject(new Error((err || out).trim().slice(0, 400))); });
});

async function one(dir) {
  const mp3 = path.join(dir, 'narration.mp3');
  if (!force && await exists(mp3)) return `${dir}: narration exists`;
  const text = (await readFile(path.join(dir, 'narration.txt'), 'utf8')).trim();
  const dialogue = path.resolve(dir, 'dialogue.json');
  await writeFile(dialogue, JSON.stringify([{ text, voice_id: VOICE, voice_type: 'preset' }]));
  const out = await hf(['generate', 'create', 'elevenlabs_v4', '--dialogue', `@${dialogue}`, '--wait']);
  await writeFile(path.join(dir, 'narration.log'), out);
  const url = out.match(/https:\/\/\S+/)?.[0];
  if (!url) throw new Error(`${dir}: no URL in output`);
  await writeFile(mp3, Buffer.from(await (await fetch(url)).arrayBuffer()));
  const words = await new Promise((res, rej) => execFile('python', ['-I', path.resolve('scripts/words.py'), mp3, path.join(dir, 'words.json')],
    (e, o, er) => e ? rej(new Error(er || e.message)) : res(o.trim())));
  return `${dir}: ${words}`;
}

for (const r of await Promise.allSettled(dirs.map(one))) console.log(r.status === 'fulfilled' ? r.value : `FAILED ${r.reason.message}`);

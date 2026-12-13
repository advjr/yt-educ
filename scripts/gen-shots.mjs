// Generate the still images for one video from its shots.json.
//   node scripts/gen-shots.mjs output/day-01 [--wave 1|2] [--only 3,7] [--force]
// Prompt = style prefix (+ goat description) + shot prompt (+ "no text").
// "ref": "goat" uses content/brand/professor-goat.png; a number uses that shot's image.
// Images land in <dir>/shots/S01.png ... Existing files are skipped unless --force.
import { readFile, mkdir, writeFile, access } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { parseArgs } from 'node:util';
import path from 'node:path';
import os from 'node:os';

// Call the CLI's real binary directly (no shell), so prompts with quotes and $ pass through untouched.
const HF = process.env.HF_BIN || (process.platform === 'win32'
  ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'npm', 'node_modules', '@higgsfield', 'cli', 'vendor', 'hf.exe')
  : 'higgsfield');

const { values: a, positionals } = parseArgs({ allowPositionals: true, options: {
  wave: { type: 'string' }, only: { type: 'string' }, force: { type: 'boolean', default: false },
  model: { type: 'string', default: 'gpt_image_2_6' }, concurrency: { type: 'string', default: '6' },
} });
const dir = positionals[0];
if (!dir) throw new Error('Usage: node scripts/gen-shots.mjs <video dir>');
const plan = JSON.parse(await readFile(path.join(dir, 'shots.json'), 'utf8'));
// Style (content/styles.json) supplies prefix and goat text unless shots.json overrides them.
const { styles } = JSON.parse(await readFile('content/styles.json', 'utf8'));
const style = styles[plan.style || 'toytown'];
plan.prefix ??= style.prefix;
plan.goat ??= style.goat;
plan.notext ??= 'No text, no letters, no watermark, no logos.';
// Per-style goat reference (content/brand/goat-<style>.png), falling back to the original goat.
const styleGoat = path.resolve(`content/brand/goat-${plan.style || 'toytown'}.png`);
const GOAT = await access(styleGoat).then(() => styleGoat, () => path.resolve('content/brand/professor-goat.png'));
const pad = n => String(n).padStart(2, '0');
const file = id => path.join(dir, 'shots', `S${pad(id)}.png`);
const exists = p => access(p).then(() => true, () => false);
await mkdir(path.join(dir, 'shots'), { recursive: true });

const only = a.only ? a.only.split(',').map(Number) : null;
const todo = plan.shots.filter(s => (!a.wave || String(s.wave) === a.wave) && (!only || only.includes(s.id)));

const run = (args) => new Promise((resolve, reject) =>
  execFile(HF, args, { maxBuffer: 1 << 20, timeout: 15 * 60e3 }, (err, out, errOut) =>
    err ? reject(new Error((errOut || err.message).trim().slice(0, 400))) : resolve(out.trim())));

async function one(s) {
  const out = file(s.id);
  if (!a.force && await exists(out)) return `S${pad(s.id)} skipped (exists)`;
  const refs = s.ref === 'goat' ? [GOAT] : [].concat(s.ref ?? [], s.refs ?? []).map(r => r === 'goat' ? GOAT : path.resolve(file(r)));
  const prompt = [plan.prefix, refs.includes(GOAT) ? plan.goat : '', s.prompt, s.notext === false ? '' : plan.notext].filter(Boolean).join(' ');
  const args = ['generate', 'create', a.model, '--prompt', prompt, '--aspect_ratio', '9:16', '--quality', 'medium', '--wait'];
  for (const r of refs) args.push('--image', r);
  const res = await run(args);
  const url = res.match(/https:\/\/\S+/)?.[0];
  if (!url) throw new Error(`no URL in output: ${res.slice(0, 200)}`);
  const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
  await writeFile(out, buf);
  return `S${pad(s.id)} done`;
}

// Simple worker pool.
const queue = [...todo];
const results = [];
await Promise.all(Array.from({ length: Number(a.concurrency) }, async () => {
  while (queue.length) {
    const s = queue.shift();
    try { results.push(await one(s)); } catch (e) { results.push(`S${pad(s.id)} FAILED: ${e.message}`); }
    console.log(results.at(-1));
  }
}));

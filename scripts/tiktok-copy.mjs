// Small TikTok copies (under 10 MB) that can be attached to Cowork's Chrome side panel.
//   node scripts/tiktok-copy.mjs 1 3 2 4 6
// Writes output/tiktok/<post date>_<title>.mp4 (same name as the stored video) and records it in data/videos.json.
import { execFile } from 'node:child_process';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';

const days = process.argv.slice(2).map(Number).filter(Boolean);
if (!days.length) throw new Error('Usage: node scripts/tiktok-copy.mjs <day> [day ...]');
const videos = JSON.parse(await readFile('data/videos.json', 'utf8'));
await mkdir('output/tiktok', { recursive: true });

for (const day of days) {
  const v = videos[day];
  const name = v?.video && new URL(v.video, 'https://x').searchParams.get('path')?.split('/').pop();
  if (!name) { console.log(`Topic ${day}: upload it first (publish-video.mjs), which gives it its name`); continue; }
  const out = `output/tiktok/${name}`;
  await new Promise((res, rej) => execFile('sh', ['scripts/tiktok-copy.sh', `output/day-${String(day).padStart(2, '0')}/final.mp4`, out, '9.0'],
    (e, o, er) => e ? rej(new Error(er || e.message)) : res(o)));
  const mb = (await stat(out)).size / 1e6;
  if (mb >= 10) throw new Error(`${out} is ${mb.toFixed(1)} MB, over the 10 MB limit`);
  v.tiktokFile = out;
  console.log(`Topic ${day}: ${out} (${mb.toFixed(1)} MB)`);
}
await writeFile('data/videos.json', JSON.stringify(videos, null, 2) + '\n');

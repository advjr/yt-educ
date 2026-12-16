// Uploads a finished video (and its thumbnail) to the dashboard's storage so it plays on the live site.
//
//   node scripts/publish-video.mjs <day>          upload output/day-NN/final.mp4 + thumb.jpg
//   node scripts/publish-video.mjs --cleanup      delete stored videos whose week is over
//
// Storage keeps only the current week's videos (videos/<week Monday>/day-NN/...).
// Uploads are allowed for this week and next week (so a batch can be loaded the weekend before),
// and each upload deletes itself after its own week ends.
// Needs .secrets/upload-secret.txt (the same value as the UPLOAD_SECRET env var on Vercel).
import fs from 'node:fs';
import path from 'node:path';
import { uploadPresigned } from '@vercel/blob/client';
import { weekOf, todayIso, weekIsOver } from '../lib/week.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const SITE = process.env.SHREELS_URL || 'https://yt-educ.vercel.app';
const ENDPOINT = `${SITE}/api/media`;
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const readJson = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const secret = () => fs.readFileSync(path.join(ROOT, '.secrets/upload-secret.txt'), 'utf8').trim();

function postDateOf(day) {
  const s = readJson('data/schedule.json');
  const slot = (s.slots || []).indexOf(day);
  if (slot < 0) return null;
  const d = new Date(`${s.startDate}T00:00:00Z`);
  for (let n = -1, guard = 0; guard < 400; guard++, d.setUTCDate(d.getUTCDate() + 1)) {
    if ((s.postDays || []).includes(DAY_NAMES[d.getUTCDay()]) && ++n === slot) return d.toISOString().slice(0, 10);
  }
  return null;
}

// Title of a topic from content/month-01.csv (fields may be quoted).
function titleOf(day) {
  const lines = fs.readFileSync(path.join(ROOT, 'content/month-01.csv'), 'utf8').split(/\r?\n/);
  const line = lines.find(l => l.startsWith(`${day},`));
  if (!line) throw new Error(`Topic ${day} is not in the content plan`);
  const cells = [];
  let cur = '', q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === ',' && !q) { cells.push(cur); cur = ''; }
    else cur += ch;
  }
  cells.push(cur);
  return cells[3];
}
const slugOf = s => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

async function cleanup() {
  const res = await fetch(ENDPOINT, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-upload-secret': secret() },
    body: JSON.stringify({ type: 'cleanup' }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `Cleanup failed (${res.status})`);

  // Drop links to removed videos from data/videos.json.
  const file = path.join(ROOT, 'data/videos.json');
  const videos = JSON.parse(fs.readFileSync(file, 'utf8'));
  let changed = 0;
  for (const v of Object.values(videos)) {
    if (v.week && weekIsOver(v.week) && (v.video || v.thumb)) { delete v.video; delete v.thumb; changed++; }
  }
  if (changed) fs.writeFileSync(file, JSON.stringify(videos, null, 2) + '\n');
  console.log(`Removed ${out.removed} stored file(s); cleared ${changed} old link(s) in data/videos.json.`);
}

async function publish(day) {
  const postDate = postDateOf(day);
  if (!postDate) throw new Error(`Topic ${day} is not on the schedule`);
  const week = weekOf(postDate);
  const thisWeek = weekOf(todayIso());
  const nextWeek = weekOf(new Date(Date.parse(thisWeek) + 7 * 86400000).toISOString().slice(0, 10));
  if (week !== thisWeek && week !== nextWeek) {
    throw new Error(`Topic ${day} posts on ${postDate} (week of ${week}). Only this week's and next week's videos are stored; run this again closer to then.`);
  }

  const dir = path.join(ROOT, 'output', `day-${String(day).padStart(2, '0')}`);
  const base = `videos/${week}/day-${String(day).padStart(2, '0')}`;
  const headers = { 'x-upload-secret': secret() };
  // The stored video gets a unique name (post date + title), so a downloaded file always says which post it is.
  const videoName = `${postDate}_${slugOf(titleOf(day))}.mp4`;
  const links = {};
  for (const [local, name, key] of [['final.mp4', videoName, 'video'], ['thumb.jpg', 'thumb.jpg', 'thumb']]) {
    const src = path.join(dir, local);
    if (!fs.existsSync(src)) { if (key === 'video') throw new Error(`Missing ${src}`); continue; }
    const size = (fs.statSync(src).size / 1048576).toFixed(1);
    process.stdout.write(`Uploading ${name} (${size} MB)… `);
    await uploadPresigned(`${base}/${name}`, await fs.openAsBlob(src), {
      access: 'private', handleUploadUrl: ENDPOINT, headers,
      contentType: name.endsWith('.mp4') ? 'video/mp4' : 'image/jpeg',
    });
    console.log('done');
    links[key] = `/api/media?path=${base}/${name}`;
  }

  const file = path.join(ROOT, 'data/videos.json');
  const videos = JSON.parse(fs.readFileSync(file, 'utf8'));
  // Remove an older copy stored under a different name.
  const old = videos[day]?.video && new URL(videos[day].video, SITE).searchParams.get('path');
  if (old && old !== `${base}/${videoName}`) {
    await fetch(ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ type: 'delete', path: old }) });
    console.log(`Removed the old copy ${old}`);
  }
  videos[day] = { ...(videos[day] || {}), ...links, week };
  fs.writeFileSync(file, JSON.stringify(videos, null, 2) + '\n');
  console.log(`Saved links for topic ${day} in data/videos.json. Stored until the week of ${week} ends.`);
}

const arg = process.argv[2];
try {
  if (arg === '--cleanup') await cleanup();
  else if (/^\d+$/.test(arg || '')) await publish(Number(arg));
  else { console.log('Usage: node scripts/publish-video.mjs <day> | --cleanup'); process.exit(1); }
} catch (e) {
  console.error(e.message);
  process.exit(1);
}

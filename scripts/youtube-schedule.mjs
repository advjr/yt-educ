// Upload a finished video to YouTube, scheduled for its slot (postTime in the channel time zone),
// using the caption and hashtags from content/posts.json. Records the result in data/videos.json.
//   node scripts/youtube-schedule.mjs <day> --title "What if ...? 🌑"
import { execFile } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import path from 'node:path';
import { zonedInstant } from '../lib/week.mjs';

const { values: a, positionals } = parseArgs({ allowPositionals: true, options: { title: { type: 'string' } } });
const day = Number(positionals[0]);
if (!day || !a.title) throw new Error('Usage: node scripts/youtube-schedule.mjs <day> --title "..."');
const readJson = async f => JSON.parse(await readFile(f, 'utf8'));
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const s = await readJson('data/schedule.json');
const slot = s.slots.indexOf(day);
if (slot < 0) throw new Error(`Topic ${day} is not on the schedule`);
const d = new Date(`${s.startDate}T00:00:00Z`);
let date;
for (let n = -1; !date; d.setUTCDate(d.getUTCDate() + 1)) if (s.postDays.includes(DAY_NAMES[d.getUTCDay()]) && ++n === slot) date = d.toISOString().slice(0, 10);
const at = new Date(zonedInstant(date, s.postTime, s.timezone)).toISOString().replace('.000Z', 'Z');

const post = (await readJson('content/posts.json'))[day];
const tags = post.hashtags.filter(t => !/tiktok/i.test(t));
const description = `${post.caption}\n\n${[...tags, 'shorts'].map(t => '#' + t).join(' ')}`;
const pad = String(day).padStart(2, '0');

const out = await new Promise((res, rej) => execFile('node', ['scripts/youtube-upload.mjs', '--file', `output/day-${pad}/final.mp4`,
  '--title', a.title, '--description', description, '--tags', [...tags, 'shorts', 'what if', 'animation', 'explainer'].join(','), '--at', at],
  { maxBuffer: 1 << 20 }, (e, o, er) => e ? rej(new Error(er || e.message)) : res(o.trim())));
const r = JSON.parse(out.split('\n').at(-1));

const vf = 'data/videos.json';
const videos = await readJson(vf);
const v = videos[day] ||= {};
v.platforms ||= { youtube: {}, tiktok: { status: 'pending' }, instagram: { status: 'pending' }, facebook: { status: 'pending' } };
v.platforms.youtube = { status: 'scheduled', url: r.url, at };
await writeFile(vf, JSON.stringify(videos, null, 2) + '\n');
console.log(`Topic ${day}: ${r.url} publishes ${at} (${r.privacy})`);

// Facebook + Instagram for one video.
//   node scripts/meta-schedule.mjs <day>            Facebook: upload the Reel now, Facebook publishes it at post time.
//                                                    Instagram: marked as scheduled; the cloud job (api/social-publish.js) posts it.
//   node scripts/meta-schedule.mjs <day> --ig-test  Instagram dry run: let Instagram fetch and process the stored video, but don't post.
// Needs .secrets/meta.json (npm run meta:auth). Instagram also needs the video in storage (publish-video.mjs).
import { readFile, writeFile } from 'node:fs/promises';
import { postDateOf, captionFor, facebookScheduleReel, facebookVideoStatus, instagramCreate, instagramWait } from '../lib/meta.mjs';
import { zonedInstant } from '../lib/week.mjs';

const [dayArg, flag] = process.argv.slice(2);
const day = Number(dayArg);
if (!day) throw new Error('Usage: node scripts/meta-schedule.mjs <day> [--ig-test]');
const readJson = async f => JSON.parse(await readFile(f, 'utf8'));
const meta = await readJson('.secrets/meta.json');
const token = meta.page.token;
const schedule = await readJson('data/schedule.json');
const posts = await readJson('content/posts.json');
const pad = String(day).padStart(2, '0');
const date = postDateOf(schedule, day);
if (!date) throw new Error(`Topic ${day} is not on the schedule`);
const at = new Date(zonedInstant(date, schedule.postTime, schedule.timezone));

if (flag === '--ig-test') {
  const videos = await readJson('data/videos.json');
  const SITE = process.env.SHREELS_URL || 'https://yt-educ.vercel.app';
  const res = await fetch(new URL(videos[day]?.video || '', SITE), { redirect: 'manual' });
  const videoUrl = res.headers.get('location');
  if (!videoUrl) throw new Error('The video is not in storage (run publish-video.mjs first)');
  const containerId = await instagramCreate({ token, igId: meta.instagram.id, videoUrl, caption: captionFor(posts[day]) });
  console.log('Instagram is processing the video…');
  const ok = await instagramWait({ token, containerId, maxMs: 280000 });
  console.log(ok ? 'Instagram processed it fine. Nothing was posted (test only).' : 'Still processing after 4.5 minutes; the cloud job allows for this.');
  process.exit(0);
}

if (at.getTime() < Date.now() + 15 * 60000) throw new Error(`Post time ${at.toISOString()} is too close or past; Facebook needs at least 10 minutes.`);
const bytes = await readFile(`output/day-${pad}/final.mp4`);
console.log(`Uploading to Facebook (${(bytes.length / 1048576).toFixed(1)} MB)…`);
const fb = await facebookScheduleReel({ token, pageId: meta.page.id, bytes, description: captionFor(posts[day]), publishAt: at });
const status = await facebookVideoStatus(token, fb.videoId).catch(() => null);

const videos = await readJson('data/videos.json');
const v = videos[day] ||= {};
v.platforms ||= {};
v.platforms.facebook = { status: 'scheduled', url: fb.url, at: at.toISOString().replace('.000Z', 'Z'), videoId: fb.videoId };
v.platforms.instagram = { status: 'scheduled', at: at.toISOString().replace('.000Z', 'Z'), via: 'cloud' };
await writeFile('data/videos.json', JSON.stringify(videos, null, 2) + '\n');
console.log(`Topic ${day}: Facebook Reel ${fb.videoId} scheduled for ${at.toISOString()} (${status?.status?.video_status || 'uploaded'}). Instagram queued for the cloud job.`);

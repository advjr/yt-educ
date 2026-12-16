// Upload one video to YouTube.
//   npm run youtube:check                       (sign-in check only, uploads nothing)
//   node scripts/youtube-upload.mjs --file output/day-01/final.mp4 --title "..." [--description "..."]
//        [--tags "a,b"] [--privacy private|unlisted|public] [--at 2026-12-21T23:00:00Z]
// --at uploads the video as private and lets YouTube publish it at that time.
// Default privacy is private, so a test never goes public by accident.
// Prints one JSON line: {"id","url","privacy","publishAt"}.
import { parseArgs } from 'node:util';
import { readFile, stat } from 'node:fs/promises';
import { accessToken, api, myChannel } from './lib/youtube.mjs';

const { values: a } = parseArgs({
  options: {
    file: { type: 'string' }, title: { type: 'string' }, description: { type: 'string', default: '' },
    tags: { type: 'string', default: '' }, privacy: { type: 'string', default: 'private' },
    at: { type: 'string' }, check: { type: 'boolean', default: false },
  },
});

const token = await accessToken();
const channel = await myChannel(token);
if (!channel) throw new Error('This sign-in has no YouTube channel. Run npm run youtube:auth again and pick the channel.');

if (a.check) {
  console.log(JSON.stringify({ ok: true, channel }));
  process.exit(0);
}

if (!a.file || !a.title) throw new Error('Need --file and --title.');
if (!['private', 'unlisted', 'public'].includes(a.privacy)) throw new Error('--privacy must be private, unlisted or public.');
if (a.title.length > 100) throw new Error('Title is over 100 characters.');
let publishAt = null;
if (a.at) {
  const t = new Date(a.at);
  if (Number.isNaN(+t) || t <= new Date()) throw new Error('--at must be a future date and time, such as 2026-12-21T23:00:00Z.');
  publishAt = t.toISOString();
}

const size = (await stat(a.file)).size;
const meta = {
  snippet: {
    title: a.title,
    description: a.description,
    tags: a.tags ? a.tags.split(',').map(s => s.trim()).filter(Boolean) : undefined,
    categoryId: '27', // Education
    defaultLanguage: 'en',
    defaultAudioLanguage: 'en',
  },
  status: {
    privacyStatus: publishAt ? 'private' : a.privacy,
    ...(publishAt ? { publishAt } : {}),
    selfDeclaredMadeForKids: false,
    containsSyntheticMedia: true, // AI-generated label (required by our style guide)
  },
};

// Resumable upload: start a session, then send the bytes.
const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
  method: 'POST',
  headers: {
    authorization: `Bearer ${token}`,
    'content-type': 'application/json; charset=utf-8',
    'x-upload-content-length': String(size),
    'x-upload-content-type': 'video/mp4',
  },
  body: JSON.stringify(meta),
});
if (!init.ok) throw new Error(`YouTube upload start ${init.status}: ${(await init.text()).slice(0, 300)}`);
const session = init.headers.get('location');

const video = await api(token, session, {
  method: 'PUT',
  headers: { 'content-type': 'video/mp4', 'content-length': String(size) },
  body: await readFile(a.file),
});

console.log(JSON.stringify({
  id: video.id,
  url: `https://youtube.com/shorts/${video.id}`,
  channel: channel.title,
  privacy: video.status?.privacyStatus,
  publishAt: video.status?.publishAt || null,
  uploadStatus: video.status?.uploadStatus,
}));

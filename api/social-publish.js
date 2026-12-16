// Vercel Schedule (private function): publishes today's video to Instagram at post time.
// Runs Mon/Wed/Fri at 18:00 and again at 18:30 US Eastern (Hobby plan: each run lands within 15 minutes).
// The second run finishes anything the first one could not (for example, Instagram still processing).
// Instagram's API cannot schedule posts, so this job does it. Facebook and YouTube are scheduled ahead from the PC.
//
// Needs env: META_PAGE_TOKEN (sensitive), META_IG_ID. Reads the site's own data files for what to post.
import { handleSchedule } from '@vercel/schedules';
import { issueSignedToken, presignUrl } from '@vercel/blob';
import { readState, writeState } from '../lib/social-state.mjs';
import { postDateOf, captionFor, instagramCreate, instagramWait, instagramPublish } from '../lib/meta.mjs';
import { todayIso, zonedInstant, weekOfPath } from '../lib/week.mjs';

const HOUR = 3600000;

async function signedGet(pathname, ms = 3 * HOUR) {
  if (!weekOfPath(pathname)) return null;
  const validUntil = Date.now() + ms;
  const token = await issueSignedToken({ pathname, operations: ['get'], validUntil });
  return (await presignUrl(token, { operation: 'get', pathname, access: 'private', validUntil })).presignedUrl;
}

export async function publishDue(now = new Date()) {
  const base = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || 'yt-educ.vercel.app'}`;
  const load = async p => (await fetch(`${base}/${p}?t=${now.getTime()}`, { cache: 'no-store' })).json();
  const [schedule, videos, posts] = await Promise.all([load('data/schedule.json'), load('data/videos.json'), load('content/posts.json')]);

  const today = todayIso(now, schedule.timezone);
  const day = (schedule.slots || []).find(d => postDateOf(schedule, d) === today);
  if (!day) return { skipped: `nothing posts on ${today}` };
  const postAt = zonedInstant(today, schedule.postTime, schedule.timezone);
  if (now.getTime() < postAt - 5 * 60000) return { skipped: `topic ${day} posts at ${new Date(postAt).toISOString()}` };
  if (now.getTime() > postAt + 6 * HOUR) return { skipped: `topic ${day}: too late to post today` };

  const state = await readState();
  const ig = state[day]?.instagram || {};
  if (ig.status === 'posted') return { day, instagram: 'already posted' };

  const token = process.env.META_PAGE_TOKEN, igId = process.env.META_IG_ID;
  const save = async patch => { state[day] = { ...state[day], instagram: { ...ig, ...patch, updated: new Date().toISOString() } }; await writeState(state); };
  if (!token || !igId) { await save({ status: 'failed', error: 'Meta settings missing on Vercel' }); return { day, error: 'missing env' }; }

  try {
    let containerId = ig.containerId;
    if (!containerId) {
      const v = videos[day] || {};
      const pathOf = u => u && new URL(u, base).searchParams.get('path');
      const videoUrl = await signedGet(pathOf(v.video));
      if (!videoUrl) throw new Error('The video is not in storage yet (run publish-video.mjs on the PC)');
      const coverUrl = await signedGet(pathOf(v.thumb));
      containerId = await instagramCreate({ token, igId, videoUrl, coverUrl, caption: captionFor(posts[day]) });
      await save({ status: 'processing', containerId });
    }
    if (!(await instagramWait({ token, containerId, maxMs: 200000 }))) {
      await save({ status: 'processing', containerId });
      return { day, instagram: 'still processing, the next run will publish it' };
    }
    const r = await instagramPublish({ token, igId, containerId });
    await save({ status: 'posted', containerId, mediaId: r.mediaId, url: r.url, at: new Date().toISOString(), error: undefined });
    return { day, instagram: r.url || r.mediaId };
  } catch (e) {
    // An expired or broken container is dropped so the next run starts fresh.
    await save({ status: 'failed', error: e.message, containerId: undefined });
    return { day, error: e.message };
  }
}

export const POST = handleSchedule(async metadata => {
  const result = await publishDue(new Date());
  console.log(JSON.stringify({ schedule: metadata.name, executionId: metadata.executionId, ...result }));
});

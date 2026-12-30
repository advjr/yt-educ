// Facebook Page Reels and Instagram Reels through the Meta Graph API.
// Used by the PC script (scripts/meta-schedule.mjs) and the cloud job (api/social-publish.js).
const GRAPH = 'https://graph.facebook.com/v23.0';
const RUPLOAD = 'https://rupload.facebook.com/video-upload/v23.0';
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function graph(token, method, path, params = {}) {
  const url = new URL(`${GRAPH}/${path}`);
  const body = new URLSearchParams({ ...params, access_token: token });
  const res = method === 'GET'
    ? await fetch(`${url}?${body}`)
    : await fetch(url, { method, body });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(`Meta ${path.split('?')[0]}: ${json.error?.message || res.status}`);
  return json;
}

// The date (YYYY-MM-DD) a scheduled topic posts on. schedule.skipDates are posting days with no video (missed or days off).
const postsOn = (schedule, d) => (schedule.postDays || []).includes(DAY_NAMES[d.getUTCDay()]) && !(schedule.skipDates || []).includes(d.toISOString().slice(0, 10));
export function postDateOf(schedule, day) {
  const slot = (schedule.slots || []).indexOf(Number(day));
  if (slot < 0) return null;
  const d = new Date(`${schedule.startDate}T00:00:00Z`);
  for (let n = -1, guard = 0; guard < 800; guard++, d.setUTCDate(d.getUTCDate() + 1)) {
    if (postsOn(schedule, d) && ++n === slot) return d.toISOString().slice(0, 10);
  }
  return null;
}

// Caption + hashtags for Facebook and Instagram (TikTok-only tags left out). No AI line in captions (owner's choice, 2026-12-16).
export function captionFor(post) {
  if (!post) return '';
  const tags = (post.hashtags || []).filter(t => !/tiktok/i.test(t)).map(t => '#' + t).join(' ');
  return [post.caption, tags].filter(Boolean).join('\n\n');
}

export const facebookSetDescription = (token, videoId, description) => graph(token, 'POST', `${videoId}`, { description });

// ---------- Facebook: upload a Reel from bytes and let Facebook publish it at a set time ----------
export async function facebookScheduleReel({ token, pageId, bytes, description, publishAt }) {
  const start = await graph(token, 'POST', `${pageId}/video_reels`, { upload_phase: 'start' });
  const up = await fetch(`${RUPLOAD}/${start.video_id}`, {
    method: 'POST',
    headers: { Authorization: `OAuth ${token}`, offset: '0', file_size: String(bytes.length), 'Content-Type': 'application/octet-stream' },
    body: bytes,
  });
  const upJson = await up.json().catch(() => ({}));
  if (!up.ok || !upJson.success) throw new Error(`Facebook upload: ${upJson.debug_info?.message || upJson.error?.message || up.status}`);
  await graph(token, 'POST', `${pageId}/video_reels`, {
    upload_phase: 'finish', video_id: start.video_id, video_state: 'SCHEDULED',
    scheduled_publish_time: String(Math.floor(publishAt.getTime() / 1000)), description,
  });
  return { videoId: start.video_id, url: `https://www.facebook.com/reel/${start.video_id}` };
}

export const facebookVideoStatus = (token, videoId) => graph(token, 'GET', `${videoId}`, { fields: 'status,published,scheduled_publish_time,permalink_url' });

// ---------- Instagram: container -> wait until processed -> publish ----------
export async function instagramCreate({ token, igId, videoUrl, coverUrl, caption }) {
  const params = { media_type: 'REELS', video_url: videoUrl, caption, share_to_feed: 'true' };
  if (coverUrl) params.cover_url = coverUrl;
  return (await graph(token, 'POST', `${igId}/media`, params)).id;
}

// Waits until the container is FINISHED (true), or gives up after maxMs (false). Throws on ERROR/EXPIRED.
export async function instagramWait({ token, containerId, maxMs = 240000 }) {
  const until = Date.now() + maxMs;
  for (;;) {
    const c = await graph(token, 'GET', containerId, { fields: 'status_code,status' });
    if (c.status_code === 'FINISHED') return true;
    if (c.status_code === 'ERROR' || c.status_code === 'EXPIRED') throw new Error(`Instagram processing ${c.status_code}: ${c.status || ''}`);
    if (Date.now() > until) return false;
    await sleep(6000);
  }
}

export async function instagramPublish({ token, igId, containerId }) {
  const { id } = await graph(token, 'POST', `${igId}/media_publish`, { creation_id: containerId });
  const media = await graph(token, 'GET', id, { fields: 'permalink' }).catch(() => ({}));
  return { mediaId: id, url: media.permalink || null };
}

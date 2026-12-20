// Engagement numbers for every posted video, from YouTube, Facebook and Instagram, kept in the
// private Blob store as social/stats.json. TikTok has no API for this account, so its numbers
// are pasted in from TikTok Studio (via Cowork) and kept separately in social/tiktok-stats.json.
//
// Each channel reports what its sign-in allows. When a permission is missing, the channel gets a
// `need` note saying how to unlock the rest, and the numbers that do work still show.
//
// Env (cloud): META_PAGE_TOKEN, YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN.
import { put, get } from '@vercel/blob';
import { accessToken as youtubeToken } from '../scripts/lib/youtube.mjs';
import { collectTikTok } from './tiktok.mjs';

const STATS = 'social/stats.json';
const TIKTOK = 'social/tiktok-stats.json';
const SUITE = 'social/meta-suite.json'; // Facebook/Instagram numbers Cowork reads from Meta Business Suite
const GRAPH = 'https://graph.facebook.com/v23.0';
const HISTORY_DAYS = 90;

// ---------- storage ----------
async function readBlob(pathname) {
  const file = await get(pathname, { access: 'private', useCache: false });
  if (!file || file.statusCode !== 200) return null;
  return JSON.parse(await new Response(file.stream).text());
}
const writeBlob = (pathname, data) => put(pathname, JSON.stringify(data), {
  access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json',
});
export const readStats = () => readBlob(STATS);
export const readTikTok = () => readBlob(TIKTOK);
export const writeTikTok = data => writeBlob(TIKTOK, data);
export const readSuite = () => readBlob(SUITE);
export const writeSuite = data => writeBlob(SUITE, data);

// ---------- helpers ----------
const num = v => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
const round = (v, d = 1) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);
const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));
// [{k, v}] as shares of 100, largest first unless `keepOrder`.
function shares(pairs, { keepOrder = false, top = 10 } = {}) {
  const list = pairs.map(([k, v]) => ({ k: String(k), v: Number(v) || 0 })).filter(x => x.v > 0);
  const total = list.reduce((s, x) => s + x.v, 0);
  if (!total) return [];
  let out = list.map(x => ({ k: x.k, v: round((x.v / total) * 100) }));
  if (!keepOrder) out.sort((a, b) => b.v - a.v);
  if (out.length > top) {
    const rest = out.slice(top - 1).reduce((s, x) => s + x.v, 0);
    out = [...out.slice(0, top - 1), { k: 'Other', v: round(rest) }];
  }
  return out;
}
const AGE_ORDER = ['13-17', '18-24', '25-34', '35-44', '45-54', '55-64', '65+', '55+'];
const ageSort = list => list.sort((a, b) => AGE_ORDER.indexOf(a.k) - AGE_ORDER.indexOf(b.k));
const GENDER = { female: 'Female', f: 'Female', women: 'Female', woman: 'Female', male: 'Male', m: 'Male', men: 'Male', man: 'Male', user_specified: 'Other', u: 'Other', other: 'Other' };
const genderName = g => GENDER[String(g).toLowerCase()] || String(g);
function mergePairs(pairs) {
  const m = new Map();
  for (const [k, v] of pairs) m.set(k, (m.get(k) || 0) + (Number(v) || 0));
  return [...m];
}

// ---------- YouTube ----------
const YT_ANALYTICS = 'https://youtubeanalytics.googleapis.com/v2/reports';
async function ytGet(token, url) {
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = new Error(json.error?.message || `YouTube ${res.status}`);
    e.status = res.status;
    throw e;
  }
  return json;
}
async function ytReport(token, params) {
  const json = await ytGet(token, `${YT_ANALYTICS}?${new URLSearchParams({ ids: 'channel==MINE', ...params })}`);
  const cols = (json.columnHeaders || []).map(c => c.name);
  return (json.rows || []).map(r => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
}
function ytNeed(err) {
  const m = String(err?.message || '');
  if (/has not been used|is disabled/i.test(m)) return 'analytics-api';
  if (/insufficient|scope|forbidden/i.test(m) || err?.status === 403) return 'analytics-scope';
  return null;
}
async function ytAudience(token, base) {
  const [ag, co] = await Promise.all([
    ytReport(token, { ...base, dimensions: 'ageGroup,gender', metrics: 'viewerPercentage' }),
    ytReport(token, { ...base, dimensions: 'country', metrics: 'views', sort: '-views', maxResults: '25' }),
  ]);
  const age = ageSort(shares(mergePairs(ag.map(r => [r.ageGroup.replace(/^age/, '').replace(/-$/, '+'), r.viewerPercentage])), { keepOrder: true }));
  const gender = shares(mergePairs(ag.map(r => [genderName(r.gender), r.viewerPercentage])));
  const country = shares(co.map(r => [r.country, r.views]));
  return clean({ age: age.length ? age : null, gender: gender.length ? gender : null, country: country.length ? country : null });
}

export async function collectYouTube({ videos, startDate, today }) {
  const out = { channel: {}, videos: {} };
  let token;
  try { token = await youtubeToken(); } catch (e) { out.channel = { error: e.message, need: 'youtube-signin' }; return out; }

  const ids = Object.entries(videos).map(([day, v]) => [day, v.youtubeId]).filter(([, id]) => id);
  const [stats, ch] = await Promise.all([
    ids.length ? ytGet(token, `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${ids.map(x => x[1]).join(',')}`) : { items: [] },
    ytGet(token, 'https://www.googleapis.com/youtube/v3/channels?part=statistics&mine=true'),
  ]);
  const st = Object.fromEntries((stats.items || []).map(i => [i.id, i.statistics]));
  const c = ch.items?.[0]?.statistics || {};
  out.channel = clean({ followers: num(c.subscriberCount), views: num(c.viewCount), videos: num(c.videoCount) });
  for (const [day, id] of ids) {
    const s = st[id] || {};
    out.videos[day] = clean({ views: num(s.viewCount), likes: num(s.likeCount), comments: num(s.commentCount), url: `https://youtube.com/shorts/${id}` });
  }

  // YouTube Analytics: watch time, shares, who watched. Needs its own permission; numbers lag 1 to 2 days.
  try {
    const base = { startDate, endDate: today };
    out.channel.audience = await ytAudience(token, base);
    const src = await ytReport(token, { ...base, dimensions: 'insightTrafficSourceType', metrics: 'views', sort: '-views' });
    const SRC = { SHORTS: 'Shorts feed', YT_SEARCH: 'YouTube search', SUBSCRIBER: 'Subscribers', EXT_URL: 'Other websites', YT_CHANNEL: 'Channel page', RELATED_VIDEO: 'Suggested videos', BROWSE: 'Home and browse', NO_LINK_OTHER: 'Direct or unknown', YT_OTHER_PAGE: 'Other YouTube pages', PLAYLIST: 'Playlists', NOTIFICATION: 'Notifications', HASHTAGS: 'Hashtag pages', SOUND_PAGE: 'Sound pages' };
    const sources = shares(src.map(r => [SRC[r.insightTrafficSourceType] || r.insightTrafficSourceType, r.views]), { top: 6 });
    if (sources.length) out.channel.sources = sources;
    await Promise.all(ids.map(async ([day, id]) => {
      const vb = { startDate: videos[day].postDate || startDate, endDate: today, filters: `video==${id}` };
      const [row] = await ytReport(token, { ...vb, metrics: 'views,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,likes,comments,shares,subscribersGained' });
      const v = out.videos[day];
      if (row) {
        Object.assign(v, clean({
          shares: num(row.shares), watchMin: round(num(row.estimatedMinutesWatched)), avgViewSec: round(num(row.averageViewDuration)),
          avgViewPct: round(num(row.averageViewPercentage)), followsGained: num(row.subscribersGained),
        }));
      }
      const aud = await ytAudience(token, vb);
      if (Object.keys(aud).length) v.audience = aud;
    }));
  } catch (e) {
    const need = ytNeed(e);
    if (need) out.channel.need = need; else out.channel.warning = `YouTube Analytics: ${e.message}`;
  }
  return out;
}

// ---------- Meta (Facebook + Instagram) ----------
async function graph(token, path, params = {}) {
  const res = await fetch(`${GRAPH}/${path}?${new URLSearchParams({ ...params, access_token: token })}`);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const e = new Error(json.error?.message || `Meta ${res.status}`);
    e.code = json.error?.code;
    throw e;
  }
  return json;
}
const isPermission = e => e?.code === 10 || e?.code === 200 || /permission/i.test(e?.message || '');
const insightValue = m => (m?.values?.[0]?.value ?? m?.total_value?.value ?? null);

export async function collectFacebook({ videos, token }) {
  const out = { channel: {}, videos: {} };
  if (!token) { out.channel = { error: 'Meta sign-in missing on Vercel', need: 'meta-signin' }; return out; }
  const page = await graph(token, 'me', { fields: 'id,followers_count,fan_count' });
  out.channel = clean({ followers: num(page.followers_count ?? page.fan_count) });
  let needInsights = false;
  const age = [], gender = [], country = [];
  await Promise.all(Object.entries(videos).filter(([, v]) => v.facebookId).map(async ([day, v]) => {
    const f = await graph(token, v.facebookId, { fields: 'views,permalink_url,likes.summary(true).limit(0),comments.summary(true).limit(0)' });
    const row = out.videos[day] = clean({
      views: num(f.views), likes: num(f.likes?.summary?.total_count), comments: num(f.comments?.summary?.total_count),
      url: `https://www.facebook.com/reel/${v.facebookId}`,
    });
    try {
      const ins = await graph(token, `${v.facebookId}/video_insights`);
      const m = Object.fromEntries((ins.data || []).map(x => [x.name, insightValue(x)]));
      const social = m.post_video_social_actions;
      const reactions = m.post_video_likes_by_reaction_type;
      Object.assign(row, clean({
        views: num(m.fb_reels_total_plays ?? m.blue_reels_play_count) ?? row.views,
        reach: num(m.post_impressions_unique),
        avgViewSec: m.post_video_avg_time_watched != null ? round(m.post_video_avg_time_watched / 1000) : null,
        watchMin: m.post_video_view_time != null ? round(m.post_video_view_time / 60000) : null,
        followsGained: num(m.post_video_followers),
        shares: social && typeof social === 'object' ? num(social.SHARE ?? social.share) : null,
        likes: reactions && typeof reactions === 'object' ? Object.values(reactions).reduce((s, x) => s + (Number(x) || 0), 0) || row.likes : row.likes,
      }));
      // Some Facebook videos report watch time by age/gender and by country; Reels may not.
      for (const [name, val] of Object.entries(m)) {
        if (!val || typeof val !== 'object') continue;
        if (/age_bucket_and_gender/.test(name)) {
          for (const [k, t] of Object.entries(val)) { const [g, a] = k.split('.'); age.push([a, t]); gender.push([genderName(g), t]); }
        } else if (/by_country/.test(name)) for (const [k, t] of Object.entries(val)) country.push([k, t]);
      }
    } catch (e) {
      if (isPermission(e)) needInsights = true; else row.warning = e.message;
    }
  }));
  const aud = clean({
    age: age.length ? ageSort(shares(mergePairs(age), { keepOrder: true })) : null,
    gender: gender.length ? shares(mergePairs(gender)) : null,
    country: country.length ? shares(mergePairs(country)) : null,
  });
  if (Object.keys(aud).length) out.channel.audience = aud;
  if (needInsights) out.channel.need = 'meta-insights';
  return out;
}

async function igDemographics(token, igId) {
  const pick = async (metric, breakdown, extra) => {
    const r = await graph(token, `${igId}/insights`, { metric, period: 'lifetime', metric_type: 'total_value', breakdown, ...extra });
    return (r.data?.[0]?.total_value?.breakdowns?.[0]?.results || []).map(x => [x.dimension_values?.[0], x.value]);
  };
  for (const [metric, extra] of [['engaged_audience_demographics', { timeframe: 'this_month' }], ['follower_demographics', {}]]) {
    try {
      const [a, g, c] = await Promise.all(['age', 'gender', 'country'].map(b => pick(metric, b, extra)));
      const aud = clean({
        age: a.length ? ageSort(shares(a, { keepOrder: true })) : null,
        gender: g.length ? shares(g.map(([k, v]) => [genderName(k), v])) : null,
        country: c.length ? shares(c) : null,
      });
      if (Object.keys(aud).length) return { audience: aud, basis: metric === 'follower_demographics' ? 'followers' : 'engaged viewers this month' };
    } catch (e) {
      if (isPermission(e) && !/minimum|threshold|enough|100/i.test(e.message)) throw e;
    }
  }
  return null;
}

export async function collectInstagram({ videos, token, igId }) {
  const out = { channel: {}, videos: {} };
  if (!token || !igId) { out.channel = { error: 'Meta sign-in missing on Vercel', need: 'meta-signin' }; return out; }
  const acc = await graph(token, igId, { fields: 'followers_count,media_count' });
  out.channel = clean({ followers: num(acc.followers_count), videos: num(acc.media_count) });
  let needInsights = false;
  const METRICS = ['views', 'reach', 'likes', 'comments', 'shares', 'saved', 'total_interactions', 'ig_reels_avg_watch_time', 'ig_reels_video_view_total_time'];
  await Promise.all(Object.entries(videos).filter(([, v]) => v.instagramId).map(async ([day, v]) => {
    const f = await graph(token, v.instagramId, { fields: 'like_count,comments_count,permalink' });
    const row = out.videos[day] = clean({ likes: num(f.like_count), comments: num(f.comments_count), url: f.permalink || v.instagramUrl });
    try {
      const ins = await graph(token, `${v.instagramId}/insights`, { metric: METRICS.join(',') });
      const m = Object.fromEntries((ins.data || []).map(x => [x.name, insightValue(x)]));
      Object.assign(row, clean({
        views: num(m.views), reach: num(m.reach), likes: num(m.likes) ?? row.likes, comments: num(m.comments) ?? row.comments,
        shares: num(m.shares), saves: num(m.saved),
        avgViewSec: m.ig_reels_avg_watch_time != null ? round(m.ig_reels_avg_watch_time / 1000) : null,
        watchMin: m.ig_reels_video_view_total_time != null ? round(m.ig_reels_video_view_total_time / 60000) : null,
      }));
    } catch (e) {
      if (isPermission(e)) needInsights = true; else row.warning = e.message;
    }
  }));
  if (needInsights) out.channel.need = 'meta-insights';
  else {
    try {
      const d = await igDemographics(token, igId);
      if (d) { out.channel.audience = d.audience; out.channel.audienceBasis = d.basis; }
      else out.channel.audienceNote = 'Instagram shows who is watching once the account has at least 100 followers or engaged viewers.';
    } catch (e) { if (isPermission(e)) out.channel.need = 'meta-insights'; }
  }
  return out;
}

// ---------- everything ----------
// The posted videos and their ids on each channel, from the site's data files and the cloud job's state.
export async function postedVideos({ base, socialState, now = new Date() }) {
  const load = async p => (await fetch(`${base}/${p}?t=${now.getTime()}`, { cache: 'no-store' })).json();
  const [schedule, videos, posts] = await Promise.all([load('data/schedule.json'), load('data/videos.json'), load('content/posts.json').catch(() => ({}))]);
  const out = {};
  for (const [day, v] of Object.entries(videos || {})) {
    const p = v.platforms || {};
    const at = p.youtube?.at || p.facebook?.at || p.instagram?.at;
    if (!at || Date.parse(at) > now.getTime()) continue; // not out yet
    const ig = socialState?.[day]?.instagram || {};
    out[day] = {
      at, postDate: at.slice(0, 10),
      youtubeId: /shorts\/([\w-]+)/.exec(p.youtube?.url || '')?.[1] || null,
      facebookId: p.facebook?.videoId || null,
      instagramId: ig.status === 'posted' ? ig.mediaId : null,
      instagramUrl: ig.url || null,
      caption: posts?.[day]?.caption || '',
    };
  }
  return { schedule, videos: out };
}

export async function collectAll({ base, socialState, now = new Date() }) {
  const { schedule, videos } = await postedVideos({ base, socialState, now });
  const today = now.toISOString().slice(0, 10);
  const token = process.env.META_PAGE_TOKEN, igId = process.env.META_IG_ID;
  const tasks = {
    youtube: () => collectYouTube({ videos, startDate: schedule.startDate || today, today }),
    facebook: () => collectFacebook({ videos, token }),
    instagram: () => collectInstagram({ videos, token, igId }),
    tiktok: () => collectTikTok({ videos }),
  };
  const names = Object.keys(tasks);
  const results = await Promise.allSettled(names.map(n => tasks[n]()));
  const prev = (await readStats().catch(() => null)) || {};
  const stats = { updated: now.toISOString(), channels: {}, videos: {}, history: prev.history || {} };
  results.forEach((r, i) => {
    const n = names[i];
    if (r.status === 'rejected') {
      // Keep the last good numbers for this channel and say why they are old.
      stats.channels[n] = { ...(prev.channels?.[n] || {}), error: r.reason?.message || String(r.reason) };
      for (const [day, v] of Object.entries(prev.videos || {})) if (v[n]) (stats.videos[day] ||= {})[n] = v[n];
      return;
    }
    stats.channels[n] = r.value.channel;
    for (const [day, v] of Object.entries(r.value.videos)) (stats.videos[day] ||= {})[n] = v;
  });
  // Daily snapshot (the last run of each UTC day) for "since yesterday" and trends. TikTok's pasted numbers count too.
  const [tiktok, suite] = await Promise.all([readTikTok().catch(() => null), readSuite().catch(() => null)]);
  // Meta Business Suite numbers fill in what the API can't give yet (missing permission).
  for (const n of ['facebook', 'instagram']) {
    for (const [day, v] of Object.entries(suite?.[n]?.videos || {})) {
      if (stats.videos[day]?.[n]?.views == null && v.views != null) ((stats.videos[day] ||= {})[n] ||= {}).viewsFromSuite = v.views;
    }
  }
  const snap = { followers: {}, views: {} };
  for (const n of names) if (stats.channels[n]?.followers != null) snap.followers[n] = stats.channels[n].followers;
  // TikTok's API numbers win; numbers pasted from TikTok Studio only fill in when the API has none.
  if (snap.followers.tiktok == null && tiktok?.channel?.followers != null) snap.followers.tiktok = tiktok.channel.followers;
  const all = { ...stats.videos };
  for (const [day, v] of Object.entries(tiktok?.videos || {})) if (all[day]?.tiktok?.views == null) all[day] = { ...(all[day] || {}), tiktok: v };
  for (const [day, v] of Object.entries(all)) {
    snap.views[day] = Object.fromEntries(Object.entries(v).map(([n, x]) => [n, x?.views ?? x?.viewsFromSuite]).filter(([, x]) => x != null));
  }
  stats.history[today] = snap;
  const keep = Object.keys(stats.history).sort().slice(-HISTORY_DAYS);
  stats.history = Object.fromEntries(keep.map(d => [d, stats.history[d]]));
  await writeBlob(STATS, stats);
  return stats;
}

// ---------- TikTok numbers pasted from TikTok Studio ----------
const str = (s, n = 60) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
function cleanAudience(a) {
  if (!a || typeof a !== 'object') return null;
  const part = (x, keepOrder) => {
    const pairs = Array.isArray(x) ? x.map(e => [e?.k ?? e?.name ?? e?.label, e?.v ?? e?.value ?? e?.percent])
      : x && typeof x === 'object' ? Object.entries(x) : [];
    const list = pairs.map(([k, v]) => [str(k, 40), Number(String(v).replace('%', ''))]).filter(([k, v]) => k && v > 0 && v <= 100).slice(0, 20);
    return list.length ? (keepOrder ? ageSort(shares(list, { keepOrder: true })) : shares(list)) : null;
  };
  const out = clean({
    age: part(a.age, true),
    gender: a.gender ? (part(a.gender) || []).map(x => ({ ...x, k: genderName(x.k) })) : null,
    country: part(a.country || a.countries || a.locations),
  });
  return Object.keys(out).length ? out : null;
}
export function cleanTikTok(input, now = new Date()) {
  if (!input || typeof input !== 'object') throw new Error('Expected the JSON block from Cowork');
  const acc = input.account || {};
  const out = { updated: now.toISOString(), channel: clean({ followers: num(acc.followers), audience: cleanAudience(acc.audience) }), videos: {} };
  const list = Array.isArray(input.videos) ? input.videos.slice(0, 60) : [];
  for (const v of list) {
    const day = parseInt(v?.id, 10);
    if (!(day > 0 && day < 1000)) continue;
    const pos = x => { const n = num(x); return n != null && n >= 0 ? n : null; };
    out.videos[day] = clean({
      views: pos(v.views), likes: pos(v.likes), comments: pos(v.comments), shares: pos(v.shares), saves: pos(v.saves ?? v.favorites),
      avgViewSec: pos(v.avgWatchSeconds), fullWatchPct: pos(v.watchedFullPercent), followsGained: pos(v.newFollowers),
      url: /^https:\/\/www\.tiktok\.com\/@[\w.]+\/video\/\d+$/.test(v.url || '') ? v.url : null,
      audience: cleanAudience(v.audience),
    });
  }
  if (!Object.keys(out.videos).length && out.channel.followers == null) throw new Error('No TikTok numbers found in that text');
  return out;
}

// ---------- Facebook and Instagram numbers pasted from Meta Business Suite ----------
export function cleanMeta(input, now = new Date()) {
  if (!input || typeof input !== 'object') throw new Error('Expected the JSON block from Cowork');
  const pos = x => { const n = num(x); return n != null && n >= 0 ? n : null; };
  const out = { updated: now.toISOString() };
  for (const n of ['facebook', 'instagram']) {
    const src = input[n];
    if (!src || typeof src !== 'object') continue;
    const videos = {};
    for (const v of (Array.isArray(src.reels) ? src.reels : []).slice(0, 60)) {
      const day = parseInt(v?.id, 10);
      if (!(day > 0 && day < 1000)) continue;
      const row = clean({
        views: pos(v.views), reach: pos(v.reach), likes: pos(v.likes ?? v.reactions), comments: pos(v.comments),
        shares: pos(v.shares), saves: pos(v.saves), avgViewSec: pos(v.avgWatchSeconds), followsGained: pos(v.newFollowers),
      });
      if (Object.keys(row).length) videos[day] = row;
    }
    const channel = clean({ followers: pos(src.followers), audience: cleanAudience(src.audience) });
    if (Object.keys(videos).length || Object.keys(channel).length) out[n] = { channel, videos };
  }
  if (!out.facebook && !out.instagram) throw new Error('No Facebook or Instagram numbers found in that text');
  return out;
}

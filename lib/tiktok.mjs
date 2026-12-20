// TikTok Display API: views, likes, comments and shares of each post, plus followers, for the
// Insights tab. TikTok sign-in (Login Kit for Web) runs through api/tiktok-auth.
//
// Env (cloud): TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET (from the TikTok developer app).
// The sign-in itself lives in the private Blob store (social/tiktok-auth.json), because TikTok
// replaces the refresh token on every refresh and the old one stops working.
import crypto from 'node:crypto';
import { put, get } from '@vercel/blob';

const AUTH_BLOB = 'social/tiktok-auth.json';
const API = 'https://open.tiktokapis.com/v2';
export const SCOPES = ['user.info.basic', 'user.info.profile', 'user.info.stats', 'video.list'];

export const tiktokConfigured = () => !!(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET);
export const redirectUri = base => `${base}/api/tiktok-auth`;

export async function readAuth() {
  const file = await get(AUTH_BLOB, { access: 'private', useCache: false });
  if (!file || file.statusCode !== 200) return null;
  return JSON.parse(await new Response(file.stream).text());
}
const writeAuth = data => put(AUTH_BLOB, JSON.stringify(data), {
  access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json',
});

// State for the sign-in round trip: a timestamp signed with the client secret, valid 15 minutes.
const sign = s => crypto.createHmac('sha256', process.env.TIKTOK_CLIENT_SECRET).update(s).digest('base64url');
export function makeState() {
  const s = `${Date.now()}.${crypto.randomBytes(8).toString('base64url')}`;
  return `${s}.${sign(s)}`;
}
export function checkState(state) {
  const parts = String(state || '').split('.');
  if (parts.length !== 3) return false;
  const s = `${parts[0]}.${parts[1]}`, sig = Buffer.from(sign(s)), got = Buffer.from(parts[2]);
  return got.length === sig.length && crypto.timingSafeEqual(got, sig) && Date.now() - Number(parts[0]) < 15 * 60000;
}

export function authorizeUrl(base) {
  return 'https://www.tiktok.com/v2/auth/authorize/?' + new URLSearchParams({
    client_key: process.env.TIKTOK_CLIENT_KEY, response_type: 'code', scope: SCOPES.join(','),
    redirect_uri: redirectUri(base), state: makeState(),
  });
}

async function tokenRequest(params) {
  const res = await fetch(`${API}/oauth/token/`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', 'cache-control': 'no-cache' },
    body: new URLSearchParams({ client_key: process.env.TIKTOK_CLIENT_KEY, client_secret: process.env.TIKTOK_CLIENT_SECRET, ...params }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error || !json.access_token) throw new Error(`TikTok sign-in: ${json.error_description || json.error || res.status}`);
  const now = Date.now();
  return {
    accessToken: json.access_token, refreshToken: json.refresh_token, openId: json.open_id, scope: json.scope,
    accessExpires: new Date(now + (json.expires_in || 0) * 1000).toISOString(),
    refreshExpires: new Date(now + (json.refresh_expires_in || 0) * 1000).toISOString(),
  };
}

async function apiCall(token, path, { method = 'GET', fields, body } = {}) {
  const res = await fetch(`${API}${path}?fields=${fields.join(',')}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || (json.error?.code && json.error.code !== 'ok')) {
    const e = new Error(`TikTok ${path}: ${json.error?.message || json.error?.code || res.status}`);
    e.code = json.error?.code;
    throw e;
  }
  return json.data || {};
}
const userInfo = token => apiCall(token, '/user/info/', { fields: ['open_id', 'username', 'display_name', 'follower_count', 'likes_count', 'video_count'] }).then(d => d.user || {});

// Finish the sign-in: swap the code for tokens, check it is the right TikTok account, save it.
export async function connect(code, base, expectedHandle) {
  const t = await tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri(base) });
  const user = await userInfo(t.accessToken);
  const want = String(expectedHandle || '').replace(/^@/, '').toLowerCase();
  if (want && String(user.username || '').toLowerCase() !== want) {
    throw new Error(`That was the TikTok account @${user.username || '?'}, not @${want}. Sign in with @${want}.`);
  }
  await writeAuth({ ...t, username: user.username, connectedAt: new Date().toISOString() });
  return user;
}

async function freshToken() {
  const auth = await readAuth();
  if (!auth?.refreshToken) return null;
  if (Date.parse(auth.accessExpires) - Date.now() > 10 * 60000) return auth;
  if (Date.parse(auth.refreshExpires) < Date.now()) throw Object.assign(new Error('The TikTok sign-in expired. Connect TikTok again.'), { need: 'tiktok-connect' });
  const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: auth.refreshToken });
  const next = { ...auth, ...t };
  await writeAuth(next);
  return next;
}

// Every video on the account (newest first), with its counts.
async function allVideos(token) {
  const out = [];
  let cursor;
  for (let page = 0; page < 5; page++) {
    const d = await apiCall(token, '/video/list/', {
      method: 'POST', body: { max_count: 20, ...(cursor ? { cursor } : {}) },
      fields: ['id', 'create_time', 'title', 'video_description', 'share_url', 'duration', 'view_count', 'like_count', 'comment_count', 'share_count'],
    });
    out.push(...(d.videos || []));
    if (!d.has_more || !d.cursor) break;
    cursor = d.cursor;
  }
  return out;
}

const norm = s => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// videos: { day: { at, caption } }. A TikTok post is matched to a day by its description
// (it starts with that day's caption) or, failing that, by going live within 3 hours of the slot.
export async function collectTikTok({ videos }) {
  const out = { channel: {}, videos: {} };
  if (!tiktokConfigured()) { out.channel = { need: 'tiktok-app' }; return out; }
  let auth;
  try { auth = await freshToken(); } catch (e) { out.channel = { error: e.message, need: e.need || 'tiktok-connect' }; return out; }
  if (!auth) { out.channel = { need: 'tiktok-connect' }; return out; }

  const [user, list] = await Promise.all([userInfo(auth.accessToken), allVideos(auth.accessToken)]);
  out.channel = {
    followers: user.follower_count ?? null, totalLikes: user.likes_count ?? null, videos: user.video_count ?? null,
    connectedAs: user.username || auth.username, reconnectBy: auth.refreshExpires,
  };
  const used = new Set();
  for (const [day, v] of Object.entries(videos)) {
    const cap = norm(v.caption).slice(0, 40);
    const at = Date.parse(v.at);
    const hit = list.find(x => !used.has(x.id) && cap && norm(x.video_description || x.title).startsWith(cap))
      || list.find(x => !used.has(x.id) && Math.abs(x.create_time * 1000 - at) < 3 * 3600000);
    if (!hit) continue;
    used.add(hit.id);
    out.videos[day] = {
      views: hit.view_count ?? null, likes: hit.like_count ?? null, comments: hit.comment_count ?? null, shares: hit.share_count ?? null,
      url: hit.share_url || (out.channel.connectedAs ? `https://www.tiktok.com/@${out.channel.connectedAs}/video/${hit.id}` : null),
    };
  }
  return out;
}

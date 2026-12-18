// Shared YouTube API helpers. Built-ins only (Node 18+ fetch).
// Credentials come from environment variables (for scheduled cloud runs) or from
// files in .secrets/ (local runs). .secrets/ is git-ignored: never commit it.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const SECRETS = path.join(ROOT, '.secrets');
export const CLIENT_FILE = path.join(SECRETS, 'google-client.json');
export const TOKEN_FILE = path.join(SECRETS, 'youtube-token.json');
export const SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/yt-analytics.readonly', // views, watch time and audience for the Insights tab
];

async function readJson(file) {
  try { return JSON.parse(await readFile(file, 'utf8')); } catch { return null; }
}

// The OAuth client (Desktop app) downloaded from Google Cloud Console.
export async function loadClient() {
  if (process.env.YT_CLIENT_ID && process.env.YT_CLIENT_SECRET) {
    return { client_id: process.env.YT_CLIENT_ID, client_secret: process.env.YT_CLIENT_SECRET };
  }
  const json = await readJson(CLIENT_FILE);
  const c = json?.installed || json?.web;
  if (!c?.client_id || !c?.client_secret) {
    throw new Error(`No Google OAuth client found. Put the downloaded client JSON at ${path.relative(ROOT, CLIENT_FILE)}, or set YT_CLIENT_ID and YT_CLIENT_SECRET.`);
  }
  return { client_id: c.client_id, client_secret: c.client_secret };
}

export async function loadRefreshToken() {
  if (process.env.YT_REFRESH_TOKEN) return process.env.YT_REFRESH_TOKEN;
  const json = await readJson(TOKEN_FILE);
  if (!json?.refresh_token) throw new Error('Not signed in to YouTube yet. Run: npm run youtube:auth');
  return json.refresh_token;
}

export async function accessToken() {
  const { client_id, client_secret } = await loadClient();
  const refresh_token = await loadRefreshToken();
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id, client_secret, refresh_token, grant_type: 'refresh_token' }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const hint = json.error === 'invalid_grant'
      ? ' The sign-in expired or was revoked. If the Google app is still in "Testing", publish it to "In production", then run npm run youtube:auth again.'
      : '';
    throw new Error(`Google token refresh failed: ${json.error || res.status}.${hint}`);
  }
  return json.access_token;
}

export async function api(token, url, init = {}) {
  const res = await fetch(url, { ...init, headers: { authorization: `Bearer ${token}`, ...(init.headers || {}) } });
  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok) throw new Error(`YouTube API ${res.status}: ${json.error?.message || text.slice(0, 300)}`);
  return json;
}

export async function myChannel(token) {
  const json = await api(token, 'https://www.googleapis.com/youtube/v3/channels?part=snippet,status&mine=true');
  const ch = json.items?.[0];
  return ch ? { id: ch.id, title: ch.snippet.title, handle: ch.snippet.customUrl || null } : null;
}

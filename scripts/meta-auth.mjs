// One-time Meta sign-in for posting Reels to the Clippiex Page and @clippiexx.
// Run it yourself in a terminal:  npm run meta:auth
// It asks for the App Secret and a short-lived User token from Graph API Explorer
// (typing is hidden), swaps them for a Page token that does not expire, finds the
// linked Instagram account, and saves everything to .secrets/meta.json.
// Nothing secret is printed or written anywhere else.
import readline from 'node:readline';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '.secrets', 'meta.json');
const GRAPH = 'https://graph.facebook.com/v23.0';
const APP_ID = process.env.META_APP_ID || '1184276117391222';
const PAGE_NAME = process.env.META_PAGE_NAME || 'Clippiex';

// One readline for all questions; echo is hidden so pasted secrets don't show on screen.
const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
rl._writeToOutput = () => {};
const lines = rl[Symbol.asyncIterator]();
async function askHidden(question) {
  process.stdout.write(question);
  const { value, done } = await lines.next();
  process.stdout.write('\n');
  return done ? '' : String(value).trim();
}

async function graph(pathAndQuery, params = {}) {
  const url = new URL(GRAPH + pathAndQuery);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) throw new Error(`Meta API: ${json.error?.message || res.status}`);
  return json;
}

console.log(`\nMeta sign-in for app ${APP_ID}. What you type below stays hidden.\n`);
const secret = await askHidden('Paste the App Secret (App settings > Basic > App secret > Show): ');
const shortToken = await askHidden('Paste the User access token from Graph API Explorer: ');
rl.close();
if (!secret || !shortToken) throw new Error('Both the App Secret and the token are needed.');

// 1. Short-lived user token (about 1 hour) -> long-lived user token (about 60 days).
const long = await graph('/oauth/access_token', {
  grant_type: 'fb_exchange_token', client_id: APP_ID, client_secret: secret, fb_exchange_token: shortToken,
});

// 2. Page tokens fetched with a long-lived user token do not expire.
const pages = await graph('/me/accounts', { access_token: long.access_token, fields: 'id,name,access_token,tasks', limit: '100' });
const page = pages.data?.find(p => p.name.toLowerCase() === PAGE_NAME.toLowerCase()) || (pages.data?.length === 1 ? pages.data[0] : null);
if (!page) {
  throw new Error(`Couldn't find the Page "${PAGE_NAME}". Pages this token can see: ${(pages.data || []).map(p => p.name).join(', ') || 'none'}. In Graph API Explorer, make sure you ticked the Page when approving.`);
}

// 3. The Instagram account linked to the Page.
const ig = await graph(`/${page.id}`, { access_token: page.access_token, fields: 'instagram_business_account{id,username}' });
const igAcc = ig.instagram_business_account || null;

// 4. Confirm the Page token is permanent.
const dbg = await graph('/debug_token', { input_token: page.access_token, access_token: `${APP_ID}|${secret}` });
const expires = dbg.data?.expires_at ? new Date(dbg.data.expires_at * 1000).toISOString() : 'never';

await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify({
  appId: APP_ID,
  page: { id: page.id, name: page.name, token: page.access_token },
  instagram: igAcc ? { id: igAcc.id, username: igAcc.username } : null,
  scopes: dbg.data?.scopes || [],
  savedAt: new Date().toISOString(),
}, null, 2));

console.log(`Saved to ${path.relative(ROOT, OUT)}.`);
console.log(`Facebook Page: ${page.name} (token expires: ${expires})`);
console.log(igAcc ? `Instagram: @${igAcc.username}` : 'Warning: no Instagram account is linked to this Page, or instagram_basic was not granted.');
const need = ['pages_manage_posts', 'instagram_content_publish', 'read_insights', 'instagram_manage_insights'].filter(s => !(dbg.data?.scopes || []).includes(s));
if (need.length) console.log(`Warning: missing permissions: ${need.join(', ')}. Generate the token again with these ticked.`);

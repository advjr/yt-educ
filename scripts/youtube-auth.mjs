// One-time YouTube sign-in. Opens Google's consent page, catches the reply on a
// local port, and saves the refresh token to .secrets/youtube-token.json.
//   npm run youtube:auth
// Tokens are never printed.
import http from 'node:http';
import crypto from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { exec } from 'node:child_process';
import path from 'node:path';
import { loadClient, SCOPES, SECRETS, TOKEN_FILE, ROOT, myChannel } from './lib/youtube.mjs';

const { client_id, client_secret } = await loadClient();
const b64url = buf => buf.toString('base64url');
const verifier = b64url(crypto.randomBytes(32));
const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
const state = b64url(crypto.randomBytes(16));

const server = http.createServer();
await new Promise(r => server.listen(0, '127.0.0.1', r));
const redirect_uri = `http://127.0.0.1:${server.address().port}/callback`;

const authUrl = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
  client_id, redirect_uri, response_type: 'code', scope: SCOPES.join(' '),
  access_type: 'offline', prompt: 'consent', state,
  code_challenge: challenge, code_challenge_method: 'S256',
});

console.log('\nOpen this link, sign in with the Google account that owns your YouTube channel,');
console.log('pick the channel if asked, and allow access:\n');
console.log(authUrl + '\n');
if (process.platform === 'win32') exec(`start "" "${authUrl}"`);

const code = await new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('Timed out after 10 minutes waiting for Google sign-in.')), 600_000);
  server.on('request', (req, res) => {
    const url = new URL(req.url, redirect_uri);
    if (url.pathname !== '/callback') { res.writeHead(404).end(); return; }
    const ok = url.searchParams.get('state') === state && url.searchParams.get('code');
    res.writeHead(ok ? 200 : 400, { 'content-type': 'text/html; charset=utf-8' });
    res.end(ok ? '<h2>ShReels is connected to YouTube.</h2><p>You can close this tab.</p>'
               : `<h2>Sign-in failed</h2><p>${url.searchParams.get('error') || 'Unexpected reply'}. Close this tab and try again.</p>`);
    clearTimeout(timer);
    ok ? resolve(url.searchParams.get('code')) : reject(new Error(url.searchParams.get('error') || 'state mismatch'));
  });
}).finally(() => server.close());

const res = await fetch('https://oauth2.googleapis.com/token', {
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ client_id, client_secret, code, code_verifier: verifier, redirect_uri, grant_type: 'authorization_code' }),
});
const tok = await res.json();
if (!res.ok || !tok.refresh_token) throw new Error(`Token exchange failed: ${tok.error || res.status}${tok.refresh_token ? '' : ' (no refresh token returned)'}`);

await mkdir(SECRETS, { recursive: true });
await writeFile(TOKEN_FILE, JSON.stringify({ refresh_token: tok.refresh_token, scope: tok.scope, savedAt: new Date().toISOString() }, null, 2));

const ch = await myChannel(tok.access_token);
console.log(`Saved sign-in to ${path.relative(ROOT, TOKEN_FILE)}.`);
console.log(ch ? `Connected channel: ${ch.title}${ch.handle ? ` (${ch.handle})` : ''}` : 'Warning: this Google account has no YouTube channel. Run again and pick the channel.');

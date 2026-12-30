// ShReels dashboard server: read-only, apart from plan approvals. Node built-ins only.
// Usage:  node dashboard/server.mjs          (this PC only)
//         node dashboard/server.mjs --lan    (also phones on the same Wi-Fi, needs the key link)
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readCredits } from './higgsfield.mjs';
import { handleApprovals } from '../lib/approvals-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'dashboard', 'public');
const OUTPUT = path.join(ROOT, 'output');
const DATA = path.join(ROOT, 'data');
const PLAN_CSV = path.join(ROOT, 'content', 'month-01.csv');
const SCHEDULE = path.join(DATA, 'schedule.json');
const VIDEOS = path.join(DATA, 'videos.json');
const POSTS = path.join(ROOT, 'content', 'posts.json');
const KEY_FILE = path.join(DATA, '.dashboard-key');
const APPROVALS = path.join(DATA, 'approvals.json');
const CLOUD = process.env.SHREELS_CLOUD || 'https://yt-educ.vercel.app';
// Local copy of the approvals; the online version keeps them in Vercel Blob instead.
const approvalStore = {
  read: () => readJson(APPROVALS, {}),
  write: async data => {
    await fsp.writeFile(`${APPROVALS}.tmp`, JSON.stringify(data, null, 2) + '\n');
    await fsp.rename(`${APPROVALS}.tmp`, APPROVALS);
  },
};

const LAN = process.argv.includes('--lan');
const HOST = LAN ? '0.0.0.0' : '127.0.0.1';
const PORT = Number(process.env.PORT) || 4870;

// ---------- helpers ----------
const readJson = async (file, fallback) => {
  try { return JSON.parse(await fsp.readFile(file, 'utf8')); } catch { return fallback; }
};

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(v => v !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.map(r => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function postingDates(startDate, postDays, count, skipDates = []) {
  const out = [];
  const d = new Date(`${startDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return out;
  for (let guard = 0; out.length < count && guard < 400; guard++) {
    const iso = d.toISOString().slice(0, 10);
    if (postDays.includes(DAY_NAMES[d.getUTCDay()]) && !skipDates.includes(iso)) out.push(iso);
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

// Finished videos live in output/day-01/ (any .mp4, final.mp4 preferred; thumb.jpg/png optional).
async function scanOutput() {
  const found = {};
  let dirs = [];
  try { dirs = await fsp.readdir(OUTPUT, { withFileTypes: true }); } catch { return found; }
  for (const d of dirs) {
    const m = d.isDirectory() && d.name.match(/^day-?0*(\d+)$/i);
    if (!m) continue;
    const files = await fsp.readdir(path.join(OUTPUT, d.name));
    const mp4s = files.filter(f => f.toLowerCase().endsWith('.mp4'));
    const video = mp4s.find(f => f.toLowerCase() === 'final.mp4') || mp4s[0];
    const thumb = files.find(f => /^thumb\.(jpe?g|png|webp)$/i.test(f));
    found[m[1]] = {
      video: video ? `/media/${d.name}/${encodeURIComponent(video)}` : null,
      thumb: thumb ? `/media/${d.name}/${encodeURIComponent(thumb)}` : null,
    };
  }
  return found;
}

// ---------- Higgsfield credits (cached) ----------
let creditCache = { at: 0, data: null };
async function getCredits(force) {
  if (!force && creditCache.data && Date.now() - creditCache.at < 60000) return creditCache.data;
  creditCache = { at: Date.now(), data: await readCredits() };
  return creditCache.data;
}

// ---------- state ----------
async function buildState() {
  const [csv, schedule, videos, files, posts] = await Promise.all([
    fsp.readFile(PLAN_CSV, 'utf8').catch(() => ''),
    readJson(SCHEDULE, {}),
    readJson(VIDEOS, {}),
    scanOutput(),
    readJson(POSTS, {}),
  ]);
  const dates = postingDates(schedule.startDate, schedule.postDays || [], (schedule.slots || []).length, schedule.skipDates);
  const slotOf = Object.fromEntries((schedule.slots || []).map((day, i) => [String(day), i]));
  const topics = parseCsv(csv).map(t => {
    const id = String(t.day);
    const v = videos[id] || {};
    const f = files[id] || {};
    const slot = slotOf[id];
    return {
      id: Number(id), week: Number(t.week), series: t.series, title: t.title, hook: t.hook,
      story: t.story_engine, payoff: t.payoff, animate: t.animate_shots,
      scheduled: slot !== undefined, order: slot ?? null, postDate: slot !== undefined ? dates[slot] : null,
      status: v.status || (f.video ? 'review' : 'planned'),
      note: v.note || '', credits: v.credits ?? null,
      // On the PC, play the local file first; the stored copy is for the live site.
      video: f.video || v.video || null, thumb: f.thumb || v.thumb || null,
      platforms: v.platforms || {},
      post: posts[id] || null, localFile: v.localFile || null, tiktokFile: v.tiktokFile || null,
    };
  });
  return { schedule, topics, mode: 'live', generatedAt: new Date().toISOString() };
}

// ---------- LAN access key ----------
let accessKey = null;
if (LAN) {
  try { accessKey = fs.readFileSync(KEY_FILE, 'utf8').trim(); } catch { /* create below */ }
  if (!accessKey) { accessKey = crypto.randomBytes(12).toString('hex'); fs.writeFileSync(KEY_FILE, accessKey); }
}
function authorized(req) {
  const ip = req.socket.remoteAddress || '';
  if (ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1') return true;
  return LAN && (req.headers.cookie || '').split(/;\s*/).includes(`wik=${accessKey}`);
}

// ---------- http ----------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.mp4': 'video/mp4',
};
const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};

async function serveFile(req, res, base, rel) {
  const file = path.resolve(base, '.' + path.sep + decodeURIComponent(rel));
  if (!file.startsWith(base + path.sep)) return send(res, 403, { error: 'forbidden' });
  let stat;
  try { stat = await fsp.stat(file); } catch { return send(res, 404, { error: 'not found' }); }
  if (!stat.isFile()) return send(res, 404, { error: 'not found' });
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const range = req.headers.range && req.headers.range.match(/bytes=(\d*)-(\d*)/);
  if (range) { // needed for video seeking, especially on iPhone
    let start = range[1] ? Number(range[1]) : stat.size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : stat.size - 1;
    if (start < 0) start = 0;
    if (start >= stat.size || end < start) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      return res.end();
    }
    end = Math.min(end, stat.size - 1);
    res.writeHead(206, {
      'Content-Type': type, 'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${start}-${end}/${stat.size}`, 'Content-Length': end - start + 1,
    });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, {
    'Content-Type': type, 'Content-Length': stat.size, 'Accept-Ranges': 'bytes',
    'Cache-Control': base === OUTPUT ? 'private, max-age=60' : 'no-cache',
  });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (LAN && url.searchParams.get('key') === accessKey) {
      res.writeHead(302, {
        'Set-Cookie': `wik=${accessKey}; Path=/; Max-Age=31536000; SameSite=Strict; HttpOnly`,
        Location: url.pathname,
      });
      return res.end();
    }
    // Icons carry no data; browsers fetch them without cookies when installing the app.
    if (url.pathname.startsWith('/icons/') && req.method === 'GET') return serveFile(req, res, PUBLIC, url.pathname.slice(1));
    if (!authorized(req)) {
      return send(res, 401, '<h1>Locked</h1><p>Open the link with ?key=… printed by the dashboard server.</p>',
        'text/html; charset=utf-8');
    }
    const p = url.pathname;

    if (p === '/api/state' && req.method === 'GET') {
      const [state, credits] = await Promise.all([buildState(), getCredits(url.searchParams.has('refresh'))]);
      return send(res, 200, { ...state, credits });
    }
    if (p === '/api/credits' && req.method === 'GET') return send(res, 200, await getCredits(true));

    if (p === '/api/approvals' && (req.method === 'GET' || req.method === 'POST')) {
      let body = null;
      if (req.method === 'POST') {
        let raw = '';
        for await (const chunk of req) { raw += chunk; if (raw.length > 1e5) return send(res, 413, { error: 'too large' }); }
        try { body = JSON.parse(raw); } catch { /* handled as a bad request */ }
      }
      // Only this PC (or a phone holding the LAN key) can reach this server, so no PIN is needed here.
      const r = await handleApprovals({ method: req.method, body, store: approvalStore, requirePin: false });
      return send(res, r.code, r.json);
    }

    // TikTok sign-in happens in the cloud (its return address is the cloud site); status comes from there too.
    if (p === '/api/tiktok-auth' && req.method === 'GET') {
      if (!url.searchParams.has('status')) { res.writeHead(302, { Location: CLOUD + req.url }); return res.end(); }
      const r = await fetch(CLOUD + '/api/tiktok-auth?status=1');
      return send(res, r.status, await r.json().catch(() => ({})));
    }
    // Engagement numbers are collected in the cloud; the local dashboard shows the same ones.
    if (p === '/api/stats' && (req.method === 'GET' || req.method === 'POST')) {
      let raw;
      if (req.method === 'POST') {
        raw = '';
        for await (const chunk of req) { raw += chunk; if (raw.length > 6e4) return send(res, 413, { error: 'too large' }); }
      }
      const r = await fetch(CLOUD + '/api/stats', { method: req.method, headers: { 'content-type': 'application/json' }, body: raw });
      return send(res, r.status, await r.json().catch(() => ({ error: 'bad reply from the cloud' })));
    }

    // On a phone, the installed app opens with its own cookie jar, so it must start with the key.
    if (p === '/manifest.webmanifest' && LAN) {
      const m = JSON.parse(await fsp.readFile(path.join(PUBLIC, 'manifest.webmanifest'), 'utf8'));
      m.start_url = `/?key=${accessKey}`;
      return send(res, 200, m, 'application/manifest+json');
    }
    if (p.startsWith('/media/') && req.method === 'GET') return serveFile(req, res, OUTPUT, p.slice(7));
    // The page itself sits in the project root next to plan.md; only that one file is served from there.
    if (req.method === 'GET' && (p === '/' || p === '/index.html')) return serveFile(req, res, ROOT, 'index.html');
    if (req.method === 'GET') return serveFile(req, res, PUBLIC, p.slice(1));
    send(res, 405, { error: 'method not allowed' });
  } catch (err) {
    send(res, 500, { error: err.message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`ShReels dashboard: http://localhost:${PORT}`);
  if (LAN) {
    const ips = Object.values(os.networkInterfaces()).flat()
      .filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
    for (const ip of ips) console.log(`On your phone (same Wi-Fi): http://${ip}:${PORT}/?key=${accessKey}`);
  }
});

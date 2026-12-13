// What If Studio dashboard server. Node built-ins only.
// Usage:  node dashboard/server.mjs          (this PC only)
//         node dashboard/server.mjs --lan    (also phones on the same Wi-Fi, needs the key link)
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'dashboard', 'public');
const OUTPUT = path.join(ROOT, 'output');
const DATA = path.join(ROOT, 'data');
const PLAN_CSV = path.join(ROOT, 'content', 'month-01.csv');
const SCHEDULE = path.join(DATA, 'schedule.json');
const VIDEOS = path.join(DATA, 'videos.json');
const KEY_FILE = path.join(DATA, '.dashboard-key');

const LAN = process.argv.includes('--lan');
const HOST = LAN ? '0.0.0.0' : '127.0.0.1';
const PORT = Number(process.env.PORT) || 4870;
const VIDEO_ACTIONS = { approve: 'approved', reject: 'needs_fix', reset: 'review' };

// ---------- helpers ----------
const readJson = async (file, fallback) => {
  try { return JSON.parse(await fsp.readFile(file, 'utf8')); } catch { return fallback; }
};
const writeJson = async (file, data) => {
  const tmp = `${file}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(data, null, 2) + '\n');
  await fsp.rename(tmp, file);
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
function postingDates(startDate, postDays, count) {
  const out = [];
  const d = new Date(`${startDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return out;
  for (let guard = 0; out.length < count && guard < 400; guard++) {
    if (postDays.includes(DAY_NAMES[d.getUTCDay()])) out.push(d.toISOString().slice(0, 10));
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
const run = cmd => new Promise(resolve => {
  exec(cmd, { timeout: 30000, windowsHide: true }, (err, stdout, stderr) =>
    resolve(err ? { error: (stderr || err.message).trim().split('\n').pop() } : { stdout }));
});
async function getCredits(force) {
  if (!force && creditCache.data && Date.now() - creditCache.at < 60000) return creditCache.data;
  const [status, tx] = await Promise.all([
    run('higgsfield account status --json'),
    run('higgsfield account transactions --size 100 --json'),
  ]);
  let data;
  if (status.error) {
    data = { error: `Higgsfield CLI: ${status.error}` };
  } else {
    const s = JSON.parse(status.stdout);
    data = { balance: s.credits, plan: s.subscription_plan_type, fetchedAt: new Date().toISOString() };
    try {
      const items = JSON.parse(tx.stdout).items || [];
      const lastGrant = items.find(i => i.action === 'grant');
      if (lastGrant) {
        data.cycleStart = lastGrant.created_at;
        data.granted = lastGrant.credits;
        data.spentThisCycle = items
          .filter(i => i.action !== 'grant' && i.created_at >= lastGrant.created_at)
          .reduce((sum, i) => sum + Math.abs(Number(i.credits) || 0), 0);
      }
    } catch { /* transactions are optional */ }
  }
  creditCache = { at: Date.now(), data };
  return data;
}

// ---------- state ----------
async function buildState() {
  const [csv, schedule, videos, files] = await Promise.all([
    fsp.readFile(PLAN_CSV, 'utf8').catch(() => ''),
    readJson(SCHEDULE, {}),
    readJson(VIDEOS, {}),
    scanOutput(),
  ]);
  const dates = postingDates(schedule.startDate, schedule.postDays || [], (schedule.slots || []).length);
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
      video: v.video || f.video || null, thumb: v.thumb || f.thumb || null,
      platforms: v.platforms || {},
    };
  });
  return { schedule, topics, generatedAt: new Date().toISOString() };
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
const readBody = req => new Promise((resolve, reject) => {
  let s = '';
  req.on('data', c => { s += c; if (s.length > 1e5) req.destroy(); });
  req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch (e) { reject(e); } });
});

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

    const vm = p.match(/^\/api\/videos\/(\d+)$/);
    if (vm && req.method === 'POST') {
      const body = await readBody(req);
      const status = VIDEO_ACTIONS[body.action];
      if (!status) return send(res, 400, { error: 'action must be approve, reject or reset' });
      const videos = await readJson(VIDEOS, {});
      const v = videos[vm[1]] || {};
      videos[vm[1]] = {
        ...v, status,
        note: typeof body.note === 'string' ? body.note.slice(0, 500) : v.note || '',
        reviewedAt: new Date().toISOString(),
      };
      await writeJson(VIDEOS, videos);
      return send(res, 200, { ok: true, status });
    }

    if (p === '/api/settings' && req.method === 'POST') {
      const body = await readBody(req);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.startDate || '')) return send(res, 400, { error: 'startDate must be YYYY-MM-DD' });
      const schedule = await readJson(SCHEDULE, {});
      schedule.startDate = body.startDate;
      await writeJson(SCHEDULE, schedule);
      return send(res, 200, { ok: true });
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
  console.log(`What If Studio dashboard: http://localhost:${PORT}`);
  if (LAN) {
    const ips = Object.values(os.networkInterfaces()).flat()
      .filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
    for (const ip of ips) console.log(`On your phone (same Wi-Fi): http://${ip}:${PORT}/?key=${accessKey}`);
  }
});

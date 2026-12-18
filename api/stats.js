// Vercel Function: engagement numbers for the dashboard's Insights tab.
//   GET                            -> the latest numbers (collected every 3 hours by api/stats-collect)
//   POST {type:'refresh'}          -> collect now, at most once every 10 minutes
//   POST {type:'tiktok', data}     -> save the TikTok numbers Cowork read from TikTok Studio
// Open like the approvals endpoint (owner's choice); TikTok input is checked and size-limited.
import { readStats, readTikTok, writeTikTok, collectAll, cleanTikTok } from '../lib/stats.mjs';
import { readState } from '../lib/social-state.mjs';

const reply = (json, status = 200) => Response.json(json, { status, headers: { 'Cache-Control': 'no-store' } });
const base = () => `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || 'yt-educ.vercel.app'}`;
const both = async () => {
  const [stats, tiktok] = await Promise.all([readStats(), readTikTok()]);
  return { stats: stats || null, tiktok: tiktok || null };
};

export async function GET() {
  try { return reply(await both()); }
  catch (e) { return reply({ stats: null, tiktok: null, error: e.message }, 503); }
}

export async function POST(request) {
  const raw = await request.text();
  if (raw.length > 60000) return reply({ error: 'Too much text' }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return reply({ error: 'Expected JSON' }, 400); }
  try {
    if (body?.type === 'refresh') {
      const prev = await readStats();
      if (!prev || Date.now() - Date.parse(prev.updated) > 10 * 60000) {
        await collectAll({ base: base(), socialState: await readState() });
      }
      return reply(await both());
    }
    if (body?.type === 'tiktok') {
      await writeTikTok(cleanTikTok(body.data));
      return reply(await both());
    }
    return reply({ error: 'Unknown request' }, 400);
  } catch (e) {
    return reply({ error: e.message }, 400);
  }
}

// Vercel Function: connects the channel's TikTok account so the Insights tab can read it.
//   GET ?status=1      -> { configured, connected, username, reconnectBy }
//   GET ?start=1       -> sends the browser to TikTok's sign-in page
//   GET ?code&state    -> TikTok sends the browser back here; saves the sign-in, then opens the dashboard
// Only the TikTok account named in data/schedule.json (platforms.tiktok.handle) is accepted.
import { tiktokConfigured, authorizeUrl, checkState, connect, readAuth } from '../lib/tiktok.mjs';
import { collectAll } from '../lib/stats.mjs';
import { readState } from '../lib/social-state.mjs';

const base = () => `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || 'yt-educ.vercel.app'}`;
const back = (msg, ok) => Response.redirect(`${base()}/?tiktok=${ok ? 'connected' : 'error'}&msg=${encodeURIComponent(msg)}#insights`, 302);

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  if (q.has('status')) {
    const auth = tiktokConfigured() ? await readAuth().catch(() => null) : null;
    return Response.json({
      configured: tiktokConfigured(), connected: !!auth?.refreshToken,
      username: auth?.username || null, reconnectBy: auth?.refreshExpires || null,
    }, { headers: { 'Cache-Control': 'no-store' } });
  }
  if (!tiktokConfigured()) return back('The TikTok app is not set up on Vercel yet.', false);
  if (q.has('start')) return Response.redirect(authorizeUrl(base()), 302);

  if (q.get('error')) return back(q.get('error_description') || 'TikTok sign-in was cancelled.', false);
  if (!q.get('code') || !checkState(q.get('state'))) return back('That sign-in link expired. Click Connect TikTok again.', false);
  try {
    const schedule = await (await fetch(`${base()}/data/schedule.json`, { cache: 'no-store' })).json();
    const user = await connect(q.get('code'), base(), schedule.platforms?.tiktok?.handle);
    // Read the numbers straight away so the dashboard shows them when it opens.
    await collectAll({ base: base(), socialState: await readState() }).catch(() => {});
    return back(`Connected as @${user.username}`, true);
  } catch (e) {
    return back(e.message, false);
  }
}

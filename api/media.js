// Vercel Function: serves and stores the finished videos in the private Blob store.
//
// GET  /api/media?path=videos/<week Monday>/day-NN/<post date>_<title>.mp4[&download=1]
//      Redirects to a short-lived signed link, so the dashboard can play the video.
//      With download=1 the browser saves it as a file named after the video (for TikTok uploads).
//      Once that week is over the video is gone (410).
// POST /api/media   (header x-upload-secret must match the UPLOAD_SECRET env var)
//      { type: "blob.generate-presigned-url", ... }  signed upload link for the PC upload script
//      { type: "cleanup" }                            deletes every video whose week is over
//      { type: "delete", path }                         deletes one stored file (used when a video is re-uploaded under a new name)
//
// Storage rule (owner's choice, 2026-12-14): keep only the current week's videos.
// Each upload is set to expire on its own after its week, and "cleanup" removes any leftovers.
import { issueSignedToken, presignUrl, list, del } from '@vercel/blob';
import { handleUploadPresigned } from '@vercel/blob/client';
import { timingSafeEqual } from 'node:crypto';
import { weekOfPath, weekEnds, weekIsOver } from '../lib/week.mjs';

const HOUR = 3600000;
const DAY = 24 * HOUR;
const TYPES = { mp4: 'video/mp4', jpg: 'image/jpeg' };

const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

function authorised(request) {
  const want = process.env.UPLOAD_SECRET || '';
  const got = request.headers.get('x-upload-secret') || '';
  if (!want || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const pathname = params.get('path');
  const week = weekOfPath(pathname);
  if (!week) return json({ error: 'Unknown file' }, 404);
  const ends = weekEnds(week);
  if (Date.now() >= ends) return json({ error: 'This week is over, so the video was removed to save space' }, 410);

  const validUntil = Math.min(Date.now() + 6 * HOUR, ends);
  const token = await issueSignedToken({ pathname, operations: ['get'], validUntil });
  const { presignedUrl } = await presignUrl(token, { operation: 'get', pathname, access: 'private', validUntil });
  const location = params.get('download') ? `${presignedUrl}&download=1` : presignedUrl;
  return new Response(null, { status: 302, headers: { Location: location, 'Cache-Control': 'private, max-age=600' } });
}

async function cleanup() {
  const removed = [];
  let cursor;
  do {
    const page = await list({ prefix: 'videos/', cursor, limit: 1000 });
    for (const b of page.blobs) {
      const week = /^videos\/(\d{4}-\d{2}-\d{2})\//.exec(b.pathname)?.[1];
      if (week && weekIsOver(week)) removed.push(b.url);
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  if (removed.length) await del(removed);
  return removed.length;
}

export async function POST(request) {
  if (!authorised(request)) return json({ error: 'Not allowed' }, 401);
  const body = await request.json().catch(() => null);

  if (body?.type === 'cleanup') return json({ removed: await cleanup() });
  if (body?.type === 'delete') {
    if (!weekOfPath(body.path)) return json({ error: 'Unknown file' }, 400);
    const { blobs } = await list({ prefix: body.path, limit: 5 });
    const hit = blobs.filter(b => b.pathname === body.path).map(b => b.url);
    if (hit.length) await del(hit);
    return json({ removed: hit.length });
  }
  if (body?.type !== 'blob.generate-presigned-url') return json({ error: 'Unknown request' }, 400);

  try {
    const result = await handleUploadPresigned({
      body,
      request,
      webhookPublicKey: 'unused', // no upload-completed callback is used
      async getSignedToken(pathname) {
        const week = weekOfPath(pathname);
        if (!week) throw new Error('Path must be videos/<week Monday>/day-NN/final.mp4 or thumb.jpg');
        const ends = weekEnds(week);
        if (Date.now() >= ends) throw new Error('That week is already over');
        const type = TYPES[pathname.split('.').pop()];
        const token = await issueSignedToken({
          pathname, operations: ['put'], validUntil: Date.now() + HOUR,
          allowedContentTypes: [type], maximumSizeInBytes: 500 * 1024 * 1024,
        });
        // Expire on its own one day after the week ends (Blob counts whole days from the upload).
        const ttlDays = Math.min(730, Math.max(1, Math.ceil((ends - Date.now()) / DAY) + 1));
        return { token, urlOptions: { allowOverwrite: true, allowedContentTypes: [type], ttlDays } };
      },
    });
    return json(result);
  } catch (e) {
    return json({ error: e.message }, 400);
  }
}

// Vercel Function: saves plan approvals in a private Vercel Blob.
// Needs a Blob store connected to the project. No PIN: the owner chose open approvals (2026-12-14).
import { put, get } from '@vercel/blob';
import { handleApprovals } from '../lib/approvals-core.mjs';

const PATHNAME = 'approvals.json';

const store = {
  async read() {
    const file = await get(PATHNAME, { access: 'private', useCache: false });
    if (!file || file.statusCode !== 200) return {};
    return JSON.parse(await new Response(file.stream).text());
  },
  async write(data) {
    await put(PATHNAME, JSON.stringify(data, null, 2), {
      access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json',
    });
  },
};

const reply = ({ code, json }) => Response.json(json, { status: code, headers: { 'Cache-Control': 'no-store' } });

export async function GET() {
  return reply(await handleApprovals({ method: 'GET', store, requirePin: false }));
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  return reply(await handleApprovals({ method: 'POST', store, body, requirePin: false }));
}

// Vercel Function: saves plan approvals in a private Vercel Blob.
// Needs a Blob store connected to the project and an APPROVAL_PIN environment variable.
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
  return reply(await handleApprovals({ method: 'GET', store, expectedPin: process.env.APPROVAL_PIN }));
}

export async function POST(request) {
  const body = await request.json().catch(() => null);
  return reply(await handleApprovals({
    method: 'POST', store, body,
    pin: request.headers.get('x-approval-pin'),
    expectedPin: process.env.APPROVAL_PIN,
  }));
}

// Vercel Function: read-only posting status from the cloud job, for the dashboard.
import { readState } from '../lib/social-state.mjs';

export async function GET() {
  try {
    return Response.json({ state: await readState() }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return Response.json({ state: {}, error: e.message }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}

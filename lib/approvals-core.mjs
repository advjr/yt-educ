// Plan approvals: shared by the Vercel function (api/approvals.js) and the local server.
// The store is any object with read() -> object and write(object); data is { "<day>": { status, note, at } }.
// Only the content plan is approved here, never the videos.
import { timingSafeEqual, createHash } from 'node:crypto';

const STATUSES = ['approved', 'changes', 'pending']; // "pending" clears a decision
const sha = s => createHash('sha256').update(String(s)).digest();
const pinMatches = (given, expected) => timingSafeEqual(sha(given ?? ''), sha(expected));

export async function readApprovals(store) {
  const data = await store.read();
  return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
}

function cleanItems(body) {
  const items = Array.isArray(body?.items) ? body.items : null;
  if (!items || items.length === 0 || items.length > 100) return null;
  const out = [];
  for (const it of items) {
    const day = Number(it?.day);
    if (!Number.isInteger(day) || day < 1 || day > 999 || !STATUSES.includes(it?.status)) return null;
    out.push({ day, status: it.status, note: typeof it.note === 'string' ? it.note.trim().slice(0, 500) : '' });
  }
  return out;
}

// expectedPin: the PIN required to change anything. Undefined means "no PIN needed" (local server only).
export async function handleApprovals({ method, pin, expectedPin, body, store, requirePin = true }) {
  try {
    if (method === 'GET') {
      return { code: 200, json: { approvals: await readApprovals(store), canWrite: !requirePin || Boolean(expectedPin) } };
    }
    if (method !== 'POST') return { code: 405, json: { error: 'method not allowed' } };

    if (requirePin) {
      if (!expectedPin) return { code: 503, json: { error: 'Approvals are not set up yet (no PIN configured).' } };
      if (!pinMatches(pin, expectedPin)) {
        await new Promise(r => setTimeout(r, 400)); // slow down guessing
        return { code: 401, json: { error: 'Wrong PIN.' } };
      }
    }
    const items = cleanItems(body);
    if (!items) return { code: 400, json: { error: 'Send {"items":[{"day":1,"status":"approved|changes|pending","note":""}]}' } };

    const data = await readApprovals(store);
    const at = new Date().toISOString();
    for (const it of items) {
      if (it.status === 'pending') delete data[it.day];
      else data[it.day] = { status: it.status, note: it.status === 'changes' ? it.note : '', at };
    }
    await store.write(data);
    return { code: 200, json: { approvals: data } };
  } catch (err) {
    return { code: 503, json: { error: `Approval storage unavailable: ${err.message}` } };
  }
}

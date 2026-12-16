// Posting state written by the cloud job, kept in the private Blob store: { "<day>": { instagram: {...} } }.
import { put, get } from '@vercel/blob';

const PATHNAME = 'social/state.json';

export async function readState() {
  const file = await get(PATHNAME, { access: 'private', useCache: false });
  if (!file || file.statusCode !== 200) return {};
  return JSON.parse(await new Response(file.stream).text());
}

export async function writeState(state) {
  await put(PATHNAME, JSON.stringify(state, null, 2), {
    access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json',
  });
}

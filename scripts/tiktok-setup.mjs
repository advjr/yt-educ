// One-time TikTok setup for the Insights tab. Run it yourself in a terminal:  npm run tiktok:setup
// It asks for the Client key and Client secret of the TikTok developer app (typing is hidden),
// saves them to .secrets/tiktok.json and adds them to the Vercel project as sensitive settings.
// Nothing secret is printed. Afterwards, ask Claude Code to redeploy, then click "Connect TikTok"
// on the dashboard's Insights tab.
import readline from 'node:readline';
import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, '.secrets', 'tiktok.json');

const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: !!process.stdin.isTTY });
rl._writeToOutput = () => {};
const lines = rl[Symbol.asyncIterator]();
async function askHidden(question) {
  process.stdout.write(question);
  const { value, done } = await lines.next();
  process.stdout.write('\n');
  return done ? '' : String(value).trim();
}

console.log('\nTikTok setup. What you type below stays hidden.\n');
const key = await askHidden('Paste the Client key (TikTok developer app > App details / Credentials): ');
const secret = await askHidden('Paste the Client secret (same page, click Show or the eye icon): ');
rl.close();
if (!key || !secret) throw new Error('Both the Client key and the Client secret are needed.');

await mkdir(path.dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify({ clientKey: key, clientSecret: secret, savedAt: new Date().toISOString() }, null, 2));
console.log(`Saved to ${path.relative(ROOT, OUT)}.`);

for (const [name, value] of [['TIKTOK_CLIENT_KEY', key], ['TIKTOK_CLIENT_SECRET', secret]]) {
  const r = spawnSync('npx', ['vercel', 'env', 'add', name, 'production', '--sensitive', '--force'], { cwd: ROOT, input: value, shell: true, encoding: 'utf8' });
  console.log(r.status === 0 ? `Added ${name} to Vercel.` : `Couldn't add ${name} to Vercel. Ask Claude Code to add it from .secrets/tiktok.json.`);
}
console.log('\nDone. Tell Claude Code, so it can redeploy. Then click "Connect TikTok" on the Insights tab.');

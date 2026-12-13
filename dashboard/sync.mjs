// Saves a Higgsfield credit snapshot to data/credits.json for the deployed (Vercel) dashboard,
// which cannot run the Higgsfield CLI itself.
//   node dashboard/sync.mjs          write the snapshot
//   node dashboard/sync.mjs --push   write it, then commit and push data/ so Vercel redeploys
import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readCredits } from './higgsfield.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'credits.json');

const credits = await readCredits();
if (credits.error) {
  console.error(credits.error);
  process.exit(1);
}
await fs.writeFile(OUT, JSON.stringify(credits, null, 2) + '\n');
console.log(`Saved ${credits.balance} credits (${credits.plan}) to data/credits.json`);

if (process.argv.includes('--push')) {
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, stdio: 'inherit' });
  git('add', 'data/');
  const staged = execFileSync('git', ['diff', '--cached', '--name-only'], { cwd: ROOT }).toString().trim();
  if (!staged) {
    console.log('Nothing changed, nothing to push.');
  } else {
    git('commit', '-m', 'Sync dashboard data');
    git('push');
  }
}

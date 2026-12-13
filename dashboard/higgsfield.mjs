// Reads the Higgsfield credit balance through the locally signed-in CLI.
// The result never includes the account email, because data/credits.json is committed to a public repo.
import { exec } from 'node:child_process';

const run = cmd => new Promise(resolve => {
  exec(cmd, { timeout: 30000, windowsHide: true }, (err, stdout, stderr) =>
    resolve(err ? { error: (stderr || err.message).trim().split('\n').pop() } : { stdout }));
});

export async function readCredits() {
  const [status, tx] = await Promise.all([
    run('higgsfield account status --json'),
    run('higgsfield account transactions --size 100 --json'),
  ]);
  if (status.error) return { error: `Higgsfield CLI: ${status.error}` };
  const s = JSON.parse(status.stdout);
  const data = { balance: s.credits, plan: s.subscription_plan_type, fetchedAt: new Date().toISOString() };
  try {
    const items = JSON.parse(tx.stdout).items || [];
    const lastGrant = items.find(i => i.action === 'grant');
    if (lastGrant) {
      data.cycleStart = lastGrant.created_at;
      data.granted = lastGrant.credits;
      data.spentThisCycle = items
        .filter(i => i.action !== 'grant' && i.created_at >= lastGrant.created_at)
        .reduce((sum, i) => sum + Math.abs(Number(i.credits) || 0), 0);
    }
  } catch { /* transactions are optional */ }
  return data;
}

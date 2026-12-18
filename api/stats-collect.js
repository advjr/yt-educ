// Vercel Schedule (private function): collects views, likes, watch time and audience from
// YouTube, Facebook and Instagram every 3 hours, so the dashboard is current even with the PC off.
import { handleSchedule } from '@vercel/schedules';
import { collectAll } from '../lib/stats.mjs';
import { readState } from '../lib/social-state.mjs';

export const POST = handleSchedule(async meta => {
  const base = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || 'yt-educ.vercel.app'}`;
  const stats = await collectAll({ base, socialState: await readState() });
  const errors = Object.entries(stats.channels).filter(([, c]) => c.error).map(([n, c]) => `${n}: ${c.error}`);
  console.log(`${meta.name} ${meta.executionId}: ${Object.keys(stats.videos).length} videos${errors.length ? '; ' + errors.join('; ') : ''}`);
});

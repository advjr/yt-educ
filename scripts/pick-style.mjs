// Pick a random visual style for a video (never the same as the previous video) and log it.
//   node scripts/pick-style.mjs <day>            -> prints the style key
//   node scripts/pick-style.mjs <day> --set night  (force a style, e.g. to redo a video)
import { readFile, writeFile } from 'node:fs/promises';

const [day, flag, forced] = process.argv.slice(2);
if (!day) throw new Error('Usage: node scripts/pick-style.mjs <day> [--set <style>]');
const { styles } = JSON.parse(await readFile('content/styles.json', 'utf8'));
const LOG = 'data/style-log.json';
const log = JSON.parse(await readFile(LOG, 'utf8').catch(() => '{}'));

let pick = log[day]?.style;
if (flag === '--set') {
  if (!styles[forced]) throw new Error(`Unknown style. Choose: ${Object.keys(styles).join(', ')}`);
  pick = forced;
} else if (!pick) {
  const last = Object.values(log).sort((a, b) => a.at.localeCompare(b.at)).at(-1)?.style;
  const options = Object.keys(styles).filter(k => k !== last);
  pick = options[Math.floor(Math.random() * options.length)];
}
log[day] = { style: pick, reference: styles[pick].reference, at: log[day]?.at && flag !== '--set' ? log[day].at : new Date().toISOString() };
await writeFile(LOG, JSON.stringify(log, null, 2) + '\n');
console.log(pick);

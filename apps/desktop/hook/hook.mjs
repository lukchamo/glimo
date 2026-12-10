// What Claude Code runs for each moment of its work, once you connect Glimo on the desktop:
//   node "<this file>" hook "<the app's local.json>" [--locale es] [--read-questions]
// It points the glimo CLI (copied next to this file when the app is built) at the vitrina
// inside the app, on this computer, and lets the CLI do exactly what it always does. Like
// the CLI, it never fails and never blocks Claude: if the app is not running, the moment
// is simply missed.

import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Runs one hook event. `args` is what came after "hook": the local.json path, then flags. */
export async function run(args) {
  const [file, ...flags] = args;
  try {
    const local = JSON.parse(readFileSync(file, 'utf8'));
    process.env.GLIMO_URL = `http://127.0.0.1:${local.port}`;
    process.env.GLIMO_VITRINA = local.id;
    process.env.GLIMO_KEY = local.key;
    const { main } = await import('./glimo.mjs');
    await main(['hook', ...flags], () => {});
  } catch {
    // The app never ran here, or was removed: nothing to tell.
  }
  return 0;
}

const invoked = process.argv[1] ? realpathSync(process.argv[1]) : '';
if (invoked === fileURLToPath(import.meta.url) && process.argv[2] === 'hook') {
  run(process.argv.slice(3)).then(() => {
    process.exitCode = 0;
  });
}

// Gathers what the installed app runs outside itself: the built site (the character's page,
// served by the vitrina inside the app) and the glimo CLI (run by Claude Code's hooks).
// Both are copies: their sources stay in apps/web and packages/cli.

import { cpSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(dirname(fileURLToPath(import.meta.url)));
const site = join(here, '..', 'web', 'dist');
const cli = join(here, '..', '..', 'packages', 'cli', 'bin', 'glimo.mjs');

cpSync(cli, join(here, 'hook', 'glimo.mjs'));
if (process.argv.includes('--site')) {
  if (!existsSync(join(site, 'v', 'index.html'))) {
    throw new Error('Build the site first: pnpm --filter @glimo/web build');
  }
  rmSync(join(here, 'web'), { recursive: true, force: true });
  cpSync(site, join(here, 'web'), { recursive: true });
}

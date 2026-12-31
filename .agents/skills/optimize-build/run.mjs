/**
 * Bundles optimizer.ts with the engine's own path aliases and runs it.
 *
 *   node .agents/skills/optimize-build/run.mjs <command> [flags]
 *
 * The bundle is rebuilt on every start, so a search always runs the engine in the
 * checkout. Each process writes its own file: several skills are searched in parallel.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
if (!existsSync(resolve(root, 'src/assets/data/items-core.json'))) {
  console.error('src/assets/data is missing. Run: node tools/build-web-data.mjs');
  process.exit(1);
}

const esbuild = createRequire(resolve(root, 'package.json'))('esbuild');
const outdir = resolve(root, '.scratch/optimize-build');
mkdirSync(outdir, { recursive: true });
const outfile = resolve(outdir, `bundle-${process.pid}.mjs`);
await esbuild.build({
  entryPoints: [resolve(here, 'optimizer.ts')],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  tsconfig: resolve(root, 'worker/tsconfig.json'),
  logLevel: 'warning',
});

// A player pastes the shortened link; the build is in the address it redirects to.
const SHORT_LINK = /https:\/\/short\.latam-tools\.com\.br\/\w+/g;
async function longLinks(text) {
  const links = [...new Set(text.match(SHORT_LINK) ?? [])];
  const found = new Map(await Promise.all(links.map(async (link) => {
    const location = (await fetch(link, { redirect: 'manual' })).headers.get('location');
    if (!location) throw new Error(`${link} does not lead to a build`);
    return [link, new URL(location, link).href];
  })));
  return text.replace(SHORT_LINK, (link) => found.get(link));
}
const args = await Promise.all(process.argv.slice(2).map(longLinks));

// The opponents of a RO Stars profile are links too.
const profile = args[args.indexOf('--profile') + 1];
if (args.includes('--profile') && existsSync(resolve(root, profile))) {
  const text = readFileSync(resolve(root, profile), 'utf8');
  const long = await longLinks(text);
  if (long !== text) writeFileSync(resolve(root, profile), long);
}
const { status } = spawnSync(process.execPath, [outfile, ...args], { cwd: root, stdio: 'inherit' });
rmSync(outfile, { force: true });
process.exit(status ?? 1);

/**
 * Bundles optimizer.ts with the engine's own path aliases and runs it.
 *
 *   node .agents/skills/optimize-build/run.mjs <command> [flags]
 *
 * The bundle is rebuilt on every start, so a search always runs the engine in the
 * checkout. Each process writes its own file: several skills are searched in parallel.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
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
const args = await Promise.all(process.argv.slice(2).map(async (arg) => {
  if (!/^https:\/\/short\.latam-tools\.com\.br\/\w+$/.test(arg)) return arg;
  const location = (await fetch(arg, { redirect: 'manual' })).headers.get('location');
  if (!location) throw new Error(`${arg} does not lead to a build`);
  return new URL(location, arg).href;
}));
const { status } = spawnSync(process.execPath, [outfile, ...args], { cwd: root, stdio: 'inherit' });
rmSync(outfile, { force: true });
process.exit(status ?? 1);

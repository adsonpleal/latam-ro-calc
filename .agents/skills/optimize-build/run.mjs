/**
 * Bundles optimizer.ts with the engine's own path aliases and runs it.
 *
 *   node .agents/skills/optimize-build/run.mjs <command> [flags]
 *
 * The bundle is rebuilt on every start, so a search always runs the engine in the
 * checkout. Each process writes its own file: several skills are searched in parallel.
 *
 * `race` is the one command that lives here: the profile's attack skills, each with several
 * dice, on every core but two and for a fixed time each. The best of each skill lands in
 * the runs folder, where `optimize` takes it on to convergence.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism } from 'node:os';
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

async function race() {
  const flag = (name, fallback) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
  const run = (rest, stdio) => spawnSync(process.execPath, [outfile, ...rest], { cwd: root, stdio, encoding: 'utf8' });
  const file = flag('profile');
  const listed = run(['attacks', '--profile', file ?? ''], ['ignore', 'pipe', 'inherit']);
  if (listed.status) return listed.status;
  const skills = flag('skill') ? [flag('skill')] : JSON.parse(listed.stdout);
  const out = flag('out', `${file.replace(/\.json$/, '')}-runs`);
  const dice = Number(flag('dice', skills.length > 1 ? 2 : 6));
  const seconds = Number(flag('max-seconds', 50));
  const lanes = Math.max(1, Number(flag('jobs', availableParallelism() - 2)));
  const jobs = Array.from({ length: dice }, (_, i) => skills.map((skill) => ({ skill, folder: `${out}/dice/${i + 1}`, rng: 1 + i * 1009 }))).flat();
  console.log(`${skills.length} skills × ${dice} dice, ${lanes} at a time: about ${Math.ceil(jobs.length / lanes) * (seconds + 10)} s`);
  mkdirSync(resolve(root, out, 'dice'), { recursive: true });
  const extra = flag('seeds') ? ['--seeds', flag('seeds')] : [];
  const names = new Map();
  const lane = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { skill, folder, rng } = job;
      mkdirSync(resolve(root, folder), { recursive: true });
      const name = skill.replace(/==/g, '-lv').replace(/[^\p{L}\p{N}-]+/gu, '_').replace(/^_+|_+$/g, '');
      names.set(skill, name);
      const log = openSync(resolve(root, folder, `${name}.log`), 'w');
      const code = await new Promise((done) => {
        spawn(process.execPath, [outfile, 'optimize', '--profile', file, '--skill', skill, '--out', folder, '--fresh', '--starts', '1', '--rng', String(rng), '--max-seconds', String(seconds), ...extra], { cwd: root, stdio: ['ignore', log, log] }).on('close', done);
      });
      if (code) console.log(`${skill}, dice ${rng} failed: see ${folder}/${name}.log`);
    }
  };
  await Promise.all(Array.from({ length: lanes }, lane));
  for (const name of names.values()) run(['gather', `${out}/${name}.json`, ...Array.from({ length: dice }, (_, i) => `${out}/dice/${i + 1}/${name}.json`)], 'inherit');
  return run(['table', '--profile', file, '--out', out], 'inherit').status;
}

const status = args[0] === 'race' ? await race() : spawnSync(process.execPath, [outfile, ...args], { cwd: root, stdio: 'inherit' }).status;
rmSync(outfile, { force: true });
process.exit(status ?? 1);

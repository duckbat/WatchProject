// Runs every tests/*.test.mjs file in its own Node process and fails if any of them fails.
import { spawnSync } from 'node:child_process';
import { readdirSync, rmSync } from 'node:fs';

const only = process.argv.slice(2);
const files = readdirSync('tests')
  .filter((f) => f.endsWith('.test.mjs') && (!only.length || only.some((o) => f.includes(o))))
  .sort();

// Each run compiles lib/ afresh so tests never load stale modules.
rmSync('.test-build', { recursive: true, force: true });

const failed = [];
for (const file of files) {
  const started = Date.now();
  const { status } = spawnSync(process.execPath, [`tests/${file}`], { stdio: ['ignore', 'pipe', 'inherit'] });
  const ok = status === 0;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${file} (${Date.now() - started} ms)`);
  if (!ok) failed.push(file);
}
console.log(`\n${files.length - failed.length}/${files.length} test files passed`);
process.exit(failed.length ? 1 : 0);

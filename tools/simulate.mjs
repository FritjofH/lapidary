/**
 * Many bot games at once: `node tools/simulate.mjs <games> <mode…>`, with the modes of `tools/expedition.ts`. All modes get the same seeds.
 * Every line of the table has the margin that 95 of 100 such runs stay within.
 */
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';

const [games, ...modes] = [Number(process.argv[2]), ...process.argv.slice(3)], CHUNK = 25;
const dir = join(tmpdir(), `lapidary-bots-${process.pid}`);
// Bundled code runs several times as fast as vite-node does.
await build({ configFile: false, logLevel: 'error', build: { ssr: 'tools/expedition.ts', outDir: dir, rollupOptions: { output: { entryFileNames: 'bots.mjs' } } } });

const jobs = modes.flatMap((mode) => Array.from({ length: Math.ceil(games / CHUNK) }, (_, i) => [mode, i * CHUNK + 1, Math.min(CHUNK, games - i * CHUNK)]));
const lines = [];
const play = (job) => new Promise((done, fail) => {
  const child = spawn(process.execPath, [join(dir, 'bots.mjs'), ...job.map(String)], { stdio: ['ignore', 'pipe', 'inherit'] });
  let text = '';
  child.stdout.on('data', (part) => { text += part; });
  child.on('close', (code) => { lines.push(...text.trim().split('\n')); if (code === 0) done(); else fail(new Error(`Failed: ${job.join(' ')}`)); });
});
async function worker() { while (jobs.length > 0) await play(jobs.shift()); }

const began = Date.now();
// Two cores stay free, so that the computer can still be used.
try { await Promise.all(Array.from({ length: Math.max(1, availableParallelism() - 2) }, worker)); } finally { rmSync(dir, { recursive: true }); }

const rows = lines.map((l) => l.split(' ')), mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
console.log(`${'mode'.padEnd(22)} games   won            wave   lost before 20`);
for (const mode of modes) {
  const own = rows.filter((r) => r[0] === mode && r[2] !== 'broken'), won = mean(own.map((r) => Number(r[2]))), waves = own.map((r) => Number(r[3]));
  const margin = 1.96 * Math.sqrt((won * (1 - won)) / own.length), share = (v) => `${(v * 100).toFixed(1)}%`;
  console.log(`${mode.padEnd(22)} ${String(own.length).padEnd(7)} ${`${share(won)} ±${(margin * 100).toFixed(1)}`.padEnd(14)} ${mean(waves).toFixed(1).padEnd(6)} ${share(mean(waves.map((w) => Number(w < 20))))}`);
}
const broken = rows.filter((r) => r[2] === 'broken');
console.log(`${broken.length} broken games, ${Math.round((Date.now() - began) / 1000)} s`);
for (const r of broken.slice(0, 20)) console.log(r.join(' '));

import { TOWERS } from '../src/data/towers';
import { WAVES } from '../src/data/waves';
import { autoplay, type GameLog } from '../src/sim/autoplay';

const games = Number(process.argv[2] ?? 40), only = process.argv[3];
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);

for (const style of ['naive', 'planner'] as const) {
  if (only && only !== style) continue;
  const t0 = performance.now();
  const logs: GameLog[] = Array.from({ length: games }, (_, i) => autoplay(i + 1, style));
  const ends = logs.map((l) => l.wave).sort((a, b) => a - b);
  console.log(`\n${style}: ${logs.filter((l) => l.won).length}/${games} won, end wave p10/p50/p90 ${[0.1, 0.5, 0.9].map((q) => ends[Math.floor(q * (games - 1))]).join('/')}, ${Math.round((performance.now() - t0) / games)} ms per game`);
  console.log('wave kind      hp      alive castle leaks secs level path');
  for (let w = 1; w <= 50; w++) {
    const rows = logs.flatMap((l) => l.waves.filter((x) => x.wave === w));
    if (rows.length === 0) break;
    if (w > 6 && w % 5 > 0 && w % 5 !== 4) continue;
    const m = (k: 'castle' | 'leaks' | 'seconds' | 'level' | 'pathLength', d = 0) => mean(rows.map((r) => r[k])).toFixed(d);
    console.log(`${String(w).padStart(4)} ${WAVES[w - 1].kind.padEnd(8)} ${String(WAVES[w - 1].hp).padStart(8)} ${String(rows.length).padStart(5)} ${m('castle').padStart(6)} ${m('leaks', 1).padStart(5)} ${m('seconds').padStart(4)} ${m('level', 1).padStart(5)} ${m('pathLength').padStart(4)}`);
  }
  const top = new Map<string, number>();
  for (const l of logs) for (const k of new Set(l.kinds)) if (!TOWERS[k].gem) top.set(k, (top.get(k) ?? 0) + 1);
  console.log('specials at the end:', [...top].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ') || 'none');
}

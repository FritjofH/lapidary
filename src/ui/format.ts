import type { Result } from '../save';

export const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : String(Math.round(n)));
export const num = (n: number) => Math.round(n).toLocaleString('en-GB');
export const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
export const kills = (n: number) => plural(n, 'kill', 'kills');
export const percent = (share: number) => (share > 0 && share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`);
export const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const outcome = (r: Result) => (r.won ? `Won with ${num(r.castle)} vault HP${r.endless ? `, then endless to wave ${r.endless}` : ''}` : `Reached wave ${r.wave}`);

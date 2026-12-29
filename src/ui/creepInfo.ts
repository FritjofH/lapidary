import { ARMOR_NAMES, ATTACK_NAMES, ATTACK_OF, FACTORS, matchOf, type ArmorType, type AttackType } from '../data/armor';
import { GEM_NAMES, GEM_TYPES } from '../data/towers';
import type { WildKind as CreepKind } from '../data/waves';
import './creepInfo.css';
import { h, markup } from './dom';
import { towerIcon } from './icons';

/** Marks for the timeline, on a 16 × 16 grid. Each has its own outline, so colour is never needed. */
export const MARKS: Record<CreepKind, { color: string; shape: string }> = {
  normal: { color: '#cf9d74', shape: '<circle cx="8" cy="8" r="5"/>' },
  swarm: { color: '#f0806a', shape: '<circle cx="4" cy="5" r="2.2"/><circle cx="12" cy="5" r="2.2"/><circle cx="4" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/>' },
  fast: { color: '#e6c64f', shape: '<path d="M2 2l6 6-6 6V2zM8 2l6 6-6 6V2z"/>' },
  armored: { color: '#a9b8c8', shape: '<path d="M2 2h12v6c0 4-3 6-6 7-3-1-6-3-6-7z"/>' },
  warded: { color: '#6fdcee', shape: '<path fill-rule="evenodd" d="M8 0l7 8-7 8-7-8zM8 5L5.5 8 8 11l2.5-3z"/>' },
  flying: { color: '#f3e8cc', shape: '<path d="M8 6C6 2 3 1 0 2c0 6 3 9 8 11 5-2 8-5 8-11-3-1-6 0-8 4z"/>' },
  boss: { color: '#e08cff', shape: '<path d="M1 14V3l4 4 3-6 3 6 4-4v11z"/>' },
  final: { color: '#ff6f5c', shape: '<path fill-rule="evenodd" d="M8 0l2.5 4.5L16 5l-3 5 1 6-6-3-6 3 1-6-3-5 5.500-.5zM8 5.500L6 8.500l2 2.500 2-2.500z"/>' },
};
export const mark = (kind: CreepKind, size: number) =>
  markup(`<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="${MARKS[kind].color}" aria-hidden="true">${MARKS[kind].shape}</svg>`);

function attack(rank: keyof typeof FACTORS, type: AttackType) {
  const gems = GEM_TYPES.filter((g) => ATTACK_OF[g] === type), change = Math.round((FACTORS[rank] - 1) * 100);
  return h('span', { class: 'attack' }, h('b', {}, ATTACK_NAMES[type]),
    h('span', { class: 'gems', role: 'img', 'aria-label': gems.map((g) => GEM_NAMES[g]).join(', ') }, ...gems.map((g) => markup(towerIcon(`${g}1`, 20)))),
    h('span', { class: change > 0 ? 'more' : 'less' }, `${change > 0 ? '+' : '−'}${Math.abs(change)}%`));
}

/** An armour type with the attacks it is weak to and those it resists. */
export function armour(coat: ArmorType, label = 'Armour type') {
  const match = matchOf(coat)!;
  const row = (name: string, ...ranks: (keyof typeof FACTORS)[]) => h('li', {}, h('span', { class: 'dim' }, name), ...ranks.map((rank) => attack(rank, match[rank])));
  return h('ul', { class: 'match' }, h('li', {}, h('span', { class: 'dim' }, label), h('b', {}, ARMOR_NAMES[coat])),
    row('Weak to', 'weakest', 'weak'), row('Resists', 'firmest', 'firm'));
}

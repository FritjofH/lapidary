import * as THREE from 'three';
import { ARMOR_NAMES, ARMOR_OF, ATTACK_NAMES, ATTACK_OF, matchOf, RESIST, WEAK, type AttackType } from '../data/armor';
import { BOSS_CONTROL, TESTS } from '../data/balance';
import { GEM_NAMES, GEM_TYPES, TOWERS, type GemType } from '../data/towers';
import { KIND_INFO, WAVES, type CreepKind as AnyKind, type WildKind as CreepKind, type Wave } from '../data/waves';
import { Herd } from '../render/creatures';
import { armorFactor } from '../sim/combat';
import './bestiaryPage.css';
import { h, markup, openPage } from './dom';
import { towerIcon } from './icons';

const KINDS = (Object.keys(KIND_INFO) as AnyKind[]).filter((k): k is CreepKind => k !== 'test');
const wavesOf = (kind: CreepKind) => WAVES.flatMap((wave, i) => (wave.kind === kind ? [{ n: i + 1, wave }] : []));
const pct = (v: number) => `${Math.round(v * 100)}%`;
const whole = (v: number) => v.toLocaleString('en-GB');

/** Marks for the timeline, on a 16 × 16 grid. Each has its own outline, so colour is never needed. */
const MARKS: Record<CreepKind, { color: string; shape: string }> = {
  normal: { color: '#cf9d74', shape: '<circle cx="8" cy="8" r="5"/>' },
  swarm: { color: '#f0806a', shape: '<circle cx="4" cy="5" r="2.2"/><circle cx="12" cy="5" r="2.2"/><circle cx="4" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/>' },
  fast: { color: '#e6c64f', shape: '<path d="M2 2l6 6-6 6V2zM8 2l6 6-6 6V2z"/>' },
  armored: { color: '#a9b8c8', shape: '<path d="M2 2h12v6c0 4-3 6-6 7-3-1-6-3-6-7z"/>' },
  warded: { color: '#6fdcee', shape: '<path fill-rule="evenodd" d="M8 0l7 8-7 8-7-8zM8 5L5.5 8 8 11l2.5-3z"/>' },
  flying: { color: '#f3e8cc', shape: '<path d="M8 6C6 2 3 1 0 2c0 6 3 9 8 11 5-2 8-5 8-11-3-1-6 0-8 4z"/>' },
  boss: { color: '#e08cff', shape: '<path d="M1 14V3l4 4 3-6 3 6 4-4v11z"/>' },
};
const mark = (kind: CreepKind, size: number) =>
  markup(`<svg width="${size}" height="${size}" viewBox="0 0 16 16" fill="${MARKS[kind].color}" aria-hidden="true">${MARKS[kind].shape}</svg>`);

interface Advice { gems: GemType[]; why: string }

function mostArmourLoss(kind: CreepKind) {
  return pct(1 - armorFactor(Math.max(...wavesOf(kind).map(({ wave }) => wave.armor))));
}
const topazTargets = TOWERS.Y1.effects.find((e) => e.k === 'multi')!.targets;

export const ADVICE: Record<CreepKind, { good: Advice[]; poor?: Advice }> = {
  normal: { good: [{ gems: ['D'], why: 'Hard single hits, of the kind hide is weak to.' }, { gems: ['Y'], why: `Sharp too, and hits ${topazTargets} at once.` }] },
  swarm: {
    good: [{ gems: ['R'], why: 'They walk close together, so its splash catches several.' }, { gems: ['Y'], why: `Hits ${topazTargets} at once.` }],
    poor: { gems: ['D'], why: 'One hit at a time is slow work on a crowd.' },
  },
  fast: { good: [{ gems: ['B'], why: 'Slowed creeps stay in range for longer.' }, { gems: ['E'], why: 'Its neighbours get more hits in as they pass.' }] },
  armored: {
    good: [{ gems: ['P'], why: 'Strips armour, so every tower hits harder.' }, { gems: ['G'], why: 'Poison ignores armour.' }],
    poor: { gems: ['D', 'Q'], why: `Without amethyst, armour blocks up to ${mostArmourLoss('armored')} of their hits.` },
  },
  warded: {
    good: [{ gems: ['R'], why: 'Slime is weak to fire, and splash is not magic.' }, { gems: ['D', 'Y'], why: 'Their hits are not magic, so nothing is resisted.' }],
    poor: { gems: ['G'], why: `Loses ${pct(wavesOf('warded')[0].wave.magic)} of its poison damage.` },
  },
  flying: {
    good: [{ gems: ['Y'], why: `Hits ${topazTargets} at once as they pass.` }, { gems: ['B'], why: 'Slowed flyers stay over your towers for longer.' }],
    poor: { gems: ['R'], why: 'They fly spread out, so splash seldom finds a second one.' },
  },
  boss: {
    good: [{ gems: ['D'], why: 'Hard single hits, of the kind hide is weak to.' }, { gems: ['P'], why: 'Strips its armour for every other tower.' }],
    poor: { gems: ['B'], why: `It feels only ${pct(BOSS_CONTROL)} of a slow.` },
  },
};

interface Trait { name: string; of: (w: Wave) => number; show: (v: number) => string; unit?: string }
const TRAITS: Trait[] = [
  { name: 'Speed', of: (w) => w.speed, show: (v) => v.toFixed(1), unit: 'cells/s' },
  { name: 'Armour', of: (w) => w.armor, show: String },
  { name: 'Magic resistance', of: (w) => w.magic, show: pct },
  { name: 'Creeps in a wave', of: (w) => w.count, show: String },
  { name: 'Vault damage per leak', of: (w) => w.leak, show: String },
];

function traitRow({ name, of, show, unit }: Trait, kind: CreepKind) {
  const values = wavesOf(kind).map(({ wave }) => of(wave));
  const low = Math.min(...values), high = Math.max(...values), top = Math.max(...WAVES.map(of));
  const text = show(low) === show(high) ? show(low) : `${show(low)}–${show(high)}`;
  return h('div', {},
    h('dt', {}, name), h('dd', {}, text, unit && h('small', {}, ` ${unit}`)),
    h('span', { class: 'bar', 'aria-hidden': 'true', style: `--low:${(low / top) * 100}%;--high:${(high / top) * 100}%` }));
}

function advice({ gems, why }: Advice, label?: string) {
  return h('li', { class: label && 'poor' },
    h('span', { class: 'gems' }, ...gems.map((g) => markup(towerIcon(`${g}1`, 20)))),
    h('span', {}, h('b', {}, label ? `${label}: ` : '', gems.map((g) => GEM_NAMES[g]).join(', ')), ` ${why}`));
}

function matchRow(label: string, attack: AttackType, factor: number) {
  const gems = GEM_TYPES.filter((g) => ATTACK_OF[g] === attack), change = Math.round((factor - 1) * 100);
  return h('li', {}, h('span', { class: 'dim' }, label), h('b', {}, ATTACK_NAMES[attack]),
    h('span', { class: 'gems', role: 'img', 'aria-label': gems.map((g) => GEM_NAMES[g]).join(', ') }, ...gems.map((g) => markup(towerIcon(`${g}1`, 20)))),
    h('span', { class: factor > 1 ? 'more' : 'less' }, `${change > 0 ? '+' : '−'}${Math.abs(change)}%`));
}

function armour(kind: CreepKind) {
  const { weak, resists } = matchOf(kind);
  return h('ul', { class: 'match' }, h('li', {}, h('span', { class: 'dim' }, 'Armour type'), h('b', {}, ARMOR_NAMES[ARMOR_OF[kind]])),
    weak && matchRow('Weak to', weak, WEAK), resists && matchRow('Resists', resists, RESIST));
}

/** Not a wave of its own, so it stands apart from the others. */
function colossus() {
  const { name, hint } = KIND_INFO.test;
  return h('article', { class: 'colossus', 'aria-label': name }, h('div', { class: 'about' },
    h('h3', {}, name), h('p', {}, hint),
    h('p', {}, `${ARMOR_NAMES[ARMOR_OF.test]} treats all attack types alike, and the colossus is the same on every difficulty.`),
    h('p', { class: 'waves' }, `Damage tests, right after waves ${TESTS.join(', ')}`)));
}

function entry(kind: CreepKind, portrait: HTMLCanvasElement, currentWave?: number) {
  const { name, hint } = KIND_INFO[kind], { good, poor } = ADVICE[kind];
  const waves = wavesOf(kind).flatMap(({ n }, i) => [i > 0 && ', ', n === currentWave ? h('strong', {}, `${n} (now)`) : n]);
  return h('article', { 'aria-label': name },
    portrait,
    h('div', { class: 'about' },
      h('h3', {}, mark(kind, 16), name),
      h('p', {}, hint),
      armour(kind),
      h('ul', {}, ...good.map((a) => advice(a)), poor && advice(poor, 'Less use')),
      h('p', { class: 'waves' }, 'Waves ', ...waves)),
    h('dl', {}, ...TRAITS.map((t) => traitRow(t, kind))));
}

const describeWave = (n: number, currentWave?: number) => {
  const w = WAVES[n - 1];
  return `Wave ${n}${n === currentWave ? ' (now)' : ''}: ${KIND_INFO[w.kind].name}, ${w.count} × ${whole(w.hp)} HP, ${w.armor} armour, ${w.bounty} gold each`;
};

function timeline(currentWave?: number) {
  let selected = Math.min(Math.max(currentWave ?? 1, 1), WAVES.length);
  const readout = h('p', { class: 'readout', 'aria-hidden': 'true' });
  const show = (n: number) => { readout.textContent = describeWave(n, currentWave); };
  const select = (n: number) => {
    cells[selected - 1].tabIndex = -1;
    cells[selected - 1].setAttribute('aria-selected', 'false');
    selected = n;
    cells[n - 1].tabIndex = 0;
    cells[n - 1].setAttribute('aria-selected', 'true');
    show(n);
  };
  const cells = WAVES.map((wave, i) => h('div', {
    role: 'option', tabindex: -1, 'aria-selected': 'false', 'aria-label': describeWave(i + 1, currentWave),
    'aria-current': i + 1 === currentWave && 'step', style: `--kind:${MARKS[wave.kind].color}`,
    onpointerenter: () => show(i + 1), onfocus: () => select(i + 1), onclick: () => cells[i].focus(),
  }, mark(wave.kind, 14), h('span', {}, i + 1)));
  const strip = h('div', { class: 'strip', role: 'listbox', 'aria-label': 'All waves', 'aria-orientation': 'horizontal', onpointerleave: () => show(selected) }, ...cells);
  strip.addEventListener('keydown', (e) => {
    const columns = getComputedStyle(strip).gridTemplateColumns.split(' ').length;
    const goal = {
      ArrowRight: selected + 1, ArrowLeft: selected - 1, ArrowDown: selected + columns, ArrowUp: selected - columns, Home: 1, End: WAVES.length,
    }[e.key];
    if (goal === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    cells[goal - 1]?.focus();
  });
  select(selected);
  return h('section', { class: 'timeline' },
    strip, readout,
    h('ul', { class: 'key', 'aria-label': 'Marks' }, ...KINDS.map((k) => h('li', {}, mark(k, 12), KIND_INFO[k].name))));
}

const PORTRAIT = 264, PLAIN = new THREE.Color(1, 1, 1);

/** Browsers allow only a few WebGL contexts, so one renderer draws every creep and copies it to plain canvases. */
class Portraits {
  readonly canvases = new Map<CreepKind, HTMLCanvasElement>();
  private readonly renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(28, 1, 0.1, 20);
  private readonly models = new Map<CreepKind, { root: THREE.Group; herd: Herd }>();
  private readonly visible = new Set<Element>();
  private readonly observer = new IntersectionObserver((entries) => {
    for (const e of entries) this.visible[e.isIntersecting ? 'add' : 'delete'](e.target);
  });
  private frame = 0;

  constructor() {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(PORTRAIT, PORTRAIT, false);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    const sun = new THREE.DirectionalLight('#ffe2b0', 3);
    sun.position.set(2, 4, 3);
    this.scene.add(sun, new THREE.HemisphereLight('#a9cfe0', '#2c3a2a', 1.4));
    this.camera.position.set(0, 1.9, 4.6);
    this.camera.lookAt(0, 0, 0);
    for (const kind of KINDS) this.add(kind);
  }

  private add(kind: CreepKind) {
    const root = new THREE.Group(), herd = new Herd(kind, 1, root), { center, radius } = herd.creature.bounds;
    root.scale.setScalar((kind === 'boss' ? 1.6 : 1.35) / radius);
    herd.pool.mesh.position.copy(center).negate();
    root.visible = false;
    this.scene.add(root);
    this.models.set(kind, { root, herd });
    const canvas = h('canvas', { width: PORTRAIT, height: PORTRAIT, 'aria-hidden': 'true' });
    this.canvases.set(kind, canvas);
    this.observer.observe(canvas);
  }

  start() {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const kind of KINDS) this.draw(kind, 0);
      return;
    }
    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop);
      for (const kind of KINDS) if (this.visible.has(this.canvases.get(kind)!)) this.draw(kind, now / 1000);
    };
    this.frame = requestAnimationFrame(loop);
  }

  private draw(kind: CreepKind, time: number) {
    const { root, herd } = this.models.get(kind)!, context = this.canvases.get(kind)!.getContext('2d')!;
    root.rotation.y = -0.7 + time * 0.5;
    herd.begin();
    herd.walk(new THREE.Matrix4(), time * 1.1, PLAIN);
    herd.end();
    root.visible = true;
    this.renderer.render(this.scene, this.camera);
    root.visible = false;
    context.clearRect(0, 0, PORTRAIT, PORTRAIT);
    context.drawImage(this.renderer.domElement, 0, 0, PORTRAIT, PORTRAIT);
  }

  dispose() {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}

export function openBestiary(currentWave?: number): () => void {
  const portraits = new Portraits();
  const page = h('div', { class: 'bestiary' },
    timeline(currentWave),
    // Focusable, so that the keyboard can scroll it.
    h('section', { class: 'kinds', role: 'region', 'aria-label': 'Creeps', tabindex: 0 },
      h('p', { class: 'note' }, 'Numbers are for Normal. Armour weakens hits. The armour type adds to that or takes away, but only for hits. Magic resistance weakens poison, burn and lightning. Bars share one scale; the pale part is growth from a creep’s first wave to its last.'),
      ...KINDS.map((kind) => entry(kind, portraits.canvases.get(kind)!, currentWave)), colossus()));
  const close = openPage('Bestiary', page, { width: '1000px', onClose: () => portraits.dispose() });
  portraits.start();
  return close;
}

import { BOSS_CONTROL, killBonus, MAX_MVP, MAX_SLOW, MVP_AURA, MVP_DAMAGE, TICK, type Point } from '../data/balance';
import { attackOf, FINAL_COATS, typeFactor, type ArmorType } from '../data/armor';
import { LONE, PLAIN, type Perks } from '../data/relics';
import { slateDef } from '../data/slates';
import { TOWERS, type AuraStat, type CurseStat, type Effect, type TowerDef } from '../data/towers';
import { PACKRAT, type CreepKind, type Wave } from '../data/waves';
import type { Track } from './grid';
import { boardOf } from './makeBoard';
import { perksOf } from './relics';
import { hypot, power } from './exact';
import { earn } from './seats';
import { random, type GameState, type Slate, type Tower } from './state';
import { count } from './tally';

type Of<K extends Effect['k']> = Extract<Effect, { k: K }>;
const find = <K extends Effect['k']>(def: TowerDef, k: K) => def.effects.find((e) => e.k === k) as Of<K> | undefined;
const all = <K extends Effect['k']>(def: TowerDef, k: K) => def.effects.filter((e) => e.k === k) as Of<K>[];

interface Timed { value: number; left: number }
const DEBUFF_TIME = 3;
const POISON_TIME = 5;
const SHOT_SPEED = 14;
const HOLD_REST = 8;

export interface Creep {
  id: number;
  kind: CreepKind;
  hp: number;
  maxHp: number;
  speed: number;
  armor: number;
  magic: number;
  bounty: number;
  leak: number;
  air: boolean;
  dist: number;
  /** Times it has started over. */
  lap: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  slow: Timed;
  shred: Timed;
  poison: Timed & { by: Fighter | null };
  stun: number;
  coat: ArmorType;
  gilded: boolean;
  /** Time until a hold slate can catch it again. */
  free: number;
  /** From auras, worked out every tick. */
  curse: Record<CurseStat, number>;
  gone: boolean;
}

/** A tower with its auras applied. The maze is fixed during a wave, so this is worked out once. */
export interface Fighter {
  tower: Tower;
  def: TowerDef;
  damage: number;
  /** Multiplier on all damage, from auras and MVP stacks. */
  boost: number;
  /** The same for poison, burn and lightning. */
  magic: number;
  interval: number;
  range: number;
  crits: { chance: number; mult: number }[];
}

export interface Shot { from: Fighter; to: Creep; left: number; time: number }

export type CombatEvent =
  | { type: 'shot'; tower: Tower }
  | { type: 'hit'; x: number; y: number; air: boolean; kind: string; crit: boolean; damage: number }
  | { type: 'bolt'; points: (Point & { air: boolean })[] }
  | { type: 'death'; creep: Creep; gold: number; lucky: boolean }
  | { type: 'shed'; creep: Creep }
  | { type: 'mend' }
  | { type: 'leak'; damage: number; again: boolean };

const HUGE: readonly CreepKind[] = ['boss', 'final', 'test', 'packrat'];
/** Speed the last boss gains with every coat it sheds. */
const FURY = 1.2;

/** Share of slow and stun a creep feels. */
export const isHuge = (c: Creep) => HUGE.includes(c.kind);
const control = (c: Creep) => (isHuge(c) ? BOSS_CONTROL : 1);
const distance = (a: Point, b: Point) => hypot(a.x - b.x, a.y - b.y);

/** Strongest aura of each kind wins; auras of one kind do not add up. */
export function buildFighters(towers: readonly Tower[], slates: readonly Slate[] = [], perks: Perks = PLAIN): Fighter[] {
  const sources = [...towers.map((t) => ({ at: t, def: TOWERS[t.kind] })), ...slates.map((o) => ({ at: o, def: slateDef(o.kind, o.power) }))];
  const best = (t: Tower, stat: AuraStat) => {
    let amount = 0;
    for (const { at, def } of sources)
      for (const e of all(def, 'aura'))
        if (e.stat === stat && distance(at, t) <= e.radius) amount = Math.max(amount, e.amount);
    return amount;
  };
  const isLone = (t: Tower) => !towers.some((o) => o !== t && distance(o, t) <= LONE);
  return towers.map((tower) => {
    const def = TOWERS[tower.kind];
    const nearMaster = towers.some((o) => o !== tower && o.mvp >= MAX_MVP && distance(o, tower) <= MVP_AURA.radius);
    const crits = all(def, 'crit').map(({ chance, mult }) => ({ chance, mult }));
    const critAura = best(tower, 'crit');
    if (critAura > 0) crits.push({ chance: critAura, mult: 2 });
    const boost = 1 + best(tower, 'damage') + tower.mvp * MVP_DAMAGE + killBonus(tower.kills) * perks.kills + (nearMaster ? MVP_AURA.amount : 0);
    const place = perks.lone === 0 ? 1 : isLone(tower) ? 1 + perks.lone : perks.crowd;
    return {
      tower, def, crits, boost,
      magic: boost * place * perks.magic,
      damage: def.damage * boost * place * perks.hits,
      interval: def.rate / (1 + best(tower, 'speed')) / perks.haste,
      range: def.range + best(tower, 'range') + perks.range,
    };
  });
}

const stun = (c: Creep, time: number) => { c.stun = Math.max(c.stun, time * control(c)); };

function poison(c: Creep, dps: number, by: Fighter) {
  if (strengthen(c.poison, dps, POISON_TIME)) c.poison.by = by;
}

const slateFighter = (tower: Slate, { magic }: Perks): Fighter =>
  ({ tower, def: slateDef(tower.kind, tower.power), damage: 0, boost: 1, magic, interval: 1, range: 0, crits: [] });

/** Physical damage multiplier. Armour below zero adds damage, up to double. */
export const armorFactor = (armor: number) => (armor >= 0 ? 1 / (1 + 0.06 * armor) : 2 - power(0.94, -armor));

/** What a creep has left of speed, armour and resistance after all that was done to it. */
export const slowNow = (c: Creep) => Math.min(MAX_SLOW, Math.max(c.slow.value, c.curse.slow)) * control(c);
export const speedNow = (c: Creep) => (c.stun > 0 ? 0 : c.speed * (1 - slowNow(c)));
export const armorNow = (c: Creep) => c.armor - c.shred.value - c.curse.armor;
export const magicNow = (c: Pick<Creep, 'magic' | 'curse'>) => Math.max(-0.5, c.magic - c.curse.magic);
export const magicDamage = (f: Fighter, c: Pick<Creep, 'magic' | 'curse' | 'coat'>, damage: number) =>
  damage * f.magic * typeFactor(attackOf(f.def), c.coat) * (1 - magicNow(c));

/** Seconds until the first attackers come, so that not everybody enters at once. */
const RAID_GAP = 1.4;

/** One running wave. It writes kills, gold and castle damage straight to the game state. */
export class Combat {
  readonly creeps: Creep[] = [];
  readonly shots: Shot[] = [];
  readonly fighters: Fighter[];
  readonly events: CombatEvent[] = [];
  /** Game time since the wave began. */
  seconds = 0;
  private spawned = 0;
  private readonly troops: { wave: Wave; left: number; wait: number }[];
  private readonly cursers: Fighter[];
  private readonly burners: Fighter[];
  private readonly traps: Fighter[];
  private readonly sky: Track;
  /** Damage dealt to a colossus. */
  testScore = 0;
  /** When the colossus died, in seconds since it came. */
  testTime: number | null = null;

  constructor(private readonly state: GameState, readonly wave: Wave, readonly ground: Track, raids: readonly Wave[] = []) {
    this.troops = [wave, ...raids].map((w, i) => ({ wave: w, left: w.count, wait: i * RAID_GAP }));
    const perks = perksOf(state);
    this.fighters = buildFighters(state.towers, state.slates, perks);
    this.sky = boardOf(state).air;
    this.traps = state.slates.map((o) => slateFighter(o, perks));
    const all = [...this.fighters, ...this.traps];
    this.cursers = all.filter((f) => find(f.def, 'curse'));
    this.burners = all.filter((f) => find(f.def, 'burn'));
    for (const t of [...state.towers, ...state.slates]) { t.waveDamage = 0; t.cooldown = 0; }
  }

  private get waiting() { return this.troops.reduce((sum, t) => sum + t.left, 0); }
  get done() { return this.waiting === 0 && this.creeps.length === 0; }
  get remaining() { return this.waiting + this.creeps.length; }
  /** Creatures that came or will come, attacks included. */
  get size() { return this.waiting + this.spawned; }

  tick() {
    this.seconds += TICK;
    this.spawn();
    for (const c of this.creeps) this.move(c);
    for (const f of this.burners) this.burn(f);
    for (const f of this.traps) this.spring(f);
    for (const f of this.fighters) this.attack(f);
    this.landShots();
    for (const c of this.creeps) this.suffer(c);
    this.sweep();
  }

  private spawn() {
    for (const t of this.troops) {
      t.wait -= TICK;
      if (t.left === 0 || t.wait > 0) continue;
      t.wait = t.wave.gap;
      t.left--;
      this.enter(t.wave);
    }
  }

  private enter(w: Wave) {
    const air = w.kind === 'flying';
    this.creeps.push({
      id: this.spawned++, kind: w.kind, hp: w.hp, maxHp: w.hp, speed: w.speed, armor: w.armor, magic: w.magic,
      bounty: w.bounty, leak: w.leak, air, dist: 0, lap: 0, ...(air ? this.sky : this.ground).at(0),
      slow: { value: 0, left: 0 }, shred: { value: 0, left: 0 }, poison: { value: 0, left: 0, by: null }, stun: 0, free: 0, coat: w.coat, gilded: w.gilded,
      curse: { slow: 0, armor: 0, magic: 0 }, gone: false,
    });
  }

  private move(c: Creep) {
    this.applyCurses(c);
    if (c.stun > 0) { c.stun -= TICK; return; }
    c.dist += speedNow(c) * TICK;
    const track = c.air ? this.sky : this.ground;
    Object.assign(c, track.at(c.dist));
    if (c.dist < track.length) return;
    if (c.kind === 'packrat') this.startOver(c);
    else c.gone = true;
    if (c.kind !== 'test') this.raid(c);
  }

  private raid(c: Creep) {
    this.state.castle = Math.max(0, this.state.castle - c.leak);
    this.state.leaks++;
    count(this.state.tally.leaks, c.kind);
    this.events.push({ type: 'leak', damage: c.leak, again: !c.gone });
  }

  private startOver(c: Creep) {
    c.lap++;
    c.dist = 0;
    Object.assign(c, this.ground.at(0));
    c.armor -= PACKRAT.wear;
    if (c.lap <= PACKRAT.heals) c.hp = Math.min(c.maxHp, c.hp + c.maxHp * PACKRAT.heal);
  }

  private applyCurses(c: Creep) {
    c.curse.slow = c.curse.armor = c.curse.magic = 0;
    for (const f of this.cursers)
      for (const e of all(f.def, 'curse'))
        if ((c.air || !e.airOnly) && distance(f.tower, c) <= e.radius) c.curse[e.stat] = Math.max(c.curse[e.stat], e.amount);
  }

  private burn(f: Fighter) {
    const { dps, radius } = find(f.def, 'burn')!;
    for (const c of this.creeps) if (distance(f.tower, c) <= radius) this.hurtMagic(f, c, dps * TICK);
  }

  /** Slates act on whoever walks over them. */
  private spring(f: Fighter) {
    const spores = find(f.def, 'spores'), hold = find(f.def, 'hold');
    if (spores) for (const c of this.walkersOver(f, spores.radius)) poison(c, spores.dps, f);
    if (hold) for (const c of this.walkersOver(f, hold.radius)) if (c.free <= 0) { c.free = HOLD_REST; stun(c, hold.time); }
  }

  private walkersOver(f: Fighter, radius: number) {
    return this.creeps.filter((c) => !c.air && !c.gone && distance(f.tower, c) <= radius);
  }

  private attack(f: Fighter) {
    if (f.def.damage === 0) return;
    f.tower.cooldown -= TICK;
    if (f.tower.cooldown > 0) return;
    const targets = this.creeps.filter((c) => !c.gone && distance(f.tower, c) <= f.range);
    if (targets.length === 0) { f.tower.cooldown = 0; return; }
    targets.sort((a, b) => b.dist - a.dist);
    // Carry the overshoot, so fast attackers are not rounded to whole ticks.
    f.tower.cooldown += f.interval;
    for (const to of targets.slice(0, find(f.def, 'multi')?.targets ?? 1)) {
      const time = Math.max(TICK, distance(f.tower, to) / SHOT_SPEED);
      this.shots.push({ from: f, to, left: time, time });
    }
    this.events.push({ type: 'shot', tower: f.tower });
  }

  private landShots() {
    let kept = 0;
    for (const shot of this.shots) {
      shot.left -= TICK;
      if (shot.left > 0) this.shots[kept++] = shot;
      else if (!shot.to.gone) this.land(shot);
    }
    this.shots.length = kept;
  }

  private land({ from: f, to }: Shot) {
    let mult = 1;
    for (const c of f.crits) if (random(this.state) < c.chance) mult = Math.max(mult, c.mult);
    const crit = mult > 1;
    if (to.air) mult *= find(f.def, 'airBonus')?.mult ?? 1;
    const damage = f.damage * mult;
    this.debuff(f, to);
    this.hurtPhysical(f, to, damage);
    this.events.push({ type: 'hit', x: to.x, y: to.y, air: to.air, kind: f.def.id, crit, damage });
    const cleave = find(f.def, 'cleave');
    if (cleave) for (const c of this.near(to, cleave.radius)) this.hurtPhysical(f, c, damage * cleave.pct);
    this.tryChain(f, to);
  }

  private debuff(f: Fighter, c: Creep) {
    for (const e of f.def.effects) this.applyDebuff(e, f, c);
  }

  private applyDebuff(e: Effect, f: Fighter, c: Creep) {
    switch (e.k) {
      case 'slow':
        for (const t of e.splash ? [c, ...this.near(c, e.splash)] : [c]) strengthen(t.slow, e.pct, DEBUFF_TIME);
        break;
      case 'armor': strengthen(c.shred, e.amount, DEBUFF_TIME); break;
      case 'poison': poison(c, e.dps, f); break;
      case 'stun': if (random(this.state) < e.chance) stun(c, e.time); break;
    }
  }

  private near(c: Creep, radius: number) {
    return this.creeps.filter((o) => o !== c && !o.gone && o.air === c.air && distance(o, c) <= radius);
  }

  private tryChain(f: Fighter, first: Creep) {
    const chain = find(f.def, 'chain');
    if (!chain || random(this.state) >= chain.chance) return;
    const struck = [first];
    while (struck.length < chain.targets) {
      const last = struck[struck.length - 1];
      const next = this.creeps.find((c) => !c.gone && !struck.includes(c) && distance(c, last) <= 4);
      if (!next) break;
      struck.push(next);
    }
    for (const c of struck) this.hurtMagic(f, c, chain.damage);
    this.events.push({ type: 'bolt', points: [{ x: f.tower.x, y: f.tower.y, air: false }, ...struck.map(({ x, y, air }) => ({ x, y, air }))] });
  }

  private suffer(c: Creep) {
    c.free -= TICK;
    if (c.poison.left > 0 && c.poison.by) this.hurtMagic(c.poison.by, c, c.poison.value * TICK);
    for (const t of [c.slow, c.shred, c.poison]) {
      t.left -= TICK;
      if (t.left <= 0) t.value = 0;
    }
  }

  private hurtPhysical(f: Fighter, c: Creep, damage: number) {
    this.hurt(f, c, damage * typeFactor(attackOf(f.def), c.coat) * armorFactor(armorNow(c)));
  }

  private hurtMagic(f: Fighter, c: Creep, damage: number) {
    this.hurt(f, c, magicDamage(f, c, damage));
  }

  private hurt(f: Fighter, c: Creep, amount: number) {
    if (c.gone) return;
    const dealt = Math.min(c.hp, amount);
    c.hp -= dealt;
    f.tower.waveDamage += dealt;
    // A test is a measurement: it does not count towards the game's own numbers.
    if (c.kind === 'test') { this.measure(c, dealt); return; }
    f.tower.totalDamage += dealt;
    count(this.state.tally.damage, f.tower.kind, dealt);
    if (c.hp <= 1e-6) this.kill(f, c);
    else if (c.kind === 'final') this.shed(c);
  }

  private measure(c: Creep, dealt: number) {
    this.testScore += dealt;
    if (c.hp > 1e-6) return;
    c.gone = true;
    this.testTime = this.seconds;
    this.events.push({ type: 'death', creep: c, gold: 0, lucky: false });
  }

  /** The last boss changes its coat at every third of its health and shakes off what holds it. */
  private shed(c: Creep) {
    const coat = FINAL_COATS[Math.min(FINAL_COATS.length - 1, Math.floor((1 - c.hp / c.maxHp) * FINAL_COATS.length))];
    if (coat === c.coat) return;
    c.coat = coat;
    c.speed *= FURY;
    c.stun = 0;
    for (const t of [c.slow, c.shred, c.poison]) t.value = t.left = 0;
    this.events.push({ type: 'shed', creep: c });
  }

  private kill(f: Fighter, c: Creep) {
    c.gone = true;
    f.tower.kills++;
    this.state.kills++;
    const greed = find(f.def, 'greed');
    const lucky = greed !== undefined && random(this.state) < greed.chance;
    const gold = c.bounty * (lucky ? greed.mult : 1);
    earn(this.state, gold);
    this.events.push({ type: 'death', creep: c, gold, lucky });
    const mend = find(f.def, 'mend');
    if (!mend || random(this.state) >= mend.chance) return;
    this.state.castle++;
    this.events.push({ type: 'mend' });
  }

  private sweep() {
    let kept = 0;
    for (const c of this.creeps) if (!c.gone) this.creeps[kept++] = c;
    this.creeps.length = kept;
  }
}

/** Refresh a timed debuff unless a stronger one is running. */
function strengthen(t: Timed, value: number, time: number): boolean {
  if (value < t.value) return false;
  t.value = value;
  t.left = time;
  return true;
}

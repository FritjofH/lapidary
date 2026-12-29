import { ARMOR_NAMES, ARMOR_OF, ATTACK_NAMES, ATTACK_OF, FACTORS, FINAL_COATS, matchOf, typeFactor, type ArmorType, type AttackType } from '../data/armor';
import {
  BOSS_CONTROL, CASTLE_HP, DOWNGRADE_COST, GEMS_PER_ROUND, KILL_BONUS, LEVEL_COST, MAX_MVP, MAX_WISH, MVP_AURA, MVP_DAMAGE, ODDS, REPAIR_HP, repairCost, swapCost, SIZE, TESTS, WAYPOINTS, WISH_CHANCE,
  wishCost, type Point,
} from '../data/balance';
import { RAIDS } from '../data/raids';
import { RELIC_CHOICES, RELIC_IDS, RELIC_WAVES, RELICS } from '../data/relics';
import { DIFFICULTIES, DIFFICULTY_ORDER } from '../data/difficulty';
import { isRare, SLATE_GAP, SLATE_KINDS, SLATES, slateCost, type SlateKind } from '../data/slates';
import { GEM_NAMES, GEM_TYPES, QUALITY_NAMES, RECIPES, TOWERS, type GemType } from '../data/towers';
import { GILDED, FINAL_EVERY, KIND_INFO, PACKRAT, WAVES, type CreepKind } from '../data/waves';
import { GEM_COLORS } from '../render/palette';
import { cellIndex, findRoute, pathLength } from '../sim/grid';
import { STONE } from '../sim/state';
import { describeSlate, describeTower } from './describe';
import { h, markup, openPage } from './dom';
import './helpPage.css';
import { towerIcon } from './icons';
import { medalTable } from './medals';
import { relicIcon } from './relicPanel';

type Content = Parameters<typeof h>[2];

const pct = (v: number) => `${Math.round(v * 100)}%`;
const section = (title: string, ...content: Content[]) => h('section', {}, h('h3', {}, title), ...content);
const p = (...content: Content[]) => h('p', {}, ...content);
const b = (text: string) => h('b', {}, text);
const icon = (kind: string, size = 32) => markup(towerIcon(kind, size));

function goal() {
  return section('The goal',
    p(`Creeps walk from the entrance, past ${WAYPOINTS.length - 2} checkpoints in order, to the vault. Each one that gets there damages it. The vault has ${CASTLE_HP} HP. Hold out for ${WAVES.length - 1} waves, then fell ${KIND_INFO.final.name} to win.`));
}

function round() {
  return section('Each round',
    h('ol', {},
      h('li', {}, b(`Place ${GEMS_PER_ROUND[0]} gems.`), ' You see what each one is only once it is down. Misclicked? Undo takes back the last one, once a round, and you place the same gem again.'),
      h('li', {}, b('Keep 1.'), ` The other ${GEMS_PER_ROUND[0] - 1} turn to stone. Stones do not attack, but they do block the way.`),
      h('li', {}, b('Fight the wave.'), ' Your kept gems attack by themselves. Every kill pays gold.')),
    p('Between waves you can remove a stone that is in your way, for free.'));
}

function sum(parts: string[], out: string) {
  const names = `${parts.map((k) => TOWERS[k].name).join(' + ')} = ${TOWERS[out].name}`;
  return h('figure', { class: 'sum' },
    h('div', { 'aria-hidden': 'true' }, ...parts.flatMap((k, i) => [i > 0 && '+', icon(k)]), '=', icon(out, 40)),
    h('figcaption', {}, names));
}

function merging() {
  return section('Merge identical gems',
    p(`Did you place 2 of the same type and quality this round? Merge them into one gem a quality higher. With 4, it goes up two. The merged gem is the one you keep, and the rest turn to stone. ${QUALITY_NAMES[5]} is the highest quality.`),
    h('div', { class: 'sums' }, sum(['B1', 'B1'], 'B2'), sum(['B1', 'B1', 'B1', 'B1'], 'B3')));
}

function recipes() {
  const { in: parts, out } = RECIPES[0];
  return section('Combine different gems',
    p('Recipes turn certain gems into a stronger special tower. There are two ways to make one:'),
    h('ul', {},
      h('li', {}, b('From this round’s gems.'), ' The special tower is then the one you keep.'),
      h('li', {}, b('From gems you kept earlier.'), ' Do this at any time between waves. It does not use up your pick for the round.')),
    p(b('The two do not mix:'), ' a new gem cannot join gems you already kept. The tower appears on the gem you select, and the other parts turn to stone.'),
    h('div', { class: 'sums' }, sum(parts, out)));
}

/** Stones (#), gems (their letter) and the checkpoint (o). */
const SPIRAL = [
  '#########',
  '........#',
  '####Q##.#',
  '#.....#.#',
  '#.#.o.R.#',
  '#.#...#.#',
  '#.##B##.#',
  '#.......#',
  '#########',
];
const REACH = (SPIRAL.length - 1) / 2;
const SPIRAL_CENTRE = WAYPOINTS[2];

/** Builds the spiral on an empty board and asks the game for the real walk, so the picture cannot lie. */
function walkSpiral() {
  const empty = new Array<number>(SIZE * SIZE).fill(0), cells = empty.slice();
  const left = SPIRAL_CENTRE.x - REACH, top = SPIRAL_CENTRE.y - REACH;
  SPIRAL.forEach((row, y) => [...row].forEach((c, x) => { if (c !== '.' && c !== 'o') cells[cellIndex(left + x, top + y)] = STONE; }));
  const route = findRoute(cells)!, extra = Math.round(pathLength(route) - pathLength(findRoute(empty)!));
  const walk = route.map((at) => ({ x: at.x - left, y: at.y - top }));
  const within = ({ x, y }: Point) => x >= 0 && y >= 0 && x < SPIRAL.length && y < SPIRAL.length;
  const middle = walk.findIndex(({ x, y }) => x === REACH && y === REACH);
  const start = walk.findIndex(within), end = walk.findIndex((at, i) => i > middle && !within(at));
  return { extra, wayIn: walk.slice(start - 1, middle + 1), wayOut: walk.slice(middle, end + 1) };
}

function spiralTile(c: string, x: number, y: number) {
  if (c === '.') return '';
  if (c === 'o') return `<circle cx="${x}" cy="${y}" r=".42" fill="none" stroke="var(--text)" stroke-width=".12"/>`;
  const stone = `<rect x="${x - 0.46}" y="${y - 0.46}" width=".92" height=".92" rx=".15" fill="#46574f"/>`;
  return c === '#' ? stone : `${stone}<path d="M${x} ${y - 0.36}l.3.36-.3.36-.3-.36z" fill="${GEM_COLORS[c as GemType]}"/>`;
}

function maze() {
  const { extra, wayIn, wayOut } = walkSpiral();
  // In and out use the same corridor, so shift them apart, off every direction it runs in.
  const line = (points: Point[], shift: number) => points.map(({ x, y }) => `${x + shift},${y - shift}`).join(' ');
  const tiles = SPIRAL.flatMap((row, y) => [...row].map((c, x) => spiralTile(c, x, y))).join('');
  const arrow = (id: string, color: string) =>
    `<marker id="${id}" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0l6 3-6 3z" fill="${color}"/></marker>`;
  const drawing = markup(`<svg viewBox="-1.6 -1.6 10.7 10.7" role="img" aria-label="A spiral of stones around a checkpoint. The path winds in to the middle and back out through the same corridor.">
    <defs>${arrow('help-in', 'var(--brass)')}${arrow('help-out', '#6fdcee')}</defs>${tiles}
    <g fill="none" stroke-width=".13" stroke-linejoin="round">
      <polyline points="${line(wayIn, -0.15)}" stroke="var(--brass)" marker-end="url(#help-in)"/>
      <polyline points="${line(wayOut, 0.15)}" stroke="#6fdcee" stroke-dasharray=".3 .2" marker-end="url(#help-out)"/>
    </g></svg>`);
  return section('Build a maze',
    h('div', { class: 'maze' },
      h('div', {},
        p('Creeps take the shortest open way to the next checkpoint. Gems and stones block it, so the longer you make the walk, the more hits your gems get in. You can never close the path completely.'),
        p(b('Try a spiral around a checkpoint.'), ' Creeps must reach the middle and come out again, so they walk the same corridor twice, past the same gems.'),
        p(`The one shown makes the walk ${extra} cells longer. Start with a small wall and add to it every round.`)),
      h('figure', {}, drawing,
        h('figcaption', {}, h('span', { class: 'in' }, 'Way in'), h('span', { class: 'out' }, 'Way out')))));
}

function odds() {
  const share = (v: number) => (v > 0 ? `${v}%` : h('span', { class: 'none', 'aria-label': 'none' }, '–'));
  return section('Better odds',
    p(`All ${GEM_TYPES.length} types are equally likely. Quality depends on your odds level, which you raise with gold at any time, even during a wave.`),
    h('table', {},
      h('thead', {}, h('tr', {}, ...['Level', 'Gold', ...QUALITY_NAMES.slice(0, ODDS[0].length)].map((name) => h('th', { scope: 'col' }, h('span', {}, name))))),
      h('tbody', {}, ...ODDS.map((row, i) => h('tr', {},
        h('th', { scope: 'row' }, i + 1), h('td', {}, i === 0 ? 'Start' : LEVEL_COST[i - 1].toLocaleString('en-GB')), ...row.map((v) => h('td', {}, share(v))))))),
    p(`${QUALITY_NAMES[5]} gems never turn up by themselves. You can only merge your way to one.`));
}

function killBonuses() {
  return section('Kills',
    p(`Every ${KILL_BONUS.every} kills make a tower deal ${pct(KILL_BONUS.amount)} more damage from the next wave on, up to ${pct(KILL_BONUS.most)} with ${Math.round(KILL_BONUS.most / KILL_BONUS.amount) * KILL_BONUS.every} kills. A special tower starts with the kills of all the gems it was made from. Slates count their kills, but do not grow.`));
}

function mvp() {
  return section('MVP stacks',
    p(`After each wave, the tower that dealt the most damage earns an MVP stack. Each stack adds ${pct(MVP_DAMAGE)} to all its damage. With ${MAX_MVP} stacks, the most a tower can have, it also gives other towers within ${MVP_AURA.radius} cells ${pct(MVP_AURA.amount)} more damage.`),
    p('A special tower takes over the highest stack among the gems it was made from.'));
}

const wavesOf = (kind: CreepKind) => WAVES.flatMap((w, i) => (w.kind === kind ? [i + 1] : []));

function special() {
  const flying = wavesOf('flying'), bosses = wavesOf('boss'), { leak } = WAVES[bosses[0] - 1];
  return section('Special waves',
    p('Click the name of the wave at the top left, or press O, to see its health, speed and armour, what hurts it most, and which waves come next. Click a creature, or press J, to see its own health and what your towers did to it.'),
    p(b(`${KIND_INFO.flying.name} fly over the maze`), ` in straight lines from checkpoint to checkpoint. They first come in wave ${flying[0]}. Every gem can hit them, so keep some close to those lines.`),
    p(b(`A ${KIND_INFO.boss.name} comes alone`), ` in waves ${bosses.join(', ')}. It feels only ${pct(BOSS_CONTROL)} of slows and stuns, and costs the vault ${leak} HP if it gets through.`),
    p(b(`Every ${GILDED.every}th wave is gilded.`), ` Its creeps have ${pct(GILDED.hp - 1)} more health and carry ${GILDED.bounty} times the gold. Their gilt coat replaces their usual armour type.`),
    p(b(`${KIND_INFO.packrat.name} follows wave ${PACKRAT.after}`), ` at once. ${KIND_INFO.packrat.hint} Each raid costs the vault ${PACKRAT.leak}. It heals a little on its first ${PACKRAT.heals} laps, and loses armour on every one.`),
    p(b(`${KIND_INFO.final.name} comes last,`), ` in wave ${WAVES.length}. Its armour type goes from ${FINAL_COATS.map((c) => ARMOR_NAMES[c].toLowerCase()).join(' to ')} as it loses health. With each change it shakes off slows and poison, and speeds up. If it reaches the vault, the game is lost.`));
}

function difficulty() {
  return section('Difficulty',
    p('You choose it when you start a new game, and it stays the same to the end.'),
    h('ul', {}, ...DIFFICULTY_ORDER.map((d) => h('li', {}, b(`${DIFFICULTIES[d].name}.`), ` ${DIFFICULTIES[d].hint}`))));
}

function goldUses() {
  return section('What gold is for',
    h('ul', {},
      h('li', {}, b('Better odds.'), ` ${LEVEL_COST[0]} gold for level 2, and more for each level after that.`),
      h('li', {}, b('A wish.'), ` Before the first gem of a round, name a gem type, or a slate to get its gems. The wish decides ${pct(WISH_CHANCE[0])} of that round's gems, on average. You can strengthen it to ${WISH_CHANCE.slice(1).map(pct).join(' and then ')}; at its strongest, those gems are also one quality better. The ${MAX_WISH} steps cost ${WISH_CHANCE.map((_, i) => wishCost(1, i + 1)).join(', ')} gold in wave 1, and more in later waves.`),
      h('li', {}, b('A downgrade.'), ` Make one of the new gems a quality lower before you choose, to fit a recipe or a merge. ${DOWNGRADE_COST} gold.`),
      h('li', {}, b('A repair.'), ` Gives the vault ${REPAIR_HP} HP back, between waves. ${repairCost(0)} gold, and ${repairCost(1) - repairCost(0)} more each time.`),
      h('li', {}, b('A swap.'), ` Two towers you have kept trade places, between waves. ${swapCost(0)} gold, and ${swapCost(1) - swapCost(0)} more each time.`),
      h('li', {}, b('Slates.'), ' See below.')));
}

function slateItem(kind: SlateKind) {
  const { name, gems } = SLATES[kind], best = ODDS[0].length;
  return h('li', {}, icon(kind, 40),
    h('div', {}, h('h4', {}, name, isRare(kind) && h('small', {}, ' Rare')), p(...gems.map((g) => icon(`${g}1`, 18)), ` ${gems.map((g) => GEM_NAMES[g]).join(' + ')}`),
      p(b('Weakest'), ` ${describeSlate(kind, gems.length).join('. ')}.`), p(b('Strongest'), ` ${describeSlate(kind, gems.length * best).join('. ')}.`)));
}

function slates() {
  return section('Slates',
    p('A slate is a flat stone that lies on the path. Most work on creeps that come near; some help the towers around them. It does not block the way, and nothing can be built on it. Once you have chosen a gem, the gems you did not keep or use can become a slate, until the wave starts. Most need two gems, and the rare ones need three.'),
    p(`The first costs ${slateCost(0)} gold, and each one you own adds ${slateCost(1) - slateCost(0)}. Slates must lie at least ${SLATE_GAP} cells apart. You can move them for free between waves. Better gems make a stronger slate; here is each at its weakest and with ${QUALITY_NAMES[ODDS[0].length - 1].toLowerCase()} gems.`),
    h('ul', { class: 'gems' }, ...SLATE_KINDS.map(slateItem)));
}

const ATTACKS = Object.keys(ATTACK_NAMES) as AttackType[];
const gemsOf = (attack: AttackType) => GEM_TYPES.filter((g) => ATTACK_OF[g] === attack);
const wearers = (armor: ArmorType) => (Object.keys(ARMOR_OF) as CreepKind[]).filter((kind) => kind !== 'final' && ARMOR_OF[kind] === armor).map((kind) => KIND_INFO[kind].name).join(', ');

function factorCell(attack: AttackType, armor: ArmorType) {
  const factor = typeFactor(attack, armor), change = Math.round((factor - 1) * 100);
  const rank = (Object.keys(FACTORS) as (keyof typeof FACTORS)[]).find((k) => FACTORS[k] === factor);
  return h('td', { class: rank }, change === 0 ? '·' : `${change > 0 ? '+' : '−'}${Math.abs(change)}`);
}

function armourTypes() {
  const coats = (Object.keys(ARMOR_NAMES) as ArmorType[]).filter((armor) => matchOf(armor));
  return section('Armour types',
    p('Each gem has an attack type, and a special tower attacks like its main gem. Each creep has an armour type. The table shows how much more or less damage an attack does to an armour, in per cent. Poison, burning and lightning count as the attack type of their tower.'),
    h('table', { class: 'armour' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Armour'), ...ATTACKS.map((a) => h('th', { scope: 'col' }, h('span', { class: 'attack' }, ATTACK_NAMES[a], h('span', {}, ...gemsOf(a).map((g) => icon(`${g}1`, 18)))))))),
      h('tbody', {}, ...coats.map((armor) => h('tr', {},
        h('th', { scope: 'row' }, ARMOR_NAMES[armor], h('small', {}, armor === 'gilt' ? 'Gilded waves' : wearers(armor))), ...ATTACKS.map((a) => factorCell(a, armor)))))));
}

function damageTests() {
  return section('Damage tests',
    p(`After each of waves ${TESTS.join(', ')}, a ${KIND_INFO.test.name.toLowerCase()} walks your maze. ${KIND_INFO.test.hint}`),
    p('It is the same on every difficulty, so you can compare your scores. The best ones are kept in Statistics. A high score earns a medal, which pays gold at once. Of two kills, the faster one is better.'),
    medalTable());
}

const ROLES: Record<GemType, string> = {
  B: 'Slows what it hits.',
  D: 'Plain, heavy hits.',
  E: 'Weak alone. Speeds up the towers around it.',
  G: 'Poisons. Armour does not help against it.',
  P: 'Strips armour, so every tower hits harder.',
  Q: 'Attacks very fast, mostly at shorter range.',
  R: 'Splashes creeps close to its target.',
  Y: 'Hits several creeps at once.',
};

function stats(kind: string) {
  const { gem, damage, rate, range } = TOWERS[kind];
  return p(b(QUALITY_NAMES[gem!.quality - 1]), ` ${[`${damage} damage every ${rate} s`, `Reaches ${range} cells`, ...describeTower(kind)].join('. ')}.`);
}

function gems() {
  const best = ODDS[0].length;
  return section('The gems',
    p('Higher quality makes a gem better at the same job. Here is each one at the lowest quality and at the best you can place.'),
    h('ul', { class: 'gems' }, ...GEM_TYPES.map((t) => h('li', {},
      icon(`${t}${best}`, 40), h('div', {}, h('h4', {}, GEM_NAMES[t]), p(ROLES[t]), stats(`${t}1`), stats(`${t}${best}`))))));
}

function together() {
  return section('Playing together',
    p('One player creates a room and tells the others its code. Up to four can play.'),
    h('ul', {},
      h('li', {}, b('Together:'), ' one maze and one vault for all. Press Y on the board, or hold a finger there, to tell the others where to build or what to keep.'),
      h('li', {}, b('Race:'), ' everybody gets the same gems, and the one who gets furthest wins.'),
      h('li', {}, b('Race with attacks:'), ` pay gold to send creatures at another player. They come with the wave after the one that player is at, from wave ${RAIDS.first} on, at most ${RAIDS.most} attacks at a time. Whoever kills them gets the gold they carry.`)));
}

function daily() {
  return section('Daily game',
    p('One game a day has the same gems, in the same order, for everyone who plays it. It is always on Normal. You can try it as often as you like; the list on its page shows your first try of each day.'));
}

function expedition() {
  return section('Expedition',
    p('A game alone on a board that nobody has seen before. Entrance, checkpoints and vault lie in new places, and rocks and ponds are in the way. Nothing can be built on them, creatures walk round them, and only wasps cross them.'),
    p(`After waves ${RELIC_WAVES.slice(0, -1).join(', ')} and ${RELIC_WAVES.at(-1)} you choose one of ${RELIC_CHOICES} relics, before you place the next gems. A relic gives something and takes something, for the rest of the game:`),
    h('ul', { class: 'relic-list' }, ...RELIC_IDS.map((id) => h('li', {}, relicIcon(id, 24), h('div', {}, h('b', {}, RELICS[id].name), h('span', { class: 'gives' }, RELICS[id].gives), h('span', { class: 'takes' }, RELICS[id].costs))))),
    p('Expeditions have a toplist and statistics of their own. After one you can play the same board again with new gems, but that game is not on the toplist.'));
}

function marking() {
  return section('Plan for a recipe',
    p('Press Mark beside a recipe in the recipe book. From then on its gems stand out in pink: on the cards, on the board, and among the things to wish for. If it needs another special tower, the gems for that one are marked too. The panel beside the board shows what is still missing.'));
}

function endless() {
  return section('Endless mode',
    p(`After a win you can keep going with the same maze. Every wave is tougher than the last, and ${KIND_INFO.final.name} is back in wave ${FINAL_EVERY * Math.ceil((WAVES.length + 1) / FINAL_EVERY)} and every ${FINAL_EVERY} waves after that. The win stays yours, and Statistics keeps your longest run.`));
}

/** `onGuide` starts a game with hints. */
export function openHelp(onGuide?: () => void): () => void {
  // Focusable, so that the keyboard can scroll it.
  const page = h('div', { class: 'help', role: 'region', 'aria-label': 'Rules', tabindex: 0 },
    onGuide && h('button', { class: 'primary', onclick: () => { close(); onGuide(); } }, 'Play a game with hints'),
    goal(), difficulty(), round(), merging(), recipes(), marking(), maze(), odds(), goldUses(), slates(), killBonuses(), mvp(), special(), armourTypes(), damageTests(), endless(), expedition(), daily(), together(), gems(),
    h('p', { class: 'dim' }, 'Lapidary is made with free art, typefaces and code: ', h('a', { href: `${import.meta.env.BASE_URL}licenses.txt`, target: '_blank' }, 'credits and licences'), '.'));
  const close = openPage('How to play', page, { width: '800px' });
  return close;
}

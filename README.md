# Lapidary

**Play it: https://fritjofh.github.io/lapidary/**

A gem tower defence for the browser, after Gem TD. Place five random gems, keep one, and the other four turn to stone and become your maze. Fifty waves, and then the last boss.

    npm install
    npm run dev        # play at the address it prints
    npm test           # rules, bot games, random-input fuzzing
    npm run build      # static files in dist/

## Testing the game without playing it

- `npm run balance -- 40 planner` plays 40 full games with the bot and prints a table per wave. `naive` is a bot that ignores recipes.
- `npx vite-node tools/levels.ts 1 20 expert` shows how far a bot gets on each difficulty. `expert` also lays slates and repairs the vault.
- `npx vite-node tools/endless.ts 1 20` shows how long winners last in endless mode.
- `npx vite-node tools/expedition.ts random 1 20` lets bots play expeditions, with random boards and relics.
- `node tools/simulate.mjs 1000 classic random@hard glass+oath` plays many games per mode on all but two cores, and shows how often bots win.
- `npx vite-node tools/capacity.ts planner 1 4` measures how much creep HP a defence can take on each wave. `HP_ANCHORS` in `src/data/waves.ts` is fitted to it.
- `/?bot=planner&speed=16&seed=3&stop=20` lets the bot play through the real interface up to wave 20.
- `lapidary.check()` in the browser console lists broken game rules; it should be empty.

## Layout

- `src/sim` is the whole game without graphics: fixed tick, seeded random numbers, and every action goes through `Game.dispatch`. The same seed and commands always give the same game.
- `src/data` holds gems, towers, recipes, waves and balance numbers.
- `src/render` draws a game and never changes it. `src/ui` is the interface, `src/app.ts` ties it together.

Tower stats and recipes are based on the unofficial Dota 2 data at clementbera.github.io. Odds, costs, waves, slates, armour types and the map are our own.

## Playing with others

`relay/` is a small Cloudflare Worker. A room is one Durable Object, found by a code such as RUBY-482107.

- **Race**: everybody plays the same seed in their own browser. Only scores go through the relay.
- **Together**: the relay puts all moves in one order and runs the clock. Every browser plays the same game from them (`src/net/lockstep.ts`), and compares a fingerprint after each wave. Where players point is passed on too, but it is no part of the game and is not stored.
- **Toplist**: a game that ended or was abandoned is sent as its moves. The relay plays it again and works out the score itself (`src/net/scores.ts`), so a score cannot be made up.

To try it here: `cd relay`, `npm ci`, `npx wrangler types` and `npm run dev`, and then `npm run dev` for the game.

The relay holds the rules of the game too. After a change to `src/sim` or `src/data`, raise `PROTOCOL` in `src/net/messages.ts` and deploy the relay together with the page. There are no secrets in this project: the address of the relay is public, and the page gets it from the build setting `VITE_RELAY`.

## Rules in the data

- `difficulty.ts`: four levels that change health, armour and speed. Games and saves from before they existed count as Normal.
- `armor.ts`: six attack types against nine armour types. Each armour is weak to two attacks and resists two; stone treats all alike. It applies to all damage.
- `slates.ts`: slates lie on the path and are made from two gems that a round left over, or three for the rare ones.
- `waves.ts`: every seventh wave is gilded (tougher, more gold), and wave 51 is the last boss.
- `balance.ts`: the waves with a damage test after them, the medals and their gold, and what a wish, a downgrade and a repair cost.

## Art

Models and textures are CC0; see [CREDITS.md](CREDITS.md). If a file in `public/art` cannot be loaded, the game draws simple shapes instead.

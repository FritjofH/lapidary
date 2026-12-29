# Lapidary

A gem tower defence for the browser, after Gem TD. Place five random gems, keep one, and the other four turn to stone and become your maze. Fifty waves.

    npm install
    npm run dev        # play at the address it prints
    npm test           # rules, bot games, random-input fuzzing
    npm run build      # static files in dist/

## Testing the game without playing it

- `npm run balance -- 40 planner` plays 40 full games with the bot and prints a table per wave. `naive` is a bot that ignores recipes.
- `npx vite-node tools/levels.ts 1 20 expert` shows how far a bot gets on each difficulty. `expert` also lays slates and repairs the vault.
- `npx vite-node tools/capacity.ts planner 1 4` measures how much creep HP a defence can take on each wave. `HP_ANCHORS` in `src/data/waves.ts` is fitted to it.
- `/?bot=planner&speed=16&seed=3&stop=20` lets the bot play through the real interface up to wave 20.
- `lapidary.check()` in the browser console lists broken game rules; it should be empty.

## Layout

- `src/sim` is the whole game without graphics: fixed tick, seeded random numbers, and every action goes through `Game.dispatch`. The same seed and commands always give the same game.
- `src/data` holds gems, towers, recipes, waves and balance numbers.
- `src/render` draws a game and never changes it. `src/ui` is the interface, `src/app.ts` ties it together.

Tower stats and recipes are based on the unofficial Dota 2 data at clementbera.github.io. Odds, costs, waves, slates, armour types and the map are our own.

## Rules in the data

- `difficulty.ts`: four levels that change health, armour and speed. Games and saves from before they existed count as Normal.
- `armor.ts`: each creature is weak to one attack type and resists another. This applies to hits only, not to poison, burn or lightning.
- `slates.ts`: slates lie on the path and are made from two gems that a round left over.
- `balance.ts`: the waves with a damage test after them, and what a wish, a downgrade and a repair cost.

## Art

Models and textures are CC0; see [CREDITS.md](CREDITS.md). If a file in `public/art` cannot be loaded, the game draws simple shapes instead.

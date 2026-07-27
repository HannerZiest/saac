# The Binding of Saac

A small *Binding of Isaac*-style roguelike dungeon crawler that runs in the browser.
HTML5 Canvas, vanilla JavaScript, no build step, no dependencies, no external assets —
every sprite is drawn with canvas primitives.

## Running it

Open `index.html` in any modern browser. That's it — double-clicking the file works,
because the game uses classic `<script>` tags rather than ES modules (which browsers
refuse to load over `file://`).

If you prefer a local server:

```bash
python3 -m http.server 8000     # then open http://localhost:8000
```

### Single-file build

`dist/saac.html` is the whole game — page, styles and all thirteen scripts — inlined into one
self-contained file with no external requests, for hosting somewhere that wants a single file.
Regenerate it after changing anything under `js/`:

```bash
node tools/build-standalone.js
```

The source of the surrounding page lives in `tools/standalone-shell.html`. Playing locally
never needs this build — `index.html` is still the normal way in.

## Controls

| Key | Action |
| --- | --- |
| `W` `A` `S` `D` | Move |
| Arrow keys | Shoot (4-directional; the most recently pressed arrow wins) |
| `Enter` | Start the run / descend to the next floor |
| `P` or `Esc` | Pause |
| `R` | Restart the run |
| `Esc` (on an end screen) | Back to the title screen |

## How it plays

* Every room locks its doors while enemies are alive. Kill them all and the doors open.
* The minimap in the top right shows explored rooms; rooms adjacent to ones you have
  visited appear dimmed. A red dot is the boss room, a gold dot is the treasure room.
* The treasure room holds a free passive item on a pedestal. Items stack and permanently
  change your stats (damage, speed, fire rate, range, health).
* Find the boss room and kill **The Gutbag** to clear the floor. You can then descend to a
  harder floor keeping everything you have collected, or start a fresh run.
* Health is measured in half hearts. You start with three hearts and get short
  invulnerability after each hit.

### Enemies

| Enemy | Behaviour |
| --- | --- |
| Gaper (red) | Chases you directly, with a slight weave |
| Fly (dark) | Drifts randomly and ricochets off walls |
| Spitter (green) | Keeps its distance, puffs up, then fires an aimed shot |
| Charger (purple) | Winds up, then dashes in a straight line until it hits something |
| **The Gutbag** (boss) | Ground slam with a shockwave ring, rotating radial bursts, and it vomits up flies. Enrages below half health. |

## Project layout

```
index.html          page shell + script tags
css/style.css       page chrome only (everything else is drawn on the canvas)
js/utils.js         constants, math, circle/rect collision, drawing helpers
js/input.js         keyboard state (arrow-key stack for shooting)
js/projectile.js    tears and enemy shots
js/particles.js     cosmetic particle bursts
js/items.js         passive item definitions and their stat effects
js/pickups.js       hearts and item pedestals
js/player.js        movement, shooting, health, stats
js/enemies.js       enemy base class + the four regular enemy types
js/boss.js          the boss and its attack pattern state machine
js/room.js          room geometry, doors, rocks, rendering
js/floor.js         procedural floor layout and room population
js/ui.js            HUD, minimap, boss bar, title/win/game-over screens
js/game.js          game states, main loop, all combat resolution
tests/smoke-test.js headless logic test (see below)
tools/              single-file build (shell page + bundler) -> dist/saac.html
```

### Floor generation

Rooms are placed on a 9x9 grid by random accretion: a candidate cell is only accepted if
it touches exactly one existing room. That keeps the layout a tree — no loops, everything
reachable — and gives the branchy shapes Isaac floors have. The dead end furthest from the
start becomes the boss room and another dead end becomes the treasure room; layouts without
two dead ends are rerolled.

## Tests

```bash
node tests/smoke-test.js
```

This runs the real game files in a Node VM against a stubbed DOM and canvas context, then
drives the game frame by frame: it validates 200 generated floors (reachability, symmetric
doors, no rock blocking a doorway lane), starts a run from the title screen, walks the whole
floor to the boss clearing rooms on the way, kills the boss and checks the win/descend flow,
tests pickups, damage, invulnerability frames, death, restart and pause, and finishes with a
random-input soak that asserts the player never ends a frame inside a wall or outside the
room.

## Known limitations

* No sound. Everything is silent.
* No bombs, keys, coins, shops or item pools beyond the eight passive items — pickups are
  hearts and items only.
* One boss type, reused (with more health) on every floor.
* The floor layout is a tree, so there are no shortcut loops between branches.
* Enemy AI is deliberately simple: no pathfinding, so enemies walk into rocks rather than
  around them.
* No save/continue — a run lives and dies in one browser session.
* No touch or gamepad support; keyboard only.

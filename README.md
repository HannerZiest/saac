# SAAC

An original twin-stick roguelike dungeon crawler that runs in the browser. Six floors, each
generated fresh: rooms full of things that want you dead, a shop you can rob, bystanders you
should probably leave alone, and a five-star wanted level that decides how often the law kicks
a door in.

HTML5 Canvas, vanilla JavaScript. No build step, no dependencies, no external assets — every
sprite, item and boss is drawn with canvas primitives at runtime.

## Running it

Open `index.html` in any modern browser. Double-clicking the file works: the game uses classic
`<script>` tags rather than ES modules, which browsers refuse to load over `file://`.

If you prefer a local server:

```bash
python3 -m http.server 8000     # then open http://localhost:8000
```

### Single-file build

`dist/saac.html` is the entire game — page, styles and every script — inlined into one
self-contained file with no external requests. Regenerate it after changing anything under `js/`:

```bash
node tools/build-standalone.js
```

The builder reads its script list straight out of `index.html`, so the two cannot drift apart.
The page around the canvas lives in `tools/standalone-shell.html`.

## Controls

| Key | |
|---|---|
| `W` `A` `S` `D` | Move |
| Arrow keys | Shoot (four directions, independent of movement) |
| `E` | Drop a bomb |
| `Shift` | Steal, while standing on a shop item |
| `F` | Toggle lighting quality (high / flat) |
| `Enter` | Start a run |
| `P` / `Esc` | Pause |
| `R` | Restart |

## What's in it

**Floors.** Six themes — the Basement, the Drowned Caves, the Rotten Catacombs, the Rusted
Depths, the Fleshbound Womb and the Hellgate. A theme sets the masonry, the ambient light
colour and flicker, the drifting motes, the hazards that show up, and which enemies live there.
It also tints and buffs the residents: deeper floors run faster and hit harder.

**Rooms.** A floor is grown by accretion on a 9×9 grid — a candidate cell is only accepted if it
touches exactly one existing room, so the map is always a tree with no loops and nothing
stranded. The furthest dead end becomes the boss; other dead ends become the treasure room and
the shop. Rooms carry rock layouts, torches, spike plates, fire pits, dart traps and pits you
have to walk around. Clear a room and the doors open.

**Secret rooms.** Every floor hides one, walled in from every side. Bomb the right wall and it
opens from both sides at once.

**Enemies.** Eighteen types with their own movement, shapes, speeds and health: gapers, drifting
flies, spitters, chargers, hoppers, orbiters, splitters that halve when killed, mortars that lob
shells with a target marker, wall-phasing wraiths, bombers, shield-carrying blockers you have to
flank, leeches, spiders, teleporting hexers with homing bolts, slime-trailing grubs, boomflies,
hives that breed, and hovering sentinels that fire three-way spreads.

**Bosses.** Six of them, picked by theme — the Gutbag, the Hollow Monarch, the Watcher (whose
armoured eyelid soaks damage until it opens), the Scraphound (lock-on pounces, machine gun,
mines), the Tongue Maw, and the Carrion Twin, which is two bodies sharing one health bar. All
of them enrage at half health.

**The reward is in the room.** Kill the boss and the item drops on a pedestal in the middle of
the floor, with a hatch next to it. Nothing interrupts you and nothing drags you downstairs —
take the drop, clear out the rest of the floor if you like, and step on the hatch when you're
ready. Sometimes a red or a white portal opens beside it.

**Items.** Forty-five of them across six pools, each with its own drawn icon, description and
flavour line. Plain stat-ups, tear effects that stack (homing, piercing, splitting, freezing,
poisoning, bouncing, explosive, spectral, chaining), and bigger ones: a shield that refills
every room, an orbiting familiar that shoots for you, a revive, a damaging aura on every tear,
and a beam on every fifth shot. Devil-room items are paid for in heart containers; angel-room
items are free.

**Coins and the shop.** Enemies drop coins. The shop stocks three priced items and a shopkeeper
who watches them. You can also hold `Shift` and take one: you keep it, every other item in
every shop on that floor vanishes, the shopkeeper draws on you, and your wanted level goes up
two stars.

**Bystanders and the law.** Some rooms contain things that are not hostile — they panic, they
don't block the room from clearing, and they cannot hurt you. Shoot one and three or four
officers come through a door firing at your own base fire rate. Kill one of them and the heat
goes up again. Stars sit in the top-right corner, cap at five, and cool off on their own; while
you have them, each star is a 7.5% chance every ten seconds that a patrol walks in on you
wherever you are. Two items make crimes cheaper.

**NPCs.** Owen and Michael loiter in the start room with advice and opinions. The shopkeeper
talks too, until you rob him.

**Lighting.** Every torch, fire, tear, explosion and muzzle flash is a real light: they are
accumulated into a half-resolution buffer, multiplied over the room, then a quarter-resolution
bloom pass is blurred and screened back on top, with a cached vignette over everything. `F`
drops it to a flat ambient pass if your machine would rather not.

## Layout

```
index.html              page shell; the <script> order is the dependency order
css/style.css           page chrome around the canvas
js/utils.js             constants, maths, colour and drawing helpers
js/themes.js            the six floor themes and their decor
js/render.js            the lighting / bloom / vignette pipeline
js/input.js             keyboard state and edge detection
js/particles.js         particles and ambient motes
js/projectile.js        tears, lobbed shells, beams and bombs
js/items.js             all 45 items, their effects and their icons
js/pickups.js           hearts, coins, bombs, pedestals, the hatch and portals
js/player.js            stats, movement, firing, familiars, damage
js/enemies.js           the base enemy and the eighteen types
js/hazards.js           spikes, fire pits, pits, dart traps, slime
js/law.js               wanted level, bystanders, police, SWAT, angry shopkeeper
js/bosses.js            the six bosses
js/npcs.js              Owen, Michael, the shopkeeper and their speech
js/room.js              room geometry, contents, and all room-level drawing
js/floor.js             floor generation and what goes in each room
js/ui.js                HUD, wanted stars, minimap, boss bar, banners, screens
js/game.js              states, the main loop, combat and crime resolution
tests/smoke-test.js     headless logic test
tools/                  the single-file build
```

## Tests

```bash
node tests/smoke-test.js
```

It loads the real game files into a Node VM behind a stubbed DOM and a no-op 2D context, then
drives the game frame by frame — roughly 2,900 assertions. It checks 200 generated floors
(tree shape, symmetric doors, full reachability on foot, a sealed secret room, nothing spawned
inside a rock), then plays: movement and wall collision, firing, room clearing, walking the
whole floor to the boss, the boss fight and the hatch, buying, stealing, shooting a bystander
and counting the officers who answer, the wanted cap and its cool-down, bombing rocks and
secret walls, pits, spikes, devil deals paid in heart containers, damage, death, restart and
pause. It finishes with three forty-second random-input soak runs that assert the player never
ends a frame inside a solid and never leaves the room.

## Known limitations

- No sound. Nothing is loaded from disk at all, and that includes audio.
- No save: a run is a run, and closing the tab ends it.
- Keyboard only — no gamepad or touch controls.
- The minimap shows rooms you have entered, plus whatever the Dusty Map reveals; a secret room
  stays blank until you blow the wall open.
- Two bosses can share a floor theme, so a long run can show you the same one twice.

# Dumpling Catcher

A cozy 2D bump-and-catch browser game about wandering a little illustrated valley and scooping up squishy dumplings. Stroll through four themed zones, meet 11 kinds of dumplings, and fill each zone's catch quota to open the trail ahead.

**Play online:** <https://dev-danx.github.io/DumplingCatcher/>

No downloads, accounts, build step, or runtime dependencies: it is plain HTML, CSS, and JavaScript rendered on a Canvas 2D surface. All artwork and sound are made in code.

## Highlights

- **Four handcrafted-feeling zones** — Steaming Meadow, Bamboo Grove, Chili Canyon, and Moonlit Lake — each with its own palette, ambience, obstacles, spawn table, and dumpling population.
- **Bump-to-catch play** — one gentle touch catches a dumpling. No attack buttons or timers; move at your own pace.
- **11 species with personality** — common, uncommon, and rare dumplings wander, hop, weave, orbit, dash, or skittishly keep their distance.
- **A clear trail of goals** — fill a zone's quota to unlock the next zone and its glowing gate. All four quotas total 56 catches; extras are welcome even after a quota is met.
- **Play anywhere** — keyboard on desktop, or a floating joystick and large HUD targets on touch screens, with portrait and landscape layouts.
- **Autosave** — catches, discoveries, unlocked zones, the current zone, sound, and motion preferences are saved locally in the browser.
- **Comfort options** — mute, gentle motion (which also respects `prefers-reduced-motion` by default), pause any time, and a two-step progress reset that keeps your settings.

## How to play

1. Choose **Start Catching** (or **Continue Adventure** when a save exists).
2. Move your character into a dumpling to catch it with a satisfying squish.
3. Catch enough dumplings to fill the zone quota. A banner announces the newly unlocked zone; walk through the glowing gate on the right side of the zone to continue.
4. If you reach a gate whose zone is still locked, the trail sends you back with a hint. The left gate returns to the previous zone, and the far-right edge of Moonlit Lake is the end of the trail.
5. Fill all four quotas to finish the pantry and see your stats. Choose **Keep Exploring** to keep catching extras, or head back to the title.

Dumplings respawn a short moment after being caught. Weighted spawns keep common friends around most of the time, while rarer local specialties appear less often and have a gentle pity timer so a dry patch never lasts forever. Each newly discovered species is recorded in your save and announced with a toast.

### Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | `W` `A` `S` `D` or arrow keys | Drag the joystick in the bottom-left corner |
| Pause / resume | `P` or `Esc` | Tap the pause button in the HUD |
| Mute / unmute | `M` | Tap the sound button in the HUD or pause menu |
| Close a dialog | `Esc` | Tap the close or done button |
| Toggle gentle motion | Pause menu | Pause menu |
| Back to title / reset progress | Pause or completion screen | Pause or completion screen |

The joystick is analogue: drag a little for a gentle stroll, or all the way for a brisk pace. Releasing it stops the character. While paused, the world freezes and a summary shows the current zone's catch progress and next stop.

## Zones and dumplings

Each zone is a 1800 × 1100 world with its own steamy, leafy, ember-lit, or firefly-lit atmosphere.

| Trail order | Zone | Mood | Catch quota | Dumplings on the field | Local species |
| --- | --- | --- | --- | --- | --- |
| 1 | Steaming Meadow | Warm buns and soft hills | 8 | 11 | Pork Bao, Veggie Bun, Soup Dumpling |
| 2 | Bamboo Grove | Cool shade and rustling leaves | 12 | 13 | Bamboo Bun, Shrimp Gyoza, Crystal Har Gow |
| 3 | Chili Canyon | Sun-baked rocks and fiery snacks | 16 | 14 | Crispy Potsticker, Spicy Wonton, Molten Bao |
| 4 | Moonlit Lake | Glowing water and golden treasures | 20 | 15 | Jade Dumpling, Crystal Har Gow, Golden Dumpling |

| Dumpling | Rarity | Movement style | Found in |
| --- | --- | --- | --- |
| Pork Bao | Common | Gentle wander | Steaming Meadow |
| Veggie Bun | Common | Bouncy hops | Steaming Meadow |
| Soup Dumpling | Uncommon | Skittish — keeps its distance | Steaming Meadow |
| Bamboo Bun | Common | Side-to-side weave | Bamboo Grove |
| Shrimp Gyoza | Uncommon | Bouncy hops | Bamboo Grove |
| Crystal Har Gow | Uncommon | Circles an anchor point | Bamboo Grove, Moonlit Lake |
| Crispy Potsticker | Common | Gentle wander | Chili Canyon |
| Spicy Wonton | Uncommon | Quick dashes | Chili Canyon |
| Molten Bao | Rare | Fast dashes | Chili Canyon |
| Jade Dumpling | Uncommon | Circles an anchor point | Moonlit Lake |
| Golden Dumpling | Rare | Regal side-to-side weave | Moonlit Lake |

Eleven varieties span the four zones; Crystal Har Gow appears in both Bamboo Grove and Moonlit Lake. Catching at least one of every variety fills the completion screen's discovery stat (11 / 11).

## Saving and privacy

Progress is stored only on your device in `localStorage` under the key `dumpling-catcher.save.v1`. There is no backend, analytics, login, or network request at runtime. The saved state includes per-zone catch totals and species counts, discovered species, unlocked zones, the last zone visited, and settings. Corrupt or unavailable storage is handled gracefully by falling back to a fresh game in memory.

Saves are scoped to the browser and origin, so `https://dev-danx.github.io/DumplingCatcher/` and a local server keep separate progress. Clearing site data removes the save. **Pause → Reset Progress** erases catches and discoveries after a confirmation, while keeping your sound and gentle-motion preferences. **Back to Title** after a catch updates the title screen with your progress and catch totals.

## Run locally

Because the game uses native ES modules, serve the folder over HTTP rather than opening `index.html` with `file://`.

Any static server works. For example, with Python:

```powershell
python -m http.server 4173
# open http://localhost:4173/
```

Or with Node.js:

```sh
npx serve .
```

There is nothing to compile or install to play, and no runtime packages are used. The only development command is the unit test suite:

```sh
npm test
```

Node.js 16 or newer is required for `node --test`; no `npm install` is needed for the tests either.

## Deploying to GitHub Pages

The repository is already laid out as a ready-to-publish Pages site:

- `index.html` and `styles.css` live at the repository root, using relative asset paths so the site works from a project subpath such as `/DumplingCatcher/`.
- `.nojekyll` tells GitHub Pages to serve the files as-is instead of running Jekyll.
- Every asset is local and static, so no build or CI step is required.

To publish from a fresh fork or clone:

1. Push the project to the repository's default branch (for example `main`).
2. On GitHub, open **Settings → Pages → Build and deployment**.
3. Choose **Deploy from a branch**, select the default branch and the **/(root)** folder, then **Save**.
4. Wait for the Pages deployment to finish and open `https://<user>.github.io/DumplingCatcher/`.

For this repository that is <https://dev-danx.github.io/DumplingCatcher/>. Any static host (GitHub Pages, Netlify, Cloudflare Pages, an S3 bucket, or a simple web server) works the same way because the game is just static files.

## Project structure

```text
index.html          Page structure, HUD, overlays, dialogs, and accessible labels
styles.css          Responsive layout, title/pause/complete screens, touch controls
.nojekyll           Disables Jekyll processing on GitHub Pages
package.json        Test script and project metadata (zero runtime dependencies)
src/
  main.js           Bootstraps DOM, renderer, audio, input, and game
  game.js           State machine: title, play, pause, transitions, complete, save flow
  config.js         Tunable constants, zone definitions, palettes, species, spawn tables
  progression.js    Pure save schema, capture recording, quota/unlock rules
  spawning.js       Weighted species selection, spawn placement, pity timing
  entities.js       Player movement, dumpling behaviours, capture/respawn bookkeeping
  collision.js      Circle and obstacle resolution helpers
  input.js          Keyboard, touch joystick, HUD command bindings
  render.js         Canvas 2D world renderer, camera, zones, lighting, effects
  dumplingArt.js    Procedural canvas drawing for each dumpling shape and mood
  ui.js             HUD, title cards, banners, pause/complete screens, modals
  audio.js          Web Audio synthesised sound effects (no audio files)
  storage.js        Safe localStorage load/save/clear with validation
  utils.js          Small math, random, and formatting helpers
tests/
  core.test.mjs       Progression, storage, config, and utility checks
  collision.test.mjs  Collision and obstacle response checks
  spawning.test.mjs   Spawn selection, placement, and pity-timer checks
  game.test.mjs       Game flow, capture, unlock, pause, persistence, completion
```

### Architecture notes

- `Game` owns the simulation and runs a fixed 60 Hz update loop with a capped frame delta; rendering interpolates the camera for smooth motion. It accepts injected storage, UI, input, audio, and RNG so it can be unit tested without a browser.
- `progression.js` is pure: `recordCapture(save, zoneId, speciesId, options)` returns a new save plus events such as `quotaJustCompleted`, `zoneUnlocked`, and `gameCompleted`. The game layer turns those events into banners, toasts, audio, and navigation.
- Zones, species, palettes, and tuning live in `src/config.js`. Adding a species or tweaking quota, speed, spawn weights, or ambience starts there.
- Rendering and audio are self-contained and defensive: the game remains playable if audio cannot start, and missing storage falls back cleanly.

## Browser support and accessibility

Built for current evergreen browsers (Chrome, Edge, Firefox, Safari) with ES modules, Canvas 2D, Pointer Events, and `localStorage`. Web Audio is optional; audio starts after the first tap or key press to satisfy autoplay policies, and the game works with sound unavailable or muted.

The interface uses semantic buttons, ARIA labels and live regions for HUD updates, visible focus styles, keyboard-operable menus, a progress bar with `aria-valuenow`, and reduced-motion support. On touch devices, `body.touch-capable` switches on larger controls and the bottom-left joystick. Canvas artwork is paired with readable DOM text for zone, quota, goal, toasts, and dialogs.

## Tests

`npm test` runs the Node test suite covering progression/unlock ordering, save validation, collision and obstacle response, spawn weights and pity timing, and the browser-independent game loop. The deeper end-to-end flows (mouse/keyboard playthrough from title to 56 catches, completion, post-game exploration, reset, reload persistence, plus portrait/landscape touch play with real touch events) were validated separately in headless Chromium via Playwright during development; those browser tests are not required to play or deploy and are not part of the zero-dependency repository test command.

## License

This is an original personal project. Add a license file if you intend to share or redistribute it.

# AFTERSHOCK — project notes for Claude

AFTERSHOCK is a Three.js PvE browser game played by the owner's friends. Owner's in-game name is **Honk** (owner account: maxed perks, admin, can ban). The owner writes tersely with typos — infer intent and act, don't ask lots of questions. They want changes polished, balanced and bug-free, and they like being shown screenshots of visual work.

## Layout
- `aftershock/` — what Vercel deploys (root dir of the Vercel project).
  - `game/game.html` — the whole game, one built file. **Never edit by hand**: build it from `source/`.
  - `public/index.html` — sign-in page (built from `source/src/login.*`). `public/admin.html` — admin panel.
  - `api/` — Vercel serverless functions. Storage is a JSON file in a GitHub repo via the Contents API (`_lib.js`: `db.get/db.set`, `currentPlayer(req)` reads the session cookie). `play.js` serves game.html and injects `window.AS_PLAYER = {name, owner}`. `speedrun.js` = leaderboard (HMAC ticket signed with ADMIN_PASSWORD; min times main 6 min / frost 3 min). `admin.js` = admin actions (ban, kick, reset password with chosen new password, announcements, `srdel`).
  - Secrets live only in Vercel env vars (ADMIN_PASSWORD, GitHub token). Never put secrets in this public repo; never reveal or guess passwords.
- `source/` — game source. `src/game.js` (~4.6k lines, nearly everything), `render.js` (renderer, ACTS map list, post shader), `fx.js` (particles), `audio.js` (all WebAudio synth sounds), `page.html` (HTML/CSS shell, `/*BUNDLE*/` placeholder), `login.*`.
- Build: `cd source && npm install && node build.mjs` → writes `source/dist/index.html`, `aftershock/game/game.html`, `aftershock/public/index.html`. Bump the version in `page.html` (`<div id="ver">` and `<meta name="as-ver">`) for each release.

## Testing (Playwright + SwiftShader, headless)
- Tests load `dist/index.html?test`, which exposes `window.__AS` (`step`, `render`, `keys`, `setMouse`, `pick`, `newGame`, `api.{jumpTo,jumpTo2 (Part I ch),jumpTo3 (Part II ch),playEvent,playEvent2,navPoint,...}`).
- Regression bots in `source/tests/` (run from `source/`): `bot50.cjs` (50-chapter main game), `evbot.cjs` (Frostfall Part I, 25 ch), `ff2bot.cjs` (Part II, 15 ch), `wtest.cjs` (weapon combos), `duotest.cjs` (Duo; needs `npx http-server dist -p 4810` running because it uses BroadcastChannel). Each should print `"done":1,"mode":"win"` and `no errors`.
- `tests/perf.cjs` prints draw calls/triangles per area; `tests/load.cjs` just checks the page loads. Don't use `flatShading` on the big terrain mesh: it renders NaN (black screen) in SwiftShader.
- SwiftShader is flaky: heavy scenes randomly crash the page ("Target crashed"). Use small viewports (640x360 or less), step in chunks of ~10 frames per evaluate, call `api.lowerQ()` before screenshots, and rerun once before assuming a real bug. Never run two browsers at once.

## Game systems (where to look in game.js)
- Core loop: `step()`, `updatePlayer`, `updateEnemy`, `slash()`, `shoot()`, Hold = time stop (`startHold/releaseHold`), stored hits land as the **Aftershock**. `BASE()` stats + `UPGRADES`.
- Modes: main game (10 acts × 5 chapters, `BOSSES[0-9]`), endless, 1 HP, difficulty, **speedrun** (`startSpeedrun/srFinish`), **Duo Boss Rush** (PeerJS, host-authoritative, shared Hold; `duo*` functions, `DUO_BOSSES`).
- **Weapons**: right hand melee `MELEE` (katana, mace, dagger, spear, claws, greatsword, windburst, scythe), left hand ranged `RANGED` (scatter, rifle, flame, ice, chakram, grenade, arc, railbow). Stats multiply upgrade stats. Models are groups in `bladeRoot`/`gunRoot`; `applySkins()` shows the equipped one. `magOf/reloadOf` per gun. Ice thrower builds frost → `freezeEnemy`; chakram returns (`fireChak/updateChaks`, flies in real time during Hold so it can store cuts). Railbow bolts leave a charge that detonates after .65 s (`railCharge/updateRailCharges`). Fast-ticking damage (ice, flame, burn) passes `tick: true` so damage numbers are batched. **Windburst mace** (`WB_OK`: Lucas, bigning, owner) only bursts if you hit while falling (`windK` in `slash()`), then launches you.
- **Event skins on every weapon**: Frostbite/Nightfall (melee) and Glacier/Lantern (guns) apply to whatever weapon is held (`meleeSkin/gunSkin`). Every weapon has its own hand-built skin model per skin (`SKV[weapon][skin]`, built by `skinModel()` with the `skinKit` helpers and `SK` materials); katana/scatter use `frostG/nightG/glacierG/lanternG`. `applySkins` sets `curMG/curRG` (the shown groups); animated parts live in group userData (`pilot`, `coils`, `fans`, `drum`, `limbs/string/bolt`). Owner asked for custom models, not recolours. Lantern shots fly as fireballs sized to the bullet (`fireball`).
- **Cases** (`CASES`, `openCase`): Weapon Case 150 shards, Colour Case 100; CS2-style spinning strip. Rarities r/e/l/m (MYTHIC). Duplicate weapons go to `inv.spare` and can be sold in the Weapons tab (`SELL` r25/e55/l110, not full price). Owner opens free.
- **Shop/colours** `COLOURS` (buyable, case-only `cs`, event `ev`), animated colours via `colOf`/`caseCol`, `ANIM`.
- **Achievements** `ACH`.
- **Webslinger**: V = web swing, F = web shot. Only for the `Lucas` account and the owner (`WEB_OK`), toggle in Controls (`store webOn`).
- **Frostfall Part I** (`G.event === true`, acts MAIN..MAIN+4 = 10-14): `EV_BOSSES` (Rime Herald, Hailstorm, Frozen Choir, Avalanche, The Thaw), quests `EV_DEF` (journey / FLASH FREEZE time limits `EV_TIME` / avalanche), rewards `EV_ITEM`. Avalanche was nerfed and The Thaw buffed so the final boss is the hardest.
- **Event hunt**: when ≤3 enemies are left for 1.5 s (even with waves still queued), `G.hunt` makes them come to you (mimics wake, lanterns close in) and `#hunt` arrows point at them.
- **Frostfall Part II "The Long Night"** (`G.event === 2`, acts FF2 = MAIN+6..+8 = 16-18; act 15 is Duo's THE RIFT): unlocks after beating The Thaw (`ff2Open`, owner bypasses). Frozen Sea → hole drop → Ice Caves → aurora portal → The Summit, no fades. Each area is its own world built by `ff2World(k)` (faceted low-poly terrain: non-indexed geometry with real face normals; the sea start has a camp and lantern posts in `landmarks`) (noise terrain from the route's SDF `sdfCaps`, `G.terrain(x,z)`, caves have a ceiling `G.ceil`), no normal arena floor. Each is a ~150 m handcrafted route (`FF2_ROUTES`) of open spaces + 3 side pockets leading to the round boss arena at the origin; gates melt per stage; at the boss you're sealed in. Enemies: hound, mimic, lantern, shiver, wraith, knight (+ `echo` clones). Bosses (`ff2BossTick`): The Deep, Lightless, The Long Night, each with a phase 2. Frostbitten Hold costs HP instead of the meter (no Hold bar in Part II). Aftershock kills become exploding statues. Quests `EV2_DEF`, rewards Midnight/Lantern/Aurora colours, Lantern gun, Nightfall blade, Aurora Break shatter (all 15).
- **Paths** (`buildWalk`, `walkStage`, `clampWalk`, `navPoint`): only Part II has walled routes (`isWalkArena`); Part I is the open circle with no ice walls (owner's request). Enemies path-find through nodes so rooms can't get stuck.

## Owner's wishes and history
- Friends want weekly updates; owner worries about the game getting too chaotic.
- Frostfall Part II design doc existed as a Claude Doc (the owner couldn't open it); it's now implemented.
- Ideas not added yet (owner said "don't add yet"): other replay-value ideas besides speedrun.
- The owner's school network uses Linewize monitoring.

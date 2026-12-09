# Hoop Shot 3D — How it works

Plain-language notes so each teammate can explain their part. One section per area: rendering, physics and game rules, input, and UI. It describes the code on `main` as of Nov 12, 2026. File and function names are given so you can find the code quickly.

## The big picture

The game is plain JavaScript files loaded by `index.html`, in an order where each file only uses files loaded before it. There is no build step and no 3D engine. The only libraries are the two class files in `Common/` (`MV.js` for vectors and matrices, `initShaders.js` for compiling shaders).

Everything runs from one loop in `main.js`. About 60 times a second the browser calls `frame()`, which does four things in order:

1. `Game.update(dt)` moves the game forward by `dt` seconds: the clock, the rival, every ball, makes and misses, power-up picks.
2. `Effects.update(dt)` moves the confetti, fire, trails and the hype meter.
3. `Camera.update(dt)` moves each camera toward where it should be.
4. `window.renderScene(scene)` draws the picture. `scene` is a small object that lists the balls, the two hoops and the views to draw.

The files do not call each other's drawing or rule code directly. `game.js` announces events ("a ball went in", "a ball hit the rim") with `Game.on(...)`, and the renderer, effects and menus listen. That is why a rule change rarely needs a drawing change.

Units are meters and seconds. Y is up. Your rim is above x = 0, z = 0 and you stand on +z looking toward -z. The rival's hoop stands 15 m to the right (x = 15).

## Rendering (Isaiah)

Files: `geometry.js`, `textures.js`, `renderer.js`, `shooter.js`, `camera.js`, and the two shaders inside `index.html`.

**Shapes.** `geometry.js` builds every shape from numbers. Each function returns four lists: positions (the points), normals (which way the surface faces at each point, for lighting), texture coordinates (where each point sits on an image) and indices (which three points make each triangle).

- `sphere` is the ball: rings of latitude and longitude, like a globe.
- `torus` is the rim: a small circle swept around a big circle.
- `cube` is one unit cube. It is stretched into the backboard, pole, arm, bleachers and walls, and its front face is used for each crowd fan.
- `plane` is the court floor, `disc` is the ball's shadow and the spot markers, and `netLines` is the net, rebuilt every frame so it can sway.

`renderer.js` copies each shape into WebGL buffers once at startup (`makeMesh`).

**Transformations.** Every object is drawn by building a model matrix from translate, rotate and scale (from `MV.js`) and sending it to the shader. `drawBall` translates to the ball's position, rotates by its spin, then scales the unit sphere to the ball's radius. `drawBox` scales the one unit cube to any box size.

**Hierarchy (matrix stack).** `drawHoop` draws pole → arm → backboard → rim → net. Each part's matrix is built on top of its parent's, using `pushMatrix` and `popMatrix` to save and restore. That is why wobbling the backboard also moves the rim and net, and why the Moving Hoop power-up only has to move the root.

**The shooter (a second hierarchy).** `drawShooter` builds each player the same way: root (feet, turned to face the hoop) → hips → thigh → shin → foot for each leg, and torso → head, and upper arm → forearm → hand for each arm. `shooter.js` supplies the joint angles for the current moment: the knees bend and the ball rises as the power bar fills, and after a release the arms reach up for a follow-through. The arm angles come from the law of cosines on the triangle shoulder–elbow–hand (`reachArm`), so the hands always end up on the ball.

**Camera.** `camera.js` works out three things for each view: `eye` (where the camera is), `at` (what it looks at) and `up`. The renderer turns those into a view matrix with `lookAt`, and uses `perspective` (45° field of view) for the lens. There are three view types, switched with C: Shooter (behind you), Ball Follow (behind your newest ball) and Orbit (swings in front of the hoop from corner to corner). The camera eases toward its target each frame so it never jumps.

**Lighting.** The fragment shader does Phong shading for every pixel: ambient light, plus for each of up to 3 lights a diffuse part (brighter where the surface faces the light) and a specular part (the shiny highlight, sharper when `uShininess` is high). A light can be a spotlight with a cone that fades at its edge. Each court sets its own lights in `courts.js`. Materials are in `renderer.js`: the rim is shiny metal, the court is nearly matte.

**Textures.** `textures.js` paints each image on a hidden 2D canvas (ball skins, court floors, backboards, walls, skies, crowd fans), so the game needs no image files. `makeTexture` uploads the canvas to WebGL. The shader multiplies the texture color by the lighting. Crowd images have see-through pixels, which the shader throws away (`discard`).

**Sending matrices.** About 250 objects are drawn per frame. For each, `sendModelMatrix` copies the model matrix into a reused array and builds the normal matrix from the cofactors of its 3 × 3 part, instead of calling MV.js's `flatten` and `normalMatrix` (which make new arrays and invert a whole 4 × 4 matrix). Same result, about 70 times less work.

**Court images.** Each court's floor, backboard and wall or sky are painted once and kept (`imagesFor`). While a menu is showing, courts not yet painted are painted in the background, one at a time (`paintAhead`), so switching courts is instant.

**Views.** One frame can draw the scene more than once. `drawView` sets a rectangle of the canvas (`gl.viewport` and `gl.scissor`) and draws everything from one camera. In one-player there are two views: your camera on the whole canvas, then a small box with a fixed camera on the rival's hoop. In two-player there are two halves. Solid objects are drawn first, then see-through things (shadows, spot markers, weather, confetti) with blending on.

**Reflections and soft shadows.** On a shiny floor (`gloss` of 0.15 or more in `courts.js`), `drawReflection` draws the hoops, balls and players again, upside down under the floor: the model matrix starts as `scale(1, -1, 1)`, the lights are mirrored too, and a `uFade` uniform makes it see-through. Because a mirror image turns every triangle inside out, `gl.frontFace(gl.CW)` is used while it is drawn. Shadows and spot markers are flat discs with a soft see-through texture (`softDisc`, `ring` in `textures.js`); the shader's `uSoftAlpha` lets their edges fade instead of cutting off.

**Filling the window.** Everything over the canvas (HUD, menus, pick screens) is laid out at 800 × 600 inside one `#stage` element. `layout.js` scales the stage with a CSS transform to fit the window and gives the canvas as many real pixels as it covers, so the 3D picture stays sharp. Code that works in screen positions (crosshair, floating text, the rival view box) keeps using 800 × 600 "stage pixels"; `Layout.scale()` and `Layout.canvasScale()` convert.

**Questions you might get.**
- *Why is the lighting done in the fragment shader?* So the highlight is worked out per pixel (Phong shading), not per corner, which looks smooth on big flat triangles like the floor.
- *What is the normal matrix for?* Normals must be rotated with the object but not moved or stretched the same way as points, so they get their own matrix (the inverse transpose of the model matrix).
- *How do the arena walls work?* It is the same cube drawn from the inside: the normals are flipped and front faces are culled instead of back faces.

## Physics and game rules (Justin)

Files: `physics.js`, `game.js`, `powerups.js`, `courts.js`, `campaign.js`, `cards.js`.

**Ball flight.** `physics.js` moves each ball in fixed steps of 1/240 of a second (`STEP`). Each step: gravity pulls the velocity down, wind pushes it sideways (if the court has wind), the position moves by velocity × time, then the collisions are checked. Because the step size is fixed, the result is the same at 30 or 144 frames per second; `update` just runs as many steps as fit in the frame.

**Collisions.** The ball is a sphere, so each check is "is the ball's center closer than one radius to this shape?"
- Floor: a flat plane at y = 0.
- Backboard and pole: boxes. The code finds the closest point on the box to the ball's center (`collideBox`).
- Rim: a torus. The code finds the closest point on the rim's circle and treats the rim as a thin tube around it (`collideRim`).

On a hit, the ball is pushed back out and its velocity is reflected off the surface, keeping only part of its speed (the restitution: floor 0.72, board 0.55, rim 0.45, pole 0.40). The rim and backboard also rub off some sideways speed (`GRIP`), and a touch too soft to bounce (`ROLL_SPEED`) makes the ball roll on the rim instead (`bounce`). Courts can change these: the YMCA rim is softer, outdoor double rims are stiffer and thicker, a wet floor bounces less.

**Baskets.** A make counts when the ball's center crosses the rim's height going down while inside the rim circle (`checkBasket`). The ball also remembers if it touched the rim or board, which is how the game knows a swish from a bank shot.

**Shots.** `game.js` turns the power (0–100) and the aim into a starting velocity (`shotVelocity`): more power means more speed (6 to 9 m/s), aiming up or down changes the arc, aiming left or right turns the shot. `Physics.wouldScore` runs a whole shot instantly without drawing it; the game uses it to find the power range that scores (`makeWindow`), which gives the meter's green zone and the rival's aim. The green zone is worked out for where you are aiming right now (`aimZone`), and a release inside it is checked so it always goes in (`surePower`). Nothing in a shot is random.

**The match.** `game.js` holds two shooters (you and the rival), each with their own hoop, balls, score, streak and power-ups. `update` runs the clock, lets the rival shoot, moves the balls and decides makes and misses.
- Spots: each shooter takes 5 shots from a spot, then moves to the next (1 to 5 and around). Each shooter also has a money spot where makes count double.
- Scoring: 2 points, 3 from the corners. Streak tiers add bonuses at 2, 4 and 7 makes in a row (`TIERS`); one miss resets the streak.
- Clock: 2 minutes. Balls in the air at the buzzer still count. Within 10 points at the end means a 1-minute overtime.
- Power-up picks: every 20–30 seconds the game pauses for up to 15 seconds. `powerups.js` holds the cards, the rarity odds and how long each effect lasts. Each pick has its own odds row (`ODDS.picks`); skipping a pick makes only your next pick use its "after a skip" row (`ODDS.afterSkip`), and `oddsRow()` chooses between them. Every mode uses the same table.
- The rival (`updateRival`): on a timer it decides whether this shot should go in (its accuracy), then searches for a throw that does that, using `wouldScore`. The real throw still goes through the real physics, so sabotages like Tiny Rim really hurt it.

**Makes and misses in shot order.** Each shooter keeps a `queue` of their balls in the order they were thrown. When a ball drops through the rim, physics calls `ballThrough`, which plays the swish and lets the net react at once, but only marks the ball's `outcome`. When a ball lands without going in, `ballMissed` does the same. `settle` then counts results from the front of the queue for as long as they are ready (`basket` for a make, `miss` for a miss), so a later make waits for every earlier shot. Points from a make are capped at `SETTINGS.maxBasket` (12) in `pointsFor`.

**The fan meter.** `state.fans` runs from -1 (the crowd is all for the rival or Player 2) to +1 (all for you or Player 1). It starts on the home team's side and drifts slowly back there. `pullFans` moves it on every make and miss; the amounts are in `SETTINGS.fans`. `greenZone` widens your green zone the more the crowd leans your way. A full meter sets `crowdFire`, which `heatTier` counts as at least On Fire until you miss or the opponent reaches On Fire; while it lasts, the opponent's green zone is shrunk.

**Courts, campaign and cards.** `courts.js` lists each court's rules (rim, wind, rain) and its look. `campaign.js` lists the 7 stages, their rivals and boss twists, and works out stars and rewards. `cards.js` holds the ball and gear cards, chests, upgrades and the saved progress (browser `localStorage`).

**Power-up cards (v2).** `powerups.js` lists Justin's 80 cards (10 boosts and 10 sabotages per rarity) with how long each lasts (`kind`: seconds, shots, makes, charges, until the next card, rest of game, or instant) and its strength (`power`). game.js gives a picked card out in `applyCard` (and `takeCards` after a pick). Double and Jinx wait on a shooter until their next card, and `takeScale` makes that card twice or half as strong and long. Before a sabotage lands, `blocks` checks Immunity (stops all of them, except a mythic) and Shield (stops one). Instant cards (Instant Inferno, Wipeout, Off Spot, the crowd cards) happen in `instantCard`. Weather cards add wind and rain to one shooter only (`windFor`), and Bubble and Calm Weather cancel it. The AI rival cannot be fooled by cards that only change what a person sees (fog, darkness, Flashlight, Reverse), so each card's `ai` number lowers or raises the rival's make chance instead. Shot Clock works because each shooter has their own `clockCut` (seconds cut off the end of their clock, read by `timeLeftFor`), and Ref gives its owner `state.refLeft` seconds alone after the buzzer, before overtime is decided.

**Keeping it fast.** The green zone needs the power range that scores, which means simulating test shots. `makeWindow` tries every third power, takes the widest run that scores and walks out to its exact edges (about 35 test shots instead of 101), and `Physics.wouldScore` stops a test shot as soon as the ball is falling well below the rim. Results are saved per aim and per wind step of 0.05, the golden dot's three searches are spread over three frames (`shotGuide` with `spread`), and `main.js` never does a zone search in a frame that already did one (`ZONE_BUDGET_MS`).

**Tests.** Every file in `tests/` runs with node, without a browser (for example `node tests/physics.test.js`, `node tests/rules.test.js`, `node tests/modifiers.test.js`); the README lists them all and what each checks.

**Questions you might get.**
- *Why a fixed time step?* So the physics does not depend on the frame rate, and a fast ball cannot skip through a thin rim in one big step.
- *How is a sphere-torus collision done?* Find the nearest point on the rim's center circle, then compare the distance to (tube radius + ball radius).
- *Is the rival cheating?* It chooses make or miss by chance, but it has to find a real throw, and the ball obeys the same physics as yours.

## Input (Amit)

File: `input.js` (and the aiming part of `main.js`).

**Keys.** `keydown` and `keyup` listeners on the page handle everything: Space starts and ends a charge, C changes camera, R restarts. A / D change spot in the Sandbox only; in a match the game moves each shooter to the next spot after 5 shots. In two-player, Player 2 uses Enter to charge and the arrow keys to move their crosshair. `e.repeat` is checked so holding a key does not fire it many times, and `preventDefault` stops Space or the arrows from scrolling the page.

**Power.** When Space goes down, `input.js` remembers the time (`chargeStart`). Power is worked out from how long the key has been held (`chargedPower`), using the browser's clock and the key event's own timestamp, not counted up frame by frame. So the same hold always gives the same power, even if the game drops frames. On release, `input.js` hands the power and aim to the game with `window.onShoot(power, aimX, aimY)` and resets the meter. Power-ups can change the charge speed through `window.chargeSpeedScale`.

**Aiming.** Each player has a crosshair, stored as a position in canvas pixels (`crosshairs`). `main.js` (`updateAim`) finds where the rim is on the screen and turns the crosshair's distance from it into `aimX` and `aimY` between -1 and 1. Crosshair on the rim is perfect aim (a little to one side in wind). After a shot the crosshair jumps 50-100 pixels from perfect aim in a random direction (`jumpCrosshair`), so every shot needs aiming again. Not in the 3-Point Contest, the sandbox or under Auto Aim. Without the pointer lock the jump is kept as an offset from the mouse pointer (`drift`, at most 180 pixels) instead of sliding back to it.

**Pointer lock.** While you play, the browser hides the mouse pointer and keeps it inside the game (`lockPointer`), and reports only how far the mouse moved. That way the pointer can never hit the edge of the screen. The lock is released for menus, power-up picks and results; Esc releases it; a click on the game locks it again. If the browser refuses the lock, the crosshair follows the pointer instead.

**Difficulty.** The slider (in Settings) picks one row of `DIFFICULTY_SETTINGS`: how fast the meter charges and how wide the green window is (`greenSize`). `game.js` also uses the difficulty to choose the rival and to show the golden aim dot on Easy.

**Talking to the rest of the game.** `input.js` does not know the rules. It keeps a few plain variables (`power`, `charging`, `currentSpot`, `currentCamera`, `aimX`, `aimY`) that other files read, and it calls three hooks: `window.onShoot`, `window.onShoot2` and `window.onRestart`.

**Questions you might get.**
- *Why not just use the mouse position for aim?* The crosshair has to be able to jump after a shot, and a real mouse pointer cannot be moved by a web page. So the crosshair is our own, moved by how far the mouse moves.
- *How does one keyboard serve two players?* Each player has separate keys and separate variables (`power` and `power2`, and so on), and both sets are read every frame.

## UI (Bom)

Files: `index.html`, `style.css`, `ui.js`, `menus.js`, plus `effects.js` and `crowd.js` for game feel.

**Layers.** The page is the WebGL canvas with ordinary HTML on top of it. `#ui-layer` is a box the same size as the canvas, placed exactly over it, with `pointer-events: none` so the mouse passes through to the game. Everything in the HUD (scores, clock, power meter, crosshair, floating text) is a normal HTML element positioned inside that box with CSS.

**The HUD.** `ui.js` is a set of small functions the game calls: `updateScore`, `updateTime`, `updateStreak`, `updatePowerMeter`, `updateEffects`, `showBanner`, `showToast`, and so on. Each one changes the text or style of an element. The game never touches the page itself, so the look can change without touching the rules. Scores count up one point at a time instead of jumping.

**The scoreboard matches the court.** Each court in `courts.js` has scoreboard colors, border and font. `showCourt` copies them into CSS variables (`--sb-bg`, `--sb-text`, ...) and `style.css` uses those variables, so one set of HTML gets a different look per court.

**The power meter.** The fill's height is the power percent. The green zone is an extra box placed by `setSweetZone` using percentages from the game (`Game.aimZone`), updated as the crosshair moves.

**Power-up pick.** `showPick` spins each card like a slot-machine reel. `PowerUps.reelFrames` lists what the card shows over time: quick flicks through rarities that slow down, a tease one rarity higher, then the real card. `spinReel` plays those frames with `setTimeout`, ticking on each one, then makes the card glow in its rarity's color and flash with a fanfare if it is rare or better. A card can only be chosen once it has landed. Click a card or use the keys. Two-player has its own screen with two cards per player.

**Menus.** `menus.js` shows one screen at a time inside `#menu-overlay`. The home screen (`#screen-main`) is drawn as a half court (an SVG in index.html) with the modes on the shooting spots: Campaign in the lane, Sandbox, Multiplayer, Quick Match, Daily Challenge and Minigames around the arc, and Cards, Player and Leaderboards on the benches. Other screens: Quick Match, Multiplayer (Co-op, Local multiplayer, Online multiplayer, and Tournaments greyed out), the online lobby and matchmaking, Campaign map, Player, Cards, Daily Challenge (with challenge codes), Minigames, Leaderboards, and the result screen with stars and chest cards. It also runs the tutorial (a list of 8 steps, each with a message and a test for "done") and the Sandbox panel under the game.

**3-Point Contest (Minigames).** The rules of one turn live in game.js (`CONTEST` and `state.contest`): 5 racks of 5 balls a step behind the 3-point line (`CONTEST.spots`), 60 seconds, a make worth 1 and a money ball or money-rack ball worth 2 (`contestValue`), a meter 10% faster and a slow crosshair sway, with no power-ups, gear, crowd swings or streak bonuses. `tournament.js` runs the contest of 6 around those turns: it fills the open places with AI shooters rolled as cold, good or sharpshooters (`TIERS`), plays round 1, takes the top 3 to the final (round-1 leader last) and breaks ties on makes, then a coin flip. An AI turn is either watched (game.js shoots with `state.contestAI`) or skipped and worked out at once with the same odds. The standings, champion and podium screens are at the bottom of tournament.js. `tests/contest.test.js` and `tests/tournament.test.js` check the rules without a browser.

**Settings.** `settings.js` keeps the settings in their own localStorage entry (`hoopshot3d-settings`), apart from progress, and checks every value (in range, the right kind; anything broken gets the default). Its first part runs in Node for `tests/settings.test.js`. A first visit moves the old Sound / Music boxes over. Other files read a setting with `Settings.get`: `audio.js` (`setVolume`, `setMusicVolume`), `input.js` (mouse sensitivity, only with the pointer lock), `effects.js` (screen shake). The screen applies the rest: the difficulty slider (saved only when a person moves it, so a daily challenge's fixed difficulty is not saved; locked during a match), the camera at each match start, the FPS counter, and haptics, `navigator.vibrate` on makes, sabotages that hit you, the buzzer and a win (buzzes scaled by the strength; most laptops cannot vibrate). The Menu basketball shows on the menus; in a match the pause menu has Settings, and Esc closes Settings without resuming.

**Online play (net.js).** Two computers connect with WebRTC through the PeerJS library, loaded from a CDN only when someone hosts or joins (pinned to 1.5.5 with an integrity hash). The host opens a PeerJS id made of `hoopshot3d-v<PROTOCOL>-` and a 5-character room code (letters that cannot be mixed up: no 0 / O or 1 / I / L); the guest connects to it. The free PeerJS server only introduces the two; messages then go straight between them. Each message is an object with a type `t`; `checkMessage` drops anything unknown, malformed or over 4000 characters, because nothing from the network is trusted. Both sides send `hello` (name and protocol number; different protocols refuse to play), then a `ping` every 2 seconds (the lobby shows the round trip). A third player gets `full`. Leaving sends `bye`; 9 seconds without hearing anything counts as a lost connection. Extra STUN servers (Google, Cloudflare) help the two find a direct path; when a network keeps devices apart a relay (TURN) server is needed: the team's free Metered relay (`global.relay.metered.ca`, ports 80 and 443, UDP, TCP and TLS so it gets through strict networks), in `RELAYS` (PeerJS's built-in relay is gone). A relay-only test connected in under 2 seconds with a 53 ms round trip. net.js watches the browser's ICE state and the kinds of address each side offered (host, srflx, relay), logs them to the console as `[online]`, and turns a failed or timed-out line into a plain message. The match itself is online.js: each computer runs its own game with its player as `player` and the other as `rival` (`state.online`). A shot is sent on the `shoot` event (position relative to the shooter's own hoop, speed, wind, points) and `Game.remoteShot` throws it again on the rival's hoop; that ball only looks like it scores (`isRemote` in `ballThrough` / `ballMissed`). Its real result comes in a `result` message, sent from the `settled` event after power-ups have had their say, and `Game.remoteResult` sets the outcome and the points (`netPoints`) and takes the sender's total as the truth, so the two screens cannot disagree. The host sends the clock every second (the guest corrects drift over 0.25 s), and the end of the clock emits `localend` instead of deciding: the guest sends `done`, and the host sends `overtime` (`Game.beginOvertime`) or `end` (`Game.finish`). No pause online; a closed connection mid-match is a forfeit (`Game.finish('win')`). Picks: only the host's `update` starts one (and emits `pickstart`, sent as `pick`); the guest's `remotePick` starts the same pick number. `startPick` deals the host's cards first on both computers (`theirsFirst` on the guest), so the seeded stream gives the same four cards. Each choice is emitted as `chose` and sent; `remoteChoose` applies it (or keeps it in `pendingChoices` if it arrived first). Once both chose, both games run `takeCards` in the same order, host first. The start message carries the host's difficulty (`setFixedDifficulty`), the clock message the crowd meter, and the hello each player's money spot. Match modifiers roll from the seed on both. Double sends both slots in one `chose` (`buff,sabotage2`); Take a Chance sends `reroll`, and online each player rerolls from a stream of their own (`pick.rerollRandom`), so two rerolls at once still match; Right Is Wrong is applied only by the shooter's game (`isRemote` in `settle`); results carry `streak` and `best`, and the host's `decide` asks `Game.overtimeDue()` (Crunch Time, Streak). tests/online.test.js runs a host and a guest game side by side and checks they agree. Find a match (Online multiplayer, `Net.findMatch`) uses 10 fixed waiting-spot ids (`queueId`, with the protocol in them): scan every spot at once (`scanSlots`; the first to answer is the match, others are closed), else wait in the lowest free spot (`claimSlot`, the next on `unavailable-id`), and from a higher spot keep scanning the lower ones every 4 seconds. A connection only counts after the hellos (`candidate`); one that closes, says `full` or never says hello is dropped and the search goes on (`dropCandidate`). Once paired the waiting spot is given back (`peer.disconnect()` keeps the line open), and online.js starts the match on a random court. A `session` counter keeps a late goodbye from ending a newer search.

**Leaderboards.** `leaderboards.js` keeps every board in one localStorage entry. A board is a list of up to 10 `{ name, value, date }` under a key such as `quick:home:Medium:score` or `campaign:ymca:score`, made from the court or stage id, so a new court needs no code change. At game over `menus.js` calls `Leaderboards.recordGame`, which only counts one-player Quick Match and campaign games, and shows what made a board. The combo board uses `bestCombo` from game.js: real makes in a row, which cards like Instant Inferno or Second Chance cannot change (the streak can). The difficulty is the one the match started on (`state.difficulty`).

- *Q: Can a teammate's scores be seen?* No, the boards are only on the computer they were played on. A shared online board can come with the online 2-player work.
- *Q: How do I clear the boards?* In the browser console: `Leaderboards.reset()`.

**Seeds, the daily challenge and challenge codes.** Every match has a seed (`state.seed`). Each pick makes its own random-number stream from the seed and the pick number (`pickRandom` in game.js, a small "mulberry32" generator), and both cards, Player 2's cards and the rival's card at that pick come from it. So pick 3 of a seed always rolls the same cards, whatever else happened (rival shots, wind and your own shots still use `Math.random`). `challenges.js` turns today's date into a court, difficulty and seed with a text hash, and packs court, difficulty, seed and score into a short code and back. `setFixedDifficulty` in input.js sets and locks the slider for those games and puts the player's own choice back at the next normal game.

- *Q: Why do two people with the same code get different results?* Only the cards are the same. The rival AI, the wind and every shot are still live, and a skipped pick uses different odds.
- *Q: What happens to old codes if a court is added?* New courts go at the end of `courts.js`, so old codes still work. Reordering the list would break them.

**Match modifier.** At the start of a Quick Match or Multiplayer game, `Modifiers.rollShowAt` secretly picks which of the first four picks it appears at. At that pick game.js rolls the modifier (`Modifiers.roll`), runs its optional `start(game)`, and ui.js spins a third reel above the cards (`showModifierReel`), then keeps a line at the bottom of the screen (`showModifier`). Each modifier is an object in `modifiers.js`; game.js checks the active one with `hasMod(id)` where a rule changes. Double and Take a Chance change the pick screen (4 cards; rerolls with `Game.rerollPick`).

**Instant replay.** `replay.js` saves every ball's position each frame (`Replay.record`). On a make it decides whether the shot deserves a replay and plays the saved path back at 0.35x speed through a camera beside the hoop. main.js swaps that camera into the full view (after the final buzzer, before `showResults` in menus.js) or the small corner view (during the game). A view can carry its own `balls` list, so the replay view draws only the replay ball.

**Post-game stats.** `showStats` in menus.js draws the shot chart from `shooter.spotStats` (placed around the arc using each spot's angle and distance) and lists `shooter.cardsUsed`, filled in game.js when a card is picked.

**The tutorial race.** After the steps, campaign stage 1 is a normal 2-minute race with the boss twist `tutorialRace` (game.js). Coach makes shots when you lead by more than 2 and misses when Coach leads by more than 2, and shoots faster when you are more than 4 ahead. If you are still more than 10 ahead at the buzzer, Coach "drains a deep buzzer-beater" that sets the score within 10, so the race always goes to overtime. The first overtime pick offers the Placeholder Mythic (powerups.js; normal rolls never land on it), which you also get if the timer runs out, and Coach misses everything in overtime. menus.js shows a hint box during the race.

- *Q: Is the tutorial race fair?* No, on purpose: it shows overtime and a mythic card to every new player. Later stages are not scripted.
- *Q: What does the Placeholder Mythic do?* For the rest of the game every make is worth at least 3 and the green zone is 4 power points wider on each side. It stands in until the real mythic cards are designed.

**Game feel.** `effects.js` listens for game events and keeps lists of particles (confetti, fire, smoke) and ball trails for the renderer to draw. It also raises the hype meter and asks `ui.js` for floating text ("+2", "SWISH!") at the rim's place on the screen. `crowd.js` decides where fans stand (how many and how many rows depends on the court) and how high each one is jumping. The renderer draws all fans with the same shirt in one call: every frame it fills one list with two triangles per fan (`drawCrowd`).

**Sound.** The game calls `window.playSound(name)` for every event. `audio.js` plays the real recording for that name from `sounds/` (listed in `sounds/list.js`; a name with several takes picks one at random, and the streak chime rises in pitch with the streak). Each sound also has a stand-in made in code with the Web Audio API (a note that slides in pitch, `tone`, or a burst of filtered hiss, `noise`), used if a file is missing. The last-10-seconds tick-tock and the tense music under it are made in code (`tick`, `updateSuspense`). Background music comes from `MUSIC_FILES` in `sounds/list.js` (a menu track today) and fades between menus and matches. The Sound effects and Music sliders in Settings set the volumes. Browsers only allow sound after the first key press or click, so the audio starts then. Recording credits are in the README.

**Art.** Every image comes from a function in `textures.js`, so real art can replace one function at a time.

**Your player.** The Player screen in `menus.js` saves a skin tone and hair style (`Cards.getSave().shooter`). `shooter.js` turns them into colors and a list of hair shapes, which the renderer draws on the head and the menu draws as a small 2D preview.

**Questions you might get.**
- *Why HTML for the HUD instead of drawing it in WebGL?* Text, layout and animation are much easier in HTML and CSS, and it stays sharp at any size. WebGL is used for the 3D scene only.
- *How does floating text know where the rim is?* The renderer exposes `worldToScreen`, which runs a 3D point through the same view and projection matrices the picture used and returns its pixel position.

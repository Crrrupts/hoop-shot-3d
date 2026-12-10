# Hoop Shot 3D

A 3D basketball shooting game built in WebGL for CMPSC 457.

**Play it online: https://crrrupts.github.io/hoop-shot-3d/** (GitHub Pages, built from `main`; every push to `main` updates it).

**Demo video: https://youtu.be/p4LFKi5_B-g**

**Final report (PDF):** [submission/Hoop-Shot-3D-Final-Report.pdf](submission/Hoop-Shot-3D-Final-Report.pdf) · **AI Use Log (PDF):** [submission/Hoop-Shot-3D-AI-Use-Log.pdf](submission/Hoop-Shot-3D-AI-Use-Log.pdf) · **Slides (PDF):** [submission/Hoop-Shot-3D-Final-Presentation.pdf](submission/Hoop-Shot-3D-Final-Presentation.pdf)

Aim with the mouse, hold Space to charge, release to shoot. Race an AI rival who shoots at their own hoop: most points in 2 minutes wins.

## Team
The code in this repo is AI-generated (Claude), directed and reviewed by Justin Leddo, with the team's permission to update everyone's files. Every AI session is recorded in [GA1_AI_Use_Log.md](GA1_AI_Use_Log.md).

- Justin Leddo — directs and reviews the code; gameplay and physics
- Isaiah Millien — brainstorming and design; rendering
- Amit Gurung — brainstorming and design; interaction and testing
- Bom Chhetri — brainstorming and design; UI, art, and audio

## Tech
Plain WebGL with our own GLSL shaders and MV.js (no 3D engine).
`Common/MV.js` and `Common/initShaders.js` are the class libraries by Edward Angel.

## Run
Play online at https://crrrupts.github.io/hoop-shot-3d/, or open index.html with a local web server (e.g. VS Code Live Server).

**Before pushing a change, run `node tools/stamp.js`.** GitHub Pages lets browsers keep files for up to 10 minutes, so a browser could mix a new index.html with an old style.css or game.js (it once showed the Multiplayer screen as one long row). The script tags every script and the style sheet in index.html with `?v=<date and time>`, so each push makes browsers fetch matching new files.

## Controls
The game fills the browser window and keeps its 4:3 shape; Fullscreen is in Settings.

**Settings** (the orange Menu basketball at the top right of the menus, or Settings in the pause menu during a match): music and sound-effect volume, difficulty, mouse sensitivity, the camera each match starts with, vibration (on or off and its strength, on phones and tablets that can vibrate), screen shake, an FPS counter and fullscreen, plus a list of every control. Saved on this computer, apart from your progress; Reset to defaults puts them back. Difficulty can only be changed between matches.

Mouse: move the crosshair (on the rim = perfect aim; it jumps to a new spot near the rim after each shot, so aim again; the game keeps the mouse inside itself while you play, press Esc to free it, click the game to lock it again) | hold Space: charge power, release to shoot | C: change camera | R: restart | Esc or P: pause. A / D change spot in the Sandbox only; in a match the game moves you. The Orbit camera swings in front of the hoop from corner to corner (never behind it); drag the mouse to turn it. On a power-up pick: click a card, or Left arrow / 1 for the left card and Right arrow / 2 for the right card.

## Features
- 3D basketball race against an AI rival: 2-minute matches with overtime, rapid fire (several balls in the air), 5 shooting spots, streak tiers (Heating Up, On Fire, Inferno), a fan meter and a money spot.
- Graphics: our own geometry, Phong lighting with spotlights, textures painted in code, a matrix-stack hierarchy for the hoop and the 3D shooter, blending (fog, reflections, particles), soft shadows and weather (rain, snow, wind).
- Physics: real basketball sizes, a fixed 240 Hz step, collisions with the floor, backboard, pole and rim, and basket detection.
- 3 cameras (Shooter, Ball Follow, Orbit), split screen for two players, and an inset view of the rival's hoop.
- Modes: Campaign (7 courts with bosses, stars, gold and chests), Quick Match, Sandbox, Daily Challenge with challenge codes, the 3-Point Contest and HORSE minigames, and Multiplayer (Co-op on one computer, Local multiplayer with a room code, Online multiplayer).
- 80 power-up cards (10 boosts and 10 sabotages per rarity) and 10 match modifiers.
- Card collection (ball skins and gear), player customization, leaderboards, post-game stats and instant replays.
- Real sound recordings, menu music and a Settings screen (volumes, difficulty, sensitivity, camera, shake, FPS counter, fullscreen).

The sections below give the details.

## Modes
- **Campaign** (main mode): 7 stages, one per court, easiest to hardest. Each is a race against that court's boss, who has a twist (listed on the campaign screen). A win earns 1–3 stars (win, win by 10+, win without picking a sabotage), gold and a chest, and unlocks the next stage. The first stage starts with an 8-step tutorial (aiming and the power bar, the moving green zone, 5 shots per spot, the money spot, rapid fire and streaks, the fan meter, the 15-second pick and the skip bonus), then a normal 2-minute race against Coach. The race is scripted to stay within 10 points so it always goes to overtime, where you are offered a mythic card and Coach stops scoring, so you win.
- **Quick Match**: pick any court; Difficulty (in Settings) sets the rival.
- **Multiplayer** (main menu) has four choices: **Co-op**, **Local multiplayer**, **Online multiplayer** and **Tournaments** (greyed out: coming soon).
- **Online multiplayer**: press it and the game finds you an opponent anywhere (**Find a match**). You get a random name (like "Swift Falcon"), so strangers never see your name. Once two people are paired the match starts on its own on a random court after a moment, and it plays like a Local multiplayer match (power-ups, modifiers, rematch, no gold or XP). How pairing works: there are 10 waiting spots on the free PeerJS server; a searcher first tries every spot at once and plays whoever answers, otherwise takes the lowest free spot and waits; someone waiting in a higher spot keeps trying the spots below, so two people who search at the same moment still find each other (in a few seconds). After 30 seconds alone the screen suggests asking a friend to search too, or using Local multiplayer with a code. No accounts or extra servers.
- **Co-op**: two people on one computer, split screen (Player 1 left, Player 2 right).
- **Local multiplayer** (two computers on the same Wi-Fi; laptops and PCs for now): one player presses **Host** and gets a 5-letter room code; the other types it under **Join**. The two browsers then connect directly (WebRTC through the free PeerJS library and server; only the first handshake goes through the server). It works on the same Wi-Fi or between homes, but some school or work networks block it, and both players need internet. When a network keeps the two computers apart (common on school, work and guest Wi-Fi, and some home routers), a direct line is impossible and a relay (TURN) server must pass the messages along; PeerJS's own free relay no longer exists, so the game uses the team's free Metered relay (metered.ca, workspace `hoopshot3d`; free plan: 500 MB a month, hard-capped, so it never costs money). Its login is in `RELAYS` in net.js and is public on purpose (made only for this game); if it is abused or runs out, make a new credential in the Metered dashboard and paste it there. The relay is only used when a direct line fails. Once connected, both see the lobby (names, how long messages take, a **Wave** button); the host picks the court and presses **Start match**. The match is a 2-minute race like a Quick Match, each player on their own screen with the other's hoop in the small view: every shot is sent as it leaves the hands and thrown again on the other screen, and each game alone decides its own player's makes and points (and sends them with the new total), so the two screens always agree on the score. The host's coin flip decides home court, the host's clock is the one both follow, and the host decides overtime (within 10 points, once) and the final result once both clocks are over and every ball has landed. There is no pause (the menu opens but the match goes on), **R** does not restart, and leaving the match or closing the game gives the other player the win. **Rematch** on the result screen starts a new match when both press it. Power-up picks work like a Quick Match: the host's game decides when a pick comes and tells the guest's, both deal the same cards from the match's seed, each person chooses on their own screen (the other sees "Waiting for ... to pick"), and both games give out both players' cards in the same order, so every sabotage lands the same on both; a toast says what the other player picked. Both play on the host's Difficulty (it decides the meter speed and the green window), the guest's crowd meter follows the host's, and each knows the other's money spot (some cards move you by it). Match modifiers work too: both computers roll the same one at the same pick; Double sends both choices, Take a Chance sends each reroll (each player rerolls from their own stream), Right Is Wrong is turned around by the shooter's game only, and Streak and Crunch Time decide overtime on the host with both best streaks. No gold, XP or leaderboard entries online, so nobody can farm them.
  | | Player 1 | Player 2 |
  |---|---|---|
  | Move crosshair | Mouse | Arrow keys |
  | Shoot | Hold Space | Hold Enter |
  | Pick a card | 1 / 2 | Left / Right arrow |

  Each player gets their own two cards at a pick and the game waits for both. It uses the same pick odds as the other modes, power-ups reset every match, gear cards are off, and a coin flip gives one player home court (the crowd cheers that player's makes).
- **Leaderboards** (main menu): saved on this computer. Every court has two Quick Match boards per difficulty (Easy, Medium, Hard): high score (most points in one game, overtime included) and best combo (most real makes in a row). Each campaign stage has its own high-score board, and the 3-Point Contest has one per court and difficulty. Top 10, with name, score and date. The result screen says "New high score!" or "Top 10 score!", and asks for a name the first time a score makes a board. A new court added to `courts.js` gets its boards automatically. Two-player, the sandbox, the tutorial steps and challenge-code games do not count.
- **Daily Challenge** (main menu): today's date picks the court, the difficulty and the seed for the power-up rolls, so everyone who plays that day gets the same cards at each pick (and the same match modifier). Difficulty is locked during it. It has its own daily board (on this computer for now).
- **Challenge codes**: after a one-player Quick Match or daily challenge the result screen shows a code like `3M-0K9F2A-1D7` (court, difficulty, roll seed and your score, with a check letter for typos). A friend enters it on the **Daily Challenge** screen (**Play a friend's challenge code**), plays the same court, difficulty and power-up cards, and the result screen shows the score to beat. No server: only the rolls are shared, so the rival's shots and the wind still differ.
- **Post-game stats**: the result screen shows a shot chart (makes/attempts at each spot, colored by how well you shot there), shooting %, best streak and the power-ups you picked; both players in two-player.
- **Instant replay**: a buzzer-beater or a late game-winner replays full screen in slow motion from a low camera beside the hoop before the result screen (any key or click skips). A swished corner three replays in the small view in the corner while the game goes on (X skips), so replays never pause the game or use up the clock.
- **Match modifier** (Quick Match and Multiplayer, never the campaign): at one of the first four picks (chosen secretly at the start: pick 1 15%, pick 2 50%, pick 3 20%, pick 4 15%; Justin can change these in `Modifiers.SHOW_AT`) a third reel spins above the cards and lands on a modifier that applies to both players for the rest of the game; its name and effect stay at the bottom of the screen. There are 10: Permanent Power-ups, Bank Night, Legend Night, Streak, No Green, Hot Crowd, Double (4 cards, take 2), Crunch Time, Right Is Wrong and Take a Chance (reroll a card: higher rarity or lose it). They are in `modifiers.js`.
- **Minigames** (main menu): side games with their own rules.
- **HORSE** (Minigames): copy the shot or take a letter, on a full court with stands (`horse.js`, `arena.js`). One player (you or the CPU, or two people on one keyboard) sets a shot; if it goes in, the other has to make the same kind of shot from the same place (stand inside the glowing marker; a tall beam of light shows where it is, gold from far away and green once you are on it) or take a letter. Five letters (H-O-R-S-E) lose. Walk with W A S D, press Tab for the overview, and drag the mouse to look any way around (Space or Tab snaps the view back). The setter can call a shot type, B bank, F floor bounce (hold F as you let go), G swish or X off the wall, and add up to two conditions (1 blind meter, 2 moving hoop, 3 fog, 4 on the run, 5 mirror, 6 inverted). The ball has to go in the called way. 45-second shot clock; the meter follows the distance. `node tests/horse.test.js` checks that the floor, wall, bank and swish shots are accepted when made as called and rejected otherwise.
- **3-Point Contest**: a contest of 6 shooters: 1 to 6 people taking turns on one computer, each typing a name and picking a money rack, with AI shooters in the open places (just you and 5 AI shooters, up to 6 people and none). A blank name becomes "Player 2" and so on, and the same name twice gets a number; the names are remembered for next time. Each shooter in turn shoots 5 racks of 5 balls (left corner, left wing, top, right wing, right corner) with 60 seconds on the clock. A make is worth 1; the last ball on each rack is a money ball worth 2, and every ball on the shooter's chosen money rack is worth 2, so 34 is a perfect round. In round 1 everyone shoots; the top 3 go to the final and the bottom 3 are out. The final is shot again from 0, the round-1 leader last, and the best final score wins. Ties go to more makes, then a coin flip.
    - Shooting from deep is harder: the racks are a step behind the 3-point line (6.3 m, the top 6.5 m), so the green window sits high on the meter (about 83-93% power), the meter fills 10% faster and the crosshair sways a little. No power-ups, gear, crowd swings, streak bonus points or overtime, and no restarting a turn.
    - The AI shooters are rolled at random each contest: cold shooters (24-36% of balls, about 9 points a round), good shooters (40-52%, about 15) and sharpshooters (56-68%, about 21), each a little hot or cold on each rack, steadier or shakier on balls worth 2, and quicker or slower (a slow one can run out of time). There is always at least one cold shooter and one sharpshooter; the Difficulty slider makes the field weaker or stronger. Each has a made-up name, its own jersey and a random money rack.
    - Between turns the standings show every score and who is up. An AI turn can be watched on the main hoop (Skip or S ends it early, with the rest worked out at the same odds) or skipped, and "Skip to my turn" skips ahead.
    - The end: a champion screen with a trophy, spotlight and confetti, the podium and gold for a top-3 finish (150, 60, 30). If an AI shooter wins, the same podium shows where you finished. With one person playing, each round you shoot goes on a 3-Point Contest board for the court and difficulty.
- **Sandbox**: free shootaround with no clock and no rival. A panel under the game lets you change court and ball, switch any power-up or sabotage on yourself and set its level, show the golden aim dot and the power zones, use slow motion, reset the balls, and see makes/attempts per spot.
- **Player**: pick your player's skin tone (6) and hair style (short, buzz cut, afro, flat top, ponytail, bald), with a preview. Saved with your progress. Shirt, shorts and shoes are fixed for now.
- **Cards**: chests give ball skins (looks only) and gear. Duplicates plus gold level a card up (max level 5). Gear: Headband (steadier aim), Shooting Sleeve (slightly bigger rim for you), Wristband (once a game a miss may keep your streak). Progress is saved in the browser on this computer.

## How a match works
- **Live race.** You and the rival shoot at the same time at your own hoops. The small box on the left is a live camera on the rival's hoop.
- **Shoot as fast as you want.** A new ball is ready as soon as the last one leaves your hands, so several balls can be in the air.
- **The shooter.** Each player is a 3D figure standing on their spot and holding the ball. The motion follows the power bar: the knees bend and the ball rises from the chest as the bar fills (it is above the head from 60% power), the ball leaves when you let go, and the shooter follows through with a small hop and arms up. The AI rival winds up before each of its shots.
- **Spots.** Everyone starts at spot 1 (left corner) and shoots 5 times from each spot, 1 to 5 in order and around again. The game moves you after the 5th shot. The HUD shows "Spot 2, shot 3 of 5".
- **Scoring.** 2 points, 3 from the corner spots.
- **Score cap.** Bonuses multiply (Inferno, Double Points, Money Rack, the money spot), so a single basket is capped at 12 points.
- **Shot order.** With several balls in the air, results count in the order the shots were taken: a later make waits until every earlier shot has landed, so it never counts before an earlier miss. The net and the swish sound still react at once.
- **Race bar.** The bar at the top shows both scores, each player's share of the points, and who leads by how much.
- **Money spot.** Before the game each player picks one spot (on the menu) where every make counts double. It has a green ring on the floor and shows in the HUD. The AI rival picks its spot at random.
- **Streak tiers.** 2 makes in a row = Heating Up (+1 per basket), 4 = On Fire (+2), 7 = Inferno (points x2, then +2). One miss drops you to zero.
- **Power-up picks.** The two cards spin like slot-machine reels: they flick through rarities, slow down, tease one rarity higher, then land (left after 1 second, right after 1.5), with ticks, a glow in the rarity's color, and a flash and fanfare for rare or better. A card can be chosen once it has landed. Every 20–30 seconds (the first one comes early, at your 2nd make, if that is in the first 20 seconds) the game pauses and you pick one of two cards: a buff for you or a sabotage for the rival. You have 15 seconds. If you do not pick, you get no card, but your next pick uses better "after a skip" odds (then the pick after goes back to normal). The odds climb fast: pick 1 is 50% common, pick 3 is 50% epic, pick 4 and later is 50% legendary. Every mode uses the same table. Picking a card you already have levels it up. Mythic cards only appear in overtime; none are designed yet, so overtime cards are legendary for now. The one exception is the **Placeholder Mythic**, marked as a placeholder, which only the tutorial race hands out. The 80 cards (10 boosts and 10 sabotages for each rarity from common to legendary) and the rarity odds are in `powerups.js`.
- **Clock.** 2 minutes. Shots in the air at the buzzer still count. If the scores are within 10 points when the clock ends, there is a 1-minute overtime that starts with a pick. After overtime, whoever is ahead wins (level scores are a tie).
- **Difficulty** (in Settings). Easy / Medium / Hard changes how fast the meter fills and the rival (how often it scores, how fast it shoots, which cards it can pick). The AI rival also reacts to the score: up to 10% better when it is behind, up to 10% worse when it leads by more than 10. The green window on the meter is 30% bigger on Easy and 25% smaller on Hard (it always shows), and Easy also shows the golden aim dot.
- **Power meter.** Power comes from how long you hold Space, timed with the clock, so the same hold always gives the same power. The green zone is the power that scores for where you are aiming right now: it moves and changes size as you move the crosshair, and disappears if no power would score from that aim. A release in green goes in. Nothing about a shot is random: the same power and aim always give the same throw.
- **Aiming.** Crosshair on the rim is perfect aim. The golden dot (Easy, or the Guide Line card) marks the best spot; in wind it sits to one side of the rim. Shaky Hands and rain make the crosshair shake, and the shot goes exactly where the crosshair is.
- **Rim and backboard.** A hit keeps part of the ball's speed and rubs off some sideways speed. A soft touch on the rim does not bounce: the ball rolls on the rim and drops in or falls off. A ball that comes to rest on the rim is eased toward the middle after 0.8 seconds so it never gets stuck. The numbers are at the top of `physics.js` (`RESTITUTION`, `GRIP`, `ROLL_SPEED`).
- **Fan meter.** The bar at the top shows which player the crowd backs. It starts on the home team's side (you, against the AI; the coin-flip winner in two-player) and slowly drifts back there. Makes pull it your way (more for swishes, threes, streak tiers and a run of 8+ points); misses and air balls pull it toward your opponent. The crowd cheers the player it backs and boos the other. Leaning your way makes your green zone up to 3 power points wider on each side. A full meter keeps you On Fire until you miss or your opponent catches fire, and while it lasts your opponent's green zone is 35% smaller (green still always goes in).
- **Money Rack.** Once a game, for a surprise 10 seconds, every make pays double.

## Courts
Pick a court on the menu. Rules and looks are in `courts.js`.

| Court | Difficulty | What changes |
|---|---|---|
| YMCA Gym | Easiest | Bright even lights, a slightly bigger and softer rim |
| Home Gym | Normal | Nothing |
| Neon Arcade | Normal | Looks only |
| Pro Arena | Normal | Looks only, the biggest crowd |
| Boardwalk | Hard | Outdoor double rim (stiffer, thicker) and a sea wind that pushes the ball sideways |
| Rooftop | Hard | Outdoor double rim and rain: a slippery ball (shakier aim) and a floor that bounces less |
| Frozen Lake | Hardest | Outdoor double rim, gusting wind that changes direction, falling snow |

The scoreboard (score and time boxes) is styled to match each court: red bulbs in a wood frame at the Home Gym, a neon sign at the Neon Arcade, a painted wooden sign on the Boardwalk, and so on (`SCOREBOARDS` in `courts.js`).

The wind when you release is the wind that ball gets. The HUD shows it for the spot you are standing on (arrows = sideways push), and the golden aim dot moves to the side to show how far to aim off.

## Crowd and game feel
- The crowd size matches the court: 5 at the YMCA, 30 at the Home Gym, 40 at the Neon Arcade, 160 packed into 4 rows at the Pro Arena, and 5 or 6 standing at each outdoor court. Fans with the same shirt are drawn in one batch so a big crowd stays fast.
- The crowd is flat cut-out cards that bob. They jump when you score, bounce more as the **hype meter** fills, and stomp together in intense moments (last minute of a close game, overtime, or when you are On Fire).
- Makes throw confetti and float "+2" from the rim; swishes, bank shots, rim-outs ("SO CLOSE!") and air balls get their own text.
- Heating Up gives the ball an orange trail, On Fire covers it in fire and burns the net, Inferno turns the lights red-orange and makes the rim glow. Losing the streak puffs out smoke.
- The last 10 seconds turn the timer red. A shot still in the air after the buzzer drops in slow motion.

## Docs
- [docs/how-it-works.md](docs/how-it-works.md): plain-language notes on rendering, physics, input and UI, so each teammate can explain their part.
- [docs/next-steps.md](docs/next-steps.md): the current task list and decisions.
- [docs/review-checklist.md](docs/review-checklist.md): what the team needs to check by playing, and the known gaps.
- [docs/design-bible.md](docs/design-bible.md): the full design. Its "What is built" table says which parts are in the game.
- [docs/powerups-v2.md](docs/powerups-v2.md): Justin's design for the 80 power-up cards, the 10 match modifiers and the mythics on hold; [docs/powerups-v2-handoff.md](docs/powerups-v2-handoff.md) is the build handoff Claude Code followed.

## Graded requirements checklist
The 9 graded requirements, where each one is in the code, and how to see it in the game. Recheck this list after every change. Last checked on 2026-12-09 (all 9 seen working in the browser, after power-ups v2, online play, Settings and the 3-Point Contest were added).

| # | Requirement | Where it is in the code | How to see it in the game |
|---|---|---|---|
| 1 | Own 3D geometry | `geometry.js` builds every shape from numbers: `sphere` (ball, the shooter's head and hands), `torus` (rim), `cube` (backboard, pole, arm, walls, bleachers, crowd cards, the shooter's body), `plane` (court), `disc` (shadows, spot markers), `netLines` (net). No model files | Start any match. Everything on screen is one of these shapes |
| 2 | Transformations | `renderer.js`: `drawBall` translates, rotates (spin) and scales the unit sphere; `drawBox` scales one unit cube into the backboard, pole, arm and bleachers | Shoot: the ball moves and spins. The backboard and the pole are the same cube at different sizes |
| 3 | lookAt camera, 3 views | `camera.js` works out eye / at / up for the Shooter, Ball Follow and Orbit views; `renderer.js` `drawView` calls `lookAt` and `perspective` | Press C during a match to switch between the 3 views. In Orbit, drag the mouse |
| 4 | Interaction | `input.js`: mouse (crosshair), Space (power), C (camera), R (restart), the difficulty slider (in Settings), and A / D (spot) in the Sandbox | Use the mouse, Space, C and R in a Quick Match, and the Difficulty slider in Settings (the Menu basketball) between matches. Use A / D in the Sandbox (in a match the game moves you between spots) |
| 5 | Animation | `main.js` frame loop (`requestAnimationFrame`); `physics.js` ball flight; `renderer.js` springs for the net, rim and backboard; `shooter.js` shooting motion; `game.js` `updateHoop` slides the hoop | Shoot and watch the ball fly, the net stretch on a make, and the rim and board shake on a hit. For the moving hoop open `index.html?test=moving`, or tick Moving Hoop in the Sandbox |
| 6 | Lighting (Phong) | The fragment shader in `index.html`: ambient + diffuse + specular for up to 3 lights, with spotlight cones. Lights are set per court in `courts.js`; materials in `renderer.js`. Reflections are lit by mirrored lights (`drawReflection`) | Home Gym: the spotlight pool on the floor, the shine on the varnished floor and the bright highlight on the rim. The Blackout card (Sandbox) leaves one spotlight on the hoop |
| 7 | Advanced: collisions and physics | `physics.js`: gravity with a fixed 240 Hz step, sphere against floor, backboard and pole (boxes) and rim (torus), basket detection. Checked by `tests/physics.test.js` | Miss on purpose: the ball bounces off the rim, the board and the floor. A make only counts when the ball drops through the rim |
| 8 | Advanced: texture mapping | `textures.js` paints the images (ball, court floors, backboards, walls, skies, crowd); the texture coordinates come from `geometry.js`; `renderer.js` `makeTexture` uploads them | The ball's seams, the court lines and the backboard square. Change court on the menu to see different floors and skies |
| 9 | Advanced: hierarchical modeling | `renderer.js`, drawn with a matrix stack (`pushMatrix` / `popMatrix`). `drawHoop`: pole → arm → backboard → rim → net. `drawShooter`: hips → thigh → shin → foot, and torso → head, and upper arm → forearm → hand; the joint angles come from `shooter.js` | A hard shot off the backboard wobbles the board, and the rim and net move with it. With Moving Hoop (`index.html?test=moving`) only the root moves and every part follows. Hold Space: the shooter's knees, elbows and shoulders bend, and each lower part follows the part above it (Orbit camera shows it best) |

## Code layout
| File | Role area | What it does |
|---|---|---|
| index.html, ui.js, style.css | Bom | Page, HUD, menus, power meter, power-up pick screen. index.html also holds the GLSL shaders |
| input.js | Amit | Mouse aim, Space power, A/D spot, C camera, R restart, difficulty; Player 2's keys |
| physics.js | Justin | Ball flight (fixed 240 Hz step), floor/backboard/pole/rim collisions, basket detection, for any number of balls and hoops |
| game.js | Justin | The match: shooting, scoring, streak tiers, clock and overtime, the AI rival, power-up picks, game events (`Game.on`) |
| powerups.js | Justin | The power-up cards, the rarity odds table, and how effects are stored and counted down |
| courts.js | Justin, Bom | The 7 courts: rules (rim, wind, rain) and looks (colors, lights, sky, weather) |
| effects.js | Justin, Bom | Game feel: hype meter, confetti, fire, smoke, ball trails, floating text, slow motion, sound hooks |
| crowd.js | Bom | Where the fans stand (size and rows per court, gaps behind the hoops) and how high each one jumps |
| cards.js | Justin, Bom | Ball and gear cards, chests, upgrades, saved progress |
| campaign.js | Justin | The 7 campaign stages (rival numbers, boss twists), stars and rewards |
| leaderboards.js | Justin | Local high-score and combo boards (top 10, saved in the browser) |
| challenges.js | Justin | Daily challenge (date to court, difficulty and seed) and challenge codes |
| modifiers.js | Justin | Match modifiers (the third roll): the list, and which pick it shows up at |
| replay.js | Justin | Instant replays: records ball flights, picks the big shots, the replay camera |
| menus.js | Bom | Menu screens, result and chest opening, tutorial steps, sandbox panel, the online lobby |
| net.js | Justin | Local multiplayer on two computers: room codes, hosting and joining through PeerJS, the relay, checked messages, ping and disconnects |
| online.js | Justin | The match between two computers: start, sending shots and results, the host's clock, overtime and the end, rematch, leaving |
| settings.js | Bom | The Settings screen (the Menu basketball): saved volume, difficulty, sensitivity, camera, haptics, shake, FPS and fullscreen settings, and the list of controls |
| tournament.js | Justin | The 3-Point Contest of 6 shooters: the AI field, rounds and the final, watching or skipping AI turns, the standings and the champion screen |
| shooter.js | Isaiah | The 3D player's pose (joint angles for the shooting motion, driven by the power bar), skin tones and hair styles |
| audio.js, sounds/ | Bom | Every sound: real recordings in `sounds/`, with a made-in-code stand-in for each |
| camera.js | Justin | Shooter, Ball Follow and Orbit views (eye/at/up for lookAt), one camera rig per player, plus the fixed rival camera |
| main.js | Justin | Frame loop; calls `window.renderScene(scene)` every frame |
| layout.js | Bom | Scales the whole game (canvas, HUD, menus) to fit the window; the Fullscreen button (in Settings) |
| geometry.js | Isaiah | Builds every mesh in code (positions, normals, texture coordinates, triangles) |
| textures.js | Isaiah, Bom | Placeholder textures painted on 2D canvases (swap in real art here) |
| renderer.js | Isaiah | WebGL setup, materials, lights, matrix stack, draws the main view and the small rival view, or a split screen for two players; floor reflections, soft shadows |
| tests/ | Amit | `physics.test.js`, `rules.test.js`, `cards.test.js`, `shooter.test.js`, `crowd.test.js`, `settings.test.js` and the rest of `tests/`, run with node |

Units are meters, y is up, the rim is above x = 0, z = 0 and the shooter is on +z. Sizes shared by physics and drawing are in `Physics` (`RIM_HEIGHT`, `RIM_RADIUS`, `BOARD`, `POLE`, ...).

**Sound (Bom):** every sound but the clock is a real recording in `sounds/` (credits below). In the last 10 seconds of the clock a wall-clock tick-tock plays each second and tense music builds under it toward the buzzer (a speeding-up heartbeat pulse, a dark drone that opens up, a climbing string-like figure and a rising hiss; the normal match music drops under it); both are made in code in `audio.js` (`tick`, `updateSuspense`), and the music follows the Music setting. `audio.js` also makes a stand-in for each one in code (Web Audio), used if a file is missing. To swap one for another recording, put the file in `sounds/` named after the sound (for example `swish.mp3`) and add its file name to `sounds/list.js`. Sound names: `click` (menu buttons and pick cards), `shoot`, `swish` (the net, on every make), `rim`, `board`, `floor`, `pole`, `buzzer`, `cheer`, `chime` (rises in pitch with the streak), `groan`, `gasp`, `airball`, `hiss`, `fire`, `stomp`, `tick`, `boo`, `reel`, `land`, `fanfare`. Use only free-to-use or self-recorded audio and list credits in this README. The Sound effects slider in Settings sets how loud they are (0% is off; saved).

**Background music:** two looping tracks, one for the menus and one for matches (played quieter, under the sound effects, and lower still while paused); the game fades between them. Put the files in `sounds/` and name them in `MUSIC_FILES` in `sounds/list.js`. With no file there is no music. The Music slider in Settings sets how loud it is (0% is off; saved). Browsers only start music after the first click or key press.

**Art hookup (Bom):** each function in `textures.js` returns one image (ball, court floor, backboard, wall, sky, crowd fan). Replace the drawing with your own image of the same layout. Court colors are in `courts.js`.

## Credits
- Menu music: "Hella Bumps" by The Cynic Project / pixelsphere.org, CC0, from OpenGameArt (https://opengameart.org/content/hella-bumps-menu-music). In `sounds/music-menu.mp3`.

Sound effects (all in `sounds/`, trimmed and leveled for the game; a file ending in -2 or -3 is another take the game picks at random):

| File | Recording | Author | License | Source |
|---|---|---|---|---|
| swish.wav | Basketball Swish | vhschool2019 | CC0 | https://freesound.org/people/vhschool2019/sounds/716930/ |
| swish-2.wav | SPRTCourt, CU_Basketball, Swish Into Net | designerschoice (Nicholas Judy) | CC-BY 4.0 | https://freesound.org/people/designerschoice/sounds/847042/ |
| swish-3.wav | Basket ball going into hoop and hitting the net | bigal13 | CC-BY 4.0 | https://freesound.org/people/bigal13/sounds/654482/ |
| rim.wav, rim-2.wav, rim-3.wav | basketball.wav (a ball hitting a rim) | reedhos | CC0 | https://freesound.org/people/reedhos/sounds/244348/ |
| board.wav | impactPlate_light_000 (Impact Sounds pack) | Kenney | CC0 | https://kenney.nl/assets/impact-sounds |
| floor.wav | BasketballBounce.wav | Blankened | CC0 | https://freesound.org/people/Blankened/sounds/505628/ |
| shoot.wav | whoosh_short_mid.wav | DJT4NN3R | CC0 | https://freesound.org/people/DJT4NN3R/sounds/449996/ |
| cheer.wav | cheering and clapping crowd 2 | AlaskaRobotics | CC0 | https://freesound.org/people/AlaskaRobotics/sounds/221567/ |
| buzzer.wav | Factory Warning Buzzer | qubodup | CC0 | https://freesound.org/people/qubodup/sounds/832414/ |
| click.wav | click_002 (Interface Sounds pack) | Kenney | CC0 | https://kenney.nl/assets/interface-sounds |
| pole.wav | hit - metallic - basketball hoop pipe 01.wav | Anthousai | CC0 | https://freesound.org/people/Anthousai/sounds/406490/ |
| boo.wav | crowd booing | HowardV | CC0 | https://freesound.org/people/HowardV/sounds/264378/ |
| boo-2.wav | Crowd Boo.wav | Freesound user (account deleted) | CC0 | https://freesound.org/s/324893/ |
| gasp.wav | small crowd gasp shock surprise | HowardV | CC0 | https://freesound.org/people/HowardV/sounds/264376/ |
| groan.wav | awww 01.wav | tim.kahn | CC-BY 4.0 | https://freesound.org/people/tim.kahn/sounds/336998/ |
| airball.wav, airball-2.wav | R08-25-Men with Various Reactions.wav | craigsmith | CC0 | https://freesound.org/people/craigsmith/sounds/480794/ |
| stomp.wav, stomp-2.wav | Rhythmic_Jumps_ses2.wav | freesound | CC0 | https://freesound.org/people/freesound/sounds/25316/ |
| fire.wav | Magic Fire Spell Movement | TheLittleCrow | CC0 | https://freesound.org/people/TheLittleCrow/sounds/761330/ |
| hiss.wav | Flamethrower | 1bob | CC0 | https://freesound.org/people/1bob/sounds/831929/ |
| chime.wav | Level Up | qubodup | CC0 | https://freesound.org/people/qubodup/sounds/442943/ |
| fanfare.wav | fasching fanfare - Karnevals Tusch [Tataa] (short) | Audeption | CC0 | https://freesound.org/people/Audeption/sounds/418525/ |
| reel.wav | slot machine reels sound.m4a | aghirlandaio | CC0 | https://freesound.org/people/aghirlandaio/sounds/415074/ |
| land.wav | confirmation_001 (Interface Sounds pack) | Kenney | CC0 | https://kenney.nl/assets/interface-sounds |

CC-BY 4.0: https://creativecommons.org/licenses/by/4.0/ (free to use with credit, as above). CC0: public domain, no credit required.

## Tests
```
node tests/physics.test.js
node tests/rules.test.js
node tests/cards.test.js
node tests/shooter.test.js
node tests/crowd.test.js
node tests/leaderboards.test.js
node tests/challenges.test.js
node tests/contest.test.js
node tests/tournament.test.js
node tests/modifiers.test.js
node tests/settings.test.js
node tests/net.test.js
node tests/online.test.js
```
The first checks that every spot can be scored, the collisions, and frame-rate independence. The second checks the match rules: streak tiers, rapid fire, power-up odds and effects, the rival's accuracy, the buzzer, overtime, the court rules (soft rim, double rim, rain, wind), practice mode, boss twists, two-player rules and a whole simulated match. The third checks chests, upgrades, gear and campaign stars and unlocks. The last checks the leaderboards: top-10 order and ties, names, which games count, the combo count, and that a new court gets boards on its own. `challenges.test.js` checks the seeded rolls, the daily challenge, challenge codes, the match modifier and the cards-used record. `contest.test.js` checks one 3-Point Contest turn: the racks from deep can be scored from and need more power, the faster meter and sway, a perfect round is 34, money balls and the money rack, the pace between balls, the end after the last ball, an AI shooter's turn and the leaderboard. `tournament.test.js` checks the contest of 6: the field and its mix of shooters, realistic AI scores, skipped turns, the cut to 3 finalists, the final order and the tiebreaks. `modifiers.test.js` checks that each of the 10 match modifiers changes the rule it says it changes. `settings.test.js` checks that saved settings are read back and that broken values fall back to the defaults. `net.test.js` checks the online messages (room codes, and that unknown or malformed messages are dropped), and `online.test.js` runs a host and a guest game side by side and checks that they agree on picks, cards, modifiers, scores and the end.

To check speed on a laptop, add `?stats` to the page address: the top-left corner shows frames per second, the slowest frame, how long the game's own code takes per frame, and how many objects are drawn.

For testing in the browser, add to the page address: `?length=30` for a short game, or `?test=moving,fog` to start with those power-ups on you (ids are in `powerups.js`).

## AI use
See [GA1_AI_Use_Log.md](GA1_AI_Use_Log.md).

# Hoop Shot 3D — HORSE Mode Plan

Dec 8, 2026 · Isaiah Millien (written with Claude) · For Justin to review before it is built

HORSE is a new local game mode. One player sets a shot; everyone else has to copy it. Miss a copy and you get a letter. Spell the word and you are out. The last player left wins. It is a turn-based skill mode: no clock, no rival racing you, no power-ups.

This plan is the full version: shoot from anywhere on a full court, five shot types, a "swish only" call, AI players, and the full-court heave with its own U-shaped meter. It is split into eight chunks at the bottom so Claude Code can build it in order. The graded requirements must keep working through every chunk.

## Rules (decided Dec 8)

| Rule | Decision |
| --- | --- |
| Mode | Its own separate mode on the main menu, not part of the campaign |
| Word | HORSE (5 letters) or PIG (3 letters, a shorter game), picked on the setup screen |
| Players | 2 to 4 on one computer, taking turns on the same mouse and keyboard. Any seat can be a person or an AI |
| Who sets | A random player sets first in the first game. The setter keeps setting as long as they keep making their shots. A missed set shot passes the setter role to the next player in order |
| Letters | Only a matcher who misses gets a letter. A setter never gets a letter for missing their own set shot |
| Last letter | A player on their last letter gets a second try at the copy. Miss both and they are out |
| Resets | Each player gets one setter do-over per game (see "Resets" below) |
| What must match | The exact spot, the shot type, the call (swish only or not) and the wind. A bank shot must touch the backboard; a swish call must not touch the rim or the board |
| No layups | No shot closer than 1.5 m to the rim |
| No repeats | A setter cannot set from within 1 m of their last set spot |
| Elimination | A player who spells the word is out. The game keeps going until one player is left |
| Off in HORSE | Power-ups, streak tiers, the Money Rack, match modifiers and the clock |

**Resets (decided Dec 8).** Each player gets one reset for the whole game. It is a setter do-over: when you are setting and miss your set shot, you can use your reset to shoot it again from the same spot with the same shot type and call, before the setter role passes on. Once it is used, it is gone for the rest of the game. The HUD shows who still has their reset, and after a missed set shot the setter gets a short prompt ("Use your reset? Y / N", or click; R already restarts the game) with a few seconds to decide. A reset is never used on a copy.

## How a turn works

1. **Pick a spot (setter only).** The camera pulls up and back into a zoomed-out third-person view of the whole court. The setter walks their player around with W A S D, or clicks a spot on the floor to walk there. The floor is shaded by difficulty, and the HUD shows the shot's rating from where they stand. 30 seconds to lock in, or the game locks in wherever they are.
2. **Pick the shot.** Number keys 1 to 5 (or the buttons on screen) choose the shot type. X toggles "swish only". Spots where no shot can score show "No shot from here" and can't be locked in.
3. **Shoot.** The camera drops to the normal shooting view and the setter shoots with that shot type's meter.
4. **If the set shot goes in:** a footprint ring is painted on the floor, and the set shot replays once so the matchers can see it (the existing instant replay in replay.js). Each matcher is then placed on that exact spot, with that shot type and call, and the same wind the setter had at release. No walking.
5. **If the set shot misses:** no letter. If the setter still has their reset, they can use it to shoot the same shot again. Otherwise the next player in order becomes the setter.

A banner says whose turn it is and what they have to do: "ZAY sets", "BOM must copy: Bank shot, swish only, rating 7".

## Shot types and meters

| Key | Shot | Meter | Where it can be used |
| --- | --- | --- | --- |
| 1 | Jump shot | Today's meter | Anywhere |
| 2 | Bank shot | Today's meter; only counts if it hits the backboard before going in | Anywhere in front of the backboard |
| 3 | Hook / floater | Fills faster, smaller green zone | Within 4 m of the rim |
| 4 | Fadeaway | The green zone slides slowly while you hold | Anywhere |
| 5 | Heave | The U meter (below): tap to start the run, tap again to release | From about 12 m out (near the half-court line) and farther |

**Swish only** (X) can be added to any shot type except the bank shot. The shot only counts if it touches nothing but net. physics.js already records `touchedRim` and `touchedBoard` on every ball, and game.js already reports `swish` and `bank` on a make, so checking a call needs no new physics.

**The U meter (heave).** The meter is a U. The first Space tap starts the run-up: the player takes a few running skip steps, and a marker starts down the left arm of the U. It speeds up through the bottom like a pendulum and climbs the right arm. The green zone sits on the right arm. A second tap releases the shot. If the marker reaches the top of the right arm with no second tap, the ball is fumbled and counts as a miss. Where the green zone sits, and how big it is, comes from the same make-window math as today's meter (`makeWindow` in game.js).

## Shot rating (1 to 10)

Every spot and shot type gets a rating, shown before anyone shoots. The rating starts from how wide the scoring power window is from that spot with perfect aim (`makeWindow`): a narrower window means a harder shot. That keeps the rating honest, because it comes from the real physics. Then:

- Distance, and how far around the arc you are (baseline and corner shots are harder)
- Behind the backboard: the shot has to arc over the board, so it rates high on its own
- The shot type adds to it (hook and fadeaway a little, heave a lot), and so does a swish call

| Rating | Label | Meter |
| --- | --- | --- |
| 1–3 | Easy | Today's Medium meter |
| 4–6 | Tough | Faster fill, grey buffer 4 wide |
| 7–8 | Deep | Faster again, grey buffer 2 wide, more crosshair shake |
| 9–10 | Crazy | Fastest, no grey buffer |

Claude Code should tune the exact speeds and buffers by playtesting, but the order must hold: a higher rating is never easier.

## Shooting from anywhere

Today a shooter can only stand on one of five fixed spots (`SPOTS` in game.js), and every shot leaves the hands at 6 to 9 m/s. HORSE needs:

- **Any spot on the floor.** `spotPosition`, `shotVelocity`, `makeWindow` and the wind math take a floor position (x, z) instead of a spot number. The five spots become presets, so the other modes play exactly as they do now.
- **A power range that grows with distance.** 9 m/s is fine near the arc, but a full-court heave needs about 16 m/s. The speed at 0% and 100% power should come from the distance to the rim, so the green zone is about the same width on the meter from anywhere and the rating (above) does the job of making far shots hard.
- **Behind the backboard.** The arc has to be high enough to clear the top of the board (about 4 m up) and drop into the rim. If no shot type can score from a spot, the spot can't be locked in.

## The full-court gym (Zay's rendering work)

The game has no full court today: the gym is two half-courts side by side, each 15 m wide and running from 5 m behind its hoop to 17 m in front (`COURT` and `ARENA` in renderer.js). HORSE needs its own layout on every one of the 7 courts:

- One court 15 m wide and about 29 m long, with the target hoop at one end and a second hoop at the far end. The far hoop is drawn but not used.
- Full-court floor lines: both keys and arcs, the half-court line and the center circle (textures.js and courts.js colors).
- The arena box, lights, crowd and weather box sized to the long court (renderer.js, crowd.js).
- Floor and wall bounds in physics.js so missed heaves bounce and roll on the long court instead of falling out of the world.

## AI players

- **Easy, Medium or Hard,** set per seat on the setup screen.
- **Setting:** the AI tries a few legal spots and shot types and picks one whose rating suits its difficulty (Easy sets easy shots; Hard sometimes goes for crazy ones). It never repeats a spot and only sets a heave on Hard.
- **Shooting:** like today's rival, the AI picks a power inside `makeWindow` plus a random error. The error grows with the rating and shrinks with difficulty, so a Hard AI makes most easy shots and some crazy ones.
- **Resets:** the AI uses its reset on a missed set shot rated 6 or higher (an easy miss isn't worth it).
- The AI's turns play at normal speed with the camera following them, so the people watching can see the shot they will have to copy.

## Wins and the series score (decided Dec 8)

- **A stat on the profile.** HORSE wins are saved on this computer by player name, the same way the leaderboards remember a name: games played, wins, and best shot rating made. AI players' results are not saved. The game has no profile screen yet, so this adds a small one (a Profile button on the main menu) that shows these HORSE stats per name; other modes can add their stats to it later.
- **The series score.** Pressing Rematch keeps the same players and keeps a running score of who is winning, like "ZAY 3 – BOM 1 – AMIT 0". It shows on the results screen and in a corner of the HUD. The series ends, and the score resets, when anyone leaves to the main menu (including Quit in the pause menu) or starts a different mode. A new game in a series starts with the player who finished last that game as the first setter.
- No gold, chests or cards for HORSE wins: it stays a just-for-fun skill mode.

## Screens and HUD

- **Main menu:** a HORSE button.
- **Setup screen:** word (HORSE or PIG); 2 to 4 seats, each with a name and Person / AI Easy / AI Medium / AI Hard; court. Start.
- **HUD:** a letters board with one row per player (letters earned lit up, the current player highlighted, a small mark if their reset is still unused), the turn banner, the shot-type bar with the selected type and the swish call, and the rating.
- **Results:** the winner, the letters each player ended on, a few stats (sets made, copies made, best shot rating made), and the series score. Buttons: **Rematch** (same players, same word, same court) and **Main menu**.
- The pause menu (Esc, P or the Menu button) works the same as in every other mode.
- Sound hooks: reuse `playSound` (letter given, player out, winner), no new sound files needed.

## Where the code goes

| File | Change |
| --- | --- |
| horse.js (new) | The HORSE rules: seats, turn order, setter and matchers, letters, last-letter second try, resets, elimination, AI decisions. Uses Game's shot functions and Game.on events; no drawing |
| game.js | Shots from any floor position; a power range that grows with distance; the shot rating; turn off the clock, picks, streaks and the rival race when `options.mode === 'horse'` |
| physics.js | Long-court floor and wall bounds; nothing else (bank and swish are already detected) |
| camera.js | The zoomed-out spot-picker rig, and the shooter rig from any floor position |
| input.js | W A S D and click-to-walk in the picker, keys 1 to 5 for the shot type, X for swish only, tap-tap for the heave |
| shooter.js | Walking, and the running skip for the heave |
| renderer.js, geometry.js, textures.js, courts.js, crowd.js | The full-court gym; the footprint ring; difficulty shading on the floor in the picker |
| ui.js, index.html, style.css | Letters board, turn banner, shot-type bar, rating, the U meter |
| menus.js | HORSE setup and results screens, Rematch, the series score, and the new Profile screen |
| cards.js (or a small new stats file) | Saving HORSE stats by player name in localStorage, wrapped in try/catch like the rest of the saved progress |
| tests/horse.test.js (new) | The rules, the rating, and shots from anywhere |

## Build order (one chunk at a time)

1. **Shoot from anywhere (half court).** Floor positions instead of spot numbers, the distance-based power range and the rating. The five-spot modes must play exactly as before (all existing tests pass unchanged). New tests: a grid of half-court spots outside 1.5 m either has a make window or is marked "No shot from here"; the rating never goes down as you move straight back from the rim.
2. **The HORSE rules, headless.** horse.js with tests only: HORSE and PIG, setter keeps setting after a make, the setter role passes on a miss, letters only for missed copies, the last-letter second try, the one-per-game setter do-over, elimination, a winner, the series score across rematches, and a whole simulated 4-player game.
3. **Setup screen, HUD and turn flow** with the jump shot only, played on the half court.
4. **The spot picker:** the zoomed-out camera, walking and click-to-walk, the floor shading, lock-in, the 30-second limit, the footprint ring, and the replay of the set shot.
5. **Shot types and calls:** bank, hook, fadeaway and swish only, with the copy rules checked.
6. **AI players.**
7. **The full-court gym** on all 7 courts (rendering and physics bounds).
8. **The heave and the U meter,** the running skip animation, then polish: results screen, Rematch and the series score, the Profile screen with saved HORSE stats, sounds, README, docs/how-it-works.md, and the AI use log entry for every chunk.

After each chunk: run every test file, play it in a headless browser, and log the session in GA1_AI_Use_Log.md.

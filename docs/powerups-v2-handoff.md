# Handoff: Hoop Shot 3D — Power-ups v2 (Claude Code)

You are continuing the WebGL basketball game for Justin's CMPSC 457 team. Justin directs and reviews; Isaiah "Zay" Millien, Amit Gurung and Bom Chhetri gave permission for their code to be updated and are credited for brainstorming and design. All code is AI-generated and must be logged as such.

Run this on **high effort**. Many of these cards change other cards (Double, Jinx, Immunity, Wipeout, Permanent Power-ups), so mistakes are easy to make.

## Sources

- Repo: https://github.com/Crrrupts/hoop-shot-3d (add it with push access, then clone it).
- **The spec: docs/powerups-v2.md.** It is Justin's design. The same file is in the claude.ai project "457 project" as `claude/powerups-v2.md`; if the two differ, the project copy wins.
- Earlier docs still apply where this round doesn't change them: docs/design-bible.md, docs/how-it-works.md, docs/review-checklist.md.

## Branch (important)

- The class deadline is **12/10**. `main` is what gets graded and must keep working.
- Create a branch `powerups-v2` from `main` and do all the work there. Push it to GitHub.
- **Do not merge into `main` or `fable-build`.** Justin plays the branch first and says when to merge.

## Before you start

1. Run every test file: `for t in tests/*.js; do node $t; done`. All must pass.
2. Load the game in a headless browser and check the console for errors, so you know the starting state is clean.

## What to build (in this order)

### 1. Pick timer and a separate clock end for each player (game.js, ui.js)

- `SETTINGS.pickChooseTime`: 5 → **15** seconds.
- Each player gets their own end time. Today there is one shared `state.timeLeft`. Keep the shared game clock for display, and add a per-player amount of time cut off the end (0 by default), so one player can stop shooting earlier than the other. Needed for Shot Clock and Ref. Overtime and the result screen must still work in Quick Match, 2 Players and the campaign.

### 2. Card system support (powerups.js, game.js)

Before adding cards, add the shared pieces the cards need:

- **Kinds of duration:** seconds, a number of shots, a number of makes, instant, and rest of game (the existing `time`, `shots`, `charges`, `instant`, `game` kinds may already cover most of these).
- **Double** (rare boost): the next power-up you receive gets everything doubled: strength, duration and shot count. Example: green +20% for 5 shots becomes +40% for 10 shots.
- **Jinx** (rare sabotage): the opponent's next power-up is cut in half the same way.
- **Shield / Immunity / Wipeout:** Shield blocks 1 sabotage; Immunity blocks all sabotage for the rest of the game; Wipeout removes all the opponent's active power-ups. Mythic sabotage (later) gets through Immunity.
- **Weather on one court only:** wind and rain that hit only one player (Calm Weather, Bubble, Rainstorm, Crosswind, Thunderstorm, Hurricane). Reuse the existing wind/rain code from the courts. Bubble and Calm Weather cancel it for their owner.
- **Against the AI rival:** a sabotage that is only visual (fog, darkness, flashlight, screen shake, inverted controls) has no effect on the AI's aim. Give each one an equal penalty to the rival's make chance, the same way Fog Machine does today (`chance -= 0.15`). Pick sensible values and list them in your note to Justin.

### 3. The cards

Replace the card `LIST` in powerups.js with the 40 boosts and 40 sabotages in docs/powerups-v2.md, using the exact names, numbers and durations written there.

- Cards marked "(in game now)" keep their current code.
- Cut: Glass Cleaner, Hot Hand, Wide Rim, Extinguisher, Moneyball and Time Freeze (Moneyball and Time Freeze are not in the v2 lists). Old Steady Hands, Sweet Spot, Guide Line, Golden Ball, Second Chance and Double Ball either become the v2 version of the same name or are removed. Follow the v2 list.
- **Mythics are on hold.** Keep the current placeholder mythic (tutorial overtime only) exactly as it is. Do not build Streak Scoring or Tax yet.
- Do not build anything from the "On hand for later" or "Spare ideas" sections.
- Build them rarity by rarity: commons first (boost and sabotage), then rares, epics, legendaries. One commit and push per rarity.
- Cards that need new visuals (Tricky's 3 windows, White Window, Total Darkness, Flashlight, Reverse, Clone's second shooter, Earthquake, Slow Motion, weather) must also show correctly in 2 Players split screen, on the right player's half only.
- Keep the pick card text short enough to fit the card.

### 4. Match modifiers (modifiers.js)

- Replace the placeholder with the 10 modifiers in docs/powerups-v2.md.
- **Legend Night:** every pick is legendary (mythics on hold).
- **Crunch Time:** always goes to a 1-minute overtime no matter the score; each player gets a legendary at the start of overtime and again at 30 seconds (mythics on hold).
- **Reveal timing:** the modifier should now be most likely to land on the 2nd pick. Today the odds are pick 1 15%, pick 2 20%, pick 3 50%, pick 4 15%. Swap picks 2 and 3 (pick 1 15%, pick 2 50%, pick 3 20%, pick 4 15%) and say in your note that Justin can change these numbers.
- Still Quick Match and 2 Players only, never the campaign.

### 5. Tutorial and text

- Update the tutorial, hint text and any card names on screen that mention cut cards (Hot Hand, Glass Cleaner, Wide Rim, Extinguisher and so on).
- The tutorial must still play a full game with overtime and give the placeholder mythic.

## Tests to add

- Every card in the list has a name, rarity, side and text, and there are exactly 10 per rarity per side.
- Double doubles strength, duration and shot count; Jinx halves them.
- Shield blocks exactly one sabotage; Immunity blocks all; Wipeout clears all active power-ups.
- Shot Clock makes one player stop 15 seconds early; Ref gives one player 10 seconds alone, and the overtime check happens after it.
- Right Is Wrong scores a miss at what a make from that spot is worth.
- Take a Chance: a reroll that is not a higher rarity loses the roll.
- Each modifier changes the rule it says it changes.

## Rules for every chunk

1. Small chunks. Each one ends with a commit and a push to `powerups-v2`. Confirm the push landed (`git ls-remote` matches your local commit).
2. Before pushing: run every test file, load the game in a headless browser and check the console for errors, and play one full Quick Match, one 2 Players game and one campaign stage to the end.
3. Never break a graded requirement. If one breaks, fix it before anything else.
4. The team does the real playtesting. You only check for bugs, crashes and broken flows.
5. Keep the code readable for students: plain JS, short comments, no new libraries.
6. Add an entry to GA1_AI_Use_Log.md for this session: the code was AI-generated (model name), what was built and how it was checked.
7. End each chunk with a short note to Justin: what changed, what to test, known bugs, and any choice you made that the spec didn't cover.

## When done

- Push the final commit to `powerups-v2` and confirm it landed.
- Open the game from the `powerups-v2` branch in the side panel so Justin can play it.
- Tell Justin it's ready to play, and that merging into `main` is one step whenever he says so.

# Power-ups v2 (Justin's designs, 12/8) — built 12/9, on main

## Status
- Built by Claude Code on the `powerups-v2` branch (7 chunks, following docs/powerups-v2-handoff.md), played by Justin, then merged into `main` on 12/9. All 80 boosts and sabotages and the 10 match modifiers are in the game (`powerups.js`, `modifiers.js`).
- Power-up picks last 15 seconds (was 5). Each player has their own clock end (Shot Clock, Ref).
- The modifier reveal lands between the two card rolls, at pick 1 15%, pick 2 50%, pick 3 20%, pick 4 15% (`Modifiers.SHOW_AT`).
- Mythics are ON HOLD until fully ready to ship. The placeholder mythic (tutorial overtime) is unchanged; Streak Scoring and Tax wait for the full mythic set. Legend Night and Crunch Time use legendaries until then.

Rules
- Target size: 10 commons, 10 rares, 10 epics, 10 legendaries for boosts, and the same 40 for sabotages.
- Legendary: ridiculously good for a short time, OR really good for the rest of the game.
- Mythic (on hold): rest of the game. Mix:
  - 2 positive-only mythics (pure boost, no sabotage)
  - 2 negative-only mythics (pure sabotage on the opponent)
  - The rest are traditional mythics (amazing boost + sabotage effect)
  - Mythic sabotage effects get through Immunity.
  - Mythic pick: choose between 2 mythics, with 20 seconds to decide.
- No cards that just raise your next pick's rarity: skipping a pick already does that.

## Themes to build on
- Weather: use it for both power-ups (e.g. Calm Weather, Bubble) and sabotages (e.g. Rainstorm, Crosswind, Thunderstorm, Hurricane).

## Boosts — 40/40 (in the game)
Common (10/10)
- Bank shots +2 for next 3 shots
- Green window +20% for 5 shots
- Rim 15% larger for 15 seconds
- Next miss doesn't break streak (Second Chance, moved from rare)
- Steady Hands: meter charges 20% slower for 5 shots
- Guide Line: golden aim dot for 3 shots
- Swish Bonus: swishes worth +1 for 15 seconds
- Crowd Pop: fan meter moves 15% toward your side
- Spot Skip: move to your double spot right away
- Calm Weather: no wind or rain on your shots for 15 seconds

Rare (10/10)
- Instant inferno: straight On Fire
- Meter slows down inside the green window for 20 seconds
- Double points for 10 seconds (moved from common)
- Crowd is yours: fan meter swings to halfway past the middle on your side (moved from common)
- Green window doubled for 5 shots
- Iron Streak: your streak never drops below 2, for 30 seconds
- Rim Magnet: shots that hit the rim roll in instead of out, for 15 seconds
- Spot Up: your next 3 shots count as if from your double spot
- Momentum: each make in a row adds +1 point, for 15 seconds
- Double: doubles everything about your next power-up — strength, duration and shot count (e.g. green +20% for 5 shots becomes +40% for 10 shots)

Epic (10/10)
- Green window doubled for 20 seconds
- White window outside the green window: 50% of shots in it go in
- Safe from 1 opponent sabotage
- Rim doubles in size for 20 seconds
- Comeback: after each missed shot, your next shot is worth x3, for 15 seconds
- Bubble: removes wind and rain effects on your shots for the rest of the game
- Spot Lock: every shot counts as if from your double spot, for 20 seconds
- Green Means Points: green-window makes are worth +2, for 20 seconds
- Triple Threat: every 3rd make in a row is worth x3, for 30 seconds
- Full House: your fan meter maxes out right away

Legendary (10/10)
- 5x balls per shot for 10 seconds
- Streak never breaks (rest of game)
- Auto aim (rest of game)
- Fan Favorite: your fan meter never drops below neutral (rest of game)
- Clone: a second shooter copies every shot you take for 20 seconds
- Immunity: blocks all opponent sabotage (rest of game); a mythic can override it
- Green window doubled (rest of game)
- Jackpot: each make has a 25% chance to be worth x5 (rest of game)
- Ref: when regulation ends, you get 10 extra seconds to shoot alone (opponent can't shoot). The overtime check happens after those 10 seconds, so if you get past the overtime threshold (more than 10 ahead) the game ends with no overtime. (Replaces the Time Freeze idea.)
- Insurance: misses are worth +2 points (rest of game)

## Sabotages — 40/40 (in the game)
Common (10/10)
- Fast Meter (in game now): opponent's meter charges 30% faster for 3 shots
- Shaky Hands (in game now): opponent's aim wobbles for 3 shots
- Heckler (in game now): a loud fan shakes the opponent's camera for 2 shots
- Butterfingers: their next shot slips out weak
- Squeeze: their green window is 20% smaller for 5 shots
- Off Spot: moves them to the spot farthest from their double spot
- Foot on the Line: their next 3 makes are worth -1 (minimum 1)
- Boo Birds: their fan meter drops 15–20%
- Delay: a short delay before each of their next 3 shots
- Flashlight: a fan shines a flashlight at their screen for 2 shots

Rare (10/10)
- Blind Meter (in game now): hides the opponent's green zone for 3 shots
- Tiny Rim (in game now): opponent's rim 15% smaller for 15 seconds
- Fog Machine (in game now): gray fog covers the opponent's court for 10 seconds, making the hoop hard to see (visual only; against the AI it lowers the rival's chance by 15%; green window does not change)
- Rainstorm: heavy rain on their court for 15 seconds
- Crosswind: strong wind on their court for 15 seconds
- Half Points: their makes are worth half for 10 seconds
- Cold Streak: they can't heat up for 20 seconds (also covers what Extinguisher did)
- Green Shift: their green window moves every shot, for 5 shots
- Jinx: their next power-up is cut in half (the opposite of Double)
- Crowd Turn: their fan meter resets to neutral

Epic (10/10)
- Moving Hoop (in game now): opponent's hoop slides side to side for 15 seconds
- Slippery Ball (in game now): opponent's ball bounces wildly off the rim for 15 seconds
- Freeze Out: their meter freezes in place for 3 shots
- Thunderstorm: rain, wind and lightning flashes on their court for 20 seconds
- Ice Court: their aim drifts for 15 seconds
- Auto Release: their meter releases at a random point, for 3 shots
- One at a Time: they can only have 1 ball in the air, for 15 seconds
- Green Gone: no green window for 20 seconds
- Tricky: their meter shows 3 green windows for 30 seconds; only one is real, and any release outside the real one is a miss
- Earthquake: their screen shakes, their aim shakes, and their meter is fast, for 15 seconds

Legendary (10/10)
- Blackout (in game now): opponent's lights go out for 10 seconds, except a spotlight on the hoop
- Hurricane: extreme wind and rain on their court for 10 seconds
- Brick Wall: their hoop is blocked, so no makes, for 5 seconds
- Permafrost: they can never heat up (rest of game)
- Total Darkness: their screen goes black except the crosshair, for 10 seconds (replaces Lights Out Green)
- Streak Thief: their streak resets to 0 and you get it
- Slow Motion: their game runs at half speed for 10 seconds
- Reverse: all their controls invert for 20 seconds — mouse up is down, left is right, and the meter fills from the top down
- Wipeout: removes all their active power-ups
- Shot Clock: takes 15 seconds off their clock (they stop shooting 15 seconds before you do).

Mythic (Justin's) — ON HOLD, not in the game yet
- Positive-only #1 — Streak Scoring: each make is worth your current shots-in-a-row count (1st = 1, 2nd = 2 ... a 15 streak = 15 points per make), rest of game.
- Positive-only #2: TBD
- Negative-only #1: TBD
- Negative-only #2: TBD
- Traditional #1 — Tax: every time your opponent makes a shot, you take 20% of that shot's points from them (minimum 1 point per make), rest of game.

## Match modifiers (Justin's)
Purpose: players choose power-ups based on the modifier chosen.
Reveal: mid-game, with the highest chance of landing on the 2nd pick.
One roll per Quick Match or Multiplayer game (online too), applies to both players, never in the campaign. All 10 are in the game.

1. Permanent Power-ups: every power-up received becomes permanent for the rest of the game, including ones that already ran out. Applies to sabotages too.
2. Bank Night: all bank shots are worth x2 points for the whole game.
3. Legend Night: every pick is legendary or mythic. For now (mythics on hold): every pick is legendary.
4. Streak: the player with the longest streak at any point in the game wins.
5. No Green: green windows are disabled.
6. Hot Crowd: the fan meter moves twice as fast and matters twice as much.
7. Double: instead of 2 cards to pick from, you get 4 rolls and pick 2.
8. Crunch Time: the game always goes to an extended overtime of 1 minute, no matter the score; a mythic power-up is given at the start of overtime and again at 30 seconds. For now (mythics on hold): a legendary is given at those two points instead.
9. Right Is Wrong: all misses count as makes and all makes count as misses. A miss scores what a make from that spot would normally be worth.
10. Take a Chance: every roll can be rerolled; if the reroll isn't a higher rarity (same or lower), you lose that roll.

## On hand for later (ideas, not decided)
Legendary boost
- Steal: take the opponent's last power-up and use it yourself

Mythic (amazing + sabotage)
- Heist: every make steals 1 point from your opponent
- Eclipse: your green window doubles, theirs disappears for good
- Takeover: you're On Fire for the rest of the game, opponent can never catch fire
- Hoop Swap: your rim grows, theirs shrinks, for the rest of the game

Spare sabotage ideas (not picked)
- Common: Gust (light wind 10s), Drizzle (light rain 10s), Streak Tax (streak -1), Wobbly Rim (10s), Short Arm (next 3 shots 10% short), Fake Green (wrong spot 2 shots), Late Release (next 3 shots), Big Ball (15% bigger, 15s)
- Rare: Wrong Way (aim flips 10s), Rim Rattle (rim shots roll out 15s), Heavy Ball (20% more power 15s), Mirror (screen flips 10s), Bank Closed (banks don't count 20s), Slow Release (1s between balls 15s), Ghost Hoop (only rim visible 10s), Tilt (camera tilts 15s)
- Epic: Zero (next 3 makes worth 0), Copycat (copy their last power-up), Rim Crush (rim 30% smaller 20s), No Glass (no backboard 20s), Crowd Flip (fan meter to your side), Ghost Ball (invisible after release 20s), Cancel (removes their active power-up), Spin Cycle (camera rotates 15s), Drain (makes -1, 20s)
- Legendary: Lockdown (can't shoot 5s), Half Rim (50% smaller 10s), Bad Luck (makes 20% chance to count as misses rest of game), Cold Crowd (fan meter capped at neutral rest of game), Score Freeze (makes don't count 10s), Lights Out Green (no green rest of game)

Spare boost ideas (not picked)
- Epic: Perfect Release (next 3 shots auto-make), Hot Zone (On Fire that won't cool on a miss, 15s), Rebound (misses come back as a free shot, 15s), Triple Ball (every shot throws 3 balls, 10s), Sniper (no wobble + meter 30% slower, 20s)
- Legendary: Moneyball (every make worth 5, 10s), Swish Storm (green shots guaranteed swish, 10s), Deep Range (every make +1, rest of game)

## Cut
- Glass Cleaner (replaced by bank shots +2)
- Hot Hand (replaced by instant inferno)
- Wide Rim (replaced by rim doubles)
- Extinguisher (sabotage; Cold Streak covers it)
- Bonus Bucket, Quick Release (idea stage; ball wait is already only 0.15s)
- Lucky Roll, Rarity Up (idea stage; skipping a pick already raises rarity)
- Time Freeze idea (replaced by Ref)

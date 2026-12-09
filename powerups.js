// powerups.js — the power-up cards: the list, the rarity odds, and how each
// one is stored on a shooter. game.js decides when a pick happens and reads
// the effects; this file has no drawing and no timers of its own.
//
// Every pick shows two cards: a BUFF for you (left) and a SABOTAGE for your
// opponent (right). Numbers are Justin's (docs/powerups-v2.md).

const PowerUps = (function () {

    const RARITIES = ['common', 'rare', 'epic', 'legendary', 'mythic'];

    // Each card is { id, name, side, rarity, kind, amount, power, ai, text }.
    // kind says how long a card lasts:
    //   'time'    N seconds                        (amount = N)
    //   'shots'   your next N shots                (amount = N)
    //   'makes'   your next N makes                (amount = N)
    //   'charges' until it has been used N times   (amount = N)
    //   'next'    until its owner's next power-up (Double and Jinx)
    //   'game'    the rest of the game
    //   'instant' happens once, right away (game.js does it)
    // power (optional): how strong it is, e.g. 0.2 for "+20%" or 2 for "+2 points".
    //   Double doubles power, amount and shot count; Jinx halves them.
    // ai (optional): how much it changes the AI rival's make chance while the
    //   rival has it (the AI has no screen or meter, so a sabotage that only
    //   changes what you see is turned into a lower chance, like Fog Machine).
    // Picking a card you already have adds its amount and power again and raises its level.
    const LIST = [
        // ===== BOOSTS (help the player who picks them) =====
        // ----- Common boosts -----
        { id: 'bank',     name: 'Bank Shots',    side: 'buff', rarity: 'common', kind: 'shots', amount: 3, power: 2,
          text: 'Bank shots are worth +2 for your next 3 shots' },
        { id: 'green',    name: 'Green Window',  side: 'buff', rarity: 'common', kind: 'shots', amount: 5, power: 0.2, ai: 0.05,
          text: 'Your green window is 20% bigger for 5 shots' },
        { id: 'rim',      name: 'Bigger Rim',    side: 'buff', rarity: 'common', kind: 'time', amount: 15, power: 0.15,
          text: 'Your rim is 15% larger for 15 seconds' },
        { id: 'second',   name: 'Second Chance', side: 'buff', rarity: 'common', kind: 'charges', amount: 1,
          text: 'Your next miss does not break your streak' },
        { id: 'steady',   name: 'Steady Hands',  side: 'buff', rarity: 'common', kind: 'shots', amount: 5, power: 0.2, ai: 0.04,
          text: 'Your meter charges 20% slower for 5 shots' },
        { id: 'guide',    name: 'Guide Line',    side: 'buff', rarity: 'common', kind: 'shots', amount: 3, ai: 0.10,
          text: 'A golden aim dot for your next 3 shots' },
        { id: 'swish',    name: 'Swish Bonus',   side: 'buff', rarity: 'common', kind: 'time', amount: 15, power: 1,
          text: 'Swishes are worth +1 for 15 seconds' },
        { id: 'crowdpop', name: 'Crowd Pop',     side: 'buff', rarity: 'common', kind: 'instant', power: 0.3,
          text: 'Your fan meter moves 15% toward your side' },
        { id: 'spotskip', name: 'Spot Skip',     side: 'buff', rarity: 'common', kind: 'instant',
          text: 'Move to your money spot (makes x2) right away' },
        { id: 'calm',     name: 'Calm Weather',  side: 'buff', rarity: 'common', kind: 'time', amount: 15, calm: true,
          text: 'No wind or rain on your shots for 15 seconds' },

        // ----- Rare boosts -----
        { id: 'inferno',  name: 'Instant Inferno', side: 'buff', rarity: 'rare', kind: 'instant',
          text: 'Your streak jumps straight to On Fire' },
        { id: 'slowgreen', name: 'Slow Green',   side: 'buff', rarity: 'rare', kind: 'time', amount: 20, power: 0.5, ai: 0.06,
          text: 'Your meter slows down inside the green window for 20 seconds' },
        { id: 'doublepts', name: 'Double Points', side: 'buff', rarity: 'rare', kind: 'time', amount: 10,
          text: 'Your makes are worth double for 10 seconds' },
        { id: 'crowdyours', name: 'Crowd Is Yours', side: 'buff', rarity: 'rare', kind: 'instant', power: 0.5,
          text: 'Your fan meter swings to halfway on your side' },
        { id: 'biggreen', name: 'Big Green',     side: 'buff', rarity: 'rare', kind: 'shots', amount: 5, power: 1, ai: 0.08,
          text: 'Your green window is doubled for 5 shots' },
        { id: 'iron',     name: 'Iron Streak',   side: 'buff', rarity: 'rare', kind: 'time', amount: 30, power: 2,
          text: 'Your streak never drops below 2 for 30 seconds' },
        { id: 'magnet',   name: 'Rim Magnet',    side: 'buff', rarity: 'rare', kind: 'time', amount: 15,
          text: 'Shots that hit the rim roll in for 15 seconds' },
        { id: 'spotup',   name: 'Spot Up',       side: 'buff', rarity: 'rare', kind: 'shots', amount: 3,
          text: 'Your next 3 shots count as if from your money spot (x2)' },
        { id: 'momentum', name: 'Momentum',      side: 'buff', rarity: 'rare', kind: 'time', amount: 15, power: 1,
          text: 'Each make in a row adds +1 point for 15 seconds' },
        { id: 'double',   name: 'Double',        side: 'buff', rarity: 'rare', kind: 'next',
          text: 'Doubles your next power-up: strength, length and shots' },

        // ----- Epic boosts -----
        { id: 'greentime', name: 'Green Light',  side: 'buff', rarity: 'epic', kind: 'time', amount: 20, power: 1, ai: 0.10,
          text: 'Your green window is doubled for 20 seconds' },
        { id: 'white',    name: 'White Window',  side: 'buff', rarity: 'epic', kind: 'time', amount: 20, power: 0.5, ai: 0.06,
          text: 'White zones beside your green: half the shots there go in (20s)' },
        { id: 'shield',   name: 'Shield',        side: 'buff', rarity: 'epic', kind: 'charges', amount: 1,
          text: 'Blocks the next sabotage against you' },
        { id: 'bigrim',   name: 'Big Rim',       side: 'buff', rarity: 'epic', kind: 'time', amount: 20, power: 1,
          text: 'Your rim doubles in size for 20 seconds' },
        { id: 'comeback', name: 'Comeback',      side: 'buff', rarity: 'epic', kind: 'time', amount: 15, power: 3,
          text: 'After each miss, your next shot is worth x3, for 15 seconds' },
        { id: 'bubble',   name: 'Bubble',        side: 'buff', rarity: 'epic', kind: 'game', calm: true,
          text: 'No wind or rain on your shots for the rest of the game' },
        { id: 'spotlock', name: 'Spot Lock',     side: 'buff', rarity: 'epic', kind: 'time', amount: 20,
          text: 'Every shot counts as your money spot (x2) for 20 seconds' },
        { id: 'greenpts', name: 'Green Means Points', side: 'buff', rarity: 'epic', kind: 'time', amount: 20, power: 2,
          text: 'Makes released in the green are worth +2 for 20 seconds' },
        { id: 'triple',   name: 'Triple Threat', side: 'buff', rarity: 'epic', kind: 'time', amount: 30, power: 3,
          text: 'Every 3rd make in a row is worth x3, for 30 seconds' },
        { id: 'fullhouse', name: 'Full House',   side: 'buff', rarity: 'epic', kind: 'instant',
          text: 'Your fan meter maxes out right away' },

        // ----- Legendary boosts -----
        { id: 'fiveball', name: 'Five Ball',     side: 'buff', rarity: 'legendary', kind: 'time', amount: 10, power: 4,
          text: 'Every shot throws 5 balls for 10 seconds' },
        { id: 'unbreak',  name: 'Unbreakable',   side: 'buff', rarity: 'legendary', kind: 'game',
          text: 'Your streak never breaks for the rest of the game' },
        { id: 'autoaim',  name: 'Auto Aim',      side: 'buff', rarity: 'legendary', kind: 'game', ai: 0.12,
          text: 'Your aim is always perfect for the rest of the game' },
        { id: 'fanfav',   name: 'Fan Favorite',  side: 'buff', rarity: 'legendary', kind: 'game',
          text: 'Your fan meter never drops below neutral, rest of game' },
        { id: 'clone',    name: 'Clone',         side: 'buff', rarity: 'legendary', kind: 'time', amount: 20,
          text: 'A clone copies every shot you take for 20 seconds' },
        { id: 'immunity', name: 'Immunity',      side: 'buff', rarity: 'legendary', kind: 'game',
          text: 'Blocks every sabotage for the rest of the game' },
        { id: 'greenforever', name: 'Green Forever', side: 'buff', rarity: 'legendary', kind: 'game', power: 1, ai: 0.10,
          text: 'Your green window is doubled for the rest of the game' },
        { id: 'jackpot',  name: 'Jackpot',       side: 'buff', rarity: 'legendary', kind: 'game', power: 0.25,
          text: 'Each make has a 25% chance to be worth x5, rest of game' },
        { id: 'ref',      name: 'Ref',           side: 'buff', rarity: 'legendary', kind: 'game', power: 10,
          text: 'When time runs out, you get 10 seconds to shoot alone' },
        { id: 'insurance', name: 'Insurance',    side: 'buff', rarity: 'legendary', kind: 'game', power: 2,
          text: 'Your misses are worth +2 points for the rest of the game' },

        // PLACEHOLDER: the real mythic cards are still being designed. This
        // one is only handed out in the tutorial's overtime pick; normal
        // rolls never land on it (see rollCard).
        { id: 'placeholder', name: 'Placeholder Mythic', side: 'buff', rarity: 'mythic', kind: 'game', placeholder: true,
          text: 'PLACEHOLDER (real mythics coming). Rest of the game: every make worth 3+, much wider green zone' },

        // ===== SABOTAGES (hurt the opponent of the player who picks them) =====
        // ----- Common sabotages -----
        { id: 'fast',     name: 'Fast Meter',    side: 'sabotage', rarity: 'common', kind: 'shots', amount: 3, power: 0.3, ai: -0.08,
          text: "Opponent's meter charges 30% faster for 3 shots" },
        { id: 'shaky',    name: 'Shaky Hands',   side: 'sabotage', rarity: 'common', kind: 'shots', amount: 3, power: 1, ai: -0.10,
          text: "Opponent's aim wobbles for 3 shots" },
        { id: 'heckler',  name: 'Heckler',       side: 'sabotage', rarity: 'common', kind: 'shots', amount: 2, ai: -0.10,
          text: "A loud fan shakes the opponent's camera for their next 2 shots" },
        { id: 'butter',   name: 'Butterfingers', side: 'sabotage', rarity: 'common', kind: 'shots', amount: 1,
          text: 'Their next shot slips out weak' },
        { id: 'squeeze',  name: 'Squeeze',       side: 'sabotage', rarity: 'common', kind: 'shots', amount: 5, power: 0.2, ai: -0.05,
          text: 'Their green window is 20% smaller for 5 shots' },
        { id: 'offspot',  name: 'Off Spot',      side: 'sabotage', rarity: 'common', kind: 'instant',
          text: 'Moves them to the spot farthest from their money spot' },
        { id: 'foot',     name: 'Foot on the Line', side: 'sabotage', rarity: 'common', kind: 'makes', amount: 3, power: 1,
          text: 'Their next 3 makes are worth 1 less (never below 1)' },
        { id: 'boo',      name: 'Boo Birds',     side: 'sabotage', rarity: 'common', kind: 'instant', power: 0.35,
          text: 'Their fan meter drops 15-20%' },
        { id: 'delay',    name: 'Delay',         side: 'sabotage', rarity: 'common', kind: 'shots', amount: 3, power: 0.75,
          text: 'A short delay before each of their next 3 shots' },
        { id: 'flashlight', name: 'Flashlight',  side: 'sabotage', rarity: 'common', kind: 'shots', amount: 2, look: 'flashlight', ai: -0.10,
          text: 'A fan shines a flashlight at their screen for 2 shots' },

        // ----- Rare sabotages -----
        { id: 'blind',    name: 'Blind Meter',   side: 'sabotage', rarity: 'rare', kind: 'shots', amount: 3, ai: -0.10,
          text: "Hides the opponent's green power zone for 3 shots" },
        { id: 'tiny',     name: 'Tiny Rim',      side: 'sabotage', rarity: 'rare', kind: 'time', amount: 15, power: 0.15,
          text: "Opponent's rim is 15% smaller for 15 seconds" },
        { id: 'fog',      name: 'Fog Machine',   side: 'sabotage', rarity: 'rare', kind: 'time', amount: 10, ai: -0.15,
          text: "Gray fog covers the opponent's court for 10 seconds" },
        { id: 'rain',     name: 'Rainstorm',     side: 'sabotage', rarity: 'rare', kind: 'time', amount: 15, power: 1, rain: 0.03, ai: -0.06,
          text: 'Heavy rain on their court for 15 seconds' },
        { id: 'crosswind', name: 'Crosswind',    side: 'sabotage', rarity: 'rare', kind: 'time', amount: 15, power: 1, wind: 0.55, ai: -0.04,
          text: 'Strong wind on their court for 15 seconds' },
        { id: 'half',     name: 'Half Points',   side: 'sabotage', rarity: 'rare', kind: 'time', amount: 10,
          text: 'Their makes are worth half for 10 seconds' },
        { id: 'cold',     name: 'Cold Streak',   side: 'sabotage', rarity: 'rare', kind: 'time', amount: 20,
          text: "They cool off and can't heat up for 20 seconds" },
        { id: 'shift',    name: 'Green Shift',   side: 'sabotage', rarity: 'rare', kind: 'shots', amount: 5, ai: -0.06,
          text: 'Their green window moves every shot, for 5 shots' },
        { id: 'jinx',     name: 'Jinx',          side: 'sabotage', rarity: 'rare', kind: 'next',
          text: 'Their next power-up is cut in half' },
        { id: 'crowdturn', name: 'Crowd Turn',   side: 'sabotage', rarity: 'rare', kind: 'instant',
          text: 'Their fan meter resets to neutral' },

        // ----- Epic sabotages -----
        { id: 'moving',   name: 'Moving Hoop',   side: 'sabotage', rarity: 'epic', kind: 'time', amount: 15,
          text: "Opponent's hoop slides side to side for 15 seconds" },
        { id: 'slippery', name: 'Slippery Ball', side: 'sabotage', rarity: 'epic', kind: 'time', amount: 15,
          text: "Opponent's ball bounces wildly off the rim for 15 seconds" },
        { id: 'freezeout', name: 'Freeze Out',   side: 'sabotage', rarity: 'epic', kind: 'shots', amount: 3, ai: -0.10,
          text: 'Their power meter freezes in place for 3 shots' },
        { id: 'thunder',  name: 'Thunderstorm',  side: 'sabotage', rarity: 'epic', kind: 'time', amount: 20, power: 1,
          rain: 0.03, wind: 0.4, lightning: true, look: 'lightning', ai: -0.08,
          text: 'Rain, wind and lightning on their court for 20 seconds' },
        { id: 'ice',      name: 'Ice Court',     side: 'sabotage', rarity: 'epic', kind: 'time', amount: 15, power: 1, ai: -0.08,
          text: 'Their aim slides around like on ice for 15 seconds' },
        { id: 'autorelease', name: 'Auto Release', side: 'sabotage', rarity: 'epic', kind: 'shots', amount: 3, ai: -0.10,
          text: 'Their meter lets go at a random point, for 3 shots' },
        { id: 'oneball',  name: 'One at a Time', side: 'sabotage', rarity: 'epic', kind: 'time', amount: 15,
          text: 'They can only have 1 ball in the air for 15 seconds' },
        { id: 'greengone', name: 'Green Gone',   side: 'sabotage', rarity: 'epic', kind: 'time', amount: 20, ai: -0.10,
          text: 'No green window for 20 seconds' },
        { id: 'tricky',   name: 'Tricky',        side: 'sabotage', rarity: 'epic', kind: 'time', amount: 30, ai: -0.10,
          text: 'Their meter shows 3 green windows for 30s. Only one is real' },
        { id: 'quake',    name: 'Earthquake',    side: 'sabotage', rarity: 'epic', kind: 'time', amount: 15, power: 1, ai: -0.10,
          text: 'Their screen and aim shake and their meter is fast for 15s' },

        // ----- Legendary sabotages -----
        { id: 'blackout', name: 'Blackout',      side: 'sabotage', rarity: 'legendary', kind: 'time', amount: 10, ai: -0.25,
          text: "Opponent's lights go out for 10 seconds, except a spotlight on the hoop" },
        { id: 'hurricane', name: 'Hurricane',    side: 'sabotage', rarity: 'legendary', kind: 'time', amount: 10, power: 1,
          rain: 0.07, wind: 1.3, ai: -0.10,
          text: 'Extreme wind and rain on their court for 10 seconds' },
        { id: 'brick',    name: 'Brick Wall',    side: 'sabotage', rarity: 'legendary', kind: 'time', amount: 5,
          text: 'Their hoop is blocked: no makes for 5 seconds' },
        { id: 'permafrost', name: 'Permafrost',  side: 'sabotage', rarity: 'legendary', kind: 'game',
          text: 'They can never heat up for the rest of the game' },
        { id: 'darkness', name: 'Total Darkness', side: 'sabotage', rarity: 'legendary', kind: 'time', amount: 10, look: 'darkness', ai: -0.25,
          text: 'Their screen goes black except the crosshair for 10s' },
        { id: 'thief',    name: 'Streak Thief',  side: 'sabotage', rarity: 'legendary', kind: 'instant',
          text: 'Their streak resets to 0 and you get it' },
        { id: 'slowmo',   name: 'Slow Motion',   side: 'sabotage', rarity: 'legendary', kind: 'time', amount: 10, power: 0.5, look: 'slowmo', ai: -0.05,
          text: 'Their game runs at half speed for 10 seconds' },
        { id: 'reverse',  name: 'Reverse',       side: 'sabotage', rarity: 'legendary', kind: 'time', amount: 20, ai: -0.15,
          text: 'All their controls are upside down for 20 seconds' },
        { id: 'wipeout',  name: 'Wipeout',       side: 'sabotage', rarity: 'legendary', kind: 'instant',
          text: 'Removes all their active power-ups' },
        { id: 'shotclock', name: 'Shot Clock',   side: 'sabotage', rarity: 'legendary', kind: 'instant', power: 15,
          text: 'Takes 15 seconds off the end of their clock' },
        // HORSE-only conditions (horse.js): never drawn as cards (rarity 'horse'
        // is in no odds row), called by the setter for one shot
        { id: 'running',  name: 'On the Run',    side: 'sabotage', rarity: 'horse',     kind: 'shots', amount: 1,
          text: 'Shoot while moving' },
        { id: 'mirror',   name: 'Mirror',        side: 'sabotage', rarity: 'horse',     kind: 'shots', amount: 1,
          text: 'Aim in a mirror' },
        { id: 'inverted', name: 'Inverted',      side: 'sabotage', rarity: 'horse',     kind: 'shots', amount: 1,
          text: 'Mouse left is right, up is down' }
    ];

    // ---------- Rarity odds (percent): common, rare, epic, legendary, mythic ----------
    // Each pick has its own row, and the odds climb fast. Every mode uses
    // the same table (for now). Mythic cards only appear in overtime.
    // Pick 4's 15% common / 5% rare is on purpose: a late common is a real risk.
    const ODDS = {
        picks: [
            [50, 40, 7, 3, 0],          // pick 1
            [35, 50, 10, 5, 0],         // pick 2
            [15, 25, 50, 10, 0],        // pick 3
            [15, 5, 30, 50, 0]          // pick 4 and later
        ],
        // Used instead when you skipped your previous pick (let the timer run out).
        // Common and rare are cut to 30% of normal; 80% of what they lose goes to
        // epic (up to 50%) and the rest to legendary. Pick 1 has none: nothing comes before it.
        afterSkip: [
            null,                       // pick 1
            [10.5, 15, 50, 24.5, 0],    // pick 2 after a skip
            [4.5, 7.5, 50, 38, 0],      // pick 3 after a skip
            [4.5, 1.5, 41.2, 52.8, 0]   // pick 4 and later after a skip
        ],
        overtime: [0, 0, 0, 0, 100]
    };

    // Which odds row applies. pickNumber starts at 1.
    // skipped: true if this player skipped their previous pick. Only the very
    // next pick uses the "after a skip" row; the one after goes back to normal.
    function oddsRow(pickNumber, overtime, skipped) {
        if (overtime) return ODDS.overtime;
        const index = Math.min(Math.max(pickNumber, 1), ODDS.picks.length) - 1;
        if (skipped && ODDS.afterSkip[index]) return ODDS.afterSkip[index];
        return ODDS.picks[index];
    }

    // Roll a rarity from an odds row. rand is a number from 0 to 1.
    function rollRarity(row, rand) {
        let roll = rand * 100;
        for (let i = 0; i < row.length; i++) {
            if (roll < row[i]) return RARITIES[i];
            roll -= row[i];
        }
        return RARITIES[0];
    }

    // Pick a random card of one side ('buff' or 'sabotage') and rarity.
    // maxRarity (optional) caps it, e.g. 'rare' for an early campaign rival.
    // If no card of that rarity exists yet (the mythics are not designed),
    // step down to the next rarity that has one. Placeholder cards are never rolled.
    function rollCard(side, row, maxRarity, random) {
        random = random || Math.random;
        let index = RARITIES.indexOf(rollRarity(row, random()));
        if (maxRarity) index = Math.min(index, RARITIES.indexOf(maxRarity));
        while (index >= 0) {
            const choices = LIST.filter((c) => c.side === side && c.rarity === RARITIES[index] && !c.placeholder);
            if (choices.length) return choices[Math.floor(random() * choices.length)];
            index--;
        }
        return null;
    }

    function byId(id) {
        return LIST.find((c) => c.id === id);
    }

    // ---------- The slot-machine reel on the pick screen ----------
    // Each card spins like a reel before it lands. reelFrames lists what a
    // card shows over time:
    //   finalRarity   the rarity it will land on
    //   landAt        seconds until it lands (the left card lands first)
    // Returns [{ at, rarity, tease, landed }]. The frames start fast and slow
    // down, like a reel coming to a stop. Just before landing it "teases"
    // the next rarity up, then drops to the real one.
    const REEL_STRIP = ['common', 'rare', 'common', 'epic', 'common', 'rare', 'legendary', 'common', 'rare', 'epic'];
    function reelFrames(finalRarity, landAt) {
        // gaps between frames grow by 18% each time
        const gaps = [];
        let total = 0, gap = 0.04;
        while (total < landAt) { gaps.push(gap); total += gap; gap *= 1.18; }
        const fit = landAt / total;                     // stretch so the last frame is exactly at landAt
        const frames = [];
        let at = 0;
        gaps.forEach((g, i) => {
            at += g * fit;
            frames.push({ at: at, rarity: REEL_STRIP[i % REEL_STRIP.length], tease: false, landed: false });
        });
        const last = frames[frames.length - 1];
        last.rarity = finalRarity;
        last.landed = true;
        last.at = landAt;
        // the tease: one rarity higher on the frame before landing (nothing is above mythic)
        const index = RARITIES.indexOf(finalRarity);
        if (frames.length > 1 && index < RARITIES.length - 1) {
            frames[frames.length - 2].rarity = RARITIES[index + 1];
            frames[frames.length - 2].tease = true;
        }
        return frames;
    }

    // ---------- Effects on a shooter ----------
    // shooter.effects[id] = { level, left, power, permanent }
    //   left       shots, makes, seconds or charges remaining
    //   power      how strong it is now (the card's power, scaled by Double / Jinx, added up)
    //   permanent  true = never runs out (the Permanent Power-ups match modifier)

    // Scale a count of shots, makes or charges by Double (x2) or Jinx (x0.5).
    // Halving rounds down but never below 1 (3 shots -> 1, 5 shots -> 2).
    function scaleCount(n, scale) {
        if (scale >= 1) return Math.round(n * scale);
        return Math.max(1, Math.floor(n * scale));
    }

    // Give a card's effect to a shooter (the picker for buffs, the opponent
    // for sabotages). Instant cards are handled by game.js.
    // scale (optional): 2 = doubled by Double, 0.5 = halved by Jinx.
    // permanent (optional): it never runs out.
    function addEffect(shooter, card, scale, permanent) {
        if (card.kind === 'instant') return;
        scale = scale || 1;
        const e = shooter.effects[card.id] || { level: 0, left: 0, power: 0 };
        e.level++;
        if (card.kind === 'time') e.left += card.amount * scale;
        else if (card.kind === 'next') e.left = 1;
        else if (card.kind !== 'game') e.left += scaleCount(card.amount, scale);
        if (card.power) e.power += card.power * scale;
        if (permanent) e.permanent = true;
        shooter.effects[card.id] = e;
    }

    function has(shooter, id) {
        return !!shooter.effects[id];
    }
    function level(shooter, id) {
        return shooter.effects[id] ? shooter.effects[id].level : 0;
    }
    // How strong an effect is (e.g. 0.2 for "+20%"), 0 if the shooter does not have it.
    // (An effect set by hand without a power, like a boss twist, uses the card's power.)
    function power(shooter, id) {
        const e = shooter.effects[id];
        if (!e) return 0;
        if (e.power !== undefined) return e.power;
        const card = byId(id);
        return card && card.power ? card.power * (e.level || 1) : 0;
    }

    // Use up one shot, make or charge of an effect. Returns true if the shooter had it.
    function useOne(shooter, id) {
        const e = shooter.effects[id];
        if (!e) return false;
        if (e.permanent) return true;
        e.left--;
        if (e.left <= 0) delete shooter.effects[id];
        return true;
    }

    // A shot was thrown / a make was counted: every "next N shots" or
    // "next N makes" effect on the shooter loses one
    function countDown(shooter, kind) {
        for (const id in shooter.effects) {
            const card = byId(id);
            if (card && card.kind === kind) useOne(shooter, id);
        }
    }

    // Count down the timed effects
    function tick(shooter, dt) {
        for (const id in shooter.effects) {
            const card = byId(id), e = shooter.effects[id];
            if (!card || card.kind !== 'time' || e.permanent) continue;
            e.left -= dt;
            if (e.left <= 0) delete shooter.effects[id];
        }
    }

    // Take away every buff a shooter has (the Wipeout sabotage)
    function removeBuffs(shooter) {
        for (const id in shooter.effects) {
            const card = byId(id);
            if (card && card.side === 'buff') delete shooter.effects[id];
        }
    }

    // How much the shooter's power-ups change the AI rival's make chance
    // (the ai numbers in LIST, added up)
    function aiChance(shooter) {
        let total = 0;
        for (const id in shooter.effects) {
            const card = byId(id);
            if (card && card.ai) total += card.ai;
        }
        return total;
    }

    // Short list for the HUD, e.g. [{ name: 'Tiny Rim', side: 'sabotage', label: '12s' }]
    function describe(shooter) {
        const out = [];
        for (const id in shooter.effects) {
            const card = byId(id), e = shooter.effects[id];
            if (!card) continue;
            let label = '';
            if (e.permanent) label = 'forever';
            else if (card.kind === 'time') label = Math.ceil(e.left) + 's';
            else if (card.kind === 'game') label = e.level > 1 ? 'x' + e.level : '';
            else if (card.kind === 'next') label = 'next card';
            else label = 'x' + e.left;
            out.push({ id: id, name: card.name, side: card.side, rarity: card.rarity, label: label });
        }
        return out;
    }

    return { RARITIES, LIST, ODDS, oddsRow, rollRarity, rollCard, reelFrames, byId, scaleCount, addEffect, has, level, power,
        useOne, countDown, tick, removeBuffs, aiChance, describe };
})();

if (typeof module !== 'undefined') module.exports = PowerUps;

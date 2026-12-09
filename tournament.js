// tournament.js — the 3-Point Contest minigame as a contest of 6 shooters.
//
// 1 to 6 people (taking turns on one computer) and AI contestants make 6. In round
// 1 everyone shoots one round (game.js plays each turn: 5 racks of 5 balls,
// see CONTEST there). The top 3 go to the final; the bottom 3 are out. In the
// final the 3 shoot again, the round-1 leader last, and the best final score
// wins. Ties go to the shooter with more makes, then to a coin flip.
//
// Each AI contestant is a cold shooter, a good one or a sharpshooter, rolled at
// random (the Difficulty slider makes the field weaker or stronger), and is a
// little hot or cold on each rack. You can watch an AI turn on the main hoop
// or skip it: a skipped turn is worked out at once with the same odds.
//
// The rules below run without a browser (tests/tournament.test.js); the
// screens at the bottom only in the browser.

const Tournament = (function () {

    const SIZE = 6;                 // shooters in the contest
    const FINALISTS = 3;            // the top 3 of round 1 shoot the final
    const ROUNDS = ['Round 1', 'Final'];
    const RACKS = 5, PER_RACK = 5, BALLS = RACKS * PER_RACK;
    const CLOCK = 60, BALL_TIME = 0.5, MOVE_TIME = 1.5;     // the same as CONTEST in game.js (checked by the tests)

    // How each kind of AI shooter shoots. accuracy: the chance a ball goes in;
    // pace: seconds it takes after picking up a ball; clutch: added on a ball
    // worth 2 (nerves); form: how hot or cold it can be on one rack, each way.
    const TIERS = {
        cold:  { name: 'Cold shooter', accuracy: [0.24, 0.36], pace: [1.1, 1.5], clutch: -0.05, form: 0.10 },
        good:  { name: 'Good shooter', accuracy: [0.40, 0.52], pace: [0.95, 1.3], clutch: 0, form: 0.08 },
        great: { name: 'Sharpshooter', accuracy: [0.56, 0.68], pace: [0.8, 1.1], clutch: 0.03, form: 0.06 }
    };
    // How often each kind turns up, by difficulty
    const FIELD_ODDS = {
        Easy:   { cold: 0.45, good: 0.40, great: 0.15 },
        Medium: { cold: 0.30, good: 0.40, great: 0.30 },
        Hard:   { cold: 0.15, good: 0.40, great: 0.45 }
    };
    // Made-up names (no real players)
    const NAMES = ['Marcus Hale', 'Dre Collins', 'Tyler Banks', 'Jalen Pryor', 'Sammy Ortiz', 'Kenji Walsh',
        'Luca Romano', 'Owen Fitch', 'Theo Grant', 'Malik Doss', 'Rafa Mendez', 'Eli Navarro', 'Cody Strand', 'Nico Abara'];
    // Jersey colors [red, green, blue] 0..1, and the skin tones and hair styles from shooter.js
    const SHIRTS = [[0.13, 0.45, 0.85], [0.95, 0.55, 0.10], [0.15, 0.62, 0.32], [0.55, 0.22, 0.70],
        [0.10, 0.10, 0.12], [0.90, 0.80, 0.15], [0.05, 0.60, 0.65], [0.80, 0.20, 0.45]];
    const SKINS = [[0.96, 0.80, 0.69], [0.80, 0.60, 0.46], [0.69, 0.49, 0.35], [0.55, 0.38, 0.28], [0.40, 0.27, 0.20], [0.28, 0.19, 0.14]];
    const HAIRS = ['short', 'buzz', 'afro', 'flat', 'ponytail', 'bald'];

    function between(random, range) { return range[0] + random() * (range[1] - range[0]); }
    function pick(random, list) { return list[Math.floor(random() * list.length)]; }
    function shuffle(random, list) {
        const out = list.slice();
        for (let i = out.length - 1; i > 0; i--) {
            const j = Math.floor(random() * (i + 1));
            [out[i], out[j]] = [out[j], out[i]];
        }
        return out;
    }
    // The people's names as typed: trimmed, at most NAME_LENGTH letters, "Player 2"
    // for a blank one, and never the same name twice ("Sam", "Sam 2")
    const NAME_LENGTH = 12;
    function playerNames(typed) {
        const out = [];
        typed.forEach((name, i) => {
            let base = String(name || '').trim().split(/ +/).join(' ').slice(0, NAME_LENGTH) || 'Player ' + (i + 1);
            let unique = base, n = 2;
            while (out.some((o) => o.toLowerCase() === unique.toLowerCase())) unique = base.slice(0, NAME_LENGTH - 2) + ' ' + n++;
            out.push(unique);
        });
        return out;
    }

    function rollTier(random, odds) {
        const r = random();
        return r < odds.cold ? 'cold' : r < odds.cold + odds.good ? 'good' : 'great';
    }

    // ---------- A new contest ----------
    // options: { humans: [{ name, moneyRack }] (0-6 people), difficulty: 'Easy' | 'Medium' | 'Hard', court, random }
    function create(options) {
        const random = options.random || Math.random;
        const odds = FIELD_ODDS[options.difficulty] || FIELD_ODDS.Medium;
        const humans = (options.humans || [{ name: 'You', moneyRack: 5 }]).slice(0, SIZE);       // AI shooters fill the open places
        const humanNames = playerNames(humans.map((h) => h.name));
        const aiCount = SIZE - humans.length;
        // the field: rolled kinds, but always at least one cold shooter and one sharpshooter
        const tiers = [];
        for (let i = 0; i < aiCount; i++) tiers.push(rollTier(random, odds));
        if (aiCount >= 3) {
            if (tiers.indexOf('cold') < 0) tiers[tiers.indexOf('good') >= 0 ? tiers.indexOf('good') : 0] = 'cold';
            if (tiers.indexOf('great') < 0) tiers[tiers.lastIndexOf('good') >= 0 ? tiers.lastIndexOf('good') : aiCount - 1] = 'great';
        }
        // (an AI shooter never has the name a person typed)
        const names = shuffle(random, NAMES.filter((n) => !humanNames.some((h) => h.toLowerCase() === n.toLowerCase())));
        const shirts = shuffle(random, SHIRTS);
        const contestants = humans.map((h, i) => ({
            id: 'h' + i, name: humanNames[i], human: true, moneyRack: h.moneyRack || 5,
            scores: [null, null], makes: [null, null], racks: [null, null], coin: random()
        }));
        tiers.forEach((tier, i) => {
            const kind = TIERS[tier];
            contestants.push({
                id: 'ai' + i, name: names[i], human: false, tier: tier,
                accuracy: between(random, kind.accuracy), pace: between(random, kind.pace),
                clutch: kind.clutch, form: kind.form,
                moneyRack: 1 + Math.floor(random() * RACKS),
                look: { shirt: shirts[i % shirts.length], skin: pick(random, SKINS), hairStyle: pick(random, HAIRS),
                    shorts: [0.12, 0.12, 0.15], shoes: [0.95, 0.95, 0.95] },
                scores: [null, null], makes: [null, null], racks: [null, null], coin: random()
            });
        });
        return {
            contestants: contestants,
            round: 0,                                   // 0 = round 1, 1 = the final
            order: shuffle(random, contestants),        // who shoots, in turn, this round
            turn: 0,                                    // whose turn it is (index into order)
            finalists: null,                            // the top 3 of round 1, once it is over
            done: false,
            court: options.court, difficulty: options.difficulty || 'Medium',
            random: random
        };
    }

    // ---------- Turns ----------
    function current(t) { return t.done ? null : t.order[t.turn] || null; }
    function roundOver(t) { return !t.done && t.turn >= t.order.length; }

    // What a ball is worth: 2 for the last ball of a rack (the money ball) or any ball of the money rack
    function ballValue(i, moneyRack) {
        return i % PER_RACK === PER_RACK - 1 || Math.floor(i / PER_RACK) + 1 === moneyRack ? 2 : 1;
    }
    function scoreOf(rack, moneyRack) {
        return rack.reduce((sum, ball, i) => sum + (ball === 'make' ? ballValue(i, moneyRack) : 0), 0);
    }

    // How an AI contestant shoots this round: hot or cold on each rack (game.js uses this when you watch)
    function aiPlan(t, c) {
        const random = t.random;
        return {
            accuracy: c.accuracy, pace: c.pace, clutch: c.clutch,
            rackForm: Array.from({ length: RACKS }, () => (random() * 2 - 1) * c.form)
        };
    }
    function chanceFor(plan, i, moneyRack) {
        const chance = plan.accuracy + plan.rackForm[Math.floor(i / PER_RACK)] + (ballValue(i, moneyRack) === 2 ? plan.clutch : 0);
        return Math.max(0.03, Math.min(0.95, chance));
    }

    // Work out an AI turn at once (Skip). The same odds and pace as a watched
    // turn: a slow shooter can run out of time with balls left on the rack.
    // from (optional): a turn skipped partway, { rack, timeLeft, plan } from game.js;
    // balls in the air are settled by their odds and the rest shot in the time left.
    function simulate(t, c, from) {
        const random = t.random;
        const plan = (from && from.plan) || aiPlan(t, c);
        const rack = from && from.rack ? from.rack.slice() : new Array(BALLS).fill(null);
        let clock = from ? from.timeLeft : CLOCK;
        for (let i = 0; i < BALLS; i++) {
            if (rack[i] === 'make' || rack[i] === 'miss') continue;
            if (rack[i] === null) {
                // the time to pick up this ball (jog to a new rack first) and shoot it
                const gap = i === 0 ? 0 : i % PER_RACK === 0 ? MOVE_TIME : BALL_TIME;
                clock -= gap + plan.pace * (0.85 + random() * 0.3);
                if (clock < 0) { rack[i] = 'left'; continue; }     // the buzzer: this ball stays on the rack
            }
            rack[i] = random() < chanceFor(plan, i, c.moneyRack) ? 'make' : 'miss';
        }
        return { score: scoreOf(rack, c.moneyRack), made: rack.filter((b) => b === 'make').length, rack: rack };
    }

    // A turn is over: save the result and move on to the next shooter
    function record(t, c, result) {
        c.scores[t.round] = result.score;
        c.makes[t.round] = result.made;
        c.racks[t.round] = result.rack;
        t.turn++;
    }

    // ---------- Standings ----------
    // Best first: score, then makes, then the coin flip
    function standings(t, round) {
        const list = round === 1 ? t.finalists : t.contestants;
        return list.slice().sort((a, b) =>
            (b.scores[round] || 0) - (a.scores[round] || 0) || (b.makes[round] || 0) - (a.makes[round] || 0) || b.coin - a.coin);
    }
    // Was this place decided by a tiebreak with the next shooter?
    function tiedWith(t, round, a, b) { return !!a && !!b && a.scores[round] === b.scores[round]; }

    // Every turn of the round is done: round 1 keeps the top 3 for the final
    // (lowest qualifier first, the leader last); the final crowns the champion.
    function finishRound(t) {
        if (t.round === 0) {
            t.finalists = standings(t, 0).slice(0, FINALISTS);
            t.round = 1;
            t.order = t.finalists.slice().reverse();
            t.turn = 0;
        } else {
            t.done = true;
            t.champion = standings(t, 1)[0];
        }
    }
    // Final places 1-6: the finalists by the final, then the rest by round 1
    function places(t) {
        const finalists = t.finalists ? standings(t, 1) : [];
        return finalists.concat(standings(t, 0).filter((c) => finalists.indexOf(c) < 0));
    }

    const logic = {
        SIZE, FINALISTS, ROUNDS, RACKS, PER_RACK, BALLS, CLOCK, BALL_TIME, MOVE_TIME, TIERS, FIELD_ODDS, NAMES, NAME_LENGTH,
        playerNames, create, current, roundOver, ballValue, scoreOf, aiPlan, chanceFor, simulate, record, standings, tiedWith, finishRound, places
    };
    if (typeof document === 'undefined') return logic;

    // ================= The screens (browser only) =================
    const $ = (id) => document.getElementById(id);
    let t = null;                   // the contest being played
    let lastNote = '';              // what happened in the last turn
    let watching = null;            // the AI turn being watched: { c, plan }
    const REWARDS = [150, 60, 30];  // gold for 1st, 2nd and 3rd (one person playing)
    const ordinal = (n) => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');     // places 1-6
    function oneHuman() { return t.contestants.filter((c) => c.human).length === 1; }

    // Start a new contest from the Minigames screen
    function begin(options) {
        t = create(options);
        lastNote = '';
        showStandings();
    }

    // The table: place, name, round 1, final, and who is in or out
    function fillTable() {
        const table = $('contest-table');
        table.innerHTML = '';
        const head = table.insertRow();
        for (const text of ['', 'Shooter', 'Round 1', 'Final']) {
            const th = document.createElement('th');
            th.textContent = text;
            head.appendChild(th);
        }
        const list = t.done || t.round === 1 ? places(t) : standings(t, 0);
        const up = current(t);
        list.forEach((c, i) => {
            const row = table.insertRow();
            const out = t.finalists && t.finalists.indexOf(c) < 0;
            row.className = (c.human ? 'human ' : '') + (out ? 'out ' : '') + (c === up ? 'up' : '');
            const shot0 = c.scores[0] !== null, shot1 = c.scores[1] !== null;
            const cells = [
                shot0 ? String(i + 1) : '',
                c.name + (c === up ? '  (up next)' : ''),
                shot0 ? `${c.scores[0]}  (${c.makes[0]}/25)` : '-',
                out ? 'out' : shot1 ? `${c.scores[1]}  (${c.makes[1]}/25)` : '-'
            ];
            cells.forEach((text) => { row.insertCell().textContent = text; });
            if (c.human && oneHuman()) {
                const tag = document.createElement('span');
                tag.className = 'you-tag';
                tag.textContent = 'YOU';
                row.cells[1].append(' ', tag);
            }
        });
    }

    function showStandings() {
        if (t.done) { showChampion(); return; }
        if (roundOver(t)) {
            const wasRound1 = t.round === 0;
            finishRound(t);
            if (t.done) { showChampion(); return; }
            if (wasRound1) {
                const names = t.finalists.map((c) => c.name).join(', ');
                const humansIn = t.finalists.filter((c) => c.human);
                const humansOut = t.contestants.filter((c) => c.human && t.finalists.indexOf(c) < 0);
                lastNote = `Round 1 is over. Into the final: ${names}.`;
                const cut = standings(t, 0);
                if (tiedWith(t, 0, cut[FINALISTS - 1], cut[FINALISTS])) lastNote += ` (${cut[FINALISTS - 1].name} took the last place on a tiebreak.)`;
                if (humansOut.length && !humansIn.length) lastNote += oneHuman() ? ' You did not make the cut.' : ' Neither player made the cut.';
                else if (humansIn.length) lastNote += oneHuman() ? ' You made the final!' : ` ${humansIn.map((c) => c.name).join(' and ')} made the final!`;
            }
        }
        const c = current(t);
        Menus.show('contest');
        $('contest-title').textContent = t.round === 0 ? 'Round 1' : 'The Final';
        $('contest-sub').textContent = t.round === 0 ? 'Everyone shoots one round. The top 3 go to the final.'
            : 'The top 3 shoot again. The best final score wins the contest.';
        $('contest-note').textContent = lastNote;
        fillTable();
        const humanStillIn = t.contestants.some((h) => h.human && (t.round === 0 || t.finalists.indexOf(h) >= 0));
        $('contest-up').textContent = c.human ? `${c.name}, you're up. Money rack: ${c.moneyRack}.` : `Up next: ${c.name}`;
        $('contest-shoot').style.display = c.human ? '' : 'none';
        $('contest-watch').style.display = c.human ? 'none' : '';
        $('contest-skip').style.display = c.human ? 'none' : '';
        const humanLater = t.order.slice(t.turn + 1).some((o) => o.human);
        $('contest-skip-all').style.display = c.human ? 'none' : '';
        $('contest-skip-all').textContent = humanLater ? (oneHuman() ? 'Skip to my turn' : 'Skip to the next player')
            : humanStillIn ? 'Skip the rest of the round' : 'Skip to the results';
        (c.human ? $('contest-shoot') : $('contest-watch')).focus();
    }

    // Play one turn in the game: a person shoots, or watch the computer shoot
    function play(c) {
        Cards.previewBall = null;
        document.activeElement.blur();
        watching = c.human ? null : { c: c, plan: aiPlan(t, c) };
        Game.start({
            mode: 'threes', court: t.court, moneySpot: c.moneyRack, shooterName: c.name,
            look: c.human ? null : c.look, shooterAI: watching ? watching.plan : null
        });
    }
    function skip(c) {
        const result = simulate(t, c);
        record(t, c, result);
        lastNote = `${c.name} scored ${result.score} (${result.made}/25).`;
    }

    // game.js finished a turn (menus.js sends every contest game-over here)
    function turnOver() {
        const c = current(t);
        if (!c) return;
        const p = Game.player;
        const rack = p.rack.map((b) => b === null ? 'left' : b);
        const result = { score: p.score, made: p.made, rack: rack };
        record(t, c, result);
        watching = null;
        lastNote = `${c.name} scored ${result.score} (${result.made}/25).`;
        if (c.human && oneHuman()) {
            // (under the name typed for the contest, or your saved name for "You")
            const board = Leaderboards.add(Leaderboards.threesKey(t.court, t.difficulty), result.score, c.name === 'You' ? null : c.name);
            if (board) lastNote += board.rank === 1 ? ' New contest high score!' : ` Top 10 contest score (#${board.rank})!`;
        }
        setTimeout(showStandings, 900);       // a moment to see the last ball land
    }
    // Skip the AI turn being watched: the rest is worked out at once
    function skipWatching() {
        if (!watching || !Game.state.contest) return;
        const c = watching.c, p = Game.player;
        const result = simulate(t, c, { rack: p.rack, timeLeft: Game.state.timeLeft, plan: watching.plan });
        Game.quit();
        record(t, c, result);
        watching = null;
        lastNote = `${c.name} scored ${result.score} (${result.made}/25).`;
        showStandings();
    }

    // ---------- The end: the champion and the podium ----------
    function showChampion() {
        const list = places(t), champ = list[0];
        const humans = list.filter((c) => c.human);
        const bestHuman = humans[0], place = list.indexOf(bestHuman) + 1;
        const won = champ.human;
        Menus.show('champion');
        const screen = $('screen-champion');
        screen.classList.toggle('won', won);
        $('champ-kicker').textContent = won ? '3-Point Contest Champion' : '3-Point Contest: final results';
        $('champ-name').textContent = champ.name;
        $('champ-line').textContent = won
            ? `${champ.scores[1]} in the final, ${champ.makes[1]} of 25 from deep.`
            : `won with ${champ.scores[1]} in the final. ` +
              (oneHuman() ? `You finished ${ordinal(place)}` : `${bestHuman.name} finished ${ordinal(place)}`) +
              (t.finalists.indexOf(bestHuman) >= 0 ? ` with ${bestHuman.scores[1]} in the final.` : ` (${bestHuman.scores[0]} in round 1).`);
        // the podium: 2nd, 1st, 3rd
        const podium = $('champ-podium');
        podium.innerHTML = '';
        [1, 0, 2].forEach((i) => {
            const c = list[i];
            const step = document.createElement('div');
            step.className = 'step step-' + (i + 1) + (c.human ? ' human' : '');
            step.style.animationDelay = (0.5 + [0.3, 0.6, 0][i]) + 's';
            const who = document.createElement('div');
            who.className = 'step-name';
            who.textContent = c.name;
            const score = document.createElement('div');
            score.className = 'step-score';
            score.textContent = c.scores[1];
            const block = document.createElement('div');
            block.className = 'step-block';
            block.textContent = i + 1;
            step.append(who, score, block);
            podium.appendChild(step);
        });
        // gold for a top-3 finish (one person playing)
        let reward = '';
        if (oneHuman() && place <= REWARDS.length) {
            Cards.addGold(REWARDS[place - 1]);
            reward = `+${REWARDS[place - 1]} gold`;
        }
        $('champ-reward').textContent = reward;
        if (won) {
            playSound('fanfare', { rarity: 'legendary' });
            setTimeout(() => playSound('cheer', { big: true }), 350);
            confetti();
        } else {
            playSound('cheer');
        }
    }

    // Confetti over the champion screen (skipped when the system asks for less motion)
    function confetti() {
        const box = $('champ-confetti');
        box.innerHTML = '';
        if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const colors = ['#ffd27a', '#fff3c4', '#f28c28', '#ffffff', '#3fcf6f', '#e8b04a'];
        for (let i = 0; i < 90; i++) {
            const bit = document.createElement('i');
            bit.style.left = Math.random() * 100 + '%';
            bit.style.background = colors[i % colors.length];
            bit.style.animationDelay = (Math.random() * 2.2) + 's';
            bit.style.animationDuration = (2.6 + Math.random() * 2.2) + 's';
            bit.style.transform = `rotate(${Math.random() * 360}deg)`;
            if (i % 3 === 0) bit.classList.add('ribbon');
            box.appendChild(bit);
        }
    }

    // ---------- Buttons ----------
    $('contest-shoot').addEventListener('click', () => play(current(t)));
    $('contest-watch').addEventListener('click', () => play(current(t)));
    $('contest-skip').addEventListener('click', () => { skip(current(t)); showStandings(); });
    $('contest-skip-all').addEventListener('click', () => {
        // skip every AI turn until a person is up (or the round ends), or to the end if nobody is left
        const humanStillIn = t.contestants.some((h) => h.human && (t.round === 0 || t.finalists.indexOf(h) >= 0));
        let c = current(t);
        while (c && !c.human) {
            skip(c);
            if (roundOver(t)) {
                if (humanStillIn) break;
                finishRound(t);
            }
            c = current(t);
        }
        showStandings();
    });
    $('contest-quit').addEventListener('click', () => { t = null; Menus.show('minigames'); });
    $('contest-skip-turn').addEventListener('click', (e) => { e.target.blur(); skipWatching(); });
    document.addEventListener('keydown', (e) => {          // S also skips the AI turn being watched
        if (e.code === 'KeyS' && !e.repeat && watching && Game.state.mode === 'playing') skipWatching();
    });
    $('champ-again').addEventListener('click', () => $('threes-play').click());
    $('champ-menu').addEventListener('click', () => Menus.show('main'));

    return Object.assign({}, logic, { begin, turnOver, skipWatching, getContest: () => t });
})();

if (typeof module !== 'undefined') module.exports = Tournament;

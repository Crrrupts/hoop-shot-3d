// online.js — 2 Players on two computers, part 2: the match.
//
// net.js connects the two computers; this file plays a Quick Match over
// that connection. Each computer runs its own game with its own player as
// "you" and the other person as the rival (game.js, state.online):
//   - Your shots are sent as they leave your hands (where from, how fast,
//     the wind), and thrown again on your hoop on their screen.
//   - Your game alone decides whether your shot went in and what it was
//     worth, and sends that with your new total. So the two screens can
//     never disagree about a score.
//   - The host runs the clock (sent every second, the guest follows it),
//     chose home court and the Money Rack, and decides overtime and the
//     final result once both clocks are done and every ball has landed.
//   - Power-up picks: the host's game decides when a pick comes and tells
//     the guest's. Both deal the same cards from the match's seed (the
//     host's first), each person chooses on their own screen, the choice is
//     sent across, and both games give out both players' cards in the same
//     order, so every sabotage, Shield and Double lands the same on both.
//   - Match modifiers: both games roll the same one at the same pick (from
//     the seed). Double sends both choices; Take a Chance sends each reroll
//     (each player rerolls from their own stream); Right Is Wrong is turned
//     around once, by the shooter's game; the Streak and Crunch Time rules
//     decide overtime on the host (with both best streaks, sent with every result).
//   - Both play on the host's difficulty, and the guest's crowd meter
//     follows the host's (sent with the clock), so the green windows match.
// No pause (the other player's game goes on), and no gold, XP or
// leaderboard entries, so nobody can farm them.

const Online = (function () {
    const MATCH_SECONDS = 120;
    let shotId = 0;
    let clockTimer = null;
    let lastStart = null;               // the last match's start message (a rematch keeps the court)
    let hostDone = false;               // host: my clock is over and my balls have landed
    let guestScore = null;              // host: the guest's final score, once their clock is done
    let iWant = false, theyWant = false;    // rematch

    const isHost = () => Net.state.role === 'host';
    const inMatch = () => !!Game.state.online && (Game.state.mode === 'playing' || Game.state.mode === 'paused' || Game.state.mode === 'picking');

    // A position relative to your own hoop (the other computer puts it on its copy of your hoop)
    function fromHoop(pos) {
        const base = Game.player.hoop.base;
        return [pos[0] - base[0], pos[1], pos[2] - base[2]];
    }

    // ---------- Starting ----------
    // The host picks the court and presses Start; both games start at once
    function hostStart(court) {
        if (!isHost() || !Net.connected()) return;
        const m = {
            t: 'start', court: court, seed: Math.floor(Math.random() * Game.SEED_RANGE),
            home: Math.random() < 0.5 ? 'host' : 'guest',              // the coin flip for home court
            moneyRackAt: MATCH_SECONDS * (0.35 + Math.random() * 0.4),  // when the surprise Money Rack comes
            length: MATCH_SECONDS,
            difficulty: getDifficultySettings().name                  // both play on the host's difficulty
        };
        Net.send(m);
        launch(m);
    }
    function launch(m) {
        lastStart = m;
        shotId = 0;
        hostDone = false; guestScore = null;
        iWant = theyWant = false;
        const homeIsMe = (m.home === 'host') === isHost();
        if (typeof Cards !== 'undefined') Cards.previewBall = null;
        if (document.activeElement) document.activeElement.blur();
        Game.start({
            mode: 'online', online: { role: Net.state.role }, court: m.court, seed: m.seed,
            home: homeIsMe ? 'player' : 'rival', moneyRackAt: m.moneyRackAt, length: m.length,
            rivalName: Net.state.them, moneySpot: Net.state.myMoney, moneySpot2: Net.state.theirMoney,
            difficulty: ['Easy', 'Medium', 'Hard'].indexOf(m.difficulty) >= 0 ? m.difficulty : 'Medium'
        });
        showBanner('HOME COURT: ' + (homeIsMe ? 'YOU' : Net.state.them.toUpperCase()), 'overtime');
        clearInterval(clockTimer);
        if (isHost()) clockTimer = setInterval(sendClock, 1000);
    }
    function sendClock() {
        if (!inMatch()) { clearInterval(clockTimer); return; }
        if (!Game.state.buzzer && Game.state.mode === 'playing') Net.send({ t: 'clock', timeLeft: Game.state.timeLeft, overtime: Game.state.overtime, fans: Game.state.fans });
    }

    // ---------- Your shots and results go to the other computer ----------
    Game.on((name, d) => {
        if (!Game.state.online) return;
        if (name === 'shoot' && d.shooter === Game.player) {
            d.ball.netId = ++shotId;
            Net.send({ t: 'shot', id: shotId, spot: d.ball.spot, points: d.ball.points,
                pos: fromHoop(d.ball.pos), vel: d.ball.vel.slice(), wind: (d.ball.wind || [0, 0, 0]).slice() });
        }
        if (name === 'settled' && d.shooter === Game.player && d.ball.netId) {
            const info = (d.ball.outcome && d.ball.outcome.info) || {};
            Net.send({ t: 'result', id: d.ball.netId, make: !!d.make, swish: !!info.swish, bank: !!info.bank,
                airball: !d.ball.touchedRim && !d.ball.touchedBoard, points: d.make ? (d.ball.scoredPoints || 0) : 0,
                score: Game.player.score, streak: Game.player.streak, best: Game.player.bestStreak });
        }
        // my clock is over and my balls have landed
        if (name === 'localend') {
            if (isHost()) { hostDone = true; decide(); }
            else Net.send({ t: 'done', score: Game.player.score });
        }
        if (name === 'gameover') clearInterval(clockTimer);
        // power-up picks: the host's game starts each one; your choice goes across
        if (name === 'pickstart') Net.send({ t: 'pick', n: d.n });
        if (name === 'chose' && d.shooter === Game.player) {
            Net.send({ t: 'chose', n: Game.state.pickNumber, slot: d.slots.join(',') });     // (two with the Double modifier)
            const pick = Game.state.pick;
            if (pick && !pick.done.rival) document.getElementById('pick-title').textContent = `Waiting for ${Net.state.them} to pick...`;
        }
        // Take a Chance: your rerolls go across (the other player's come back as theirs)
        if (name === 'reroll' && d.who === Game.player) Net.send({ t: 'reroll', n: Game.state.pickNumber, slot: d.slot });
        // what the other player picked
        if (name === 'powerup' && d.user === Game.rival) {
            showToast(`${Game.rival.name} picked ${d.card.name}` + (d.card.side === 'sabotage' ? ' on you!' : ''), d.card.side);
        }
    });

    // ---------- The other computer's messages ----------
    Net.on('start', (m) => { if (!isHost()) launch(m); });
    Net.on('shot', (m) => { if (inMatch()) Game.remoteShot(m); });
    Net.on('result', (m) => { if (inMatch()) Game.remoteResult(m); });
    Net.on('clock', (m) => { if (inMatch()) Game.syncClock(m.timeLeft, m.overtime, m.fans); });
    Net.on('pick', (m) => { if (!isHost() && inMatch()) Game.remotePick(m.n); });
    Net.on('chose', (m) => { if (Game.state.online) Game.remoteChoose(m.n, m.slot); });
    Net.on('reroll', (m) => { if (Game.state.online) Game.remoteReroll(m.n, m.slot); });
    Net.on('done', (m) => { if (isHost() && inMatch()) { guestScore = m.score; decide(); } });
    Net.on('overtime', () => { if (!isHost() && inMatch()) Game.beginOvertime(); });
    Net.on('end', (m) => { if (!isHost() && inMatch()) Game.finish(undefined, m.hostScore); });
    Net.on('rematch', () => {
        theyWant = true;
        if (iWant) { if (isHost()) hostStart(lastStart.court); }
        else showToast(`${Net.state.them} wants a rematch`, 'buff');
        showRematch();
    });

    // Host: once both clocks are done, it is overtime (within 10 points, first
    // time only, or what the match modifier says) or the end
    function decide() {
        if (!hostDone || guestScore === null) return;
        const me = Game.player.score;
        Game.rival.score = guestScore;
        const close = Game.overtimeDue();
        hostDone = false;
        const them = guestScore;
        guestScore = null;
        if (close) {
            Net.send({ t: 'overtime' });
            Game.beginOvertime();
        } else {
            Net.send({ t: 'end', hostScore: me, guestScore: them });
            Game.finish(undefined, them);
        }
    }

    // ---------- The other player left ----------
    // Find a match: once paired, the host starts the match on a random court after a moment
    let autoStart = null, autoStarted = false;      // (once per pairing; after that it is Rematch)
    Net.on('status', (s) => {
        if (s.status === 'connected' && s.matched && isHost() && !autoStarted) {
            autoStarted = true;
            autoStart = setTimeout(() => {
                autoStart = null;
                const courts = Courts.LIST.map((c) => c.id);
                if (Net.connected() && !inMatch()) hostStart(courts[Math.floor(Math.random() * courts.length)]);
            }, 2500);
        }
        if (s.status !== 'connected') { clearTimeout(autoStart); autoStart = null; autoStarted = false; }
        if (s.status !== 'closed') return;
        clearInterval(clockTimer);
        if (inMatch()) {
            Game.finish('win');
            showToast(`${s.them || 'Your opponent'} left the match. You win!`, 'buff');
        }
        showRematch();
    });

    // ---------- Rematch (the result screen's Play Again button) ----------
    function rematch() {
        if (!Net.connected()) { showToast(`${Net.state.them || 'Your opponent'} has left`, 'sabotage'); return; }
        iWant = true;
        Net.send({ t: 'rematch' });
        if (theyWant && isHost()) hostStart(lastStart.court);
        showRematch();
    }
    // The button says where the rematch stands
    function showRematch() {
        const button = document.getElementById('btn-again');
        if (!button || !Game.state.online) return;
        button.disabled = !Net.connected() || (iWant && !theyWant);
        button.textContent = !Net.connected() ? 'Opponent left'
            : iWant ? `Waiting for ${Net.state.them}...` : theyWant ? 'Accept rematch' : 'Rematch';
    }

    return { hostStart, rematch, showRematch, inMatch };
})();

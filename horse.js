// horse.js — HORSE: the playground game, as a mode of Hoop Shot 3D.
//
// One player (the setter) walks anywhere on the court, calls a shot and takes
// it. If it goes in, the other player (the copier) has to make the same shot
// from the same place, the same way, or take a letter. H-O-R-S-E loses.
//
// This file has two parts:
//   1. the rules, plain functions with no browser in them (tested in node):
//      what counts as a bank, a swish, a floor bounce; letters and turns;
//      the CPU's odds and calls
//   2. the controller (added below the rules): runs a match on top of game.js
//      by listening to its events, walks the shooters, drives the CPU and
//      tells the HUD what to show. game.js starts it with mode 'horse'.
//
// game.js reads Horse.pathOk at load, so this file is loaded before game.js.

const Horse = (function () {

    // ---------- Calls ----------
    // The shot types a setter can call, by their ids. 'any' = just make it.
    const TYPES = ['any', 'bank', 'floor', 'swish', 'wall'];
    // Conditions the setter can switch on for a shot: each is an existing
    // sabotage card in powerups.js, applied to the shooter for that one shot.
    const CONDITIONS = ['blind', 'moving', 'fog', 'running', 'mirror', 'inverted'];

    // Strict judging: did the ball's path match the called type? ball needs
    // the touchedRim / touchedBoard / touchedFloor flags physics.js keeps.
    function pathOk(type, ball) {
        switch (type) {
            case 'bank': return !!ball.touchedBoard && !ball.touchedFloor;
            case 'floor': return !!ball.touchedFloor;
            case 'swish': return !ball.touchedRim && !ball.touchedBoard && !ball.touchedFloor;
            case 'wall': return !!ball.touchedWall;
            default: return true;                       // 'any'
        }
    }

    // Can a floor-bounce shot go in from where this shooter stands? Some floors
    // are too dead for it (rain). Tries a few aims; the shooter's call is put back.
    function floorPossible(shooter) {
        const G = typeof Game !== 'undefined' ? Game : require('./game.js');
        const key = [G.state.court.id, Math.round(shooter.pos[0] * 2) / 2, Math.round(shooter.pos[1] * 2) / 2].join('|');
        if (ctl.floorCache.key === key) return ctl.floorCache.ok;
        const before = shooter.call;
        shooter.call = { type: 'floor', conditions: [] };
        let found = false;
        const options = { wind: G.state.wind };
        // (the bounce is touchy about the arc: a make can live in one narrow band of aimY;
        // from up in the stands the flights are long, so only the straight aim is tried)
        const aimXs = ArenaRef().standHeight(shooter.pos[0], shooter.pos[1]) > 0 ? [0] : [0, -0.3, 0.3];
        for (const aimX of aimXs) {
            for (let aimY = -1; aimY <= 1.001 && !found; aimY += 0.125) {
                if (G.makeWindow(shooter, 3, aimX, aimY, options)) found = true;
            }
            if (found) break;
        }
        shooter.call = before;
        ctl.floorCache = { key: key, ok: found };
        return found;
    }
    // Can a wall shot (over the board, off the back wall, in) be made from
    // here? A wall flight is long, so this tries only aimX 0 and aimY by 0.25,
    // and remembers the answer per standing place (to 0.5 m) on this court.
    function wallPossible(shooter) {
        const G = typeof Game !== 'undefined' ? Game : require('./game.js');
        if (ArenaRef().current().outdoor) return false;
        const key = [G.state.court.id, Math.round(shooter.pos[0] * 2) / 2, Math.round(shooter.pos[1] * 2) / 2].join('|');
        if (ctl.wallCache.key === key) return ctl.wallCache.ok;
        const before = shooter.call;
        shooter.call = { type: 'wall', conditions: [] };
        let found = false;
        for (let aimY = -1; aimY <= 1.001 && !found; aimY += 0.25) {
            if (G.makeWindow(shooter, 3, 0, aimY, { wind: G.state.wind })) found = true;
        }
        shooter.call = before;
        ctl.wallCache = { key: key, ok: found };
        return found;
    }

    // ---------- The match ----------
    const LETTERS = 'HORSE';
    // Where you may walk comes from arena.js (the full court, stands and all)
    function ArenaRef() { return typeof Arena !== 'undefined' ? Arena : require('./arena.js'); }
    const MARKER_RADIUS = 0.6;          // how close the copier must stand to the setter's place
    const WALK_SPEED = 3;               // m/s

    // A new match. Players are 0 (you / P1) and 1 (CPU / P2); a coin flip picks
    // who sets first. rand (optional) replaces Math.random for tests.
    function newMatch(opponent, rand) {
        rand = rand || Math.random;
        return {
            opponent: opponent,         // 'cpu' or 'human'
            letters: [0, 0],            // letters each player has taken
            setter: rand() < 0.5 ? 0 : 1,
            phase: 'set',               // 'set' (the setter is shooting), 'copy', 'over'
            call: null,                 // the call the copier has to match { type, conditions }
            marker: null,               // where the setter stood [x, z]
            winner: null
        };
    }

    // The setter's shot was judged. Made: the copier must match it from pos.
    // Missed: the turn passes, nothing scored.
    function resolveSet(match, made, call, pos) {
        if (made) {
            match.call = { type: call.type, conditions: call.conditions.slice() };
            match.marker = pos.slice();
            match.phase = 'copy';
        } else {
            match.setter = 1 - match.setter;
            match.call = null;
            match.marker = null;
            match.phase = 'set';
        }
        return match;
    }

    // The copier's shot was judged. Missed: a letter for the copier (five ends
    // the match). Either way the setter sets again.
    function resolveCopy(match, made) {
        const copier = 1 - match.setter;
        if (!made) match.letters[copier]++;
        match.call = null;
        match.marker = null;
        if (match.letters[copier] >= LETTERS.length) {
            match.phase = 'over';
            match.winner = match.setter;
        } else {
            match.phase = 'set';
        }
        return match;
    }

    // 2 -> 'H O _ _ _'
    function lettersText(count) {
        return LETTERS.split('').map((ch, i) => i < count ? ch : '_').join(' ');
    }

    function insideMarker(pos, marker) {
        return Math.hypot(pos[0] - marker[0], pos[1] - marker[1]) <= MARKER_RADIUS;
    }
    function clampToCourt(pos) { return ArenaRef().clamp(pos); }

    // ---------- The CPU ----------
    // Odds that the CPU makes a call: its base accuracy, cut by how hard the
    // call is and how far out it stands. First-pass numbers.
    const CPU_BASE = { Easy: 0.55, Medium: 0.65, Hard: 0.80 };
    const TYPE_FACTOR = { any: 1.0, bank: 0.80, swish: 0.75, floor: 0.70, wall: 0.60 };
    const CONDITION_FACTOR = { blind: 0.90, moving: 0.75, fog: 0.85, running: 0.80, mirror: 0.85, inverted: 0.90 };
    function cpuOdds(difficultyName, call, distance) {
        let odds = CPU_BASE[difficultyName] || CPU_BASE.Medium;
        odds *= TYPE_FACTOR[call.type] || 1;
        for (const id of call.conditions) odds *= CONDITION_FACTOR[id] || 1;
        // 1.0 inside 4 m, straight down to 0.6 at 9 m, then 0.03 a metre to a floor of 0.10
        const factor = distance <= 4 ? 1
            : distance <= 9 ? 1 - 0.4 * (distance - 4) / 5
            : Math.max(0.10, 0.6 - 0.03 * (distance - 9));
        odds *= factor;
        return Math.max(0.03, Math.min(0.97, odds));
    }

    // What the CPU calls when it is the setter: bolder on harder difficulties.
    // rand (optional) replaces Math.random for tests. Rolls, in order: plain
    // shot or a type; which type; how many conditions; which ones.
    // shooter (optional) says where the CPU will stand: no wall shot outdoors
    // (there is no wall), no running from up in the stands.
    function cpuCall(difficultyName, rand, shooter) {
        rand = rand || Math.random;
        const plain = { Easy: 0.8, Medium: 0.5, Hard: 0.3 }[difficultyName] || 0.5;
        const call = { type: 'any', conditions: [] };
        const wantsType = rand() >= plain;
        const outdoor = !!ArenaRef().current().outdoor;
        const inStands = !!(shooter && shooter.pos && ArenaRef().standHeight(shooter.pos[0], shooter.pos[1]) > 0);
        // No floor bounce from up in the stands (a long search for a shot that is all but impossible)
        const types = difficultyName === 'Easy' ? ['bank', 'swish']
            : ['bank', 'swish'].concat(inStands ? [] : ['floor']).concat(outdoor ? [] : ['wall']);
        if (wantsType) call.type = types[Math.min(types.length - 1, Math.floor(rand() * types.length))];
        if (difficultyName === 'Easy') return call;
        const roll = rand();
        // Medium: one condition 30% of the time. Hard: one 60%, two 20% (of the rest).
        const count = difficultyName === 'Hard' ? (roll >= 0.8 ? 2 : roll >= 0.2 ? 1 : 0) : (roll >= 0.7 ? 1 : 0);
        const pool = CONDITIONS.filter((id) => !(id === 'running' && inStands));
        for (let i = 0; i < count && pool.length; i++) {
            const pick = Math.min(pool.length - 1, Math.floor(rand() * pool.length));
            call.conditions.push(pool.splice(pick, 1)[0]);
        }
        return call;
    }

    // ---------- The controller: a match on top of game.js ----------
    // game.js starts a HORSE match with Game.start({ mode: 'horse', practice: true,
    // opponent, court }) and then calls Horse.begin(options); it calls
    // Horse.update(dt) every frame and asks Horse.canShoot() before a throw.
    // Player 0 is Game.player (you / P1), player 1 is Game.rival (CPU / P2).

    function game() { return typeof Game !== 'undefined' ? Game : require('./game.js'); }
    function hud(fn, ...args) {
        if (typeof window !== 'undefined' && typeof window[fn] === 'function') window[fn](...args);
    }
    const SIDELINE = [6, 4.6];          // where the player who is not shooting waits
    const START = [0, 4.6];             // the free-throw line, where the first setter begins
    const TYPE_NAMES = { any: 'any shot', bank: 'Bank', floor: 'Floor bounce', swish: 'Swish', wall: 'Off the wall' };
    const MISS_REASON = { bank: 'BANK CALLED, NO GLASS', swish: 'SWISH CALLED, TOUCHED IRON', floor: 'FLOOR CALLED, NO BOUNCE', wall: 'WALL CALLED, NO WALL' };
    const CPU_THINK = 0.8, CPU_WINDUP = 0.7;    // seconds
    const CLOCK = 45;                           // the shot clock: seconds per turn, from turn start to release
    const CLOCK_WARN = 10;                      // the last seconds tick and show red

    const ctl = {
        match: null,                    // the match (newMatch), null outside HORSE
        pendingBall: null,              // the ball in the air waiting to be judged
        lockedCall: null,               // the call as it was when that ball left the hands
        lockedRunning: false,           // was the shooter moving when it left?
        shotFrom: null,                 // where the shooter stood then [x, z]
        wallCache: { key: '', ok: false },   // wallPossible, per standing place
        floorCache: { key: '', ok: false },  // floorPossible, per standing place
        held: { w: false, a: false, s: false, d: false },
        heldF: false,                   // F held down: the floor-bounce throw is armed (see bounceArmed)
        cpu: { state: 'idle', timer: 0, target: null },
        // the turn: the shot clock and which camera is up. Every turn opens
        // zoomed out over the court ('overview'); the first walk key (or Space,
        // or the CPU's windup) drops it behind the shooter ('shooter').
        turn: { clock: CLOCK, cam: 'overview', lastTick: 0 },
        lastView: ''
    };

    function shooterOf(i) { const G = game(); return i === 0 ? G.player : G.rival; }
    function indexOf(shooter) { return shooter === game().player ? 0 : 1; }
    function activeIndex() {
        const m = ctl.match;
        return m.phase === 'copy' ? 1 - m.setter : m.setter;
    }
    function activeShooter() { return shooterOf(activeIndex()); }
    function isCpu(i) { return ctl.match.opponent === 'cpu' && i === 1; }
    function difficultyName() { return game().state.difficulty || 'Medium'; }
    function emptyCall() { return { type: 'any', conditions: [] }; }
    function copyCall(call) { return { type: call.type, conditions: call.conditions.slice() }; }
    function playing() { return game().state.mode === 'playing'; }

    // Conditions are the existing sabotage cards, put on the shooter as effects
    // for the one shot (powerups.js, renderer and HUD treat them as always)
    function PU() { return typeof PowerUps !== 'undefined' ? PowerUps : require('./powerups.js'); }
    function clearConditions(shooter) { for (const id of CONDITIONS) delete shooter.effects[id]; }
    function applyConditions(shooter, conditions) {
        clearConditions(shooter);
        for (const id of conditions) PU().addEffect(shooter, PU().byId(id));
    }

    // Start (or restart) a match. Called by game.js after its own start().
    function begin(options) {
        const G = game();
        if (!listening) { G.on(onGameEvent); listening = true; }
        ctl.match = newMatch(options.opponent);
        ctl.pendingBall = null;
        ctl.lockedCall = null;
        ctl.shotFrom = null;
        for (const k in ctl.held) ctl.held[k] = false;
        ctl.cpu = { state: 'idle', timer: 0, target: null };
        ctl.lastView = '';
        for (const s of [G.player, G.rival]) {
            s.call = emptyCall();
            clearConditions(s);
            s.pos = null;
        }
        shooterOf(ctl.match.setter).pos = START.slice();
        syncActive();
        const first = ctl.match.setter === 0
            ? (options.opponent === 'cpu' ? 'YOU SET FIRST' : 'P1 SETS FIRST')
            : (options.opponent === 'cpu' ? 'CPU SETS FIRST' : 'P2 SETS FIRST');
        hud('showBanner', first, 'overtime');
        hud('showHorse', view());
        startTurn();
    }

    // A new turn: a fresh shot clock, the overview camera, and the CPU woken
    // up when it is the one shooting (idle otherwise). Called by begin() and
    // after every judgment.
    function startTurn() {
        const m = ctl.match;
        ctl.turn = { clock: CLOCK, cam: 'overview', lastTick: 0 };
        ctl.wasInMarker = false;
        if (typeof Camera !== 'undefined') Camera.resetLook();      // a new turn starts from the overview
        ctl.cpu = m && m.phase !== 'over' && isCpu(activeIndex())
            ? { state: 'think', timer: CPU_THINK, target: null }
            : { state: 'idle', timer: 0, target: null };
    }
    function clock() { return Math.max(0, Math.ceil(ctl.turn.clock - 1e-9)); }
    function cameraMode() { return ctl.match && game().state.horse ? ctl.turn.cam : 'shooter'; }
    function dropCamera() { ctl.turn.cam = 'shooter'; }
    function toggleCamera() {
        if (typeof charging !== 'undefined' && charging) return;      // not mid-shot
        ctl.turn.cam = ctl.turn.cam === 'overview' ? 'shooter' : 'overview';
    }
    // The shot clock ran out with no ball in the air: the setter's set fails
    // (no letter), the copier takes a letter.
    function expire() {
        ctl.turn.expired = true;                    // judge() says so in its banner
        // A meter still charging belongs to the turn that just ended: its release throws nothing
        if (typeof charging !== 'undefined') { charging = false; power = 0; }
        hud('showToast', 'Shot clock', 'sabotage');
        judge(false, { touchedRim: false, touchedBoard: false, touchedFloor: false, touchedWall: false });
    }

    // Tell game.js whose turn it is; a shooter without a place yet waits at the sideline
    function syncActive() {
        const G = game();
        if (!G.state.horse) return;
        G.state.horse.active = activeShooter();
        for (const s of [G.player, G.rival]) if (!s.pos) s.pos = SIDELINE.slice();
    }

    // Is the active player allowed to set the call right now? (the setter, before shooting)
    function canCall() {
        return !!ctl.match && ctl.match.phase === 'set' && playing() && !ctl.pendingBall;
    }
    // A type key pressed: F while the meter charges is the bounce hold, not a clear
    function pressType(type) {
        if (type === 'floor' && typeof charging !== 'undefined' && charging) return;
        setType(type);
    }
    function setType(type) {
        if (!canCall() || TYPES.indexOf(type) < 0) return;
        const shooter = activeShooter();
        if (type === 'floor' && shooter.call.type !== 'floor' && !floorPossible(shooter)) {
            hud('showToast', "Floor's too wet for a bounce shot here", 'sabotage');
            return;
        }
        if (type === 'wall' && shooter.call.type !== 'wall') {
            if (ArenaRef().current().outdoor) { hud('showToast', 'No wall to play here', 'sabotage'); return; }
            if (!wallPossible(shooter)) { hud('showToast', 'No wall shot from here', 'sabotage'); return; }
        }
        shooter.call.type = shooter.call.type === type ? 'any' : type;
        refresh();
    }
    function toggleCondition(id) {
        if (!canCall() || CONDITIONS.indexOf(id) < 0) return;
        const shooter = activeShooter(), list = shooter.call.conditions;
        const at = list.indexOf(id);
        if (at >= 0) list.splice(at, 1);
        else if (list.length >= 2) { hud('showToast', 'Two conditions at most', 'sabotage'); return; }
        else list.push(id);
        applyConditions(shooter, list);
        refresh();
    }

    // May the person at the keyboard shoot? null when yes, else why not:
    // 'over' (match finished), 'cpu' (the CPU's turn: its throws come from
    // cpuThrow, never from Space), 'ball' (one ball per turn, yours is still
    // in the air), 'marker' (the copier must stand in the marker).
    function shootBlock() {
        const m = ctl.match;
        if (!m || m.phase === 'over') return 'over';
        if (isCpu(activeIndex())) return 'cpu';
        if (ctl.pendingBall) return 'ball';
        if (m.phase === 'set') return null;
        return insideMarker(activeShooter().pos, m.marker) ? null : 'marker';
    }
    function canShoot() { return shootBlock() === null; }

    // A ball has been judged: made = it dropped through; flags = how it got there.
    // (The event listeners call this with the real ball; tests call it directly.)
    function judge(made, flags) {
        const G = game(), m = ctl.match;
        if (!m || m.phase === 'over') return;
        const shooter = activeShooter(), who = activeIndex();
        const call = ctl.lockedCall || copyCall(shooter.call);
        const stoodStill = call.conditions.indexOf('running') >= 0 && !ctl.lockedRunning;
        const ok = made && pathOk(call.type, flags) && !stoodStill;
        if (made && stoodStill) hud('showToast', 'ON THE RUN CALLED, STOOD STILL', 'sabotage');
        else if (made && !ok) hud('showToast', MISS_REASON[call.type], 'sabotage');
        else if (ok) hud('showToast', call.type === 'any' ? 'GOOD!' : TYPE_NAMES[call.type].toUpperCase() + '!', 'buff');
        const from = ctl.shotFrom || shooter.pos.slice();
        const wasCopy = m.phase === 'copy', byClock = !!ctl.turn.expired;
        ctl.pendingBall = null;
        ctl.lockedCall = null;
        ctl.lockedRunning = false;
        ctl.shotFrom = null;
        if (m.phase === 'set') resolveSet(m, ok, call, from);
        else resolveCopy(m, ok);
        // the next shooter's call: the copier inherits the setter's; a setter starts clean
        for (const s of [G.player, G.rival]) { clearConditions(s); s.call = emptyCall(); }
        if (m.phase === 'copy') {
            const copier = shooterOf(1 - m.setter);
            copier.call = copyCall(m.call);
            applyConditions(copier, copier.call.conditions);
        }
        syncActive();
        shooterOf(1 - activeIndex()).pos = SIDELINE.slice();      // the idle player clears the court
        const nextName = activeShooter().name;
        if (m.phase === 'over') {
            hud('showBanner', shooterOf(m.winner).name.toUpperCase() + (m.winner === 0 && m.opponent === 'cpu' ? ' WIN' : ' WINS'), 'tier');
            G.endHorse(m.winner);
        } else if (!ok && wasCopy) {
            hud('showBanner', 'LETTER FOR ' + shooter.name.toUpperCase() + ': ' + lettersText(m.letters[who]), 'tier');
        } else if (m.phase === 'copy') {
            hud('showBanner', (isCpu(activeIndex()) ? 'CPU COPIES' : nextName.toUpperCase() + ', MATCH IT'), 'overtime');
        } else if (!ok) {
            hud('showBanner', (byClock ? 'SHOT CLOCK: ' : '') + (isCpu(activeIndex()) ? 'CPU SETS' : nextName.toUpperCase() + ', YOUR SHOT'), byClock ? 'sabotage' : 'overtime');
        }
        startTurn();
        refresh();
    }

    // ---------- Every frame ----------
    function update(dt) {
        const G = game();
        if (!ctl.match || !playing()) return;
        const who = activeIndex(), shooter = activeShooter();
        keepConditions(shooter);
        if (!isCpu(who)) walk(shooter, dt);
        else cpuStep(shooter, dt);
        // a chime the moment a person steps into the marker (the beacon turns green too)
        const inNow = ctl.match.phase === 'copy' && !!ctl.match.marker && !isCpu(who) && insideMarker(shooter.pos, ctl.match.marker);
        if (inNow && !ctl.wasInMarker && typeof window !== 'undefined' && window.playSound) window.playSound('chime', { streak: 2 });
        ctl.wasInMarker = inNow;
        // the shot clock runs until the ball leaves the hands
        if (!ctl.pendingBall && ctl.match.phase !== 'over') {
            ctl.turn.clock -= dt;
            const whole = clock();
            if (whole <= CLOCK_WARN && whole > 0 && whole !== ctl.turn.lastTick) { ctl.turn.lastTick = whole; hud('playSound', 'tick'); }
            if (ctl.turn.clock <= 0) { expire(); return; }
        }
        refresh();
    }

    // The called conditions last the whole turn: the cards they borrow are
    // timed (fog 10 s, moving hoop 15 s), so their clocks are held at full
    // while the shooter whose call they are is still up.
    function keepConditions(shooter) {
        for (const id of shooter.call.conditions) {
            if (!shooter.effects[id]) PU().addEffect(shooter, PU().byId(id));
            if (shooter.effects[id] && 'left' in shooter.effects[id]) shooter.effects[id].left = 99;
        }
    }

    // WASD walking for the active human: W toward the hoop, S away, A left, D right.
    // The walk carries on while a shot charges: that is a shot on the run.
    // Where the held keys walk the shooter: [vx, vz] in m/s, [0, 0] when still
    function walkVelocity() {
        const h = ctl.held;
        const dx = (h.d ? 1 : 0) - (h.a ? 1 : 0), dz = (h.s ? 1 : 0) - (h.w ? 1 : 0);
        if (!dx && !dz) return [0, 0];
        const len = Math.hypot(dx, dz);
        return [dx / len * WALK_SPEED, dz / len * WALK_SPEED];
    }
    // Walking goes on while the meter charges: that is how a shot on the run
    // is taken (the throw carries shooter.walkVel, game.js).
    function walk(shooter, dt) {
        const v = walkVelocity();
        if (!v[0] && !v[1]) { shooter.walkVel = null; return; }
        shooter.walkVel = v;
        shooter.pos = clampToCourt([shooter.pos[0] + v[0] * dt, shooter.pos[1] + v[1] * dt]);
    }

    // The CPU: think, walk to its place, wind up, throw, wait for the judgment
    function cpuStep(shooter, dt) {
        const c = ctl.cpu, m = ctl.match;
        if (c.state === 'idle' || c.state === 'wait') return;
        c.timer -= dt;
        if (c.state === 'think') {
            if (c.timer > 0) return;
            if (m.phase === 'copy') {
                c.target = m.marker.slice();
            } else {
                c.target = cpuPickSpot(Math.random);
                const before = shooter.pos; shooter.pos = c.target;
                const call = cpuCall(difficultyName(), null, shooter);
                shooter.call = call;
                if (call.type === 'floor' && !floorPossible(shooter)) call.type = 'any';
                if (call.type === 'wall' && !wallPossible(shooter)) call.type = 'any';
                shooter.pos = before;
                applyConditions(shooter, call.conditions);
            }
            c.state = 'walk';
        } else if (c.state === 'walk') {
            const dx = c.target[0] - shooter.pos[0], dz = c.target[1] - shooter.pos[1], d = Math.hypot(dx, dz);
            const step = WALK_SPEED * dt;
            if (d <= step) { shooter.pos = c.target.slice(); c.state = 'windup'; c.timer = CPU_WINDUP; dropCamera(); }
            else shooter.pos = [shooter.pos[0] + dx / d * step, shooter.pos[1] + dz / d * step];
        } else if (c.state === 'windup') {
            // on the run: the CPU jogs across the court (toward the middle) as it winds up
            if (shooter.call.conditions.indexOf('running') >= 0) {
                shooter.walkVel = [shooter.pos[0] > 0 ? -WALK_SPEED : WALK_SPEED, 0];
                shooter.pos = clampToCourt([shooter.pos[0] + shooter.walkVel[0] * dt, shooter.pos[1]]);
            }
            if (c.timer > 0) return;
            // a moving hoop: hold the ball until the rim will be home when the ball lands
            // (at most one full swing, so the CPU never freezes)
            if (!cpuReleaseOk(shooter) && c.timer > -8) return;
            cpuThrow(shooter);
            shooter.walkVel = null;
            c.state = 'wait';
        }
    }

    // Where the CPU stands to set: farther out on harder difficulties, anywhere
    // within 70 degrees of straight out
    // Where the CPU goes to set: on the arc (as before), deep (12..24 m out),
    // up in the stands, or behind the rim, by the first roll. Easy stays on
    // the arc; outdoors there are no stands (that roll goes deep instead).
    // rand (optional) replaces Math.random for tests.
    function cpuPickSpot(rand) {
        rand = rand || Math.random;
        const base = game().player.hoop.base;
        const r = rand();
        const outdoor = !!ArenaRef().current().outdoor;
        const cls = difficultyName() === 'Easy' || r < 0.6 ? 'arc' : r < 0.8 ? 'deep' : r < 0.9 ? (outdoor ? 'deep' : 'stands') : 'behind';
        if (cls === 'arc') {
            const reach = { Easy: 3, Medium: 5, Hard: 6.5 }[difficultyName()] || 5;
            const dist = 2.5 + rand() * reach;
            const angle = (rand() * 2 - 1) * 70 * Math.PI / 180;
            return clampToCourt([base[0] + Math.sin(angle) * dist, base[2] + Math.cos(angle) * dist]);
        }
        if (cls === 'deep') {
            const dist = 12 + rand() * 12;
            const angle = (rand() * 2 - 1) * 35 * Math.PI / 180;
            return clampToCourt([base[0] + Math.sin(angle) * dist, base[2] + Math.cos(angle) * dist]);
        }
        if (cls === 'stands') {
            const F = ArenaRef().FULL, side = rand() < 0.5 ? -1 : 1;
            const step = 1 + Math.floor(rand() * F.steps);                 // 1..8
            const x = side * (F.x1 + F.oob + (step - 0.5) * F.stepDepth);  // the middle of that step
            return clampToCourt([x, 2 + rand() * 22]);
        }
        return clampToCourt([(rand() * 2 - 1) * 2, -2 - rand() * 2]);     // behind the rim
    }
    // Is the floor-bounce throw armed? The CPU always bounces; a human has
    // to hold F through the release (the meter runs on Space meanwhile).
    function bounceArmed(shooter) { return isCpu(shooter === game().rival ? 1 : 0) || ctl.heldF; }
    function setHeldF(down) { ctl.heldF = !!down; }

    // The CPU's make from where it stands, in today's wind: { power, aimX, aimY,
    // lo, hi } (the power window that scores the called way, aimed into the
    // wind the way the race rival does) or null when nothing goes in.
    function cpuAim(shooter) {
        const G = game();
        const wind = G.state.wind;
        const aimX = Math.max(-1, Math.min(1, G.windEstimate(shooter, wind)));
        const aims = shooter.call.type === 'floor'
            ? Array.from({ length: 17 }, (_, i) => -1 + i * 0.125)
            : shooter.call.type === 'wall' ? [0, 0.25, 0.5, 0.75, 1, -0.25, -0.5, -0.75, -1]
            : [0, 0.5, 1, -0.5, -1];
        for (const aimY of aims) {
            const w = G.makeWindow(shooter, 3, aimX, aimY, { wind: wind });
            if (w) return { power: (w.lo + w.hi) / 2, aimX: aimX, aimY: aimY, lo: w.lo, hi: w.hi };
        }
        return null;
    }

    // With a moving hoop: will the rim be near home when a ball thrown now
    // lands? (game.js swings it as sin(hoopClock * HOOP_SPEED); about 1.2 s of flight)
    const FLIGHT = 1.2;
    function cpuReleaseOk(shooter) {
        if (!PU().has(shooter, 'moving')) return true;
        const G = game();
        return Math.abs(Math.sin((shooter.hoopClock + FLIGHT) * G.HOOP_SPEED)) < 0.15;
    }

    // Decide make or miss by the odds, then throw a real ball that does that
    function cpuThrow(shooter) {
        const G = game();
        const base = shooter.hoop.base;
        const distance = Math.hypot(shooter.pos[0] - base[0], shooter.pos[1] - base[2]);
        const wantMake = Math.random() < cpuOdds(difficultyName(), shooter.call, distance);
        const w = cpuAim(shooter);
        let power = 50, aimX = 0, aimY = 0;
        if (w) {
            aimX = w.aimX;
            aimY = w.aimY;
            const half = (w.hi - w.lo) / 2;
            if (wantMake) power = w.power + (Math.random() * 2 - 1) * half * 0.6;      // the middle of the zone
            else power = w.hi + 8 <= 100 ? w.hi + 8 : Math.max(0, w.lo - 8);          // just outside it
        }
        G.throwBall(shooter, Math.max(0, Math.min(100, power)), aimX, aimY, 0);
    }

    // How far the active shooter has wound up, 0..1 (shooter.js draws the pose from it)
    function chargeOf(shooter) {
        if (!ctl.match || shooter !== activeShooter()) return 0;
        if (isCpu(activeIndex())) return ctl.cpu.state === 'windup' ? 0.62 * Math.max(0, 1 - ctl.cpu.timer / CPU_WINDUP) : 0;
        return (typeof charging !== 'undefined' && charging && typeof power !== 'undefined') ? power / 100 : 0;
    }

    function active() { return !!game().state.horse; }

    // What the HUD shows (ui.js)
    function callText(call) {
        const parts = [];
        if (call.type !== 'any') parts.push(TYPE_NAMES[call.type]);
        for (const id of call.conditions) parts.push(PU().byId(id).name);
        return parts.length ? parts.join(' + ') : 'any shot';
    }
    function view() {
        const G = game(), m = ctl.match;
        if (!m) return null;
        const who = activeIndex(), shooter = activeShooter();
        return {
            names: [G.player.name, G.rival.name],
            letters: m.letters.slice(),
            active: who,
            phase: m.phase,
            call: m.phase === 'copy' ? copyCall(m.call) : copyCall(shooter.call),
            callText: callText(m.phase === 'copy' ? m.call : shooter.call),
            marker: m.marker ? m.marker.slice() : null,
            inMarker: !!m.marker && insideMarker(shooter.pos, m.marker),
            setterIsActive: m.phase === 'set',
            cpuTurn: isCpu(who),
            holdF: !isCpu(who) && (m.phase === 'copy' ? m.call : shooter.call).type === 'floor',
            mirror: !isCpu(who) && m.phase !== 'over' && (m.phase === 'copy' ? m.call : shooter.call).conditions.indexOf('mirror') >= 0,
            clock: clock(),
            clockRed: clock() <= CLOCK_WARN,
            overview: ctl.turn.cam === 'overview',
            distance: shooter.pos ? Math.round(Math.hypot(shooter.pos[0] - shooter.hoop.base[0], shooter.pos[1] - shooter.hoop.base[2]) * 10) / 10 : 0
        };
    }
    function refresh() {
        const v = view();
        if (!v) return;
        const key = JSON.stringify(v);
        if (key === ctl.lastView) return;
        ctl.lastView = key;
        hud('updateHorse', v);
    }

    // ---------- Browser only: keys and game events ----------
    if (typeof window !== 'undefined') {
        const KEY_TYPE = { KeyB: 'bank', KeyF: 'floor', KeyG: 'swish', KeyX: 'wall' };
        const KEY_CONDITION = { Digit1: 'blind', Digit2: 'moving', Digit3: 'fog', Digit4: 'running', Digit5: 'mirror', Digit6: 'inverted' };
        const KEY_WALK = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd' };
        document.addEventListener('keydown', (e) => {
            if (!ctl.match || !game().state.horse) return;
            if (e.code in KEY_WALK) ctl.held[KEY_WALK[e.code]] = true;
            if (e.code === 'KeyF') ctl.heldF = true;
            if (e.code === 'Tab') e.preventDefault();
            if (e.repeat || !playing()) return;
            if ((e.code in KEY_WALK || e.code === 'Space') && !isCpu(activeIndex())) dropCamera();
            if (e.code === 'Tab') toggleCamera();
            if (e.code in KEY_TYPE) pressType(KEY_TYPE[e.code]);
            if (e.code in KEY_CONDITION) toggleCondition(KEY_CONDITION[e.code]);
        });
        document.addEventListener('keyup', (e) => {
            if (e.code in KEY_WALK) ctl.held[KEY_WALK[e.code]] = false;
            if (e.code === 'KeyF') ctl.heldF = false;
        });
        window.addEventListener('blur', () => { for (const k in ctl.held) ctl.held[k] = false; ctl.heldF = false; });

    }

    // Game events: the shot leaving the hands, and the ball going through or
    // dying. Attached once, on the first begin(): horse.js loads before game.js,
    // so Game does not exist yet when this file runs.
    function onGameEvent(name, data) {
        const G = game();
        if (!ctl.match || !G.state.horse) return;
        if (name === 'shoot' && data.shooter === activeShooter() && !ctl.pendingBall) {
            ctl.pendingBall = data.ball;
            ctl.lockedCall = copyCall(data.shooter.call);
            const wv = data.shooter.walkVel;
            ctl.lockedRunning = !!(wv && Math.hypot(wv[0], wv[1]) > 0.5);
            ctl.shotFrom = data.shooter.pos.slice();
            refresh();
        }
        if (name === 'through' && data.ball === ctl.pendingBall && !data.ball.horseJudged) {
            data.ball.horseJudged = true;
            judge(true, data.ball);
        }
        if (name === 'miss' && data.ball === ctl.pendingBall && !data.ball.horseJudged) {
            data.ball.horseJudged = true;
            judge(false, data.ball);
        }
    }
    let listening = false;

    const api = {
        TYPES, CONDITIONS, LETTERS, MARKER_RADIUS, WALK_SPEED, pathOk, floorPossible, pressType,
        get COURT() { return ArenaRef().current().court; },
        newMatch, resolveSet, resolveCopy, lettersText, insideMarker, clampToCourt, cpuOdds, cpuCall,
        begin, update, judge, setType, toggleCondition, canShoot, shootBlock, syncActive, chargeOf, active, view,
        cpuAim, cpuReleaseOk, wallPossible, walkVelocity, cpuPickSpot, bounceArmed, setHeldF,
        CLOCK, startTurn, clock, cameraMode, dropCamera, toggleCamera, expire,
        get match() { return ctl.match; },
        get pendingBall() { return ctl.pendingBall; }
    };
    return api;
})();

if (typeof module !== 'undefined') module.exports = Horse;

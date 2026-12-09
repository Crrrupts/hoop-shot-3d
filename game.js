// game.js — the match: shooting, scoring, streak tiers, the clock, the AI
// rival and the power-up picks.
//
// A match is a live race: you and a rival shoot at your own hoops at the
// same time. States: 'menu' -> 'playing' <-> 'picking' -> 'gameover'.
//
// Reads input from input.js (currentSpot, getDifficultySettings) and writes
// to the HUD in ui.js (updateScore, updateTime, ...). Needs physics.js and
// powerups.js loaded first.

const Game = (function () {

    // In the browser PowerUps is already loaded; the node tests load it here
    const PU = (typeof PowerUps !== 'undefined') ? PowerUps : require('./powerups.js');
    const CourtList = (typeof Courts !== 'undefined') ? Courts : require('./courts.js');
    const Mods = (typeof Modifiers !== 'undefined') ? Modifiers : require('./modifiers.js');
    const HorseRef = (typeof Horse !== 'undefined') ? Horse : require('./horse.js');
    const ArenaRef = (typeof Arena !== 'undefined') ? Arena : require('./arena.js');

    // ---------- Settings (starting values, easy to change) ----------
    const SETTINGS = {
        gameLength: 120,            // seconds (2 minutes)
        overtimeLength: 60,         // one extra minute...
        overtimeMargin: 10,         // ...when the scores are within this many points at the end
        pickGapMin: 20,             // a power-up pick comes every 20-30 seconds...
        pickGapMax: 30,
        earlyPickMakes: 2,          // ...but the first one comes early, at your 2nd make
        pickChooseTime: 5,          // seconds to choose; after that you get no card (but better odds next time)
        courtGap: 15,               // the rival's hoop stands this far to the right (meters)
        shotCooldown: 0.15,         // shortest time between two of your shots
        maxBalls: 12,               // most balls one shooter can have in the air
        moneyRackLength: 10,        // surprise bonus round: every make pays double for 10 seconds
        shotsPerSpot: 5,            // you shoot this many times from a spot, then move to the next one
        maxBasket: 12,              // no single basket is worth more than this, however the bonuses stack
        rivalCatchUp: 0.008,        // the AI rival shoots this much better per point it is behind...
        rivalEaseOff: 0.008,        // ...and this much worse per point it leads by beyond 10...
        rivalSwingMax: 0.10,        // ...but never more than 10% either way

        // The fan meter: which player the crowd backs, from -1 (all for the
        // rival / Player 2) to +1 (all for you / Player 1). Strong play pulls
        // it your way. All numbers are first-pass values to tune.
        fans: {
            start: 0.35,            // where it starts, on the home team's side
            make: 0.05,             // pull for any make...
            swish: 0.04,            // ...plus this for a swish
            three: 0.02,            // ...plus this for a 3-pointer
            tier: 0.12,             // reaching Heating Up, On Fire or Inferno
            runPoints: 8,           // scoring this many points in a row (the opponent scores none)...
            run: 0.05,              // ...pulls this much more on every make of the run
            miss: 0.02,             // a miss pulls toward the opponent...
            airball: 0.04,          // ...an air ball more
            drift: 0.006,           // per second, the meter slowly drifts back toward the home side
            zoneBonus: 3,           // crowd fully with you: green zone this much wider on each side (power %)
            shrink: 0.35            // full meter: the opponent's green zone loses this share of its width
        }
    };
    // For testing and demos, add these to the page address:
    //   ?length=30          play a short game (seconds)
    //   ?test=moving,wide   start with those power-ups on you (ids from powerups.js)
    let TEST_CARDS = [];
    if (typeof location !== 'undefined') {
        const length = /[?&]length=(\d+)/.exec(location.search);
        if (length) SETTINGS.gameLength = Number(length[1]);
        const test = /[?&]test=([a-z,]+)/.exec(location.search);
        if (test) TEST_CARDS = test[1].split(',');
    }

    const RELEASE_HEIGHT = 2.1;         // ball leaves the hands above the head

    // 5 shooting spots on an arc around the hoop. angle is measured from
    // straight out (+z); negative = the shooter's left. Corners are worth 3.
    const SPOTS = [
        { angle: -70, dist: 5.5, points: 3 },   // 1 left corner
        { angle: -40, dist: 4.8, points: 2 },   // 2 left wing
        { angle:   0, dist: 4.6, points: 2 },   // 3 top (free throw)
        { angle:  40, dist: 4.8, points: 2 },   // 4 right wing
        { angle:  70, dist: 5.5, points: 3 }    // 5 right corner
    ];

    // How power and aim turn into a throw
    const MIN_SPEED = 6.0;              // m/s at 0% power
    const MAX_SPEED = 9.0;              // m/s at 100% power
    const BASE_ARC = 52;                // degrees, mouse at the center
    const ARC_RANGE = 12;               // mouse up/down changes the arc +/- this
    const YAW_RANGE = 8;                // mouse left/right turns the shot +/- this
    // HORSE floor-bounce throw (see shotVelocity): thrown down at the floor
    const FLOOR_ARC = 40;               // degrees below level, mouse at the center
    const FLOOR_ARC_RANGE = 15;         // mouse up/down changes it +/- this
    const FLOOR_MIN_SPEED = 9.0;        // m/s at 0% power
    const FLOOR_MAX_SPEED = 13.0;       // m/s at 100% power
    const FLOOR_TUNED_AT = 3.0;         // the distance those floor speeds were tuned for (m)
    // HORSE free positions: the meter brackets the speed that reaches the rim (see shotVelocity)
    const REACH_LOW = 0.78;             // 0% power, as a share of the reaching speed
    const REACH_HIGH = 1.22;            // 100% power
    // Far out the bracket tightens, so the make window stays several points wide
    // (a deep heave is learnable, not luck): from REACH_NEAR m to REACH_FAR m
    // it narrows to REACH_FAR_LOW..REACH_FAR_HIGH.
    const REACH_NEAR = 6, REACH_FAR = 26;
    const REACH_FAR_LOW = 0.93, REACH_FAR_HIGH = 1.07;
    // Standing behind the backboard's plane the throw is a lob over the board
    const LOB_BEHIND = -0.4;            // z of the board's back
    const LOB_ARC = 74, LOB_ARC_RANGE = 12;
    const WALL_ARC = 57.5, WALL_ARC_RANGE = 17.5;   // degrees (40 to 75): the HORSE wall shot; the arc that works changes with the distance

    // Streak tiers: makes in a row -> bonus. One miss drops you back to zero.
    // A basket is worth  base points x multiplier + bonus.
    const TIERS = [
        { makes: 2, name: 'HEATING UP', bonus: 1, multiplier: 1 },
        { makes: 4, name: 'ON FIRE',    bonus: 2, multiplier: 1 },
        { makes: 7, name: 'INFERNO',    bonus: 2, multiplier: 2 }
    ];

    // The AI rival for each difficulty: share of shots that go in, seconds
    // between shots, and the best card rarity it may pick (null = no cards).
    const RIVALS = {
        Easy:   { name: 'Rookie', accuracy: 0.25, pace: 4.0, maxRarity: null },
        Medium: { name: 'Rival',  accuracy: 0.42, pace: 3.0, maxRarity: 'rare' },
        Hard:   { name: 'Pro',    accuracy: 0.55, pace: 2.5, maxRarity: 'legendary' }
    };

    // Moving Hoop power-up: the hoop slides side to side
    const HOOP_SWING = 1.0;             // meters each way
    const HOOP_SPEED = 0.9;             // radians per second

    // ---------- The two shooters ----------
    function makeShooter(id, hoopX) {
        const hoop = Physics.createHoop(hoopX, 0);
        return {
            id: id,                     // 'player' or 'rival'
            name: id === 'player' ? 'You' : 'Rival',
            hoop: hoop,
            score: 0, streak: 0, bestStreak: 0, made: 0, attempts: 0,
            combo: 0, bestCombo: 0,     // real makes in a row (for the combo leaderboard; cards cannot change it)
            cardsUsed: [],              // the power-up cards this shooter picked this match (post-game stats)
            spot: 3,
            pos: null,                  // HORSE: a free standing place [x, z]; null = stand on `spot`
            call: null,                 // HORSE: the called shot { type, conditions } that this shooter's throws are judged by
            balls: [],                  // balls in the air or bouncing
            queue: [],                  // balls waiting to be counted, in throw order (see settle)
            pending: [],                // delayed throws (Double Ball's second ball)
            effects: {},                // active power-ups (see powerups.js)
            hoopClock: 0,
            cooldown: 0,
            spotStats: SPOTS.map(() => ({ made: 0, attempts: 0 })),     // makes and attempts at each spot
            ai: null                    // rival only: { accuracy, pace, maxRarity, timer }
        };
    }
    const player = makeShooter('player', 0);
    const rival = makeShooter('rival', SETTINGS.courtGap);
    function opponentOf(shooter) { return shooter === player ? rival : player; }
    // Whose shooter the mouse and Space belong to: always you, except in HORSE
    // where horse.js says whose turn it is
    function activeShooter() { return state.horse ? state.horse.active : player; }

    const state = {
        mode: 'menu',
        timeLeft: SETTINGS.gameLength,
        elapsed: 0,                     // seconds played (pauses do not count)
        overtime: false,
        buzzer: false,                  // the clock hit 0; waiting for balls still in the air
        pickNumber: 0,
        nextPickAt: 0,
        pick: null,                     // during a pick: { buff, sabotage, timeLeft, row }
        result: null,                   // 'win', 'lose' or 'tie' when the game is over
        court: CourtList.byId('ymca'),  // the court being played (see courts.js)
        wind: [0, 0, 0],                // sideways push on balls in the air right now (m/s^2)
        moneyRackAt: 0,                 // when the Money Rack bonus round starts (seconds played)
        moneyRack: 0,                   // seconds of Money Rack left (0 = not running)
        practice: false,                // true = no clock, no rival, no picks (tutorial and sandbox)
        twoPlayer: false,               // true = the "rival" is a second person on the same keyboard
        home: null,                     // the home team: you against the AI; the coin-flip winner in two-player
        fans: 0,                        // the fan meter, -1..1 (see SETTINGS.fans)
        twist: null,                    // a campaign boss's special rule (see campaign.js)
        difficulty: 'Medium',           // the difficulty this match started on (leaderboards)
        seed: 0,                        // the match's seed for power-up rolls (daily challenge, challenge codes)
        modifierAt: 0,                  // which pick the match modifier shows up at (0 = no modifier this match)
        modifier: null,                 // the match modifier, once it has shown up (modifiers.js)
        options: {},                    // what the current match was started with (R restarts it)
        horse: null,                    // HORSE mode (horse.js): { active } whose turn it is; null in every other mode
        followBall: null,               // your newest ball (for the Ball Follow camera)
        shotDir: [0, 0, -1],            // which way it was thrown
        player: player,
        rival: rival
    };

    // ---------- Helpers that talk to other files (safe if they are not loaded) ----------
    function hud(fn, ...args) {
        if (typeof window !== 'undefined' && typeof window[fn] === 'function') window[fn](...args);
        else if (typeof globalThis[fn] === 'function') globalThis[fn](...args);
    }
    function sound(name) { hud('playSound', name); }

    // Other files (renderer, effects, crowd) can listen for game events:
    //   Game.on(function (name, data) { ... })
    //   'shoot'    { shooter, ball }
    //   'through'  { shooter, ball, swish, bank, vel }  a ball dropped through the rim (right away)
    //   'basket'   { shooter, ball, swish, bank, points, vel }  the make is counted (in shot order)
    //   'miss'     { shooter, ball, airball, lostTier }
    //   'bounce'   { ball, surface, speed }
    //   'tier'     { shooter, tier }            reached a new streak tier
    //   'powerup'  { user, card }
    //   'court'    { court }                    a court was chosen
    //   'spot'     { shooter }                  a shooter moved on to the next spot
    //   'fanswitch' { favorite }                the crowd changed sides
    //   'crowdfire' { shooter }                 a full fan meter set a shooter On Fire
    //   'start', 'buzzer', 'overtime', 'gameover'
    const listeners = [];
    function on(fn) { listeners.push(fn); }
    function emit(name, data) { for (const fn of listeners) fn(name, data || {}); }

    function difficulty() {
        if (typeof getDifficultySettings === 'function') return getDifficultySettings();
        return { name: 'Medium' };
    }
    function inputSpot() {
        return (typeof currentSpot !== 'undefined') ? currentSpot : player.spot;
    }
    function randomBetween(a, b) { return a + Math.random() * (b - a); }

    // ---------- Seeded rolls (daily challenge and challenge codes) ----------
    // A seeded random number generator ("mulberry32"): the same seed always
    // gives the same list of numbers between 0 and 1.
    function seededRandom(seed) {
        let a = seed >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    // Each pick gets its own stream from the match seed and the pick number,
    // so pick 3 of a seed always rolls the same cards, whatever happened before
    function pickRandom() { return seededRandom(state.seed + state.pickNumber * 7919); }
    const SEED_RANGE = 2176782336;      // 36^6: a seed fits in 6 letters or digits (challenge codes)
    // What your gear cards do (cards.js). No gear in the node tests.
    function gear() {
        if (typeof Cards !== 'undefined' && !state.twoPlayer && !state.horse) return Cards.gearBonus();    // no gear in two-player or HORSE
        return { wobbleScale: 1, rimScale: 1, freeMissChance: 0 };
    }

    // ---------- Shot math ----------
    // Where a shooter stands for a spot (their hoop's position + the spot's arc)
    function spotPosition(spotNumber, shooter) {
        if (shooter && shooter.pos) return [shooter.pos[0], releaseHeight(shooter), shooter.pos[1]];
        const s = SPOTS[spotNumber - 1];
        const base = (shooter || player).hoop.base;
        const a = s.angle * Math.PI / 180;
        return [base[0] + Math.sin(a) * s.dist, RELEASE_HEIGHT, base[2] + Math.cos(a) * s.dist];
    }

    // How high the ground is under a shooter (the stands, in HORSE), and where the
    // ball leaves their hands
    function groundHeight(shooter) {
        return shooter && shooter.pos ? ArenaRef.standHeight(shooter.pos[0], shooter.pos[1]) : 0;
    }
    function releaseHeight(shooter) { return RELEASE_HEIGHT + groundHeight(shooter); }
    // The meter's bracket around the reaching speed at this distance (see REACH_*)
    function reachBracket(dist) {
        const t = Math.max(0, Math.min(1, (dist - REACH_NEAR) / (REACH_FAR - REACH_NEAR)));
        return { lo: REACH_LOW + t * (REACH_FAR_LOW - REACH_LOW), hi: REACH_HIGH - t * (REACH_HIGH - REACH_FAR_HIGH) };
    }
    // How finely the window search tries the meter for a free shooter: far out the
    // make window is only a few points wide, and a coarse pass would skip it
    function searchStep(shooter) {
        if (shooter.call && shooter.call.type === 'wall') return 2;     // a carom's windows are 3+ points wide (and its flights are long: every sim costs)
        const d = hoopDistance(shooter);
        return d < 8 ? COARSE_STEP : d < 14 ? 2 : 1;
    }

    // How far a free-standing shooter is from their hoop's home position, along the floor.
    function hoopDistance(shooter) {
        const base = shooter.hoop.base;
        return Math.hypot(base[0] - shooter.pos[0], base[2] - shooter.pos[1]);
    }
    // The launch speed that lands the ball on the rim's centre from a free-standing
    // shooter at a given arc (radians above level), ignoring wind and the hoop's slide.
    // Plain projectile motion: d = v cos(p) t, h = v sin(p) t - g t^2 / 2.
    function reachSpeed(shooter, pitch) {
        return reachSpeedFor(hoopDistance(shooter), Physics.RIM_HEIGHT - releaseHeight(shooter), pitch);
    }
    // The speed that carries a ball d metres along the floor and h metres up
    // (h < 0: down) at this pitch, ignoring wind and spin
    function reachSpeedFor(d, h, pitch) {
        d = Math.max(0.5, d);
        const c = Math.cos(pitch), t = Math.tan(pitch);
        const drop = d * t - h;                             // how far below the aim line the target sits
        if (drop <= 0.05 || c < 0.05) return MAX_SPEED;    // too flat an arc to ever get there
        return Math.sqrt(Physics.G * d * d / (2 * c * c * drop));
    }

    // power 0..100, aimX/aimY -1..1, wobble in radians (random aim error)
    // shooter (optional): a shooter standing at a free position (shooter.pos) faces the hoop from there
    // flat (HORSE): a floor or wall call thrown without its special throw (F
    // was not held at the release): the ordinary arc, which cannot make the call
    function shotVelocity(spotNumber, power, aimX, aimY, wobble, shooter, flat) {
        const s = SPOTS[spotNumber - 1];
        const a = s.angle * Math.PI / 180;
        wobble = wobble || 0;
        // face the hoop's home position (a moving hoop is the challenge)
        let yaw = Math.atan2(-Math.sin(a), -Math.cos(a));
        if (shooter && shooter.pos) {
            const base = shooter.hoop.base;
            yaw = Math.atan2(base[0] - shooter.pos[0], base[2] - shooter.pos[1]);
        }
        // mouse right (aimX > 0) turns the shot to the shooter's right
        yaw += -aimX * YAW_RANGE * Math.PI / 180 + (Math.random() * 2 - 1) * wobble;
        let pitch = (BASE_ARC + aimY * ARC_RANGE) * Math.PI / 180 + (Math.random() * 2 - 1) * wobble;
        let speed = MIN_SPEED + (Math.max(0, Math.min(power, 100)) / 100) * (MAX_SPEED - MIN_SPEED);
        if (shooter && shooter.pos) {
            // HORSE: the shooter stands anywhere, so the meter follows the distance.
            // Half power is the throw that lands on the rim's centre from here at
            // this arc; 0 and 100 are REACH_LOW / REACH_HIGH times that. A longer
            // shot keeps the same meter but a thinner make window (the same power
            // error moves the ball further).
            // Behind the board the shot is a lob: up over the glass and down from behind.
            if (shooter.pos[1] < LOB_BEHIND) pitch = (LOB_ARC + aimY * LOB_ARC_RANGE) * Math.PI / 180 + (Math.random() * 2 - 1) * wobble;
            const need = reachSpeed(shooter, pitch), bracket = reachBracket(hoopDistance(shooter));
            speed = need * (bracket.lo + (Math.max(0, Math.min(power, 100)) / 100) * (bracket.hi - bracket.lo));
            if (!flat && shooter.call && shooter.call.type === 'wall') {
                // HORSE wall call: up over the board, off the back wall and back
                // down into the rim. The throw aims at the hoop's reflection in
                // the wall, so the carom comes back to the hoop, and the meter is
                // the reach bracket for the whole flight (13 to 19 m of ball
                // travel: the deep shot's meter). The wall takes speed off the
                // ball, so the makes sit high on the meter (power 75 to 95 at the
                // middle arcs). Aim up/down picks the arc: WALL_ARC ± WALL_ARC_RANGE.
                const wallZ = ArenaRef.current().bounds ? ArenaRef.current().bounds.z0 : -5.075;
                const mirror = [shooter.hoop.base[0], 2 * wallZ - shooter.hoop.base[2]];
                const flight = Math.hypot(mirror[0] - shooter.pos[0], mirror[1] - shooter.pos[1]);
                yaw = Math.atan2(mirror[0] - shooter.pos[0], mirror[1] - shooter.pos[1])
                    - aimX * YAW_RANGE * Math.PI / 180 + (Math.random() * 2 - 1) * wobble;
                pitch = (WALL_ARC + aimY * WALL_ARC_RANGE) * Math.PI / 180 + (Math.random() * 2 - 1) * wobble;
                const wallNeed = reachSpeedFor(flight, Physics.RIM_HEIGHT - releaseHeight(shooter), pitch), wb = reachBracket(flight);
                speed = wallNeed * (wb.lo + (Math.max(0, Math.min(power, 100)) / 100) * (wb.hi - wb.lo));
            }
        }
        if (!flat && shooter && shooter.call && shooter.call.type === 'floor') {
            // HORSE floor-bounce call: the ball is thrown DOWN at the floor, harder, so it
            // bounces up and over the rim. Aim up/down picks how steep (25 to 55 degrees
            // below level); the power meter picks 9 to 13 m/s. HORSE only.
            pitch = -(FLOOR_ARC + aimY * FLOOR_ARC_RANGE) * Math.PI / 180 + (Math.random() * 2 - 1) * wobble;
            speed = FLOOR_MIN_SPEED + (Math.max(0, Math.min(power, 100)) / 100) * (FLOOR_MAX_SPEED - FLOOR_MIN_SPEED);
            // a bounce carries about as far as the square of its speed: scale by the distance
            if (shooter.pos) speed *= Math.sqrt(hoopDistance(shooter) / FLOOR_TUNED_AT);
        }
        const h = Math.cos(pitch) * speed;
        const v = [Math.sin(yaw) * h, Math.sin(pitch) * speed, Math.cos(yaw) * h];
        // HORSE, on the run: a shooter who is walking throws from a moving body
        if (shooter && shooter.pos && shooter.walkVel) { v[0] += shooter.walkVel[0]; v[2] += shooter.walkVel[1]; }
        return v;
    }
    // The aim the shot really uses: the Inverted condition (HORSE) turns the
    // mouse around, left for right and up for down.
    function aimFor(shooter, aimX, aimY) {
        return PU.has(shooter, 'inverted') ? [-aimX, -aimY] : [aimX, aimY];
    }

    // The options for a test throw (Physics.wouldScore): the caller's, plus, for a
    // shooter with a HORSE call, the path that must count (bank, swish...) and
    // whether the ball may bounce off the floor first.
    function callOptions(shooter, base) {
        const call = shooter.call;
        if (!call) return base || {};
        return Object.assign({}, base, {
            path: (ball) => HorseRef.pathOk(call.type, ball),
            bounce: call.type === 'floor' || call.type === 'wall'
        });
    }
    function callKey(shooter) { return shooter.call ? shooter.call.type : ''; }

    // The widest range of power that scores from a spot with a given aim.
    // Returns { lo, hi, best } in percent, or null if nothing scores.
    // Used for the Sweet Spot zone on the meter and for the rival's aim.
    // options (optional): { rimScale, wind } passed on to Physics.wouldScore.
    function makeWindow(shooter, spotNumber, aimX, aimY, options) {
        const pos = spotPosition(spotNumber, shooter);
        options = callOptions(shooter, options);
        const tried = new Map();                // each power is only simulated once
        function scores(p) {
            if (p < 0 || p > 100) return false;
            if (!tried.has(p)) {
                tried.set(p, Physics.wouldScore(shooter.hoop, pos, shotVelocity(spotNumber, p, aimX, aimY, 0, shooter), options));
            }
            return tried.get(p);
        }
        // 1. A coarse pass: try every third power and find the widest run that scores
        let best = null, start = null;
        const step = shooter.pos ? searchStep(shooter) : COARSE_STEP;
        for (let p = 0; p <= 102; p += step) {
            const hit = scores(p);
            if (hit && start === null) start = p;
            if (!hit && start !== null) {
                if (!best || p - start > best.hi - best.lo) best = { lo: start, hi: p - step };
                start = null;
            }
        }
        if (!best) return null;                 // nothing scores from this aim
        // 2. Walk out from that run to its exact edges, one power point at a time
        while (scores(best.lo - 1)) best.lo--;
        while (scores(best.hi + 1)) best.hi++;
        best.best = (best.lo + best.hi) / 2;
        return best;
    }
    // Scoring ranges are usually 5 to 15 power points wide, so trying every
    // third power finds them with a third of the simulations.
    const COARSE_STEP = 3;

    // The old way, kept for the tests: try every power from 0 to 100 and
    // return the widest scoring range. (Slow: about 100 simulations.)
    function makeWindowFull(shooter, spotNumber, aimX, aimY, options) {
        const pos = spotPosition(spotNumber, shooter);
        options = callOptions(shooter, options);
        let best = null, start = null;
        for (let p = 0; p <= 101; p++) {
            const hit = p <= 100 && Physics.wouldScore(shooter.hoop, pos, shotVelocity(spotNumber, p, aimX, aimY, 0, shooter), options);
            if (hit && start === null) start = p;
            if (!hit && start !== null) {
                if (!best || p - 1 - start > best.hi - best.lo) best = { lo: start, hi: p - 1 };
                start = null;
            }
        }
        if (best) best.best = (best.lo + best.hi) / 2;
        return best;
    }

    // A first guess at the sideways aim (aimX) that cancels the wind from a
    // shooter's spot: how far the wind carries the ball, turned against it.
    function windEstimate(shooter, wind) {
        const spot = SPOTS[shooter.spot - 1];
        let a = spot.angle * Math.PI / 180, dist = spot.dist;
        if (shooter.pos) {                                  // a free position: the direction and distance from there
            const dx = shooter.pos[0] - shooter.hoop.base[0], dz = shooter.pos[1] - shooter.hoop.base[2];
            a = Math.atan2(dx, dz);
            dist = Math.hypot(dx, dz) || 1;
        }
        const right = [Math.cos(a), 0, -Math.sin(a)];       // the shooter's right-hand side
        const drift = 0.5 * (wind[0] * right[0] + wind[2] * right[2]) * 1.2 * 1.2;     // about 1.2 s in the air
        return -drift / (dist * YAW_RANGE * Math.PI / 180);
    }

    // The best aim and the power meter's zones for a shooter's current spot:
    //   aimX          the sideways aim that works best (0 with no wind). The golden dot marks it.
    //   green lo..hi  the power that scores with that aim
    // These depend on the spot, the rim and the wind, not on where you are aiming.
    // Working them out takes a few milliseconds, so the answer is kept until something changes.
    const zoneCache = {};
    // spread = true (from the frame loop): do at most one of the few zone
    // searches per call, so a wind change spreads its work over a few frames
    // and the previous answer is used until the new one is ready. Without it
    // (tests, the shot itself), the answer is finished at once.
    function shotGuide(shooter, spread) {
        // the wind to the nearest 0.05: the guide is only worked out again when
        // the wind moves to a new step
        const wind = [Math.round(state.wind[0] * 20) / 20, 0, 0];
        const key = [shooter.spot, shooter.hoop.rimScale, wind[0], state.court.id, callKey(shooter), shooter.pos ? shooter.pos.join(',') : ''].join('|');
        let cached = zoneCache[shooter.id];
        if (!cached || cached.key !== key) {
            // try a few aims around the first guess and keep the one with the widest green zone
            const guess = windEstimate(shooter, wind);
            cached = zoneCache[shooter.id] = {
                key: key, wind: wind, best: null, todo: wind[0] ? [0, -0.1, 0.1] : [0],
                guess: guess, guide: cached ? cached.guide : null       // keep showing the old answer meanwhile
            };
        }
        while (cached.todo.length) {
            const aimX = cached.guess + cached.todo.shift();
            const zone = makeWindow(shooter, shooter.spot, aimX, 0, { wind: cached.wind });
            if (zone && (!cached.best || zone.hi - zone.lo > cached.best.hi - cached.best.lo)) {
                cached.best = { aimX: aimX, lo: zone.lo, hi: zone.hi };
            }
            if (!cached.todo.length) cached.guide = cached.best;        // all done: use the new answer
            if (spread) break;
        }
        return cached.guide;
    }
    function perfectAim(shooter, spread) {
        const guide = shotGuide(shooter, spread);
        return guide ? guide.aimX : 0;
    }
    // The green zone for the golden-dot aim (used by tests and the tutorial)
    function powerZone(shooter) {
        const guide = shotGuide(shooter);
        return guide ? { lo: guide.lo, hi: guide.hi } : null;
    }

    // The green zone for where a shooter is aiming RIGHT NOW: the range of
    // power { lo, hi } that scores with this aim, or null if no power scores.
    // It moves and changes size as the aim moves. A release inside it goes in.
    // The aim is rounded a little so the answer can be reused while the
    // crosshair is nearly still (working it out takes a few milliseconds).
    const aimZones = {};                // per shooter: answers for recent aims
    function aimZone(shooter, aimX, aimY) {
        const ax = Math.round(aimX * 50) / 50, ay = Math.round(aimY * 50) / 50;     // to the nearest 0.02
        // the wind to the nearest 0.05 (close enough that the zone stays accurate)
        const wind = [Math.round(state.wind[0] * 20) / 20, 0, 0];
        const setup = [shooter.spot, shooter.hoop.rimScale, wind[0], state.court.id, callKey(shooter), shooter.pos ? shooter.pos.join(',') : ''].join('|');
        let cache = aimZones[shooter.id];
        if (!cache || cache.setup !== setup) cache = aimZones[shooter.id] = { setup: setup, zones: new Map() };
        const key = ax + ',' + ay;
        if (!cache.zones.has(key)) {
            if (cache.zones.size > 400) cache.zones.clear();
            const zone = makeWindow(shooter, shooter.spot, ax, ay, { wind: wind });
            cache.zones.set(key, zone ? { lo: zone.lo, hi: zone.hi } : null);
        }
        return cache.zones.get(key);
    }

    // Is the green zone drawn on a shooter's meter? Always, except on Hard
    // and while the Blind Meter sabotage is on them. The Sweet Spot card shows it anyway.
    function zoneVisible(shooter) {
        if (state.horse && state.options.opponent === 'cpu' && shooter === rival) return false;   // the CPU needs no zone
        if (shooter.walkVel && (shooter.walkVel[0] || shooter.walkVel[1])) return false;    // no zone on the run
        if (PU.has(shooter, 'sweet') || PU.has(shooter, 'placeholder')) return true;
        if (state.horse) return !PU.has(shooter, 'blind');        // HORSE: every difficulty, unless Blind meter is called
        return difficulty().name !== 'Hard' && !PU.has(shooter, 'blind');
    }

    // A release in the green zone must go in. The zone is worked out for a
    // slightly rounded aim and wind and only every second power value, so
    // the exact throw can just miss. This checks the exact throw and, if
    // needed, uses the nearest power inside the zone that does score.
    function surePower(shooter, power, aimX, aimY, zone) {
        const pos = spotPosition(shooter.spot, shooter);
        const scores = (p) => Physics.wouldScore(shooter.hoop, pos, shotVelocity(shooter.spot, p, aimX, aimY, 0, shooter), callOptions(shooter, { wind: state.wind }));
        // look further and further from the released power, on both sides
        for (let off = 0; off <= zone.hi - zone.lo; off += 0.5) {
            if (power - off >= zone.lo && scores(power - off)) return power - off;
            if (off > 0 && power + off <= zone.hi && scores(power + off)) return power + off;
        }
        return power;
    }

    // How much a shooter's crosshair shakes, in pixels (main.js moves the
    // crosshair). Shaky Hands and a wet ball in the rain shake it; the
    // Headband gear steadies it. The aim is always exactly where the
    // crosshair is drawn, so nothing about a shot is left to chance.
    function aimShake(shooter) {
        // the Rooftop boss makes the rain heavier as it scores
        const rain = state.court.rules.slip * (state.twist === 'heavierRain' ? 1 + rival.score / 40 : 1);
        const pixels = (PU.has(shooter, 'shaky') ? 16 : 0) + rain * 250;
        return pixels * (shooter === player ? gear().wobbleScale : 1);
    }

    // ---------- The fan meter ----------
    // How far the crowd leans toward a shooter: +1 = all for them, -1 = all against
    function lean(shooter) {
        return shooter === player ? state.fans : -state.fans;
    }
    // The player the crowd is backing right now (near the middle: the home team)
    function fanFavorite() {
        if (state.fans > 0.05) return player;
        if (state.fans < -0.05) return rival;
        return state.home || player;
    }
    // Pull the meter toward a shooter by some amount
    function pullFans(shooter, amount) {
        if (state.practice) return;                     // no crowd swings in the tutorial or sandbox
        const before = fanFavorite();
        state.fans = Math.max(-1, Math.min(1, state.fans + (shooter === player ? amount : -amount)));
        const after = fanFavorite();
        if (after !== before) {
            emit('fanswitch', { favorite: after });
            hud('showToast', 'The crowd is with ' + (after === player && !state.twoPlayer ? 'you' : after.name) + ' now!', after === player ? 'buff' : 'sabotage');
        }
        // A full meter sets its player On Fire until they miss or the opponent catches fire
        if (Math.abs(state.fans) >= 1 && !after.crowdFire) {
            after.crowdFire = true;
            emit('crowdfire', { shooter: after });
            hud('showBanner', state.twoPlayer || after !== player ? after.name + ': CROWD ON FIRE' : 'THE CROWD IS YOURS', 'tier');
        }
        hud('updateFans', state.fans, state.twoPlayer ? 'P1' : 'YOU', rival.name);
    }

    // The green zone that shows on the meter, for where a shooter is aiming:
    // the real zone (aimZone), wider the more the crowd leans your way, and
    // smaller while the opponent is On Fire from a full meter. A release in it goes in.
    function greenZone(shooter, aimX, aimY) {
        const real = aimFor(shooter, aimX, aimY);
        const zone = aimZone(shooter, real[0], real[1]);
        if (!zone) return null;
        let lo = zone.lo, hi = zone.hi;
        let bonus = Math.max(0, lean(shooter)) * SETTINGS.fans.zoneBonus;
        if (PU.has(shooter, 'placeholder')) bonus += 4;                 // the placeholder mythic
        lo -= bonus; hi += bonus;
        // the opponent's crowd On Fire (from a full meter) shrinks your zone for as long as it lasts
        if (opponentOf(shooter).crowdFire) {
            const cut = (hi - lo) * SETTINGS.fans.shrink / 2;
            lo += cut; hi -= cut;
        }
        return { lo: Math.max(0, lo), hi: Math.min(100, hi) };
    }

    // ---------- Scoring ----------
    // The streak tier for a number of makes in a row (null below 2)
    function tierFor(streak) {
        let tier = null;
        for (const t of TIERS) if (streak >= t.makes) tier = t;
        return tier;
    }
    // A shooter's tier counting the crowd: a full fan meter keeps them at
    // least On Fire (see pullFans)
    function heatTier(shooter) {
        if (state.horse) return null;                   // no heat in HORSE
        const tier = tierFor(shooter.streak);
        if (shooter.crowdFire && (!tier || tier.makes < TIERS[1].makes)) return TIERS[1];
        return tier;
    }

    // Points for a basket. basePoints is 2 or 3 (from the spot); the shooter's
    // streak already includes this make.
    // spot (optional) is where the shot was taken from: makes from the shooter's
    // money spot count double.
    function pointsFor(shooter, basePoints, info, spot) {
        let base = basePoints;
        if (PU.has(shooter, 'money')) base = Math.max(base, 3);         // Moneyball
        if (PU.has(shooter, 'placeholder')) base = Math.max(base, 3);   // the placeholder mythic
        const tier = heatTier(shooter);
        let points = tier ? base * tier.multiplier + tier.bonus : base;
        if (info && info.bank) points += PU.level(shooter, 'glass');    // Glass Cleaner
        if (PU.has(shooter, 'golden')) points *= 2;                     // Golden Ball
        if (state.moneyRack > 0) points *= 2;                           // Money Rack bonus round
        if (spot && spot === shooter.moneySpot) points *= 2;            // the shooter's money spot
        // the doubles multiply together (Inferno x Golden Ball x Money Rack x money
        // spot could reach 64), so a single basket is capped
        return Math.min(points, SETTINGS.maxBasket);
    }

    function showScores() {
        hud('updateScore', player.score);
        hud('updateRivalScore', rival.score, rival.name);
        const tier = heatTier(player);
        const next = TIERS.find((t) => t.makes > player.streak && (!tier || t.makes > tier.makes));
        hud('updateStreak', player.streak, tier ? tier.name : '',
            next ? (next.makes - player.streak) + ' more for ' + next.name : '');
        // the race bar at the top: both scores at a glance
        hud('updateRace', player.score, rival.score, state.twoPlayer ? 'P1' : 'YOU', rival.name);
        // two-player: Player 2's streak
        const tier2 = heatTier(rival);
        hud('updateStreak2', rival.streak, tier2 ? tier2.name : '');
    }

    function setStreak(shooter, value) {
        const before = tierFor(shooter.streak);
        shooter.streak = value;
        shooter.bestStreak = Math.max(shooter.bestStreak, value);
        const after = tierFor(value);
        if (after && after !== before && !state.horse) {           // no tiers or heat in HORSE
            emit('tier', { shooter: shooter, tier: after });
            pullFans(shooter, SETTINGS.fans.tier);
            // the opponent catching fire ends a crowd-given On Fire
            if (after.makes >= TIERS[1].makes) opponentOf(shooter).crowdFire = false;
            if (state.twoPlayer) hud('showBanner', shooter.name + ' ' + after.name, 'tier');
            else if (shooter === player) hud('showBanner', after.name, 'tier');
        }
    }

    // ---------- Makes and misses, in the order the shots were taken ----------
    // With several balls in the air, a later shot can land before an earlier
    // one. Each shooter keeps their balls in a queue in throw order (launchBall),
    // and a result only counts once every earlier shot has a result too. So a
    // later make never counts before an earlier miss, and the streak follows
    // the shots in order. The net, the swish sound and the rim still react the
    // moment a ball goes through; only the scoring waits.

    // The ball dropped through the rim (from physics.js)
    function ballThrough(ball, info) {
        ball.resolved = true;
        ball.outcome = { make: true, info: info };
        sound(info.swish ? 'swish' : 'score');
        emit('through', { shooter: ball.owner, ball: ball, swish: info.swish, bank: info.bank, vel: ball.vel.slice() });
        settle(ball.owner);
    }
    // The ball reached the floor without going in
    function ballMissed(ball) {
        ball.resolved = true;
        ball.outcome = { make: false };
        settle(ball.owner);
    }
    // Count every result at the front of the queue that is ready, in order
    function settle(shooter) {
        while (shooter.queue.length && shooter.queue[0].outcome) {
            const ball = shooter.queue.shift();
            if (ball.outcome.make) basket(ball, ball.outcome.info);
            else miss(ball);
        }
    }

    function basket(ball, info) {
        const shooter = ball.owner;
        shooter.made++;
        if (ball.spot) shooter.spotStats[ball.spot - 1].made++;
        setStreak(shooter, shooter.streak + 1);
        shooter.combo++;
        shooter.bestCombo = Math.max(shooter.bestCombo, shooter.combo);
        const points = pointsFor(shooter, ball.points, info, ball.spot);
        PU.useOne(shooter, 'golden');
        shooter.score += points;
        // the fan meter: a make pulls the crowd, more for a swish, a three, or a run
        const fan = SETTINGS.fans;
        shooter.run += points;
        opponentOf(shooter).run = 0;
        pullFans(shooter, fan.make + (info.swish ? fan.swish : 0) + (ball.points >= 3 ? fan.three : 0) +
            (shooter.run >= fan.runPoints ? fan.run : 0));
        showScores();
        emit('basket', {
            shooter: shooter, ball: ball, swish: info.swish, bank: info.bank,
            points: points, vel: ball.vel.slice()
        });
    }

    function miss(ball) {
        const shooter = ball.owner;
        if (ball.bonus) return;                     // Double Ball's extra ball can only help
        shooter.combo = 0;                          // the combo counts real makes in a row: any miss ends it
        if (shooter.streak > 0 && PU.useOne(shooter, 'second')) return;     // Second Chance
        // Wristband gear: once a game, a miss may keep your streak
        if (shooter === player && tierFor(player.streak) && !player.freeMissUsed &&
            state.options.mode !== 'horse' && Math.random() < gear().freeMissChance) {
            player.freeMissUsed = true;
            hud('showToast', 'Wristband saved your streak!', 'buff');
            return;
        }
        const lostTier = heatTier(shooter);
        shooter.streak = 0;
        shooter.crowdFire = false;                  // a miss ends a crowd-given On Fire
        const airball = !ball.touchedRim && !ball.touchedBoard;
        pullFans(opponentOf(shooter), airball ? SETTINGS.fans.airball : SETTINGS.fans.miss);
        showScores();
        emit('miss', {
            shooter: shooter, ball: ball, lostTier: lostTier,
            airball: airball
        });
    }

    Physics.onBasket = ballThrough;
    Physics.onBounce = function (ball, surface, speed) {
        sound(surface);                 // 'rim', 'board', 'floor', 'pole'
        emit('bounce', { ball: ball, surface: surface, speed: speed });
    };

    // ---------- Throwing ----------
    function canShoot(shooter) {
        return state.mode === 'playing' && !state.buzzer && shooter.cooldown <= 0 &&
            !PU.has(opponentOf(shooter), 'freeze') &&       // frozen by the opponent's Time Freeze
            shooter.balls.length < SETTINGS.maxBalls;
    }

    function launchBall(shooter, pos, vel, points, bonus) {
        const ball = Physics.createBall(shooter.hoop, shooter);
        ball.points = points;
        ball.bonus = !!bonus;
        ball.resolved = false;          // becomes true once it counts as a make or a miss
        ball.wind = state.wind.slice(); // the wind at the moment of release stays with the ball
        // streak tier when thrown: 0 none, 1 Heating Up, 2 On Fire, 3 Inferno (for trails and fire)
        const heat = heatTier(shooter);
        ball.heat = heat ? TIERS.indexOf(heat) + 1 : 0;
        ball.outcome = null;            // { make, info } once it has gone in or landed
        Physics.launch(ball, pos, vel);
        shooter.balls.push(ball);
        shooter.queue.push(ball);       // results count in this order (see settle)
        return ball;
    }

    // Throw from the shooter's current spot. A new ball is ready right away,
    // so several balls can be in the air at once.
    function throwBall(shooter, power, aimX, aimY, wobble, flat) {
        const pos = spotPosition(shooter.spot, shooter);
        const vel = shotVelocity(shooter.spot, power, aimX, aimY, wobble, shooter, flat);
        const points = SPOTS[shooter.spot - 1].points;
        const ball = launchBall(shooter, pos, vel, points, false);
        // Double Ball: a second ball follows the same path a moment later
        if (PU.useOne(shooter, 'double')) {
            shooter.pending.push({ delay: 0.18, pos: pos, vel: vel, points: points });
        }
        ball.spot = shooter.spot;
        shooter.attempts++;
        shooter.spotStats[shooter.spot - 1].attempts++;
        // Spots go in order, 1 to 5 and around again: after 5 shots from a
        // spot the shooter moves to the next one. (Not in the sandbox, where
        // A / D move you freely.)
        if (!state.freeSpots) {
            shooter.spotShots++;
            if (shooter.spotShots >= SETTINGS.shotsPerSpot) {
                shooter.spotShots = 0;
                shooter.spot = shooter.spot % SPOTS.length + 1;
                emit('spot', { shooter: shooter });
            }
        }
        if (shooter === player) showSpot();
        shooter.cooldown = SETTINGS.shotCooldown;
        // effects that last "for the next N shots" lose one shot
        for (const id of ['sweet', 'guide', 'fast', 'shaky', 'heckler', 'blind']) PU.useOne(shooter, id);
        if (shooter === player) {
            const hs = Math.hypot(vel[0], vel[2]) || 1;
            state.shotDir = [vel[0] / hs, 0, vel[2] / hs];
            state.followBall = ball;
        }
        sound('shoot');
        emit('shoot', { shooter: shooter, ball: ball });
        return ball;
    }

    // Called by input.js when Space is released
    function shoot(power, aimX, aimY) {
        if (state.mode === 'playing' && PU.has(rival, 'freeze')) hud('showToast', 'Frozen by Time Freeze!', 'sabotage');
        shootAs(activeShooter(), power, aimX, aimY);
    }
    // Called by input.js when Player 2 releases Enter (two-player)
    function shoot2(power, aimX, aimY) {
        if (state.twoPlayer) shootAs(rival, power, aimX, aimY);
    }
    function shootAs(shooter, power, aimX, aimY) {
        if (state.horse) {
            const block = HorseRef.shootBlock();            // null when the shot may go
            if (block) {
                if (state.mode === 'playing' && block === 'marker') hud('showToast', 'Step into the marker first', 'sabotage');
                if (state.mode === 'playing' && block === 'cpu') hud('showToast', "It's the CPU's turn", 'sabotage');
                return;
            }
        }
        if (!canShoot(shooter)) return;
        if (shooter === player && state.freeSpots) player.spot = inputSpot();
        // A release in the green zone always goes in (see surePower).
        // Nothing here is random: the same power and aim give the same throw.
        const zone = greenZone(shooter, aimX, aimY);          // (greenZone turns the aim itself)
        const real = aimFor(shooter, aimX, aimY); aimX = real[0]; aimY = real[1];
        if (zone && power >= zone.lo && power <= zone.hi) {
            // use the same rounded aim the zone was worked out for
            aimX = Math.round(aimX * 50) / 50;
            aimY = Math.round(aimY * 50) / 50;
            power = surePower(shooter, power, aimX, aimY, zone);
        }
        // HORSE: a floor call bounces only while F is held at the release (the
        // green zone still shows the bounce window: that is the shot to make)
        const flat = state.horse && shooter.call && shooter.call.type === 'floor' && !HorseRef.bounceArmed(shooter);
        throwBall(shooter, power, aimX, aimY, 0, flat);
    }

    // ---------- The AI rival ----------
    const rivalAim = {};                // best power for each spot, worked out once

    function rivalMakeChance() {
        let chance = rival.ai.accuracy;
        // the score: behind, the rival tries harder; far ahead (more than 10), it eases off.
        // This keeps more games close.
        const behind = player.score - rival.score;
        if (behind > 0) chance += Math.min(SETTINGS.rivalSwingMax, behind * SETTINGS.rivalCatchUp);
        if (behind < -10) chance -= Math.min(SETTINGS.rivalSwingMax, (-behind - 10) * SETTINGS.rivalEaseOff);
        // the crowd: backing the rival helps it, your full meter hurts it
        chance += 0.06 * Math.max(0, lean(rival));
        if (player.crowdFire) chance -= 0.05;
        // power-ups change how well the rival shoots
        chance += 0.03 * PU.level(rival, 'steady');
        if (PU.has(rival, 'sweet')) chance += 0.10;
        if (PU.has(rival, 'guide')) chance += 0.10;
        if (PU.has(rival, 'fast')) chance -= 0.08;
        if (PU.has(rival, 'shaky')) chance -= 0.10;
        if (PU.has(rival, 'heckler')) chance -= 0.10;
        if (PU.has(rival, 'blind')) chance -= 0.10;
        if (PU.has(rival, 'fog')) chance -= 0.15;
        if (PU.has(rival, 'blackout')) chance -= 0.25;
        if (state.court.rules.slip) chance -= 0.05;         // wet ball
        return Math.max(0.03, Math.min(0.95, chance));
    }

    // The tutorial race is scripted so it always goes to overtime: Coach
    // makes shots when you lead and misses when Coach leads, so the score
    // stays close. In overtime Coach misses everything, so you can win.
    function tutorialRivalMakes() {
        if (state.overtime) return false;
        const lead = rival.score - player.score;
        if (lead > 2) return false;
        if (lead < -2) return true;
        return Math.random() < 0.5;
    }

    function updateRival(dt) {
        if (!rival.ai || state.practice || !canShoot(rival)) return;
        rival.ai.timer -= dt;
        if (rival.ai.timer > 0) return;
        rival.ai.timer = rival.ai.pace * randomBetween(0.8, 1.2);

        // the power range that scores on this court's normal rim with no wind
        const normalRim = { rimScale: state.court.rules.rimScale };
        if (!rivalAim[rival.spot]) rivalAim[rival.spot] = makeWindow(rival, rival.spot, 0, 0, normalRim);
        const aim = rivalAim[rival.spot];

        // In wind the rival has to aim off to the side, like you do. Estimate
        // how far the wind will carry the ball and turn the shot against it.
        const windAim = windEstimate(rival, state.wind);
        const windy = Math.abs(state.wind[0]) > 0.01;

        // Decide if this shot should go in, then find a throw that does that
        // on a normal rim in the current wind. Tiny Rim, Moving Hoop and
        // Slippery Ball still change the real result because the real throw
        // uses the real hoop.
        const wantMake = state.twist === 'tutorialRace' ? tutorialRivalMakes() : Math.random() < rivalMakeChance();
        // in the tutorial race Coach hurries when you pull away
        if (state.twist === 'tutorialRace' && !state.overtime && player.score - rival.score > 4) rival.ai.timer = 0.6;
        const pos = spotPosition(rival.spot, rival);
        const test = { rimScale: normalRim.rimScale, wind: state.wind };
        let power = aim.best, aimX = windAim;
        for (let tries = 0; tries < 12; tries++) {
            if (wantMake) {
                const spread = windy ? 5 : 0;
                power = randomBetween(aim.lo - spread, aim.hi + spread);
                aimX = windAim + (windy ? randomBetween(-0.2, 0.2) : 0);
            } else {
                const off = (aim.hi - aim.lo) / 2 + randomBetween(3, 12);
                power = aim.best + (Math.random() < 0.5 ? -off : off);
                aimX = windAim + randomBetween(-0.4, 0.4);
            }
            const scores = Physics.wouldScore(rival.hoop, pos, shotVelocity(rival.spot, power, aimX, 0, 0, rival), test);
            if (scores === wantMake) break;
        }
        throwBall(rival, power, aimX, 0, 0);
    }

    // ---------- Power-up picks ----------
    function startPick() {
        state.pickNumber++;
        // Every mode uses the same odds (powerups.js). A player who skipped
        // their last pick gets the better "after a skip" odds this time.
        const row = PU.oddsRow(state.pickNumber, state.overtime, player.skippedLast);
        const random = pickRandom();
        state.pick = {
            buff: PU.rollCard('buff', row, null, random),
            sabotage: PU.rollCard('sabotage', row, null, random),
            random: random,             // the rival's card at this pick comes from the same stream
            timeLeft: SETTINGS.pickChooseTime,
            row: row
        };
        // the tutorial's first overtime pick always offers the (placeholder) mythic
        if (state.twist === 'tutorialRace' && state.overtime && !PU.has(player, 'placeholder')) state.pick.buff = PU.byId('placeholder');
        if (state.twoPlayer) {
            // Player 2 gets their own two cards; the game waits for both players
            const row2 = PU.oddsRow(state.pickNumber, state.overtime, rival.skippedLast);
            state.pick.p2 = { buff: PU.rollCard('buff', row2, null, random), sabotage: PU.rollCard('sabotage', row2, null, random) };
            state.pick.chosen = { player: null, rival: null };
        }
        // the match modifier rolls once, at the pick chosen at the start (Quick Match and 2 Players)
        if (state.modifierAt && state.pickNumber === state.modifierAt && !state.modifier) {
            state.modifier = Mods.roll(seededRandom(state.seed + 104729));
            state.pick.modifier = state.modifier;
            if (state.modifier.start) state.modifier.start(api);
            emit('modifier', { modifier: state.modifier });
        }
        state.mode = 'picking';         // the game pauses until a card is chosen
        // let go of the power meters (input.js variables)
        if (typeof charging !== 'undefined') { charging = false; power = 0; charging2 = false; power2 = 0; }
        hud('updatePowerMeter', 0);
        hud('updatePowerMeter2', 0);
        hud(state.twoPlayer ? 'showPick2' : 'showPick', state.pick, choosePick);
        if (state.pick.modifier) hud('showModifierReel', state.pick.modifier);
    }

    // side is 'buff' (left card), 'sabotage' (right card) or 'skip' (the
    // timer ran out: no card, but better odds at your next pick).
    // who is the shooter choosing (two-player); it defaults to you.
    function choosePick(side, who) {
        if (state.mode !== 'picking') return;
        const row = state.pick.row;
        if (state.twoPlayer) {
            const key = who === rival ? 'rival' : 'player';
            if (state.pick.chosen[key]) return;             // already chose
            state.pick.chosen[key] = side;
            hud('markPick2', key, side);
            if (!state.pick.chosen.player || !state.pick.chosen.rival) return;     // wait for the other player
            takeCard(player, state.pick, state.pick.chosen.player);
            takeCard(rival, state.pick.p2, state.pick.chosen.rival);
        } else {
            takeCard(player, state.pick, side);
            if (side === 'sabotage') player.sabotagesUsed++;    // campaign: a star for winning without sabotage
            // the rival picks a card at the same time
            if (rival.ai && rival.ai.maxRarity) {
                // the final boss uses a sabotage every pick
                const random = state.pick.random;
                const rivalSide = state.twist === 'sabotageEveryPick' || random() < 0.5 ? 'sabotage' : 'buff';
                const card = PU.rollCard(rivalSide, row, rival.ai.maxRarity, random);
                applyCard(card, rival);
                hud('showToast', rival.name + ' picked ' + card.name + (card.side === 'sabotage' ? ' on you!' : ''), card.side);
            }
        }
        state.pick = null;
        state.mode = 'playing';
        state.nextPickAt = state.elapsed + randomBetween(SETTINGS.pickGapMin, SETTINGS.pickGapMax);
        hud('hidePick');
    }

    // Give a shooter the card they chose, or the skip bonus if they chose nothing
    function takeCard(shooter, cards, side) {
        if (side === 'skip') {
            shooter.skippedLast = true;         // next pick only: the "after a skip" odds
            if (shooter === player && !state.twoPlayer) hud('showToast', 'No pick: better odds next time', 'buff');
        } else {
            shooter.skippedLast = false;
            shooter.cardsUsed.push(cards[side]);        // for the post-game stats
            applyCard(cards[side], shooter);
        }
    }

    // Give a card to whoever picked it. Buffs land on the user, sabotages on
    // the opponent. Picking a card you already have levels it up.
    function applyCard(card, user) {
        const target = card.side === 'buff' ? user : opponentOf(user);
        if (card.id === 'hothand') {
            if (target.streak < 3) setStreak(target, 3);
        } else if (card.id === 'extinguish') {
            target.streak = 0;
        } else {
            PU.addEffect(target, card);
        }
        showScores();
        emit('powerup', { user: user, card: card });
    }

    // Turn a shooter's active effects into changes to their hoop
    function updateHoop(shooter, dt) {
        const hoop = shooter.hoop;
        hoop.rimScale = state.court.rules.rimScale * (shooter === player ? gear().rimScale : 1) *
            (PU.has(shooter, 'wide') ? 1.2 : 1) * (PU.has(shooter, 'tiny') ? 0.85 : 1);
        hoop.slippery = PU.has(shooter, 'slippery');
        let target = 0;
        if (PU.has(shooter, 'moving')) {
            shooter.hoopClock += dt;
            target = HOOP_SWING * Math.sin(shooter.hoopClock * HOOP_SPEED);
        } else {
            shooter.hoopClock = 0;
        }
        // glide toward the target so the hoop never jumps
        hoop.offset[0] += (target - hoop.offset[0]) * Math.min(1, dt * 8);
    }

    // ---------- Game flow ----------
    // Choose the court for the next match (id from courts.js)
    function setCourt(id) {
        state.court = CourtList.byId(id);
        applyCourtRules();
        hud('showCourt', state.court);
        emit('court', { court: state.court });
    }

    // Tell the HUD where you are: "Spot 2, shot 3 of 5", and if it is your money spot
    function showSpot() {
        hud('updateSpot', player.spot, SPOTS.length,
            state.freeSpots ? 0 : player.spotShots + 1, SETTINGS.shotsPerSpot,
            player.moneySpot, player.spot === player.moneySpot);
    }

    // Tell the HUD how the wind pushes a shot from your current spot
    function showWind() {
        const a = SPOTS[player.spot - 1].angle * Math.PI / 180;
        const right = [Math.cos(a), -Math.sin(a)];          // your right-hand side (x, z)
        const forward = [-Math.sin(a), -Math.cos(a)];       // toward the hoop
        hud('updateWind',
            state.wind[0] * right[0] + state.wind[2] * right[1],
            state.wind[0] * forward[0] + state.wind[2] * forward[1]);
    }

    // Copy the court's rules onto both hoops
    function applyCourtRules() {
        const rules = state.court.rules;
        for (const s of [player, rival]) {
            s.hoop.rimScale = rules.rimScale;
            s.hoop.rimBounce = rules.rimBounce;
            s.hoop.rimThickness = rules.rimThickness;
            s.hoop.floorBounce = rules.floorBounce;
        }
        for (const spot in rivalAim) delete rivalAim[spot];     // the rival re-learns its aim
    }

    // options (all optional): { rival: { name, accuracy, pace, maxRarity }, length, court }
    //   practice: true = no clock, rival or picks (tutorial, sandbox); twist = a boss rule;
    //   mode = 'quick', 'campaign', 'tutorial', 'sandbox' or 'versus' (menus.js uses it); stage = campaign stage number
    //   freeSpots: true = A / D move you between spots (sandbox); moneySpot / moneySpot2 = each player's money spot (1-5)
    //   twoPlayer: true = Player 2 controls the rival (see input.js)
    // With no options, the last match starts again (the R key).
    function start(options) {
        options = options || state.options;
        state.options = options;
        state.practice = !!options.practice;
        state.twoPlayer = !!options.twoPlayer;
        state.home = player;
        state.twist = options.twist || null;
        // the daily challenge and challenge codes fix the difficulty (input.js locks the slider)
        if (typeof setFixedDifficulty === 'function') setFixedDifficulty(options.difficulty || null);
        state.difficulty = difficulty().name;   // for the leaderboards: the difficulty the match started on
        // every match has a seed for its power-up rolls; the daily challenge and challenge codes choose it
        state.seed = options.seed !== undefined ? options.seed : Math.floor(Math.random() * SEED_RANGE);
        // the match modifier: Quick Match and 2 Players only (and the daily challenge and challenge
        // codes, which are Quick Matches). Which pick it shows up at is chosen now, in secret.
        const modifierModes = ['quick', 'versus', 'daily', 'challenge'];
        state.modifier = null;
        state.modifierAt = modifierModes.indexOf(options.mode) >= 0 && !options.practice
            ? Mods.rollShowAt(seededRandom(state.seed + 15485863)) : 0;
        hud('showModifier', null);
        if (options.court && options.court !== state.court.id) setCourt(options.court);
        player.sabotagesUsed = 0;
        player.skippedLast = false;     // skipped the last pick (better odds next time)
        rival.skippedLast = false;
        player.freeMissUsed = false;
        for (const s of [player, rival]) {
            s.spotStats = SPOTS.map(() => ({ made: 0, attempts: 0 }));
            s.score = 0; s.streak = 0; s.bestStreak = 0; s.made = 0; s.attempts = 0; s.combo = 0; s.bestCombo = 0; s.cardsUsed = [];
            s.balls = []; s.pending = []; s.effects = {}; s.queue = [];
            s.hoopClock = 0; s.cooldown = 0;
            s.hoop.offset[0] = 0; s.hoop.slippery = false;
        }
        applyCourtRules();
        state.wind[0] = CourtList.windAt(state.court.rules, 0);
        const preset = options.rival || RIVALS[difficulty().name] || RIVALS.Medium;
        rival.name = preset.name || 'Rival';
        rival.spot = 1;
        rival.ai = {
            accuracy: preset.accuracy, pace: preset.pace, maxRarity: preset.maxRarity,
            timer: preset.pace
        };
        player.name = 'You';
        if (state.twoPlayer) {
            // a second person plays the rival: no AI, and a coin flip for home court
            rival.ai = null;
            player.name = 'P1';
            rival.name = 'P2';
            state.home = Math.random() < 0.5 ? player : rival;
        }
        // HORSE (horse.js): both shooters stand on one court and shoot at one hoop,
        // taking turns. horse.js decides who is active and drives the CPU.
        leaveHorse();
        if (options.mode === 'horse') {
            rival.hoop = player.hoop;
            rival.ai = null;
            player.name = options.opponent === 'cpu' ? 'You' : 'P1';
            rival.name = options.opponent === 'cpu' ? 'CPU' : 'P2';
            state.horse = { active: player };
            useLayout('full', !!(state.court && state.court.look && state.court.look.outdoor));
        }
        // the fan meter starts on the home team's side
        state.fans = (state.home === player ? 1 : -1) * SETTINGS.fans.start;
        for (const s of [player, rival]) { s.run = 0; s.crowdFire = false; }
        // Spots: everyone starts at spot 1 and shoots 5 from each, in order.
        // options.freeSpots (the sandbox) lets A / D move you instead.
        state.freeSpots = !!options.freeSpots;
        player.spot = state.freeSpots ? inputSpot() : 1;
        player.spotShots = 0;
        rival.spotShots = 0;
        // Money spot: each shooter's makes from one chosen spot count double.
        // 0 = none. The AI rival picks its spot at random.
        player.moneySpot = options.moneySpot || 0;
        rival.moneySpot = state.twoPlayer ? (options.moneySpot2 || 0)
            : (state.practice ? 0 : 1 + Math.floor(Math.random() * SPOTS.length));

        state.mode = 'playing';
        state.timeLeft = options.length || SETTINGS.gameLength;
        state.elapsed = 0;
        state.overtime = false;
        state.buzzer = false;
        state.pickNumber = 0;
        state.nextPickAt = randomBetween(SETTINGS.pickGapMin, SETTINGS.pickGapMax);
        state.pick = null;
        state.result = null;
        state.followBall = null;
        // one surprise Money Rack per game, somewhere in the middle
        // (not in very short test games)
        state.moneyRackAt = state.timeLeft >= 60 && !state.practice ? state.timeLeft * randomBetween(0.35, 0.75) : 0;
        if (state.twist === 'heatingStart') rival.streak = 2;      // Home Gym boss starts already Heating Up
        state.moneyRack = 0;

        // ?test=... cards (they last 10 minutes so there is time to look at them)
        for (const id of TEST_CARDS) {
            const card = PU.byId(id);
            if (!card || card.kind === 'instant') continue;
            PU.addEffect(player, card);
            player.effects[id].left = 600;
        }

        showScores();
        hud('updateTime', Math.ceil(state.timeLeft), false);
        hud('updateEffects', []);
        hud('hidePick');
        hud('showCourt', state.court);
        showSpot();
        hud('setTwoPlayer', state.twoPlayer);
        if (state.twoPlayer) hud('showBanner', 'HOME COURT: ' + state.home.name, 'overtime');
        showWind();
        hud('hideMenus');
        emit('start');
        if (state.horse) HorseRef.begin(options);
    }

    // Undo HORSE's wiring (a race mode is starting, or the match was left)
    const rivalOwnHoop = rival.hoop;
    // The world's shape (arena.js) and what the ball bounces off (physics.js)
    // change together: the full court for HORSE, the race courts otherwise.
    function useLayout(name, outdoor) {
        ArenaRef.set(name, outdoor);
        Physics.setArena(name === 'full' ? { boxes: ArenaRef.boxes(), bounds: ArenaRef.current().bounds } : null);
        hud('onLayoutChange');
    }

    function leaveHorse() {
        useLayout('race', false);
        if (!state.horse && rival.hoop === rivalOwnHoop) return;
        state.horse = null;
        rival.hoop = rivalOwnHoop;
        for (const s of [player, rival]) { s.pos = null; s.call = null; s.walkVel = null; }
        hud('hideHorse');
    }

    // HORSE is over: horse.js says who won (0 = you / P1, 1 = CPU / P2)
    function endHorse(winnerIndex) {
        state.mode = 'gameover';
        state.result = winnerIndex === 0 ? 'win' : 'lose';
        hud('updateEffects', []);
        emit('gameover', { result: state.result });
        hud('showGameOver');
    }

    function ballsInPlay() {
        return player.balls.length + rival.balls.length + player.pending.length + rival.pending.length;
    }

    // Move a shooter's balls and decide makes and misses
    function updateBalls(shooter, dt) {
        for (const throwLater of shooter.pending) {
            throwLater.delay -= dt;
            if (throwLater.delay <= 0) {
                launchBall(shooter, throwLater.pos, throwLater.vel, throwLater.points, true);
            }
        }
        shooter.pending = shooter.pending.filter((t) => t.delay > 0);

        for (const ball of shooter.balls) {
            Physics.update(ball, dt);
            // a ball that reaches the floor without scoring is a miss. In HORSE a ball
            // may bounce off the floor once (floor-bounce shots): it is a miss at the
            // second touch, or when it rolls to a stop or leaves the court.
            const dead = state.options.mode === 'horse'
                ? ball.floorTouches >= 2 || Physics.shotOver(ball)
                : ball.touchedFloor || Physics.shotOver(ball);
            if (!ball.resolved && dead) ballMissed(ball);
            if (Physics.shotOver(ball)) ball.dead = true;
        }
        shooter.balls = shooter.balls.filter((b) => !b.dead);
    }

    // The clock reached 0 and every ball has landed
    function endOfClock() {
        // the tutorial race must reach overtime: if you somehow pulled more than
        // 10 ahead, Coach hits a deep buzzer-beater (or misses one) to stay close
        if (state.twist === 'tutorialRace' && !state.overtime) {
            const lead = player.score - rival.score;
            if (Math.abs(lead) > SETTINGS.overtimeMargin) {
                rival.score = player.score - Math.sign(lead) * (SETTINGS.overtimeMargin - 2);
                if (lead > 0) hud('showToast', rival.name + ' drains a deep buzzer-beater!', 'sabotage');
                showScores();
            }
        }
        const close = Math.abs(player.score - rival.score) <= SETTINGS.overtimeMargin;
        if (close && !state.overtime) {
            // a close game (within 10 points): one minute of overtime, starting with a power-up pick
            state.overtime = true;
            state.buzzer = false;
            state.timeLeft = SETTINGS.overtimeLength;
            hud('updateTime', Math.ceil(state.timeLeft), true);
            hud('showBanner', 'OVERTIME', 'overtime');
            emit('overtime');
            startPick();
        } else {
            gameOver();
        }
    }

    function gameOver() {
        state.mode = 'gameover';
        state.result = player.score > rival.score ? 'win' : player.score < rival.score ? 'lose' : 'tie';
        hud('updateEffects', []);
        emit('gameover', { result: state.result });
        hud('showGameOver');            // menus.js shows the result screen
    }

    // Sandbox and tutorial helpers
    function forcePick() { if (state.mode === 'playing') startPick(); }
    // The tutorial makes the spot you are standing on your money spot, with 5 fresh shots there
    function tutorialMoneySpot() {
        player.moneySpot = player.spot;
        player.spotShots = 0;
        showSpot();
    }
    function clearBalls() { player.balls = []; player.pending = []; player.queue = []; }
    // Leave the match and go back to the menus
    function quit() { state.mode = 'menu'; player.balls = []; rival.balls = []; player.queue = []; rival.queue = []; hud('updateEffects', []); leaveHorse(); }
    // Pause menu (menus.js): everything stops, clock, balls and rival, until resume()
    function pause() {
        if (state.mode !== 'playing') return false;
        state.mode = 'paused';
        return true;
    }
    function resume() { if (state.mode === 'paused') state.mode = 'playing'; }

    // Called every frame by main.js
    function update(dt) {
        if (state.mode === 'picking') {
            // everything is paused; only the choose timer runs
            state.pick.timeLeft -= dt;
            hud('updatePickTimer', Math.max(0, state.pick.timeLeft / SETTINGS.pickChooseTime));
            if (state.pick.timeLeft <= 0) {
                // time is up: anyone who has not chosen skips this pick
                // (the tutorial's overtime mythic is given to you anyway)
                const tutorialMythic = state.twist === 'tutorialRace' && state.overtime && state.pick.buff.id === 'placeholder';
                choosePick(tutorialMythic ? 'buff' : 'skip', player);
                if (state.twoPlayer) choosePick('skip', rival);
            }
            return;
        }
        if (state.mode !== 'playing') return;

        // Time Freeze stops the clock (and the opponent) but not the shooter
        const frozen = PU.has(player, 'freeze') || PU.has(rival, 'freeze');
        PU.tick(player, dt);
        PU.tick(rival, dt);

        if (!state.buzzer && !frozen && !state.practice) {
            const before = Math.ceil(state.timeLeft);
            state.timeLeft = Math.max(0, state.timeLeft - dt);
            state.elapsed += dt;
            if (Math.ceil(state.timeLeft) !== before) hud('updateTime', Math.ceil(state.timeLeft), state.overtime);
            if (state.timeLeft <= 0) {
                // balls already in the air still count (buzzer beaters)
                state.buzzer = true;
                sound('buzzer');
                emit('buzzer');
            }
        }

        // Money Rack: a surprise 10 seconds where every make pays double
        if (state.moneyRack > 0) {
            state.moneyRack = Math.max(0, state.moneyRack - dt);
        } else if (!state.overtime && !state.buzzer && state.moneyRackAt > 0 && state.elapsed >= state.moneyRackAt) {
            state.moneyRackAt = 0;
            state.moneyRack = SETTINGS.moneyRackLength;
            hud('showBanner', 'MONEY RACK', 'money');
            emit('moneyrack');
        }

        // the wind changes slowly through the match
        state.wind[0] = CourtList.windAt(state.court.rules, state.elapsed);
        // boss twists (campaign.js)
        if (state.twist === 'risingWind') state.wind[0] *= 1 + state.elapsed / SETTINGS.gameLength;
        if (state.twist === 'heckle') player.effects.heckler = { level: 1, left: 99 };     // heckled on every shot

        player.cooldown -= dt;
        rival.cooldown -= dt;
        if (state.freeSpots && player.spot !== inputSpot()) { player.spot = inputSpot(); showSpot(); }   // sandbox: A / D
        if (state.horse) {
            updateHoop(activeShooter(), dt);        // one shared hoop: only the shooter's conditions move it
        } else {
            updateHoop(player, dt);
            updateHoop(rival, dt);
        }
        updateRival(dt);
        updateBalls(player, dt);
        updateBalls(rival, dt);
        if (state.horse) HorseRef.update(dt);

        // meter speed for input.js: Steady Hands slows it, Fast Meter speeds it up
        if (typeof window !== 'undefined') {
            window.chargeSpeedScale = Math.pow(0.8, PU.level(player, 'steady')) * (PU.has(player, 'fast') ? 1.3 : 1);
            window.chargeSpeedScale2 = Math.pow(0.8, PU.level(rival, 'steady')) * (PU.has(rival, 'fast') ? 1.3 : 1);
        }
        const chips = PU.describe(player);
        if (state.moneyRack > 0) chips.unshift({ name: 'Money Rack: makes pay double', side: 'buff', label: Math.ceil(state.moneyRack) + 's' });
        hud('updateEffects', chips);
        // the fan meter slowly drifts back toward the home team's side
        if (!state.practice) {
            const home = (state.home === player ? 1 : -1) * SETTINGS.fans.start;
            const step = SETTINGS.fans.drift * dt;
            state.fans += Math.max(-step, Math.min(step, home - state.fans));
            hud('updateFans', state.fans, state.twoPlayer ? 'P1' : 'YOU', rival.name);
        }
        if (state.twoPlayer) hud('updateEffects2', PU.describe(rival));
        showWind();

        if (state.buzzer) {
            if (ballsInPlay() === 0) endOfClock();
        } else if (!frozen && !state.practice) {
            // the first pick comes early if you already made 2 shots
            const makes = state.twoPlayer ? Math.max(player.made, rival.made) : player.made;
            const early = state.pickNumber === 0 && makes >= SETTINGS.earlyPickMakes &&
                state.elapsed < SETTINGS.pickGapMin;
            if (early || state.elapsed >= state.nextPickAt) startPick();
        }
    }

    // ---------- Hooks for other files ----------
    if (typeof window !== 'undefined') {
        window.onShoot = shoot;                 // input.js calls this on Space release
        window.onShoot2 = shoot2;               // ...and this when Player 2 releases Enter
        window.onRestart = function () { start(); };    // input.js calls this on R
        window.gameInstance = { start, setCourt };
    }

    // (a match modifier's start() gets this object, so it can change anything the game exposes)
    const api = {
        state, player, rival, SPOTS, SETTINGS, TIERS, RIVALS, SEED_RANGE,
        start, shoot, shoot2, update, on,
        spotPosition, shotVelocity, makeWindow, tierFor, pointsFor, perfectAim, powerZone, aimZone, makeWindowFull, greenZone, zoneVisible, aimShake, lean, fanFavorite, heatTier, pullFans,
        groundHeight, releaseHeight, reachBracket, searchStep, LOB_BEHIND, aimFor,
        throwBall, applyCard, choosePick, opponentOf, activeShooter, endHorse, windEstimate, HOOP_SWING, HOOP_SPEED, setCourt, forcePick, clearBalls, quit, pause, resume, tutorialMoneySpot, seededRandom
    };
    return api;
})();

if (typeof module !== 'undefined') module.exports = Game;

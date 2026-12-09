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
        pickChooseTime: 15,         // seconds to choose; after that you get no card (but better odds next time)
        modifierRevealTime: 2,      // ...plus this much at the pick that reveals the match modifier (time to read it)
        courtGap: 15,               // the rival's hoop stands this far to the right (meters)
        shotCooldown: 0.15,         // shortest time between two of your shots
        maxBalls: 12,               // most balls one shooter can have in the air
        cloneSide: 0.9,             // Clone: the clone stands this far to the shooter's right (meters)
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

    // The 3-Point Contest (a minigame on the Minigames screen, run by
    // tournament.js): each shooter in turn shoots 5 racks of 5 balls from a
    // step behind the 3-point line (drawn 5.2 m from the rim). A make is worth
    // 1, the last ball of each rack (the money ball) 2, and every ball of the
    // money rack the shooter chose 2: 34 points at most. No power-ups and no
    // overtime; the clock or the last ball ends a turn. Shooting from deep is
    // harder: it takes more power (the green window sits high on the meter,
    // about 83-93%), the meter fills a little faster and the crosshair sways.
    const CONTEST = {
        length: 60,                 // seconds on the clock
        perRack: 5,                 // balls on each rack
        ballTime: 0.5,              // after a shot: picking the next ball off the rack (seconds)
        moveTime: 1.5,              // after a rack's last ball: jogging to the next rack
        ball: 1,                    // points for a make
        moneyBall: 2,               // ...for a money ball, or any ball of the money rack
        meterSpeed: 1.1,            // the power meter fills this much faster than normal
        sway: 6,                    // the crosshair sways this many pixels each way...
        swaySpeed: 0.5,             // ...at this speed (times the speed of a shake: a slower, smoother drift)
        spots: [
            { angle: -75, dist: 6.3, points: 1 },  // rack 1 left corner
            { angle: -40, dist: 6.3, points: 1 },  // rack 2 left wing
            { angle:   0, dist: 6.5, points: 1 },  // rack 3 top (straight on it takes a little less power, so a step farther)
            { angle:  40, dist: 6.3, points: 1 },  // rack 4 right wing
            { angle:  75, dist: 6.3, points: 1 }   // rack 5 right corner
        ]
    };
    // The spots in use: the contest's racks or the normal 5 spots
    function spotList() { return state.contest ? CONTEST.spots : SPOTS; }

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
            pending: [],                // throws that leave a moment later (Five Ball's extra balls, Clone's copy)
            effects: {},                // active power-ups (see powerups.js)
            received: [],               // every card that landed on this shooter: { card, scale } (Permanent Power-ups)
            hoopClock: 0,
            cooldown: 0,
            clockCut: 0,                // seconds cut off the END of this shooter's clock (Shot Clock card; see timeLeftFor)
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
        refLeft: 0,                     // Ref card: seconds left of one shooter shooting alone after regulation
        refShooter: null,               // ...and who that is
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
        online: null,                   // online play (online.js): { role: 'host' | 'guest' }; the rival is on the other computer
        pendingChoices: [],             // online: the other player's pick choices that came before the pick started here
        endSent: false,                 // online: this computer's clock is over and every ball has landed (sent once)
        contest: false,                 // true = the 3-Point Contest minigame (see CONTEST)
        contestAI: null,                // the contest: { accuracy, pace, rackForm, clutch, timer } when the computer shoots this turn
        home: null,                     // the home team: you against the AI; the coin-flip winner in two-player
        fans: 0,                        // the fan meter, -1..1 (see SETTINGS.fans)
        twist: null,                    // a campaign boss's special rule (see campaign.js)
        difficulty: 'Medium',           // the difficulty this match started on (leaderboards)
        seed: 0,                        // the match's seed for power-up rolls (daily challenge, challenge codes)
        modifierAt: 0,                  // which pick the match modifier shows up at (0 = no modifier this match)
        modifier: null,                 // the match modifier, once it has shown up (modifiers.js)
        permanentCards: false,          // true = every power-up never runs out (the Permanent Power-ups modifier)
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
        if (typeof Cards !== 'undefined' && !state.twoPlayer && !state.horse && !state.contest) return Cards.gearBonus();    // no gear in two-player, HORSE or the 3-point contest
        return { wobbleScale: 1, rimScale: 1, freeMissChance: 0 };
    }

    // ---------- Weather on each court ----------
    // The court's wind (state.wind) and rain (court.rules.slip) hit both
    // players. Weather cards add more to ONE player's court: card.wind is a
    // sideways push (m/s^2) and card.rain a wet-ball shake, both times the
    // effect's power (1 = normal, 2 after Double). Calm Weather and Bubble
    // (card.calm) take all wind and rain off their owner's shots.
    function calmFor(shooter) {
        for (const id in shooter.effects) { const card = PU.byId(id); if (card && card.calm) return true; }
        return false;
    }
    function windFor(shooter) {
        if (calmFor(shooter)) return [0, 0, 0];
        let x = state.wind[0];
        for (const id in shooter.effects) {
            const card = PU.byId(id);
            if (card && card.wind) x += card.wind * (shooter.effects[id].power || 1);
        }
        return [x, 0, 0];
    }
    function slipFor(shooter) {
        if (calmFor(shooter)) return 0;
        // the Rooftop boss makes the rain heavier as it scores
        let rain = state.court.rules.slip * (state.twist === 'heavierRain' ? 1 + rival.score / 40 : 1);
        for (const id in shooter.effects) {
            const card = PU.byId(id);
            if (card && card.rain) rain += card.rain * (shooter.effects[id].power || 1);
        }
        return rain;
    }

    // What the renderer draws in a shooter's view for their weather cards
    // (only the cards: the court's own weather is drawn for everyone).
    // null = nothing. { rain, wind, lightning }
    function stormFor(shooter) {
        let rain = 0, wind = 0, lightning = false;
        for (const id in shooter.effects) {
            const card = PU.byId(id), strength = shooter.effects[id].power || 1;
            if (!card) continue;
            if (card.rain) rain += card.rain * strength;
            if (card.wind) wind += card.wind * strength;
            if (card.lightning) lightning = true;
        }
        if (!rain && !wind && !lightning) return null;
        return { rain: rain, wind: wind, lightning: lightning };
    }

    // The screen sabotages on a shooter right now, as CSS class names for
    // their view (card.look in powerups.js, e.g. 'darkness'). ui.js draws them.
    function viewLooks(shooter) {
        const looks = [];
        for (const id in shooter.effects) {
            const card = PU.byId(id);
            if (card && card.look) looks.push(card.look);
        }
        return looks;
    }

    // ---------- Shot math ----------
    // Where a shooter stands for a spot (their hoop's position + the spot's arc)
    function spotPosition(spotNumber, shooter) {
        if (shooter && shooter.pos) return [shooter.pos[0], releaseHeight(shooter), shooter.pos[1]];
        const s = spotList()[spotNumber - 1];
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
        const s = spotList()[spotNumber - 1];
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
    // Used for the green zone on the meter and for the rival's aim.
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
        const spot = spotList()[shooter.spot - 1];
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
        // the wind on this shooter's court to the nearest 0.05: the guide is only
        // worked out again when the wind moves to a new step
        const wind = [Math.round(windFor(shooter)[0] * 20) / 20, 0, 0];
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
        const wind = [Math.round(windFor(shooter)[0] * 20) / 20, 0, 0];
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

    // Is the green zone drawn on a shooter's meter? Always, on every
    // difficulty, except while the Blind Meter sabotage is on them. The
    // placeholder mythic (and the sandbox's "show green zone" box) shows it anyway.
    function zoneVisible(shooter) {
        if (state.horse && state.options.opponent === 'cpu' && shooter === rival) return false;   // the CPU needs no zone
        if (shooter.walkVel && (shooter.walkVel[0] || shooter.walkVel[1])) return false;    // no zone on the run
        if (PU.has(shooter, 'placeholder') || (shooter === player && state.showZone)) return true;
        return !PU.has(shooter, 'blind');
    }

    // A release in the green zone must go in. The zone is worked out for a
    // slightly rounded aim and wind and only every second power value, so
    // the exact throw can just miss. This checks the exact throw and, if
    // needed, uses the nearest power inside the zone that does score.
    function surePower(shooter, power, aimX, aimY, zone) {
        const pos = spotPosition(shooter.spot, shooter);
        const scores = (p) => Physics.wouldScore(shooter.hoop, pos, shotVelocity(shooter.spot, p, aimX, aimY, 0, shooter), callOptions(shooter, { wind: windFor(shooter) }));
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
        const pixels = 16 * PU.power(shooter, 'shaky') + 12 * PU.power(shooter, 'quake') + slipFor(shooter) * 250;
        return pixels * (shooter === player ? gear().wobbleScale : 1);
    }
    // The 3-Point Contest: the crosshair also sways slowly while you shoot from
    // deep (pixels; main.js moves it at CONTEST.swaySpeed). Not on an AI turn.
    function aimSway(shooter) {
        return state.contest && shooter === player && !state.contestAI ? CONTEST.sway : 0;
    }

    // How fast a shooter's power meter fills, times normal (input.js reads it
    // when a charge starts): Steady Hands slows it, Fast Meter speeds it up.
    function meterSpeed(shooter) {
        return Math.max(0.3, 1 - PU.power(shooter, 'steady')) * (1 + PU.power(shooter, 'fast') + 0.3 * PU.power(shooter, 'quake')) *
            (state.contest ? CONTEST.meterSpeed : 1);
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
        if (state.practice || state.contest) return;      // no crowd swings in the tutorial, sandbox or 3-point contest
        const before = fanFavorite();
        state.fans = Math.max(-1, Math.min(1, state.fans + (shooter === player ? amount : -amount) * crowdWeight()));     // (Hot Crowd: x2)
        keepFans();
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

    // Fan Favorite: the fan meter never goes past the middle toward the other side
    function keepFans() {
        if (PU.has(player, 'fanfav') && state.fans < 0) state.fans = 0;
        if (PU.has(rival, 'fanfav') && state.fans > 0) state.fans = 0;
    }

    // The green zone that shows on the meter, for where a shooter is aiming:
    // the real zone (aimZone), wider the more the crowd leans your way, and
    // smaller while the opponent is On Fire from a full meter. A release in it goes in.
    // real (optional): true = where the zone really is, ignoring Green Shift's move
    function greenZone(shooter, aimX, aimY, real) {
        if (PU.has(shooter, 'greengone')) return null;                  // Green Gone: no green window at all
        if (hasMod('nogreen')) return null;                             // the No Green match modifier
        const turned = aimFor(shooter, aimX, aimY);                     // (HORSE: Mirror and Inverted turn the aim)
        const zone = aimZone(shooter, turned[0], turned[1]);
        if (!zone) return null;
        let lo = zone.lo, hi = zone.hi;
        let bonus = Math.max(0, lean(shooter)) * SETTINGS.fans.zoneBonus * crowdWeight();
        if (PU.has(shooter, 'placeholder')) bonus += 4;                 // the placeholder mythic
        lo -= bonus; hi += bonus;
        // the opponent's crowd On Fire (from a full meter) shrinks your zone for as long as it lasts
        if (opponentOf(shooter).crowdFire) {
            const cut = (hi - lo) * Math.min(0.9, SETTINGS.fans.shrink * crowdWeight()) / 2;
            lo += cut; hi -= cut;
        }
        // green window cards: bigger (+power) or smaller (-power), around its middle; and the difficulty
        const scale = greenScale(shooter) * (difficulty().greenSize || 1);     // (the difficulty: bigger on Easy, smaller on Hard)
        if (scale !== 1) {
            const middle = (lo + hi) / 2, half = (hi - lo) / 2 * scale;
            lo = middle - half; hi = middle + half;
        }
        lo = Math.max(0, lo); hi = Math.min(100, hi);
        // Green Shift: the window shows (and works) somewhere else on the meter each shot
        if (!real && PU.has(shooter, 'shift') && shooter.greenShift) {
            const move = Math.max(-lo, Math.min(100 - hi, shooter.greenShift));     // stay on the meter
            lo += move; hi += move;
        }
        return { lo: lo, hi: hi };
    }
    // Green Shift: choose how far the window moves for the next shot
    function rollGreenShift(shooter) {
        shooter.greenShift = (Math.random() < 0.5 ? -1 : 1) * randomBetween(12, 22);
    }
    // How much the green window cards stretch a shooter's green zone (1 = normal)
    const GREEN_BIGGER = ['green', 'biggreen', 'greentime', 'greenforever'], GREEN_SMALLER = ['squeeze'];
    function greenScale(shooter) {
        let scale = 1;
        for (const id of GREEN_BIGGER) scale += PU.power(shooter, id);
        for (const id of GREEN_SMALLER) scale -= PU.power(shooter, id);
        return Math.max(0.2, scale);
    }

    // ---------- Scoring ----------
    // The streak tier for a number of makes in a row (null below 2)
    function tierFor(streak) {
        let tier = null;
        for (const t of TIERS) if (streak >= t.makes) tier = t;
        return tier;
    }
    // Cold Streak and Permafrost: no streak tiers (no heat bonus, no On Fire)
    const NO_HEAT = ['cold', 'permafrost'];
    function cantHeat(shooter) { return NO_HEAT.some((id) => PU.has(shooter, id)); }
    // A shooter's tier counting the crowd: a full fan meter keeps them at
    // least On Fire (see pullFans)
    function heatTier(shooter) {
        if (state.horse || cantHeat(shooter)) return null;             // no heat in HORSE; Cold Streak, Permafrost
        const tier = tierFor(shooter.streak);
        if (shooter.crowdFire && (!tier || tier.makes < TIERS[1].makes)) return TIERS[1];
        return tier;
    }

    // Points for a basket. basePoints is 2 or 3 (from the spot); the shooter's
    // streak already includes this make.
    // spot (optional) is where the shot was taken from: makes from the shooter's
    // money spot count double.
    // ball (optional): what the shot carried from the moment it was thrown
    // (ball.perks, see throwBall), e.g. { bank: 2 } from Bank Shots.
    function pointsFor(shooter, basePoints, info, spot, ball) {
        if (state.contest) return basePoints;                          // the contest: 1 or 2, no bonuses
        const perks = (ball && ball.perks) || {};
        info = info || {};
        let base = basePoints;
        if (PU.has(shooter, 'placeholder')) base = Math.max(base, 3);   // the placeholder mythic
        const tier = heatTier(shooter);
        let points = tier ? base * tier.multiplier + tier.bonus : base;
        // + bonuses
        if (info.bank) points += perks.bank || 0;                       // Bank Shots
        if (info.swish) points += PU.power(shooter, 'swish');           // Swish Bonus
        points += perks.greenPts || 0;                                  // Green Means Points (released in the green)
        // x multipliers
        if (PU.has(shooter, 'momentum'))                                // Momentum: +1 for each make in a row before this one
            points += PU.power(shooter, 'momentum') * Math.max(0, shooter.streak - 1);
        if (PU.has(shooter, 'doublepts')) points *= 2;                  // Double Points
        if (info.jackpot) points *= 5;                                  // Jackpot (rolled in basket)
        if (info.bank && hasMod('banknight')) points *= 2;              // the Bank Night match modifier
        if (perks.comeback) points *= perks.comeback;                   // Comeback: the shot after a miss is x3
        if (PU.has(shooter, 'triple') && shooter.streak > 0 && shooter.streak % 3 === 0)
            points *= PU.power(shooter, 'triple');                      // Triple Threat: every 3rd make in a row x3
        if (state.moneyRack > 0) points *= 2;                           // Money Rack bonus round
        if ((spot && spot === shooter.moneySpot) || perks.asMoney) points *= 2;    // the money spot (or Spot Up)
        // the doubles multiply together (Inferno x Double Points x Money Rack x money
        // spot could reach 64), so a single basket is capped
        points = Math.min(points, SETTINGS.maxBasket);
        // - penalties last
        if (PU.has(shooter, 'half')) points = Math.max(1, Math.floor(points / 2));          // Half Points
        if (PU.has(shooter, 'foot')) points = Math.max(1, points - PU.power(shooter, 'foot'));    // Foot on the Line
        return points;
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
        if (after && after !== before && !state.horse && !cantHeat(shooter)) {     // (no tiers or heat in HORSE)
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
        // online: the opponent's ball only looks like it goes in here; its real
        // result comes from their own computer (remoteResult)
        if (isRemote(ball)) { sound('swish'); emit('through', { shooter: ball.owner, ball: ball, swish: info.swish, bank: info.bank, vel: ball.vel.slice() }); return; }
        ball.outcome = { make: true, info: info };
        sound('swish');                 // the net, on every make (the rim and board make their own sounds first)
        emit('through', { shooter: ball.owner, ball: ball, swish: info.swish, bank: info.bank, vel: ball.vel.slice() });
        settle(ball.owner);
    }
    // The ball reached the floor without going in
    function ballMissed(ball) {
        ball.resolved = true;
        if (isRemote(ball)) return;         // online: its result comes from the other computer
        // Rim Magnet: a shot that touched the rim rolls in instead
        if (ball.touchedRim && !ball.bricked && PU.has(ball.owner, 'magnet')) {
            ball.outcome = { make: true, info: { swish: false, bank: !!ball.touchedBoard, magnet: true } };
            sound('swish');
            emit('through', { shooter: ball.owner, ball: ball, swish: false, bank: !!ball.touchedBoard, vel: ball.vel.slice() });
            settle(ball.owner);
            return;
        }
        ball.outcome = { make: false };
        settle(ball.owner);
    }
    // Count every result at the front of the queue that is ready, in order
    function settle(shooter) {
        while (shooter.queue.length && shooter.queue[0].outcome) {
            const ball = shooter.queue.shift();
            // the Right Is Wrong match modifier: makes count as misses and misses as makes
            // (online the other computer already turned the opponent's result around)
            const make = hasMod('rightwrong') && !isRemote(ball) ? !ball.outcome.make : ball.outcome.make;
            if (make) basket(ball, ball.outcome.make ? ball.outcome.info : { swish: false, bank: false });
            else miss(ball);
            // every counted shot, whatever power-ups did to it (online.js sends your results from this)
            emit('settled', { shooter: shooter, ball: ball, make: make });
        }
    }

    function basket(ball, info) {
        const shooter = ball.owner;
        shooter.made++;
        if (ball.spot && !ball.bonus) shooter.spotStats[ball.spot - 1].made++;
        setStreak(shooter, shooter.streak + 1);
        shooter.combo++;
        shooter.bestCombo = Math.max(shooter.bestCombo, shooter.combo);
        // Jackpot: a 25% chance this make is worth x5
        // (online the other computer rolled it for their own make: its points come with the result)
        const jackpot = ball.netPoints === undefined && PU.has(shooter, 'jackpot') && Math.random() < PU.power(shooter, 'jackpot');
        if (jackpot) hud('showToast', 'JACKPOT! x5', shooter === player ? 'buff' : 'sabotage');
        // (online: the opponent's computer already worked out what their make was worth)
        const points = ball.netPoints !== undefined ? ball.netPoints : pointsFor(shooter, ball.points, Object.assign({ jackpot: jackpot }, info), ball.spot, ball);
        PU.countDown(shooter, 'makes');             // "next N makes" effects lose one
        shooter.score += points;
        ball.scoredPoints = points;
        markRack(ball, 'make');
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
        if (ball.bonus) return;                     // Five Ball's and Clone's extra balls can only help
        markRack(ball, 'miss');
        shooter.combo = 0;                         // the combo counts real makes in a row: any miss ends it
        if (PU.has(shooter, 'comeback')) shooter.comeback = true;      // Comeback: the next shot is worth x3
        if (PU.has(shooter, 'insurance')) {                             // Insurance: a miss still scores
            shooter.score += PU.power(shooter, 'insurance');
            showScores();
            emit('insurance', { shooter: shooter, ball: ball, points: PU.power(shooter, 'insurance') });
        }
        if (PU.has(shooter, 'unbreak')) return;                         // Unbreakable: the streak never breaks
        if (shooter.streak > 0 && PU.useOne(shooter, 'second')) return;     // Second Chance
        // Wristband gear: once a game, a miss may keep your streak
        if (shooter === player && tierFor(player.streak) && !player.freeMissUsed &&
            state.options.mode !== 'horse' && Math.random() < gear().freeMissChance) {
            player.freeMissUsed = true;
            hud('showToast', 'Wristband saved your streak!', 'buff');
            return;
        }
        const lostTier = heatTier(shooter);
        // Iron Streak: a miss only drops a streak down to 2
        const floor = PU.power(shooter, 'iron');
        shooter.streak = floor && shooter.streak >= floor ? floor : 0;
        shooter.crowdFire = false;                  // a miss ends a crowd-given On Fire
        const airball = ball.netAirball !== undefined ? ball.netAirball : !ball.touchedRim && !ball.touchedBoard;
        pullFans(opponentOf(shooter), airball ? SETTINGS.fans.airball : SETTINGS.fans.miss);
        showScores();
        emit('miss', {
            shooter: shooter, ball: ball, lostTier: lostTier,
            airball: airball
        });
    }

    Physics.onBasket = ballThrough;

    // ---------- Online (online.js): the opponent is on another computer ----------
    // Their computer sends each shot (where the ball left the hands, its speed,
    // the wind) and the ball is thrown again here on their hoop, so it flies the
    // same way. Whether it went in, and what it was worth, comes from their
    // computer afterwards: each game is the judge of its own player's shots, so
    // the two screens can never disagree about a score.
    function isRemote(ball) { return !!state.online && ball.owner === rival; }
    function remoteShot(m) {
        if (!state.online || state.mode !== 'playing') return null;
        rival.spot = Math.max(1, Math.min(SPOTS.length, Math.round(m.spot)));
        const base = rival.hoop.base;                   // (positions come relative to the shooter's own hoop)
        const ball = launchBall(rival, [base[0] + m.pos[0], m.pos[1], base[2] + m.pos[2]], m.vel.slice(), m.points, false, {});
        ball.wind = m.wind.slice();
        ball.spot = rival.spot;
        ball.netId = m.id;
        rival.attempts++;
        rival.spotStats[rival.spot - 1].attempts++;
        PU.countDown(rival, 'shots');               // their "next N shots" cards run down here too
        sound('shoot');
        emit('shoot', { shooter: rival, ball: ball });
        return ball;
    }
    function remoteResult(m) {
        if (!state.online || (state.mode !== 'playing' && state.mode !== 'paused' && state.mode !== 'picking')) return;
        const ball = rival.queue.find((b) => b.netId === m.id && !b.outcome);
        if (ball) {
            ball.outcome = m.make ? { make: true, info: { swish: m.swish, bank: m.bank } } : { make: false };
            ball.netPoints = m.points;
            ball.netAirball = m.airball;
            settle(rival);
        }
        // their computer's total, streak and best streak are the real ones
        // (the Streak modifier decides the game on the best streak)
        if (isFinite(m.streak) && m.streak >= 0) rival.streak = Math.round(m.streak);
        if (isFinite(m.best) && m.best >= 0) rival.bestStreak = Math.round(m.best);
        if (rival.score !== m.score) rival.score = m.score;
        showScores();
    }
    // Is the game close enough for overtime? (the host asks once both clocks
    // are done; the same rule as a normal game's end, with the modifiers)
    function overtimeDue() {
        if (state.overtime) return false;
        if (hasMod('crunch')) return true;                                          // Crunch Time: always overtime
        if (hasMod('streak')) return player.bestStreak === rival.bestStreak;         // Streak: only a tied longest streak goes on
        return Math.abs(player.score - rival.score) <= SETTINGS.overtimeMargin;
    }
    // Online, Take a Chance: the other player rerolled one of their cards
    function remoteReroll(n, slot) {
        if (!state.online || state.mode !== 'picking' || state.pickNumber !== n) return;
        if (['buff', 'sabotage', 'buff2', 'sabotage2'].indexOf(slot) < 0) return;
        rerollPick(slot, rival);
    }
    // The guest's clock follows the host's (sent every second), and so does the
    // crowd meter (fans: the host's number, + = the host's side = the guest's rival)
    function syncClock(timeLeft, overtime, fans) {
        if (!state.online || state.online.role !== 'guest' || state.mode !== 'playing' || state.buzzer) return;
        if (fans !== undefined && isFinite(fans)) { state.fans = Math.max(-1, Math.min(1, -fans)); hud('updateFans', state.fans, 'YOU', rival.name); }
        if (overtime !== state.overtime) return;
        if (Math.abs(state.timeLeft - timeLeft) > 0.25) { state.timeLeft = Math.max(0, timeLeft); showClock(true); }
    }
    // The host's decision at the end of the clock: one minute of overtime, or the end
    function finish(forced, rivalScore) {
        if (state.mode !== 'playing' && state.mode !== 'paused') return;
        if (rivalScore !== undefined && isFinite(rivalScore)) { rival.score = rivalScore; showScores(); }
        gameOver(forced);
    }
    Physics.onBounce = function (ball, surface, speed) {
        sound(surface);                 // 'rim', 'board', 'floor', 'pole'
        emit('bounce', { ball: ball, surface: surface, speed: speed });
    };

    // ---------- Each player's clock ----------
    // The game clock (state.timeLeft) is shared and is what the HUD shows.
    // Each shooter also has clockCut: seconds cut off the END of their own
    // clock (0 = none; the Shot Clock card adds 15). So one player can stop
    // shooting earlier than the other. It resets when overtime starts.
    function timeLeftFor(shooter) {
        return Math.max(0, state.timeLeft - shooter.clockCut);
    }
    // Can this shooter's clock still shoot? During the Ref card's extra
    // seconds only the Ref's owner can.
    function clockRunning(shooter) {
        if (state.refLeft > 0) return shooter === state.refShooter;
        return timeLeftFor(shooter) > 0;
    }
    // The one shooter who holds the Ref card when regulation ends (both = they cancel out)
    function refShooter() {
        const holders = [player, rival].filter((s) => PU.has(s, 'ref'));
        return holders.length === 1 ? holders[0] : null;
    }
    // Send the clock to the HUD: the shared clock, plus a short note when a
    // player's clock ends early or the Ref is running.
    let clockShown = '';
    function showClock(force) {
        const seconds = Math.ceil(state.refLeft > 0 ? state.refLeft : state.timeLeft);
        let note = '';
        if (state.refLeft > 0) note = 'REF: ' + (state.refShooter === player && !state.twoPlayer ? 'YOU' : state.refShooter.name) + ' ALONE';
        else {
            const cuts = [player, rival].filter((s) => s.clockCut > 0)
                .map((s) => (s === player && !state.twoPlayer ? 'YOU' : s.name.toUpperCase()) + ' -' + Math.round(s.clockCut) + 's');
            note = cuts.join(' ');
        }
        const key = seconds + '|' + state.overtime + '|' + note;
        if (key === clockShown && !force) return;
        clockShown = key;
        hud('updateTime', seconds, state.overtime, note);
    }

    // ---------- Throwing ----------
    // ---------- The 3-Point Contest (see CONTEST) ----------
    // What the next ball is worth: the last ball of a rack (the money ball)
    // and every ball of the shooter's money rack pay double
    function contestValue(shooter) {
        const money = shooter.spotShots === CONTEST.perRack - 1 || shooter.spot === shooter.moneySpot;
        return money ? CONTEST.moneyBall : CONTEST.ball;
    }
    // shooter.rack: the 25 balls in order, each null (still on the rack), 'air', 'make' or 'miss'
    function contestDone(shooter) { return !!shooter.rack && shooter.rack.indexOf(null) < 0; }
    function markRack(ball, result) {
        if (!state.contest || ball.rackBall === undefined) return;
        ball.owner.rack[ball.rackBall] = result;
        showRacks();
    }
    // The HUD's rack display: the shooter's balls, and which are worth double
    function showRacks() {
        const view = { name: player.name, rack: player.rack, moneyRack: player.moneySpot };
        hud('updateRacks', state.contest ? [view] : null, CONTEST.perRack, !!state.contestAI);
    }

    function canShoot(shooter) {
        return state.mode === 'playing' && !state.buzzer && shooter.cooldown <= 0 &&
            clockRunning(shooter) && !(state.contest && contestDone(shooter)) &&
            shooter.balls.length < (PU.has(shooter, 'oneball') ? 1 : SETTINGS.maxBalls);      // One at a Time
    }

    // perks (optional): what the shot carries for scoring, from the moment it is thrown (see shotPerks)
    function launchBall(shooter, pos, vel, points, bonus, perks) {
        const ball = Physics.createBall(shooter.hoop, shooter);
        ball.points = points;
        ball.perks = perks || {};
        ball.bonus = !!bonus;
        ball.resolved = false;          // becomes true once it counts as a make or a miss
        ball.wind = windFor(shooter);   // the wind on this court at the moment of release stays with the ball
        // streak tier when thrown: 0 none, 1 Heating Up, 2 On Fire, 3 Inferno (for trails and fire)
        const heat = heatTier(shooter);
        ball.heat = heat ? TIERS.indexOf(heat) + 1 : 0;
        ball.outcome = null;            // { make, info } once it has gone in or landed
        Physics.launch(ball, pos, vel);
        shooter.balls.push(ball);
        shooter.queue.push(ball);       // results count in this order (see settle)
        return ball;
    }

    // What a shot carries from the moment it is thrown, for scoring later
    // (the "next N shots" cards are used up by then): Bank Shots, Spot Up
    function shotPerks(shooter) {
        return { bank: PU.power(shooter, 'bank'), asMoney: PU.has(shooter, 'spotup') || PU.has(shooter, 'spotlock') };
    }

    // Throw from the shooter's current spot. A new ball is ready right away,
    // so several balls can be in the air at once.
    // inGreen (optional): true if it was released in the green zone (Green Means Points)
    // flat (HORSE): a floor or wall call thrown without its special throw
    function throwBall(shooter, power, aimX, aimY, wobble, inGreen, flat) {
        if (PU.has(shooter, 'butter')) power *= 0.6;            // Butterfingers: the ball slips out weak
        const pos = spotPosition(shooter.spot, shooter);
        const vel = shotVelocity(shooter.spot, power, aimX, aimY, wobble, shooter, flat);
        const points = state.contest ? contestValue(shooter) : SPOTS[shooter.spot - 1].points;
        const perks = shotPerks(shooter);
        if (inGreen && PU.has(shooter, 'greenpts')) perks.greenPts = PU.power(shooter, 'greenpts');
        if (shooter.comeback && PU.has(shooter, 'comeback')) perks.comeback = PU.power(shooter, 'comeback');
        shooter.comeback = false;
        const ball = launchBall(shooter, pos, vel, points, false, perks);
        ball.spot = shooter.spot;
        if (state.contest) {                                // which ball of the 25 this is (the HUD's racks)
            ball.rackBall = shooter.rack.indexOf(null);
            shooter.rack[ball.rackBall] = 'air';
            showRacks();
        }
        // Five Ball: 4 more balls a moment later, each a little stronger or weaker
        if (PU.has(shooter, 'fiveball')) {
            const extra = Math.round(PU.power(shooter, 'fiveball'));
            for (let k = 1; k <= extra; k++) {
                const change = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 1.5;
                shooter.pending.push({ delay: 0.07 * k, pos: pos, vel: shotVelocity(shooter.spot, power + change, aimX, aimY, wobble),
                    points: points, perks: perks, spot: shooter.spot });
            }
        }
        // Clone: the clone beside you copies the shot a moment later
        if (PU.has(shooter, 'clone')) shooter.pending.push(cloneThrow(shooter, pos, vel, points, perks));
        shooter.attempts++;
        shooter.spotStats[shooter.spot - 1].attempts++;
        // Spots go in order, 1 to 5 and around again: after 5 shots from a
        // spot the shooter moves to the next one. (Not in the sandbox, where
        // A / D move you freely.)
        if (!state.freeSpots) {
            shooter.spotShots++;
            // (the contest ends after the 5th rack: no going around again)
            if (shooter.spotShots >= SETTINGS.shotsPerSpot && !(state.contest && contestDone(shooter))) {
                shooter.spotShots = 0;
                shooter.spot = shooter.spot % SPOTS.length + 1;
                emit('spot', { shooter: shooter });
            }
        }
        if (shooter === player) showSpot();
        shooter.cooldown = SETTINGS.shotCooldown / Math.max(0.25, 1 - PU.power(shooter, 'slowmo'));      // (Slow Motion: longer)
        // the contest: a moment to take the next ball off the rack, longer to jog to the next rack
        if (state.contest) shooter.cooldown = shooter.spotShots === 0 ? CONTEST.moveTime : CONTEST.ballTime;
        // effects that last "for the next N shots" lose one shot
        PU.countDown(shooter, 'shots');
        if (PU.has(shooter, 'shift')) rollGreenShift(shooter);     // Green Shift moves the window again
        if (PU.has(shooter, 'tricky')) rollFakes(shooter);          // Tricky: new fake windows
        if (shooter === player) {
            const hs = Math.hypot(vel[0], vel[2]) || 1;
            state.shotDir = [vel[0] / hs, 0, vel[2] / hs];
            state.followBall = ball;
        }
        sound('shoot');
        emit('shoot', { shooter: shooter, ball: ball });
        return ball;
    }

    // Clone: the same shot thrown by the clone, who stands SETTINGS.cloneSide to
    // the shooter's right (renderer.js draws it there). The throw keeps its
    // speed upward and is turned toward the rim from the clone's place, scaled
    // for the distance, so a make for you is a make for the clone.
    function cloneThrow(shooter, pos, vel, points, perks) {
        const spot = spotPosition(shooter.spot, shooter), hoop = shooter.hoop.base;
        const turn = Math.atan2(hoop[0] - spot[0], hoop[2] - spot[2]);
        const from = [pos[0] + Math.cos(turn) * SETTINGS.cloneSide, pos[1], pos[2] - Math.sin(turn) * SETTINGS.cloneSide];
        const rim = Physics.rimCenter(shooter.hoop);
        const d0 = [rim[0] - pos[0], rim[2] - pos[2]], d1 = [rim[0] - from[0], rim[2] - from[2]];
        const len0 = Math.hypot(d0[0], d0[1]), len1 = Math.hypot(d1[0], d1[1]);
        const u0 = [d0[0] / len0, d0[1] / len0], u1 = [d1[0] / len1, d1[1] / len1];
        // the throw split into "toward the rim" and "to the side", then rebuilt from the clone's place
        const along = (vel[0] * u0[0] + vel[2] * u0[1]) * len1 / len0;
        const across = (-vel[0] * u0[1] + vel[2] * u0[0]) * len1 / len0;
        const cloneVel = (scale) => [(along * u1[0] - across * u1[1]) * scale, vel[1], (along * u1[1] + across * u1[0]) * scale];
        // The angle into the rim is a little different from the clone's place, so if
        // your shot goes in, nudge the clone's distance until its shot goes in too.
        let best = cloneVel(1), start = from;
        const scores = (v, p) => Physics.wouldScore(shooter.hoop, p, v, { wind: windFor(shooter) });
        if (scores(vel, pos) && !scores(best, from)) {
            for (const nudge of [-0.01, 0.01, -0.02, 0.02, -0.03, 0.03, -0.04, 0.04, -0.05, 0.05, -0.06, 0.06]) {
                if (scores(cloneVel(1 + nudge), from)) { best = cloneVel(1 + nudge); break; }
            }
            // still no good (a shot right on the edge of the green): copy your exact throw
            if (!scores(best, from)) { best = vel.slice(); start = pos; }
        }
        return { delay: 0.3, pos: start, vel: best, points: points, perks: perks, spot: shooter.spot };
    }

    // Called by input.js when Space is released
    function shoot(power, aimX, aimY) {
        if (state.contestAI) return;            // the contest: watching the computer shoot
        if (state.mode === 'playing' && !state.buzzer && !clockRunning(player)) hud('showToast', state.refLeft > 0 ? 'The Ref only lets ' + rival.name + ' shoot' : 'Your clock ran out!', 'sabotage');
        shootAs(activeShooter(), power, aimX, aimY);      // (HORSE: whoever's turn it is)
    }
    // Called by input.js when Player 2 releases Enter (two-player)
    function shoot2(power, aimX, aimY) {
        if (state.twoPlayer && !state.contest) shootAs(rival, power, aimX, aimY);
    }
    // afterDelay: true when a shot held back by the Delay sabotage finally goes
    function shootAs(shooter, power, aimX, aimY, afterDelay) {
        if (state.horse) {
            const block = HorseRef.shootBlock();            // null when the shot may go
            if (block) {
                if (state.mode === 'playing' && block === 'marker') hud('showToast', 'Step into the marker first', 'sabotage');
                if (state.mode === 'playing' && block === 'cpu') hud('showToast', "It's the CPU's turn", 'sabotage');
                return;
            }
        }
        if (!canShoot(shooter) || shooter.held) return;
        // Delay sabotage: the ball leaves a moment after the release (see update)
        if (!afterDelay && PU.has(shooter, 'delay')) {
            shooter.held = { power: power, aimX: aimX, aimY: aimY, wait: PU.power(shooter, 'delay') };
            return;
        }
        if (shooter === player && state.freeSpots) player.spot = inputSpot();
        // Auto Aim: the shot always uses the perfect aim (the golden dot)
        if (PU.has(shooter, 'autoaim')) {
            const guide = shotGuide(shooter);
            if (guide) { aimX = guide.aimX; aimY = 0; }
        }
        // A release in the green zone always goes in (see surePower).
        // Nothing here is random: the same power and aim give the same throw.
        // (Butterfingers: no green this shot, it slips out weak)
        const zone = PU.has(shooter, 'butter') ? null : greenZone(shooter, aimX, aimY);     // (greenZone turns the aim itself)
        const turned = aimFor(shooter, aimX, aimY); aimX = turned[0]; aimY = turned[1];     // HORSE: Mirror and Inverted
        let inGreen = !!zone && power >= zone.lo && power <= zone.hi;
        // White Window: a release in a white band next to the green goes in half the time
        if (zone && !inGreen && PU.has(shooter, 'white') && power >= zone.lo - WHITE_WIDTH && power <= zone.hi + WHITE_WIDTH &&
            Math.random() < PU.power(shooter, 'white')) {
            power = Math.max(zone.lo, Math.min(zone.hi, power));
            inGreen = true;
        }
        if (inGreen) {
            // use the same rounded aim the zone was worked out for
            aimX = Math.round(aimX * 50) / 50;
            aimY = Math.round(aimY * 50) / 50;
            // Green Shift: a release in the moved window counts as the same place in the real one
            let realZone = zone;
            if (PU.has(shooter, 'shift')) {
                realZone = greenZone(shooter, aimX, aimY, true);
                power = realZone.lo + (power - zone.lo) / Math.max(0.01, zone.hi - zone.lo) * (realZone.hi - realZone.lo);
            }
            power = surePower(shooter, power, aimX, aimY, realZone);
        } else if (PU.has(shooter, 'tricky')) {
            power = missPower(shooter, power, aimX, aimY, zone);     // Tricky: outside the real window is a miss
        }
        // HORSE: a floor call bounces only while F is held at the release (the
        // green zone still shows the bounce window: that is the shot to make)
        const flat = state.horse && shooter.call && shooter.call.type === 'floor' && !HorseRef.bounceArmed(shooter);
        throwBall(shooter, power, aimX, aimY, 0, inGreen, flat);
    }

    // Tricky: a release outside the real green window must miss. If this throw
    // would still go in, push the power further away from the window until it doesn't.
    function missPower(shooter, power, aimX, aimY, zone) {
        const pos = spotPosition(shooter.spot, shooter);
        const scores = (p) => Physics.wouldScore(shooter.hoop, pos, shotVelocity(shooter.spot, p, aimX, aimY, 0, shooter), callOptions(shooter, { wind: windFor(shooter) }));
        const away = zone && power < (zone.lo + zone.hi) / 2 ? -1 : 1;
        for (let off = 0; off <= 30; off += 2) if (!scores(power + away * off)) return power + away * off;
        return power;
    }

    // ---------- Extra marks on the power meter ----------
    const WHITE_WIDTH = 6;              // White Window: power points of white on each side of the green
    // Tricky: shooter.fakes = [a, b, gap], rolled when it lands and after every
    // shot. The two fake windows are the real window's size, a step of (size +
    // gap) away from it, so they never overlap it or each other.
    function rollFakes(shooter) {
        shooter.fakes = [Math.random(), Math.random(), randomBetween(3, 10)];
    }
    function fakeWindows(shooter, zone) {
        if (!zone || !PU.has(shooter, 'tricky') || !shooter.fakes || shooter.fakes.length < 3) return [];
        const width = zone.hi - zone.lo, step = width + shooter.fakes[2];
        const places = [];
        for (let k = -4; k <= 4; k++) {
            const lo = zone.lo + k * step;
            if (k !== 0 && lo >= 0 && lo + width <= 100) places.push(lo);
        }
        const out = [];
        for (let i = 0; i < 2 && places.length; i++) {
            const lo = places.splice(Math.floor(shooter.fakes[i] * places.length), 1)[0];
            out.push({ lo: lo, hi: lo + width });
        }
        return out;
    }
    // What the meter shows besides the green zone: [{ lo, hi, kind }], kind
    // 'fake' (Tricky, drawn just like the green) or 'white' (White Window). ui.js draws them.
    function meterBands(shooter, zone) {
        if (!zone) return [];
        const bands = fakeWindows(shooter, zone).map((z) => ({ lo: z.lo, hi: z.hi, kind: 'fake' }));
        if (PU.has(shooter, 'white')) {
            bands.push({ lo: Math.max(0, zone.lo - WHITE_WIDTH), hi: zone.lo, kind: 'white' });
            bands.push({ lo: zone.hi, hi: Math.min(100, zone.hi + WHITE_WIDTH), kind: 'white' });
        }
        return bands;
    }
    // How a shooter's power meter behaves (input.js asks through main.js):
    // frozen = Freeze Out (the bar does not move), autoRelease = Auto Release,
    // reverse = Reverse, aimSpeed = Slow Motion (1 = normal)
    function meterMods(shooter) {
        return {
            frozen: PU.has(shooter, 'freezeout'), autoRelease: PU.has(shooter, 'autorelease'),
            reverse: PU.has(shooter, 'reverse'),                   // Reverse: controls and meter upside down
            aimSpeed: 1 - PU.power(shooter, 'slowmo')               // Slow Motion: the crosshair moves at half speed
        };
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
        chance += 0.06 * crowdWeight() * Math.max(0, lean(rival));
        if (player.crowdFire) chance -= 0.05 * crowdWeight();
        if (hasMod('nogreen')) chance -= 0.10;             // No Green: the person lost their green, so the AI is a little worse too
        // power-ups change how well the rival shoots: each card's ai number
        // (powerups.js). The AI has no screen or meter, so a sabotage that only
        // changes what a person sees (fog, darkness, shaking...) lowers its chance instead.
        chance += PU.aiChance(rival);
        if (slipFor(rival)) chance -= 0.05;                 // wet ball (rain on its court)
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
        // Delay sabotage: wait a moment before this shot
        if (PU.has(rival, 'delay') && !rival.ai.delayed) {
            rival.ai.delayed = true;
            rival.ai.timer = PU.power(rival, 'delay');
            return;
        }
        rival.ai.delayed = false;
        rival.ai.timer = rival.ai.pace * randomBetween(0.8, 1.2) / Math.max(0.25, 1 - PU.power(rival, 'slowmo'));     // (Slow Motion: slower)

        // Decide if this shot should go in (Right Is Wrong: to score, the ball has to miss)
        const wantMake = state.twist === 'tutorialRace' ? tutorialRivalMakes() : Math.random() < rivalMakeChance();
        const goIn = hasMod('rightwrong') ? !wantMake : wantMake;
        // in the tutorial race Coach hurries when you pull away
        if (state.twist === 'tutorialRace' && !state.overtime && player.score - rival.score > 4) rival.ai.timer = 0.6;
        aiThrow(rival, goIn, rivalAim);
    }

    // The computer throws for a shooter: find a throw that goes in (or
    // misses, if goIn is false) on this court's normal rim in the current
    // wind, then throw it. Tiny Rim, Moving Hoop and Slippery Ball still
    // change the real result because the real throw uses the real hoop.
    // aims: a cache of the scoring power range at each spot.
    function aiThrow(shooter, goIn, aims) {
        const normalRim = { rimScale: state.court.rules.rimScale };
        if (!aims[shooter.spot]) aims[shooter.spot] = makeWindow(shooter, shooter.spot, 0, 0, normalRim);
        const aim = aims[shooter.spot];
        // In wind the computer has to aim off to the side, like you do. Estimate
        // how far the wind will carry the ball and turn the shot against it.
        const wind = windFor(shooter);       // the wind on its court (weather cards included)
        const windAim = windEstimate(shooter, wind);
        const windy = Math.abs(wind[0]) > 0.01;
        const pos = spotPosition(shooter.spot, shooter);
        const test = { rimScale: normalRim.rimScale, wind: wind };
        let power = aim.best, aimX = windAim;
        for (let tries = 0; tries < 12; tries++) {
            if (goIn) {
                const spread = windy ? 5 : 0;
                power = randomBetween(aim.lo - spread, aim.hi + spread);
                aimX = windAim + (windy ? randomBetween(-0.2, 0.2) : 0);
            } else {
                const off = (aim.hi - aim.lo) / 2 + randomBetween(3, 12);
                power = aim.best + (Math.random() < 0.5 ? -off : off);
                aimX = windAim + randomBetween(-0.4, 0.4);
            }
            const scores = Physics.wouldScore(shooter.hoop, pos, shotVelocity(shooter.spot, power, aimX, 0, 0, shooter), test);
            if (scores === goIn) break;
        }
        throwBall(shooter, power, aimX, 0, 0, goIn);       // (a make counts as released in the green)
    }

    // The 3-Point Contest: the computer shoots this turn (an AI contestant the
    // person can watch). Its chance on each ball: its accuracy, how hot or
    // cold it is on this rack (rackForm), and on a ball worth 2 its nerve (clutch).
    const contestAims = {};
    function updateContestAI(dt) {
        const ai = state.contestAI;
        if (!canShoot(player)) return;
        ai.timer -= dt;
        if (ai.timer > 0) return;
        ai.timer = ai.pace * randomBetween(0.85, 1.15);
        const worthTwo = contestValue(player) === CONTEST.moneyBall;
        const chance = ai.accuracy + (ai.rackForm[player.spot - 1] || 0) + (worthTwo ? ai.clutch || 0 : 0);
        aiThrow(player, Math.random() < Math.max(0.03, Math.min(0.95, chance)), contestAims);
    }

    // ---------- Power-up picks ----------
    // A set of cards for one player's pick: { buff, sabotage, row, rerolled }.
    // The Double modifier adds buff2 and sabotage2 (4 cards, take 2).
    function dealCards(row, random, extra) {
        const cards = { row: row, rerolled: {} };
        cards.buff = PU.rollCard('buff', row, null, random);
        cards.sabotage = PU.rollCard('sabotage', row, null, random);
        if (extra) {
            cards.buff2 = PU.rollCard('buff', row, null, random);
            cards.sabotage2 = PU.rollCard('sabotage', row, null, random);
        }
        return cards;
    }
    // The card slots in a set of cards
    function slotsOf(cards) {
        return cards.buff2 !== undefined ? ['buff', 'sabotage', 'buff2', 'sabotage2'] : ['buff', 'sabotage'];
    }
    // The odds for a shooter's pick. Every mode uses the same odds (powerups.js).
    // A player who skipped their last pick gets the better "after a skip" odds.
    // Legend Night (modifier): every pick is legendary (mythics are on hold).
    const LEGENDARY_ROW = [0, 0, 0, 100, 0];
    function pickRow(shooter) {
        if (hasMod('legend') && !state.overtime) return LEGENDARY_ROW;
        return PU.oddsRow(state.pickNumber, state.overtime, shooter.skippedLast);
    }

    function startPick() {
        state.pickNumber++;
        // the match modifier shows up once, at the pick chosen at the start (Quick
        // Match and 2 Players). It is decided before the cards, so it already
        // counts for this pick (Legend Night, Double, Take a Chance).
        const reveal = state.modifierAt && state.pickNumber === state.modifierAt && !state.modifier;
        if (reveal) useModifier(Mods.roll(seededRandom(state.seed + 104729)));
        const random = pickRandom();
        const extra = hasMod('double');
        // Two people pick at once (two-player and online) and each gets their own
        // cards from the same seeded stream. Online the host's cards are always
        // dealt first, so both computers deal exactly the same four cards.
        const both = state.twoPlayer || !!state.online;
        const guest = !!state.online && state.online.role === 'guest';
        const theirsFirst = guest ? dealCards(pickRow(rival), random, extra) : null;
        const mine = dealCards(pickRow(player), random, extra);
        state.pick = Object.assign(mine, {
            random: random,             // the rival's card at this pick comes from the same stream
            timeLeft: SETTINGS.pickChooseTime + (reveal ? SETTINGS.modifierRevealTime : 0),
            totalTime: SETTINGS.pickChooseTime + (reveal ? SETTINGS.modifierRevealTime : 0),
            need: extra ? 2 : 1,        // how many cards each player takes (2 with the Double modifier)
            reroll: hasMod('chance'),   // Take a Chance: each card can be rerolled once
            chosen: { player: [], rival: [] },              // the slots each player has taken
            done: { player: false, rival: !both }
        });
        if (reveal) state.pick.modifier = state.modifier;
        // the tutorial's first overtime pick always offers the (placeholder) mythic
        if (state.twist === 'tutorialRace' && state.overtime && !PU.has(player, 'placeholder')) state.pick.buff = PU.byId('placeholder');
        // two players: Player 2 gets their own cards; the game waits for both players
        if (both) state.pick.p2 = theirsFirst || dealCards(pickRow(rival), random, extra);
        if (state.online) {
            // Take a Chance online: the host's rerolls and the guest's come from two streams of
            // their own (both rerolling at once would otherwise draw in a different order on each computer)
            const base = state.seed + state.pickNumber * 7919;
            state.pick.rerollRandom = guest ? { player: seededRandom(base + 2), rival: seededRandom(base + 1) }
                : { player: seededRandom(base + 1), rival: seededRandom(base + 2) };
        }
        // online: a choice the other computer sent before this pick started here
        const early = state.pendingChoices.filter((c) => c.n === state.pickNumber);
        state.pendingChoices = [];
        state.mode = 'picking';         // the game pauses until a card is chosen
        // let go of the power meters (input.js variables)
        if (typeof charging !== 'undefined') { charging = false; power = 0; charging2 = false; power2 = 0; }
        hud('updatePowerMeter', 0);
        hud('updatePowerMeter2', 0);
        hud(state.twoPlayer ? 'showPick2' : 'showPick', state.pick, choosePick);
        if (state.pick.modifier) hud('showModifierReel', state.pick.modifier);
        for (const c of early) choosePick(c.slot, rival);
    }

    // Online: the host's game decided a pick starts now (number n)
    function remotePick(n) {
        if (!state.online || state.mode !== 'playing') return;
        state.pickNumber = n - 1;                   // (startPick counts it)
        startPick();
    }
    // Online: the other player's choice at pick n ('buff', 'sabotage' or 'skip')
    // (slot: one choice, or two joined by a comma when the Double modifier gives two)
    function remoteChoose(n, slot) {
        if (!state.online) return;
        const slots = String(slot).split(',');
        if (!slots.length || slots.length > 2 || slots.some((s) => ['buff', 'sabotage', 'buff2', 'sabotage2', 'skip', 'lost'].indexOf(s) < 0)) return;
        for (const s of slots) {
            if (state.mode === 'picking' && state.pickNumber === n) choosePick(s, rival);
            else if (n > state.pickNumber) state.pendingChoices.push({ n: n, slot: s });     // it got here first
        }
    }

    // slot is 'buff' (left card) or 'sabotage' (right card), 'buff2' or
    // 'sabotage2' with the Double modifier, 'skip' (the timer ran out: no card,
    // but better odds next time) or 'lost' (Take a Chance lost every card).
    // who is the shooter choosing (two-player); it defaults to you.
    function choosePick(slot, who) {
        if (state.mode !== 'picking') return;
        const pick = state.pick, key = who === rival ? 'rival' : 'player';
        const cards = key === 'rival' ? pick.p2 : pick;
        if (pick.done[key]) return;                         // already chose
        const taken = pick.chosen[key];
        if (slot === 'skip' || slot === 'lost') {
            if (!taken.length) taken.push(slot);            // (after one card of two, time up just ends it)
            pick.done[key] = true;
        } else {
            if (!cards || !cards[slot] || taken.includes(slot)) return;      // lost to a reroll, or taken already
            taken.push(slot);
            const left = slotsOf(cards).filter((s) => cards[s] && !taken.includes(s));
            pick.done[key] = taken.length >= pick.need || !left.length;
        }
        hud('markPick', key, slot, pick.done[key]);
        if (pick.done[key]) emit('chose', { shooter: key === 'rival' ? rival : player, slots: taken.slice() });     // (online.js sends yours)
        if (!pick.done.player || !pick.done.rival) return;      // wait for the other player (or the second card)
        // Online both computers give out the cards in the same order (the host's
        // first), so Shields, Double and Jinx work out the same on both
        if (state.online && state.online.role === 'guest') {
            takeCards(rival, pick.p2, pick.chosen.rival);
            takeCards(player, pick, pick.chosen.player);
        } else takeCards(player, pick, pick.chosen.player);
        if (state.online) {
            if (state.online.role === 'host') takeCards(rival, pick.p2, pick.chosen.rival);
        } else if (state.twoPlayer) takeCards(rival, pick.p2, pick.chosen.rival);
        else if (rival.ai && rival.ai.maxRarity) {
            // the rival picks at the same time (as many cards as you)
            for (let i = 0; i < pick.need; i++) {
                // the final boss uses a sabotage every pick
                const rivalSide = state.twist === 'sabotageEveryPick' || pick.random() < 0.5 ? 'sabotage' : 'buff';
                const card = PU.rollCard(rivalSide, pick.row, rival.ai.maxRarity, pick.random);
                applyCard(card, rival);
                hud('showToast', rival.name + ' picked ' + card.name + (card.side === 'sabotage' ? ' on you!' : ''), card.side);
            }
        }
        state.pick = null;
        state.mode = 'playing';
        state.nextPickAt = state.elapsed + randomBetween(SETTINGS.pickGapMin, SETTINGS.pickGapMax);
        hud('hidePick');
    }

    // Take a Chance modifier: reroll one card (once). A higher rarity replaces
    // it; the same or lower and the card is lost. who defaults to you.
    function rerollPick(slot, who) {
        if (state.mode !== 'picking' || !state.pick.reroll) return;
        const key = who === rival ? 'rival' : 'player';
        const cards = key === 'rival' ? state.pick.p2 : state.pick;
        if (!cards || state.pick.done[key] || !cards[slot] || cards.rerolled[slot] || state.pick.chosen[key].includes(slot)) return;
        cards.rerolled[slot] = true;
        const old = cards[slot];
        // (online each player rerolls from their own stream, so it does not matter whose comes first)
        const next = PU.rollCard(old.side, cards.row, null, state.pick.rerollRandom ? state.pick.rerollRandom[key] : state.pick.random);
        const higher = next && PU.RARITIES.indexOf(next.rarity) > PU.RARITIES.indexOf(old.rarity);
        cards[slot] = higher ? next : null;
        emit('reroll', { who: who || player, slot: slot, card: cards[slot], old: old });
        hud('showReroll', key, slot, cards[slot]);
        // nothing left to take: this pick is lost
        if (!slotsOf(cards).some((s) => cards[s] && !state.pick.chosen[key].includes(s))) choosePick('lost', who);
    }

    // Give a shooter the cards they chose (a list of slots), or the skip bonus
    // if they chose nothing
    function takeCards(shooter, cards, slots) {
        if (slots[0] === 'skip') {
            shooter.skippedLast = true;         // next pick only: the "after a skip" odds
            if (shooter === player && !state.twoPlayer) hud('showToast', 'No pick: better odds next time', 'buff');
            return;
        }
        shooter.skippedLast = false;
        for (const slot of slots) {
            if (slot === 'lost') {
                if (shooter === player && !state.twoPlayer) hud('showToast', 'Rerolls lost: no card this time', 'sabotage');
                continue;
            }
            const card = cards[slot];
            shooter.cardsUsed.push(card);       // for the post-game stats
            if (shooter === player && !state.twoPlayer && card.side === 'sabotage') player.sabotagesUsed++;    // campaign: a star for winning without sabotage
            applyCard(card, shooter);
        }
    }

    // ---------- Match modifiers (modifiers.js) ----------
    function hasMod(id) { return !!state.modifier && state.modifier.id === id; }
    // The modifier shows up: it counts for both players for the rest of the game
    function useModifier(modifier) {
        state.modifier = modifier;
        if (modifier.start) modifier.start(api);
        emit('modifier', { modifier: modifier });
    }
    // Permanent Power-ups: every effect now never runs out, and every card that
    // landed earlier comes back for good (instant cards cannot)
    function makeAllPermanent() {
        state.permanentCards = true;
        for (const shooter of [player, rival]) {
            for (const id in shooter.effects) shooter.effects[id].permanent = true;
            for (const got of shooter.received) {
                if (got.card.kind !== 'instant' && !shooter.effects[got.card.id]) PU.addEffect(shooter, got.card, got.scale, true);
            }
        }
    }
    // Hot Crowd: the fan meter moves twice as fast and counts twice as much
    function crowdWeight() { return hasMod('hotcrowd') ? 2 : 1; }
    // Crunch Time: a free legendary boost for both players
    function giveLegendaries() {
        for (const shooter of [player, rival]) {
            const card = PU.rollCard('buff', LEGENDARY_ROW, null, pickRandom());
            applyCard(card, shooter);
            hud('showToast', 'Crunch Time: ' + (shooter === player && !state.twoPlayer ? 'you get ' : shooter.name + ' gets ') + card.name, 'buff');
        }
    }

    // Give a card to whoever picked it. Buffs land on the user, sabotages on
    // the opponent. Picking a card you already have levels it up.
    //   1. Double / Jinx waiting on the user make this card x2 / x0.5 (and are used up)
    //   2. A sabotage can be blocked by the target's Shield (one) or Immunity (all).
    //      Mythic sabotage gets through Immunity.
    //   3. Instant cards happen now (instantCard); the rest become effects.
    function applyCard(card, user) {
        const target = card.side === 'buff' ? user : opponentOf(user);
        const scale = card.kind === 'next' ? 1 : takeScale(user);
        if (card.side === 'sabotage' && blocks(target, card)) {
            hud('showToast', who(target) + ' blocked ' + card.name + '!', target === player ? 'buff' : 'sabotage');
            emit('blocked', { user: user, target: target, card: card });
            return;
        }
        target.received.push({ card: card, scale: scale });        // (the Permanent Power-ups modifier)
        if (card.kind === 'instant') instantCard(card, user, target, scale);
        else { PU.addEffect(target, card, scale, state.permanentCards); landCard(card, target); }
        if (scale !== 1) hud('showToast', card.name + (scale > 1 ? ' DOUBLED!' : ' cut in half by Jinx'), scale > 1 ? 'buff' : 'sabotage');
        showScores();
        showClock();
        emit('powerup', { user: user, card: card, target: target, scale: scale });
    }

    // "You" in one-player messages, otherwise the shooter's name
    function who(shooter) { return shooter === player && !state.twoPlayer ? 'You' : shooter.name; }

    // Double (x2) and Jinx (x0.5) wait on a shooter until their next card.
    // Returns the scale for that card and uses them up. Both at once cancel out.
    function takeScale(user) {
        let scale = 1;
        for (let i = 0; i < PU.level(user, 'double'); i++) scale *= 2;
        for (let i = 0; i < PU.level(user, 'jinx'); i++) scale *= 0.5;
        if (!(user.effects.double && user.effects.double.permanent)) delete user.effects.double;
        if (!(user.effects.jinx && user.effects.jinx.permanent)) delete user.effects.jinx;
        return scale;
    }

    // Does the target stop this sabotage? Immunity stops all of it (not
    // mythic); a Shield stops one and is used up.
    function blocks(target, card) {
        if (card.rarity === 'mythic') return false;
        if (PU.has(target, 'immunity')) return true;
        return PU.useOne(target, 'shield');
    }

    // Cards that happen once, right away. scale is 2 after Double, 0.5 after Jinx.
    function instantCard(card, user, target, scale) {
        if (card.id === 'inferno') {
            if (target.streak < TIERS[1].makes) setStreak(target, TIERS[1].makes);     // straight to On Fire
        } else if (card.id === 'crowdyours') {
            // halfway past the middle on your side (0.5 of the way); never pulls it back
            const want = Math.min(1, card.power * scale);
            if (lean(target) < want) pullFans(target, want - lean(target));
        } else if (card.id === 'crowdturn') {
            if (lean(target) > 0) pullFans(user, lean(target));     // back to the middle
        } else if (card.id === 'wipeout') {
            PU.removeBuffs(target);             // all their active power-ups are gone
        } else if (card.id === 'crowdpop') {
            pullFans(target, card.power * scale);           // 15% of the meter is 0.3 (it runs -1..1)
        } else if (card.id === 'boo') {
            // 15-20% of the meter away from them
            pullFans(user, (card.power + (Math.random() - 0.5) * 0.1) * scale);
        } else if (card.id === 'spotskip') {
            if (target.moneySpot) moveToSpot(target, target.moneySpot);
            else hud('showToast', 'No money spot this game', 'buff');
        } else if (card.id === 'offspot') {
            moveToSpot(target, farthestSpot(target.moneySpot || target.spot));
        } else if (card.id === 'thief') {
            // Streak Thief: you take their streak (if it beats yours) and theirs is gone
            if (target.streak > user.streak) setStreak(user, target.streak);
            target.streak = 0;
            target.crowdFire = false;
        } else if (card.id === 'shotclock') {
            target.clockCut += card.power * scale;      // they stop shooting this much earlier
            showClock(true);
        } else if (card.id === 'fullhouse') {
            pullFans(target, 2);                // all the way to their side (the meter runs -1..1)
        }
    }

    // Lasting cards that also do something the moment they land
    function landCard(card, target) {
        if (card.id === 'cold') {
            // Cold Streak: they cool off right away
            target.streak = 0;
            target.crowdFire = false;
        } else if (card.id === 'shift') {
            rollGreenShift(target);
        } else if (card.id === 'tricky') {
            rollFakes(target);
        } else if (card.id === 'permafrost') {
            target.crowdFire = false;               // no crowd On Fire either
        } else if (card.id === 'fanfav') {
            keepFans();
        }
    }

    // Move a shooter to a spot, with 5 fresh shots there (Spot Skip, Off Spot)
    function moveToSpot(shooter, spot) {
        shooter.spot = spot;
        shooter.spotShots = 0;
        emit('spot', { shooter: shooter });
        if (shooter === player) showSpot();
    }
    // The spot farthest along the arc from spot `from` (from the middle: the left corner)
    function farthestSpot(from) {
        let best = 1;
        for (let s = 1; s <= SPOTS.length; s++) if (Math.abs(s - from) > Math.abs(best - from)) best = s;
        return best;
    }

    const RIM_BIGGER = ['rim', 'bigrim'];         // cards that make your rim bigger by their power
    // Turn a shooter's active effects into changes to their hoop
    function updateHoop(shooter, dt) {
        const hoop = shooter.hoop;
        // rim cards: +power bigger or -power smaller (kept between half size and 2.5x)
        let grow = 1;
        for (const id of RIM_BIGGER) grow += PU.power(shooter, id);
        const cards = Math.max(0.5, Math.min(2.5, grow * (1 - PU.power(shooter, 'tiny'))));
        hoop.rimScale = state.court.rules.rimScale * (shooter === player ? gear().rimScale : 1) * cards;
        hoop.slippery = PU.has(shooter, 'slippery');
        hoop.blocked = PU.has(shooter, 'brick');                // Brick Wall: a lid on the rim (physics.js)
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
        if (state.contest) {                // "Rack 2, ball 3 of 5" (0 = all 25 shot)
            hud('updateSpot', player.spot, SPOTS.length, contestDone(player) ? 0 : player.spotShots + 1, CONTEST.perRack,
                player.moneySpot, player.spot === player.moneySpot, true);
            return;
        }
        hud('updateSpot', player.spot, SPOTS.length,
            state.freeSpots ? 0 : player.spotShots + 1, SETTINGS.shotsPerSpot,
            player.moneySpot, player.spot === player.moneySpot);
    }

    // Tell the HUD how the wind pushes a shot from your current spot
    function showWind() {
        const a = spotList()[player.spot - 1].angle * Math.PI / 180;
        const right = [Math.cos(a), -Math.sin(a)];          // your right-hand side (x, z)
        const forward = [-Math.sin(a), -Math.cos(a)];       // toward the hoop
        const wind = windFor(player);                       // your court's wind (weather cards included)
        hud('updateWind',
            wind[0] * right[0] + wind[2] * right[1],
            wind[0] * forward[0] + wind[2] * forward[1]);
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
        for (const spot in contestAims) delete contestAims[spot];
    }

    // options (all optional): { rival: { name, accuracy, pace, maxRarity }, length, court }
    //   practice: true = no clock, rival or picks (tutorial, sandbox); twist = a boss rule;
    //   mode = 'quick', 'campaign', 'tutorial', 'sandbox', 'versus' or 'threes' (the 3-Point Contest; menus.js uses it); stage = campaign stage number
    //   freeSpots: true = A / D move you between spots (sandbox); moneySpot / moneySpot2 = each player's money spot (1-5)
    //   twoPlayer: true = Player 2 controls the rival (see input.js)
    // With no options, the last match starts again (the R key).
    function start(options) {
        options = options || state.options;
        state.options = options;
        state.practice = !!options.practice;
        // the 3-Point Contest minigame: one shooter per turn (tournament.js runs the rounds).
        // options.shooterAI = the computer shoots this turn; shooterName, look = who is shooting.
        state.contest = options.mode === 'threes';
        state.contestAI = state.contest && options.shooterAI ? Object.assign({}, options.shooterAI, { timer: options.shooterAI.pace }) : null;
        state.twoPlayer = !!options.twoPlayer && !state.contest;
        state.online = options.online && !state.contest ? options.online : null;
        state.endSent = false;
        state.pendingChoices = [];
        state.home = player;
        state.twist = options.twist || null;
        // the daily challenge and challenge codes fix the difficulty (input.js locks the slider)
        if (typeof setFixedDifficulty === 'function') setFixedDifficulty(options.difficulty || null);
        state.difficulty = difficulty().name;   // for the leaderboards: the difficulty the match started on
        // every match has a seed for its power-up rolls; the daily challenge and challenge codes choose it
        state.seed = options.seed !== undefined ? options.seed : Math.floor(Math.random() * SEED_RANGE);
        // the match modifier: Quick Match and 2 Players only (and the daily challenge and challenge
        // codes, which are Quick Matches). Which pick it shows up at is chosen now, in secret.
        // (online: both computers roll the same modifier and pick from the shared seed)
        const modifierModes = ['quick', 'versus', 'daily', 'challenge', 'online'];
        state.modifier = null;
        state.crunchHalf = false;      // Crunch Time: the 30-second legendary has not been given
        state.permanentCards = false;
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
            s.balls = []; s.pending = []; s.effects = {}; s.queue = []; s.received = [];
            s.hoopClock = 0; s.cooldown = 0; s.clockCut = 0; s.held = null; s.comeback = false; s.fakes = [];
            s.hoop.offset[0] = 0; s.hoop.slippery = false;
            s.rack = state.contest ? new Array(SPOTS.length * CONTEST.perRack).fill(null) : null;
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
        if (state.contest) rival.ai = null;     // the contest: nobody shoots at the other hoop
        player.name = state.contest && options.shooterName ? options.shooterName : 'You';
        player.look = state.contest && options.look ? options.look : null;     // shooter.js: an AI contestant's own look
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
        if (state.online) {
            // online: the other person plays the rival from their computer (online.js);
            // the host's coin flip decided home court
            rival.ai = null;
            rival.name = options.rivalName || 'Opponent';
            state.home = options.home === 'rival' ? rival : player;
        }
        // the fan meter starts on the home team's side (the contest: in the middle, and it stays there)
        state.fans = state.contest ? 0 : (state.home === player ? 1 : -1) * SETTINGS.fans.start;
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
        rival.moneySpot = state.twoPlayer || state.online ? (options.moneySpot2 || 0)       // (online: the other player's own choice)
            : (state.practice ? 0 : 1 + Math.floor(Math.random() * SPOTS.length));

        state.mode = 'playing';
        state.timeLeft = options.length || (state.contest ? CONTEST.length : SETTINGS.gameLength);
        state.elapsed = 0;
        state.overtime = false;
        state.buzzer = false;
        state.refLeft = 0;
        state.refShooter = null;
        state.pickNumber = 0;
        state.nextPickAt = randomBetween(SETTINGS.pickGapMin, SETTINGS.pickGapMax);
        state.pick = null;
        state.result = null;
        state.followBall = null;
        // one surprise Money Rack per game, somewhere in the middle
        // (not in very short test games)
        state.moneyRackAt = state.timeLeft >= 60 && !state.practice && !state.contest ? state.timeLeft * randomBetween(0.35, 0.75) : 0;
        if (options.moneyRackAt !== undefined) state.moneyRackAt = options.moneyRackAt;      // online: the host chose it for both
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
        showClock(true);
        hud('updateEffects', []);
        hud('hidePick');
        hud('showCourt', state.court);
        showSpot();
        showRacks();
        hud('setTwoPlayer', state.twoPlayer);
        if (state.twoPlayer && !state.contest) hud('showBanner', 'HOME COURT: ' + state.home.name, 'overtime');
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
                const extra = launchBall(shooter, throwLater.pos, throwLater.vel, throwLater.points, true, throwLater.perks);
                extra.spot = throwLater.spot;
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

    // The clock (and any Ref time) is over: no new shots. Balls already in
    // the air still count (buzzer beaters).
    function buzzer() {
        state.buzzer = true;
        state.refShooter = null;
        sound('buzzer');
        emit('buzzer');
    }

    // The clock reached 0 and every ball has landed
    function endOfClock() {
        if (state.contest) { gameOver(); return; }     // the contest has no overtime: a tie is a tie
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
        let close = Math.abs(player.score - rival.score) <= SETTINGS.overtimeMargin;
        if (hasMod('streak')) close = player.bestStreak === rival.bestStreak;      // Streak: only a tied longest streak goes on
        if (hasMod('crunch')) close = true;                                         // Crunch Time: always overtime
        if (state.online) {
            // online: the host decides overtime or the end once both clocks are
            // done (online.js), so both screens agree
            if (!state.endSent) { state.endSent = true; emit('localend', { score: player.score, close: close && !state.overtime }); }
            return;
        }
        if (close && !state.overtime) beginOvertime();
        else gameOver();
    }
    // A close game (within 10 points): one minute of overtime, starting with a
    // power-up pick (not online yet: no power-ups there)
    function beginOvertime() {
        state.overtime = true;
        state.buzzer = false;
        state.timeLeft = SETTINGS.overtimeLength;
        player.clockCut = 0;            // overtime starts both clocks fresh
        rival.clockCut = 0;
        showClock(true);
        hud('showBanner', 'OVERTIME', 'overtime');
        emit('overtime');
        if (hasMod('crunch')) giveLegendaries();       // Crunch Time: a free legendary now and at 30 seconds
        state.endSent = false;
        startPick();                    // (online both computers start this overtime pick themselves)
    }

    // forced (optional): the result whatever the score ('win' when the online opponent leaves)
    function gameOver(forced) {
        state.mode = 'gameover';
        state.result = player.score > rival.score ? 'win' : player.score < rival.score ? 'lose' : 'tie';
        if (forced) state.result = forced;
        // the Streak match modifier: the longest streak of the game wins (the score only breaks a tie)
        if (!forced && hasMod('streak') && player.bestStreak !== rival.bestStreak) state.result = player.bestStreak > rival.bestStreak ? 'win' : 'lose';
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
        if (state.mode !== 'playing' || state.online) return false;     // (online: the other player's game goes on)
        state.mode = 'paused';
        return true;
    }
    function resume() { if (state.mode === 'paused') state.mode = 'playing'; }

    // Called every frame by main.js
    function update(dt) {
        if (state.mode === 'picking') {
            // everything is paused; only the choose timer runs
            state.pick.timeLeft -= dt;
            hud('updatePickTimer', Math.max(0, state.pick.timeLeft / state.pick.totalTime));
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

        PU.tick(player, dt);
        PU.tick(rival, dt);

        if (state.refLeft > 0) {
            // the Ref card: one shooter has a few seconds alone after regulation
            state.refLeft = Math.max(0, state.refLeft - dt);
            showClock();
            if (state.refLeft <= 0) buzzer();
        } else if (!state.buzzer && !state.practice) {
            state.timeLeft = Math.max(0, state.timeLeft - dt);
            state.elapsed += dt;
            showClock();
            // Crunch Time: the second free legendary, at 30 seconds of overtime
            if (hasMod('crunch') && state.overtime && !state.crunchHalf && state.timeLeft <= SETTINGS.overtimeLength - 30) {
                state.crunchHalf = true;
                giveLegendaries();
            }
            if (state.timeLeft <= 0) {
                // Ref: when regulation ends, its owner gets extra seconds to
                // shoot alone. The overtime check waits until after them.
                const ref = refShooter();
                if (ref) {
                    state.refShooter = ref;
                    state.refLeft = PU.power(ref, 'ref') || 10;
                    delete ref.effects.ref;         // used up
                    hud('showBanner', 'REF: ' + (ref === player && !state.twoPlayer ? 'YOU SHOOT' : ref.name + ' SHOOTS') + ' ALONE', 'overtime');
                    emit('ref', { shooter: ref });
                    showClock(true);
                } else {
                    buzzer();
                }
            }
        }

        // Money Rack: a surprise 10 seconds where every make pays double
        if (state.moneyRack > 0) {
            state.moneyRack = Math.max(0, state.moneyRack - dt);
        } else if (!state.overtime && !state.buzzer && state.refLeft === 0 && state.moneyRackAt > 0 && state.elapsed >= state.moneyRackAt) {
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
        // shots held back by the Delay sabotage go when their wait is over
        for (const s of [player, rival]) {
            if (!s.held) continue;
            s.held.wait -= dt;
            if (s.held.wait <= 0) { const h = s.held; s.held = null; shootAs(s, h.power, h.aimX, h.aimY, true); }
        }
        if (state.freeSpots && player.spot !== inputSpot()) { player.spot = inputSpot(); showSpot(); }   // sandbox: A / D
        if (state.horse) {
            updateHoop(activeShooter(), dt);        // one shared hoop: only the shooter's conditions move it
        } else {
            updateHoop(player, dt);
            updateHoop(rival, dt);
        }
        updateRival(dt);
        if (state.contestAI) updateContestAI(dt);      // the contest: the computer shoots this turn
        // Slow Motion: that shooter's balls fly at half speed
        updateBalls(player, dt * (1 - PU.power(player, 'slowmo')));
        updateBalls(rival, dt * (1 - PU.power(rival, 'slowmo')));
        if (state.horse) HorseRef.update(dt);

        // meter speed for input.js: Steady Hands slows it, Fast Meter speeds it up
        if (typeof window !== 'undefined') {
            window.chargeSpeedScale = meterSpeed(player);
            window.chargeSpeedScale2 = meterSpeed(rival);
        }
        const chips = PU.describe(player);
        if (state.moneyRack > 0) chips.unshift({ name: 'Money Rack: makes pay double', side: 'buff', label: Math.ceil(state.moneyRack) + 's' });
        hud('updateEffects', chips);
        // the fan meter slowly drifts back toward the home team's side
        if (!state.practice) {
            const home = state.contest ? 0 : (state.home === player ? 1 : -1) * SETTINGS.fans.start;
            const step = SETTINGS.fans.drift * crowdWeight() * dt;
            state.fans += Math.max(-step, Math.min(step, home - state.fans));
            keepFans();
            hud('updateFans', state.fans, state.twoPlayer ? 'P1' : 'YOU', rival.name);
        }
        if (state.twoPlayer) hud('updateEffects2', PU.describe(rival));
        showWind();

        // the contest: once all 25 balls are shot, the clock stops
        if (state.contest && !state.buzzer && contestDone(player)) buzzer();
        if (state.buzzer) {
            if (ballsInPlay() === 0) endOfClock();
        } else if (!state.practice && !state.contest && state.refLeft === 0 && !(state.online && state.online.role === 'guest')) {
            // (online only the host's game decides when a pick comes, and tells the guest's)
            // the first pick comes early if you already made 2 shots
            const makes = state.twoPlayer || state.online ? Math.max(player.made, rival.made) : player.made;
            const early = state.pickNumber === 0 && makes >= SETTINGS.earlyPickMakes &&
                state.elapsed < SETTINGS.pickGapMin;
            if (early || state.elapsed >= state.nextPickAt) {
                startPick();
                if (state.online) emit('pickstart', { n: state.pickNumber });
            }
        }
    }

    // ---------- Hooks for other files ----------
    if (typeof window !== 'undefined') {
        window.onShoot = shoot;                 // input.js calls this on Space release
        window.onShoot2 = shoot2;               // ...and this when Player 2 releases Enter
        window.onRestart = function () { if (!state.contest && !state.online) start(); };    // input.js calls this on R (not in the contest or online: no do-overs)
        window.gameInstance = { start, setCourt };
    }

    // (a match modifier's start() gets this object, so it can change anything the game exposes)
    const api = {
        state, player, rival, SPOTS, CONTEST, SETTINGS, TIERS, RIVALS, SEED_RANGE,
        start, shoot, shoot2, update, on,
        spotPosition, shotVelocity, makeWindow, tierFor, pointsFor, perfectAim, powerZone, aimZone, makeWindowFull, greenZone, zoneVisible, aimShake, aimSway, lean, fanFavorite, heatTier, pullFans,
        groundHeight, releaseHeight, reachBracket, searchStep, LOB_BEHIND, aimFor,
        throwBall, applyCard, choosePick, opponentOf, activeShooter, endHorse, windEstimate, HOOP_SWING, HOOP_SPEED, setCourt, forcePick, clearBalls, quit, pause, resume, tutorialMoneySpot, seededRandom,
        timeLeftFor, clockRunning, canShoot, windFor, slipFor, stormFor, viewLooks, meterSpeed, meterBands, meterMods,
        rerollPick, useModifier, hasMod, makeAllPermanent, spotList, contestDone,
        remoteShot, remoteResult, syncClock, beginOvertime, finish, remotePick, remoteChoose, remoteReroll, overtimeDue
    };
    return api;
})();

if (typeof module !== 'undefined') module.exports = Game;

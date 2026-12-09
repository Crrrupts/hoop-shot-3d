// Run with:  node tests/online.test.js
// Two copies of the game, a host and a guest, joined by a pretend network
// that passes the same messages online.js sends. Checks that both
// computers agree: every shot and score, the same power-up cards dealt at
// each pick, the same cards given out after the choices (sabotages on the
// right player), a skipped pick, and the final result.
// Physics has one basket hook and lets a game only set it, so each copy of
// the game sees a stand-in that catches its hook; the real hook then sends
// each ball to the game it belongs to.
const RealPhysics = require('../physics.js');
const hooks = [];
globalThis.Physics = Object.create(RealPhysics, {
    onBasket: { set(fn) { hooks.push(fn); } },
    onBounce: { set() {} }
});
const { check, finish } = require('./check.js');

// Two separate games (game.js is loaded twice)
function load() {
    delete require.cache[require.resolve('../game.js')];
    return require('../game.js');
}
const A = load();                                   // the host
const B = load();                                   // the guest
const [onBasketA, onBasketB] = hooks;
const owns = (G, ball) => ball.owner === G.player || ball.owner === G.rival;
RealPhysics.onBasket = (ball, info) => (owns(A, ball) ? onBasketA : onBasketB)(ball, info);

// ---------- The pretend network (what online.js does) ----------
const queue = [];                                   // messages on their way: [to, message]
function wire(me, them) {
    me.on((name, d) => {
        if (!me.state.online) return;
        if (name === 'shoot' && d.shooter === me.player) {
            d.ball.netId = d.ball.netId || ++me.shots;
            const base = me.player.hoop.base;
            queue.push([them, { t: 'shot', id: d.ball.netId, spot: d.ball.spot, points: d.ball.points,
                pos: [d.ball.pos[0] - base[0], d.ball.pos[1], d.ball.pos[2] - base[2]], vel: d.ball.vel.slice(), wind: d.ball.wind.slice() }]);
        }
        if (name === 'settled' && d.shooter === me.player && d.ball.netId) {
            const info = (d.ball.outcome && d.ball.outcome.info) || {};
            queue.push([them, { t: 'result', id: d.ball.netId, make: !!d.make, swish: !!info.swish, bank: !!info.bank,
                airball: !d.ball.touchedRim && !d.ball.touchedBoard, points: d.make ? d.ball.scoredPoints || 0 : 0, score: me.player.score,
                streak: me.player.streak, best: me.player.bestStreak }]);
        }
        if (name === 'pickstart') queue.push([them, { t: 'pick', n: d.n }]);
        if (name === 'chose' && d.shooter === me.player) queue.push([them, { t: 'chose', n: me.state.pickNumber, slot: d.slots.join(',') }]);
        if (name === 'reroll' && d.who === me.player) queue.push([them, { t: 'reroll', n: me.state.pickNumber, slot: d.slot }]);
        if (name === 'localend') me.ended = true;
    });
}
A.shots = 0; B.shots = 0;
wire(A, B);
wire(B, A);
function deliver() {
    while (queue.length) {
        const [to, m] = queue.shift();
        if (m.t === 'shot') to.remoteShot(m);
        if (m.t === 'result') to.remoteResult(m);
        if (m.t === 'pick') to.remotePick(m.n);
        if (m.t === 'chose') to.remoteChoose(m.n, m.slot);
        if (m.t === 'reroll') to.remoteReroll(m.n, m.slot);
    }
}
function run(seconds) {
    for (let t = 0; t < seconds; t += 1 / 60) { A.update(1 / 60); B.update(1 / 60); deliver(); }
}
const greenShot = (G) => { const z = G.greenZone(G.player, 0, 0); G.shoot((z.lo + z.hi) / 2, 0, 0); };
const effects = (s) => Object.keys(s.effects).sort().join(',');

// ---------- Start ----------
const common = { mode: 'online', court: 'home', seed: 424242, length: 120, moneyRackAt: 0 };
A.start(Object.assign({ online: { role: 'host' }, home: 'player', rivalName: 'Guest', moneySpot: 2, moneySpot2: 4 }, common));
B.start(Object.assign({ online: { role: 'guest' }, home: 'rival', rivalName: 'Host', moneySpot: 4, moneySpot2: 2 }, common));
check('start: both playing online', A.state.mode === 'playing' && B.state.mode === 'playing' && A.state.online.role === 'host' && B.state.online.role === 'guest');
check('start: the AI rival is off on both', A.rival.ai === null && B.rival.ai === null);
check('start: the same home team', A.state.home === A.player && B.state.home === B.rival);
check('start: each knows the money spot of the other (some cards move you by it)', A.rival.moneySpot === 4 && B.rival.moneySpot === 2);

// ---------- Shots and scores ----------
// (the guest first: 2 makes by anyone bring the first pick early)
B.shoot(5, 0, 0); run(0.6); greenShot(B); run(0.6); greenShot(A); run(0.6); greenShot(A);
run(3.5);
check('shots: the host made 2, seen on both', A.player.made === 2 && B.rival.made === 2 && B.rival.attempts === 2);
check('shots: the guest made 1 of 2, seen on both', B.player.made === 1 && B.player.attempts === 2 && A.rival.made === 1 && A.rival.attempts === 2);
check('shots: the scores agree both ways', A.player.score === B.rival.score && B.player.score === A.rival.score && A.player.score > 0,
    `host ${A.player.score}/${B.rival.score}, guest ${B.player.score}/${A.rival.score}`);

// ---------- A power-up pick ----------
// (2 makes: the first pick comes early, on the host's game only)
let guestPickedAlone = false;
B.on((name) => { if (name === 'pickstart') guestPickedAlone = true; });
for (let i = 0; i < 600 && A.state.mode !== 'picking'; i++) run(1 / 60);
check('pick: the host\'s game starts it, the guest\'s follows', A.state.mode === 'picking' && B.state.mode === 'picking' && !guestPickedAlone);
check('pick: the same pick number', A.state.pickNumber === 1 && B.state.pickNumber === 1);
const hostCards = A.state.pick, guestCards = B.state.pick;
check('pick: the host\'s two cards are the same on both computers', hostCards.buff.id === guestCards.p2.buff.id && hostCards.sabotage.id === guestCards.p2.sabotage.id,
    `${hostCards.buff.id}/${hostCards.sabotage.id} vs ${guestCards.p2.buff.id}/${guestCards.p2.sabotage.id}`);
check('pick: the guest\'s two cards are the same on both computers', guestCards.buff.id === hostCards.p2.buff.id && guestCards.sabotage.id === hostCards.p2.sabotage.id);
A.choosePick('sabotage');
deliver();
check('pick: one choice is not enough (the host waits for the guest)', A.state.mode === 'picking' && B.state.mode === 'picking');
B.choosePick('buff');
deliver();
check('pick: both back to playing once both chose', A.state.mode === 'playing' && B.state.mode === 'playing');
check('pick: the host\'s sabotage landed on the guest, on both computers', effects(B.player) === effects(A.rival) && effects(A.rival).length > 0 || hostCards.sabotage.kind === 'instant',
    `${effects(B.player)} | ${effects(A.rival)}`);
check('pick: the guest\'s buff landed on the guest too (the same cards on both)', effects(B.player) === effects(A.rival));
check('pick: the host has the same cards on both computers', effects(A.player) === effects(B.rival), `${effects(A.player)} | ${effects(B.rival)}`);
check('pick: both players stand on the same spots on both computers', A.player.spot === B.rival.spot && B.player.spot === A.rival.spot);
check('pick: the cards are recorded for the stats', A.player.cardsUsed[0].id === hostCards.sabotage.id && B.rival.cardsUsed[0].id === hostCards.sabotage.id);

// ---------- A skipped pick ----------
A.state.nextPickAt = A.state.elapsed;               // the next pick now
run(1 / 30);
check('skip: the second pick starts on both', A.state.mode === 'picking' && B.state.mode === 'picking' && B.state.pickNumber === 2);
B.choosePick('buff');
for (let i = 0; i < 60 * 20 && A.state.mode === 'picking'; i++) run(1 / 60);       // the host lets the 15-second timer run out
check('skip: the host\'s timer ran out, both are playing again', A.state.mode === 'playing' && B.state.mode === 'playing');
check('skip: both know the host skipped (better odds next time)', A.player.skippedLast === true && B.rival.skippedLast === true);
check('skip: the guest\'s card is the same on both', effects(B.player) === effects(A.rival));

// ---------- A choice that arrives before the pick (it waits) ----------
B.remoteChoose(3, 'buff');
check('early choice: kept until the pick starts', B.state.pendingChoices.length === 1);
B.remoteChoose(1, 'buff');
check('early choice: an old pick number is ignored', B.state.pendingChoices.length === 1);
B.remoteChoose(4, 'everything');
check('early choice: a made-up choice is ignored', B.state.pendingChoices.length === 1);

// ---------- The end ----------
A.state.timeLeft = 0.3; B.state.timeLeft = 0.3;
for (let i = 0; i < 60 * 8 && !(A.ended && B.ended); i++) run(1 / 60);
check('end: both clocks done, nobody decides alone', A.ended && B.ended && A.state.mode === 'playing' && B.state.mode === 'playing');
A.finish(undefined, B.player.score);                // the host's decision (online.js decide)
B.finish(undefined, A.player.score);                // ...sent to the guest
const mirror = { win: 'lose', lose: 'win', tie: 'tie' };
check('end: the results mirror each other', A.state.mode === 'gameover' && B.state.mode === 'gameover' && mirror[A.state.result] === B.state.result,
    `${A.state.result} / ${B.state.result}`);
check('end: the final scores agree', A.player.score === B.rival.score && B.player.score === A.rival.score);

// ---------- Match modifiers ----------
const Mods = require('../modifiers.js');
const mod = (id) => Mods.LIST.find((m) => m.id === id);
// a new match with a modifier already showing (as if it had just been revealed)
function newMatch(seed, id) {
    queue.length = 0;
    A.ended = B.ended = false;
    const c = { mode: 'online', court: 'home', seed: seed, length: 120, moneyRackAt: 0 };
    A.start(Object.assign({ online: { role: 'host' }, home: 'player', rivalName: 'Guest', moneySpot: 2, moneySpot2: 4 }, c));
    B.start(Object.assign({ online: { role: 'guest' }, home: 'rival', rivalName: 'Host', moneySpot: 4, moneySpot2: 2 }, c));
    A.state.modifierAt = 0; B.state.modifierAt = 0;
    if (id) { A.useModifier(mod(id)); B.useModifier(mod(id)); }
}
function pickNow() {
    A.state.nextPickAt = A.state.elapsed;
    run(1 / 30);
}
check('modifiers: online matches roll one (from the seed, the same on both)', (() => {
    newMatch(777, null);
    return A.state.modifierAt === B.state.modifierAt;
})());
let allRolled = true;
for (let s = 1; s < 40; s++) {
    const c = { mode: 'online', court: 'home', seed: s * 1013, length: 120, moneyRackAt: 0 };
    A.start(Object.assign({ online: { role: 'host' } }, c)); B.start(Object.assign({ online: { role: 'guest' } }, c));
    if (A.state.modifierAt === 0 || A.state.modifierAt !== B.state.modifierAt) allRolled = false;
}
check('modifiers: every online match has one, at the same pick on both', allRolled);

// Double: 4 cards each, take 2
newMatch(9001, 'double');
pickNow();
const hp = A.state.pick, gp = B.state.pick;
check('Double: four cards each, the same on both computers', !!hp.buff2 && hp.buff2.id === gp.p2.buff2.id && hp.sabotage2.id === gp.p2.sabotage2.id && gp.buff2.id === hp.p2.buff2.id);
A.choosePick('buff'); A.choosePick('sabotage2');
B.choosePick('sabotage'); B.choosePick('buff2');
deliver();
check('Double: both took two and are playing again', A.state.mode === 'playing' && B.state.mode === 'playing' && A.player.cardsUsed.length === 2 && B.rival.cardsUsed.length === 2);
check('Double: the same cards landed on both computers', effects(A.player) === effects(B.rival) && effects(B.player) === effects(A.rival),
    `${effects(A.player)} / ${effects(B.rival)} | ${effects(B.player)} / ${effects(A.rival)}`);

// Take a Chance: both reroll at the same moment
newMatch(4242, 'chance');
pickNow();
A.rerollPick('buff');
B.rerollPick('sabotage');                          // (before either hears about the other)
deliver();
const sameCard = (x, y) => (x && x.id) === (y && y.id);
check('Take a Chance: both rerolls come out the same on both computers',
    sameCard(A.state.pick.buff, B.state.pick.p2.buff) && sameCard(B.state.pick.sabotage, A.state.pick.p2.sabotage),
    `${A.state.pick && A.state.pick.buff && A.state.pick.buff.id} vs ${B.state.pick && B.state.pick.p2.buff && B.state.pick.p2.buff.id}`);
if (A.state.mode === 'picking') A.choosePick(A.state.pick.sabotage ? 'sabotage' : 'buff');
if (B.state.mode === 'picking') B.choosePick(B.state.pick.buff ? 'buff' : 'sabotage');
deliver();
check('Take a Chance: the picks finish on both', A.state.mode === 'playing' && B.state.mode === 'playing' && effects(A.player) === effects(B.rival) && effects(B.player) === effects(A.rival));

// Right Is Wrong: a make counts as a miss, on both computers alike
newMatch(5150, 'rightwrong');
greenShot(B); run(3.5);
check('Right Is Wrong: the guest\'s make is a miss on both', B.player.made === 0 && A.rival.made === 0 && B.player.attempts === 1 && A.rival.attempts === 1);
B.shoot(5, 0, 0); run(3.5);
check('Right Is Wrong: and a miss scores, on both', B.player.made === 1 && A.rival.made === 1 && B.player.score === A.rival.score && B.player.score > 0);

// Streak: the longest streak decides, so both computers need both streaks
newMatch(6006, 'streak');
greenShot(B); run(0.6); greenShot(B); run(3.5);
check('Streak: the guest\'s best streak is the same on both', B.player.bestStreak === 2 && A.rival.bestStreak === 2);
check('Streak: overtime only with a tied best streak', A.overtimeDue() === (A.player.bestStreak === A.rival.bestStreak));
newMatch(6007, 'crunch');
A.player.score = 80;
check('Crunch Time: always overtime, however far ahead', A.overtimeDue() === true);

finish();

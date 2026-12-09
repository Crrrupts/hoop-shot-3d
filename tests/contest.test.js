// Run with:  node tests/contest.test.js
// Checks one turn of the 3-Point Contest minigame (game.js): the racks from
// deep, what each ball is worth (34 is a perfect round), the pace between
// balls, the end after the last ball, an AI contestant's turn, and that
// nothing from a normal match gets in. tournament.test.js checks the rounds.
globalThis.Physics = require('../physics.js');
const Game = require('../game.js');
const Leaderboards = require('../leaderboards.js');
const { check, finish } = require('./check.js');

const player = Game.player, rival = Game.rival, state = Game.state, CONTEST = Game.CONTEST;
Game.setCourt('home');                                      // the normal court: no wind, normal rim

function run(seconds) {
    for (let t = 0; t < seconds; t += 1 / 60) Game.update(1 / 60);
}
// A release in the middle of the player's green zone (always goes in)
function makePower() {
    const zone = Game.greenZone(player, 0, 0);
    return (zone.lo + zone.hi) / 2;
}
// Shoot every ball as soon as the next one is ready. pick(i) says if ball i (0-24) should go in.
function shootRound(pick) {
    let guard = 0;
    while (!Game.contestDone(player) && guard++ < 60 * 90) {
        if (Game.canShoot(player)) {
            const i = player.rack.indexOf(null);
            Game.shoot(pick(i) ? makePower() : 5, 0, 0);
        }
        Game.update(1 / 60);
    }
    run(4);                                 // the last balls land
}
function finishGame() {
    let guard = 0;
    while (state.mode === 'playing' && guard++ < 60 * 120) Game.update(1 / 60);
}
function contest(extra) {
    Game.start(Object.assign({ mode: 'threes', moneySpot: 5 }, extra));
}

// ---------- The setup ----------
contest();
check('contest: the contest flag is on', state.contest === true);
check('contest: 60 seconds on the clock', state.timeLeft === CONTEST.length && CONTEST.length === 60);
check('contest: 25 balls on 5 racks, all still on the racks', player.rack.length === 25 && player.rack.every((b) => b === null));
check('contest: the shooter starts at rack 1', player.spot === 1);
check('contest: one shooter: nobody shoots at the other hoop', rival.ai === null);
check('contest: the crowd starts in the middle', state.fans === 0);
check('contest: no match modifier', state.modifierAt === 0 && state.modifier === null);
check('contest: no surprise Money Rack bonus round', state.moneyRackAt === 0);
check('contest: the racks are the contest spots', Game.spotList() === CONTEST.spots);
check('contest: every rack is behind the 3-point line (5.2 m)', CONTEST.spots.every((s) => s.dist > 5.2));
check('contest: the corner racks are outside the straight corner lines',
    [CONTEST.spots[0], CONTEST.spots[4]].every((s) => Math.abs(Math.sin(s.angle * Math.PI / 180) * s.dist) > 5.2));
const windows = CONTEST.spots.map((s, i) => Game.makeWindow(player, i + 1, 0, 0));
const shown = windows.map((w) => w ? Math.round(w.lo) + '-' + Math.round(w.hi) : 'none').join(' ');
check('deep: every rack can be scored from', windows.every((w) => w && w.hi - w.lo >= 2), shown);
check('deep: the green window sits high on the meter (80% or more)', windows.every((w) => w && w.lo >= 80 && w.hi <= 100), shown);
Game.start({ mode: 'quick' });
const quickWing = Game.makeWindow(player, 2, 0, 0);
check('deep: more power than a normal wing shot', windows[1].lo > quickWing.lo + 10, Math.round(quickWing.lo) + ' vs ' + Math.round(windows[1].lo));
check('deep: no sway and a normal meter in a Quick Match', Game.aimSway(player) === 0 && Game.aimShake(player) === 0 && Game.meterSpeed(player) === 1);
contest();
check('deep: the meter fills a little faster', Game.meterSpeed(player) === CONTEST.meterSpeed && CONTEST.meterSpeed > 1);
check('deep: the crosshair sways a little', Game.aimSway(player) === CONTEST.sway && CONTEST.sway > 0);
check('deep: the sway is slower than a shake', CONTEST.swaySpeed > 0 && CONTEST.swaySpeed < 1);
check('deep: the sway is not a shake (Headband does not change it)', Game.aimShake(player) === 0);

// ---------- A perfect round ----------
contest({ moneySpot: 5 });
shootRound(() => true);
check('perfect round: 25 balls shot, 25 made', player.attempts === 25 && player.made === 25, player.made + '/' + player.attempts);
check('perfect round: 34 points (money rack 5)', player.score === 34, player.score);
check('perfect round: every ball shows as made', player.rack.every((b) => b === 'make'));
check('perfect round: no 26th ball', !Game.canShoot(player));
Game.shoot(makePower(), 0, 0);
run(0.1);
check('perfect round: shooting again does nothing', player.attempts === 25);

contest({ moneySpot: 2 });
shootRound(() => true);
check('perfect round: 34 points with any money rack (rack 2)', player.score === 34, player.score);

// ---------- What each ball is worth ----------
contest({ moneySpot: 5 });
shootRound((i) => i === 4);                 // only rack 1's last ball goes in
check('money ball: the last ball of a rack is worth 2', player.score === 2, player.score);
contest({ moneySpot: 5 });
shootRound((i) => i === 0 || i === 20);     // rack 1's first ball, and the money rack's first ball
check('values: a normal ball is 1 and any money-rack ball is 2', player.score === 3, player.score);
contest({ moneySpot: 5 });
shootRound(() => false);
check('all misses: 0 points, every ball shows as missed', player.score === 0 && player.rack.every((b) => b === 'miss'));
check('all misses: no streak bonus or other points', player.score === 0);

// ---------- The pace ----------
contest();
Game.shoot(makePower(), 0, 0);
check('pace: one ball leaves', player.attempts === 1);
run(CONTEST.ballTime * 0.6);
check('pace: the next ball is not ready right away', !Game.canShoot(player));
run(CONTEST.ballTime * 0.6);
check('pace: the next ball is ready after a moment', Game.canShoot(player));
for (let i = 0; i < 4; i++) { while (!Game.canShoot(player)) Game.update(1 / 60); Game.shoot(makePower(), 0, 0); }
check('pace: after 5 balls the shooter moves to rack 2', player.spot === 2 && player.attempts === 5);
run(CONTEST.ballTime * 1.2);
check('pace: jogging to the next rack takes longer', !Game.canShoot(player));
run(CONTEST.moveTime);
check('pace: ready at the next rack', Game.canShoot(player));

// ---------- The end ----------
contest();
shootRound(() => true);
finishGame();
check('the end: the turn ends once all 25 balls are shot', state.mode === 'gameover' && state.timeLeft > 0, 'time left ' + state.timeLeft.toFixed(1));
check('the end: no power-up picks', state.pickNumber === 0 && player.cardsUsed.length === 0);
check('the end: no overtime', state.overtime === false);
contest();
finishGame();
check('the end: the clock still ends a turn with balls left', state.mode === 'gameover' && player.attempts === 0 && state.timeLeft === 0);

// ---------- An AI contestant's turn ----------
const plan = { accuracy: 0.5, pace: 1.1, clutch: 0, rackForm: [0, 0, 0, 0, 0] };
contest({ shooterAI: plan, shooterName: 'Dre Collins', look: { shirt: [0.1, 0.4, 0.8] } });
check('AI turn: the computer shoots for the shooter', state.contestAI !== null && player.name === 'Dre Collins');
check('AI turn: in its own look', player.look && player.look.shirt[2] === 0.8);
check('AI turn: no sway (nobody is aiming)', Game.aimSway(player) === 0);
Game.shoot(makePower(), 0, 0);
check('AI turn: the person cannot shoot', player.attempts === 0);
finishGame();
check('AI turn: it shoots all 25 balls within the clock', player.attempts === 25, player.attempts + ' balls');
check('AI turn: the score matches the racks', player.score === player.rack.reduce((sum, b, i) =>
    sum + (b === 'make' ? (i % 5 === 4 || Math.floor(i / 5) + 1 === player.moneySpot ? 2 : 1) : 0), 0), player.score);
let total = 0;
for (let k = 0; k < 6; k++) { contest({ shooterAI: plan }); finishGame(); total += player.made; }
check('AI turn: a 50% shooter makes about half', total / 150 > 0.35 && total / 150 < 0.65, Math.round(100 * total / 150) + '%');
contest({ shooterAI: Object.assign({}, plan, { accuracy: 0.95, rackForm: [0, 0, 0, 0, 0] }) });
finishGame();
check('AI turn: a great shooter makes most', player.made >= 18, player.made + '/25');
contest({ shooterAI: Object.assign({}, plan, { accuracy: 0 }) });
finishGame();
check('AI turn: a hopeless shooter makes almost none', player.made <= 4, player.made + '/25');
contest();
check('after an AI turn the next turn is a person again', state.contestAI === null && player.look === null && player.name === 'You');

// ---------- Two players ----------
contest({ twoPlayer: true });
check('two players take turns in the contest: no split screen', state.twoPlayer === false);

// ---------- Leaderboards ----------
Leaderboards.reset();
contest({ moneySpot: 5 });
shootRound(() => true);
finishGame();
const made = Leaderboards.recordGame(state, player);
const board = Leaderboards.top(Leaderboards.threesKey('home', state.difficulty));
check('boards: a contest score makes the contest board', made.length === 1 && board.length === 1 && board[0].value === 34);
check('boards: it does not count as a Quick Match', Leaderboards.top(Leaderboards.quickKey('home', state.difficulty, 'score')).length === 0);

// ---------- Back to a normal match ----------
Game.start({ mode: 'quick' });
check('after the contest a Quick Match uses the normal spots', !state.contest && Game.spotList() === Game.SPOTS && player.rack === null);
check('after the contest the clock is back to 2 minutes', state.timeLeft === Game.SETTINGS.gameLength);
check('after the contest the rival shoots again', rival.ai !== null);

finish();

// Run with:  node tests/contest.test.js
// Checks the 3-Point Contest minigame: the racks behind the arc, what each
// ball is worth (34 is a perfect round), the pace between balls, the end
// after the last ball, and that nothing from a normal match gets in.
globalThis.Physics = require('../physics.js');
const Game = require('../game.js');
const Leaderboards = require('../leaderboards.js');
const { check, finish } = require('./check.js');

const player = Game.player, rival = Game.rival, state = Game.state, CONTEST = Game.CONTEST;
Game.setCourt('home');                                      // the normal court: no wind, normal rim
const idle = { name: 'Idle', accuracy: 0, pace: 999, maxRarity: null };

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
    Game.start(Object.assign({ mode: 'threes', rival: idle, moneySpot: 5 }, extra));
}

// ---------- The setup ----------
contest();
check('contest: the contest flag is on', state.contest === true);
check('contest: 60 seconds on the clock', state.timeLeft === CONTEST.length && CONTEST.length === 60);
check('contest: 25 balls on 5 racks, all still on the racks', player.rack.length === 25 && player.rack.every((b) => b === null));
check('contest: the shooter starts at rack 1', player.spot === 1);
check('contest: the crowd starts in the middle', state.fans === 0);
check('contest: no match modifier', state.modifierAt === 0 && state.modifier === null);
check('contest: no surprise Money Rack bonus round', state.moneyRackAt === 0);
check('contest: the racks are the contest spots', Game.spotList() === CONTEST.spots);
check('contest: every rack is behind the 3-point line (5.2 m)', CONTEST.spots.every((s) => s.dist > 5.2));
check('contest: the corner racks are outside the straight corner lines',
    [CONTEST.spots[0], CONTEST.spots[4]].every((s) => Math.abs(Math.sin(s.angle * Math.PI / 180) * s.dist) > 5.2));
const windows = CONTEST.spots.map((s, i) => Game.makeWindow(player, i + 1, 0, 0));
check('contest: every rack can be scored from', windows.every((w) => w && w.hi - w.lo >= 2),
    windows.map((w) => w ? Math.round(w.lo) + '-' + Math.round(w.hi) : 'none').join(' '));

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
check('perfect round: no streak bonus points on top', player.score === 34);

contest({ moneySpot: 2 });
shootRound(() => true);
check('perfect round: 34 points with any money rack (rack 2)', player.score === 34, player.score);

// ---------- What each ball is worth ----------
contest({ moneySpot: 5 });
shootRound((i) => i === 4);                 // only rack 1's last ball goes in
run(4);
check('money ball: the last ball of a rack is worth 2', player.score === 2, player.score);
contest({ moneySpot: 5 });
shootRound((i) => i === 0 || i === 20);     // rack 1's first ball, and the money rack's first ball
run(4);
check('values: a normal ball is 1 and any money-rack ball is 2', player.score === 3, player.score);
contest({ moneySpot: 5 });
shootRound(() => false);
run(4);
check('all misses: 0 points, every ball shows as missed', player.score === 0 && player.rack.every((b) => b === 'miss'));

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
contest({ rival: { name: 'Pro', accuracy: 0.55, pace: 2.5, maxRarity: null } });
shootRound(() => true);
check('the AI contestant shoots its racks too', rival.attempts > 0 && rival.ai.pace === CONTEST.aiPace);
finishGame();
check('the end: the game ends once both have shot all 25 balls', state.mode === 'gameover' && state.timeLeft > 0,
    'time left ' + state.timeLeft.toFixed(1));
check('the end: the AI shot all 25 too', rival.attempts === 25);
check('the end: no power-up picks in the contest', state.pickNumber === 0 && player.cardsUsed.length === 0);
check('the end: no overtime', state.overtime === false);
check('the end: the result follows the score', state.result === (player.score > rival.score ? 'win' : player.score < rival.score ? 'lose' : 'tie'));

contest({ twoPlayer: true });             // (Player 2 never shoots, so 0-0)
shootRound(() => false);
finishGame();
check('a tie (0-0) has no overtime', state.mode === 'gameover' && state.result === 'tie' && !state.overtime);

contest();
finishGame();
check('the clock still ends a contest if balls are left', state.mode === 'gameover' && player.attempts === 0 && state.timeLeft === 0);

// ---------- Two players ----------
contest({ twoPlayer: true, moneySpot: 1, moneySpot2: 4 });
check('2 players: no AI, each has a money rack', rival.ai === null && player.moneySpot === 1 && rival.moneySpot === 4);
check('2 players: both have 25 balls', rival.rack.length === 25);

// ---------- Leaderboards ----------
Leaderboards.reset();
contest({ moneySpot: 5 });
shootRound(() => true);
finishGame();
const made = Leaderboards.recordGame(state, player);
const board = Leaderboards.top(Leaderboards.threesKey('home', state.difficulty));
check('boards: a one-player contest makes the contest board', made.length === 1 && board.length === 1 && board[0].value === 34);
check('boards: it does not count as a Quick Match', Leaderboards.top(Leaderboards.quickKey('home', state.difficulty, 'score')).length === 0);
contest({ twoPlayer: true });
finishGame();
check('boards: a two-player contest does not count', Leaderboards.recordGame(state, player).length === 0);

// ---------- Back to a normal match ----------
Game.start({ mode: 'quick', rival: idle });
check('after the contest a Quick Match uses the normal spots', !state.contest && Game.spotList() === Game.SPOTS && player.rack === null);
check('after the contest the clock is back to 2 minutes', state.timeLeft === Game.SETTINGS.gameLength);

finish();

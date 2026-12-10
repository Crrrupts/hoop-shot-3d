// Run with:  node tests/horse.test.js
// HORSE: the called shot types really happen and are judged strictly (floor
// bounce, off the wall, bank, swish), and the marker the copier must stand in.
globalThis.Physics = require('../physics.js');
const PowerUps = require('../powerups.js');
const Game = require('../game.js');
const Horse = require('../horse.js');
const { check, finish } = require('./check.js');

Game.setCourt('home');
const state = Game.state;

function run(seconds) { for (let t = 0; t < seconds; t += 1 / 60) Game.update(1 / 60); }
function fresh() {
    Game.start({ mode: 'horse', opponent: 'human' });
    Horse.match.setter = 0;                  // the first player sets
    Horse.match.phase = 'set';
    Horse.syncActive();
    Horse.setHeldF(false);
    return Game.activeShooter();
}
// Find an aim and power that makes this call from here, or null
function findShot(shooter, type) {
    shooter.call = { type: type, conditions: [] };
    for (let aimY = -1; aimY <= 1.001; aimY += 0.125) {
        const w = Game.makeWindow(shooter, 3, 0, aimY, { wind: state.wind });
        if (w) return { aimY: aimY, power: w.best };
    }
    return null;
}
// Throw it the way a person would: floor needs F held at release
function shoot(shooter, shot, type) {
    if (type === 'floor') Horse.setHeldF(true);
    Game.throwBall(shooter, shot.power, 0, shot.aimY, 0, true, type === 'floor' && !Horse.bounceArmed(shooter));
    Horse.setHeldF(false);
    run(6);
}

const SPOTS = [[0, 6], [0, 8]];
for (const type of ['floor', 'wall', 'bank']) {
    let made = 0, tried = 0;
    for (const pos of SPOTS) {
        const shooter = fresh();
        shooter.pos = pos.slice();
        const shot = findShot(shooter, type);
        if (!shot) continue;
        tried++;
        shooter.call = { type: type, conditions: [] };
        const m = Horse.match;
        shoot(shooter, shot, type);
        // the judge moved the match to 'copy' (made the way it was called) with the marker where we stood
        if (m.phase === 'copy' && m.marker && Math.hypot(m.marker[0] - pos[0], m.marker[1] - pos[1]) < 0.01 && m.call.type === type) made++;
    }
    check(`${type}: a shot made the way it was called is accepted from the places it is possible (${made}/${tried})`, tried > 0 && made === tried);
}

// Strict judging: the same ball that goes in the wrong way is a miss
(function () {
    const shooter = fresh();
    shooter.pos = [0, 6];
    const shot = findShot(shooter, 'swish');
    shooter.call = { type: 'floor', conditions: [] };       // called a floor bounce, threw a clean swish
    Game.throwBall(shooter, shot.power, 0, shot.aimY, 0, true, false);
    run(6);
    check('a floor bounce is called but the ball swishes: not accepted', Horse.match.phase === 'set' && Horse.match.setter === 1);
})();
(function () {
    const shooter = fresh();
    shooter.pos = [0, 6];
    const shot = findShot(shooter, 'swish');
    shooter.call = { type: 'wall', conditions: [] };
    Game.throwBall(shooter, shot.power, 0, shot.aimY, 0, true, false);
    run(6);
    check('off the wall is called but the ball never touches it: not accepted', Horse.match.phase === 'set' && Horse.match.setter === 1);
})();

// Paths
check('pathOk floor needs a floor touch', Horse.pathOk('floor', { touchedFloor: true }) && !Horse.pathOk('floor', {}));
check('pathOk wall needs a wall touch', Horse.pathOk('wall', { touchedWall: true }) && !Horse.pathOk('wall', {}));
check('pathOk swish fails on any touch', Horse.pathOk('swish', {}) && !Horse.pathOk('swish', { touchedRim: true }) && !Horse.pathOk('swish', { touchedBoard: true }));
check('pathOk bank needs the board and no floor', Horse.pathOk('bank', { touchedBoard: true }) && !Horse.pathOk('bank', { touchedBoard: true, touchedFloor: true }));

// The marker
check('standing in the marker counts, outside it does not',
    Horse.insideMarker([3, 5], [3, 5]) && Horse.insideMarker([3.5, 5], [3, 5]) && !Horse.insideMarker([4, 5], [3, 5]));

finish();

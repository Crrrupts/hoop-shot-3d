// Run with:  node tests/modifiers.test.js
// Checks that each of the 10 match modifiers changes the rule it says it changes.
globalThis.Physics = require('../physics.js');
globalThis.PowerUps = require('../powerups.js');
globalThis.Modifiers = require('../modifiers.js');
const Game = require('../game.js');
const { check, finish } = require('./check.js');

const player = Game.player, rival = Game.rival, state = Game.state;
const card = (id) => PowerUps.byId(id);
const noCards = { name: 'Test', accuracy: 0, pace: 999, maxRarity: null };     // a rival that never shoots
Game.setCourt('home');

function run(seconds) {
    for (let t = 0; t < seconds; t += 1 / 60) Game.update(1 / 60);
}
// Start a quiet match (no picks, no Money Rack) and turn a modifier on
function startWith(id, options) {
    Game.start(Object.assign({ freeSpots: true, rival: noCards, length: 120 }, options));
    player.spot = 3; rival.spot = 3;
    state.nextPickAt = Infinity; state.pickNumber = 99; state.moneyRackAt = 0; state.modifierAt = 0;
    if (id) Game.useModifier(Modifiers.byId(id));
}
function goodPower(shooter) { return Game.makeWindow(shooter, shooter.spot, 0, 0).best; }
function playerShot(make) { Game.throwBall(player, make ? goodPower(player) : 5, 0, 0, 0); run(3); }

// ---------- The list ----------
check('10 modifiers, all different', Modifiers.LIST.length === 10 && new Set(Modifiers.LIST.map((m) => m.id)).size === 10);
check('the reveal is most likely at the 2nd pick (15 / 50 / 20 / 15)', Modifiers.SHOW_AT.join() === '15,50,20,15');

// ---------- 1. Permanent Power-ups ----------
startWith(null);
Game.applyCard(card('tiny'), player);           // on the rival, 15 seconds
Game.applyCard(card('guide'), player);          // you, 3 shots
run(16);
playerShot(true); playerShot(true); playerShot(true);
const goneBefore = !PowerUps.has(rival, 'tiny') && !PowerUps.has(player, 'guide');
Game.useModifier(Modifiers.byId('permanent'));
check('Permanent Power-ups: cards that already ran out come back', goneBefore && PowerUps.has(rival, 'tiny') && PowerUps.has(player, 'guide'));
run(60);
playerShot(true); playerShot(true); playerShot(true); playerShot(true);
check('...and never run out (sabotages too)', PowerUps.has(rival, 'tiny') && PowerUps.has(player, 'guide'));
Game.applyCard(card('fog'), player);
run(30);
check('...nor do new ones', PowerUps.has(rival, 'fog'));
startWith(null);
Game.applyCard(card('tiny'), player);
run(20);
check('without it, cards still run out', !PowerUps.has(rival, 'tiny'));

// ---------- 2. Bank Night ----------
startWith('banknight');
check('Bank Night: bank shots are worth x2', Game.pointsFor(player, 2, { bank: true }, 3) === 4 && Game.pointsFor(player, 2, {}, 3) === 2);

// ---------- 3. Legend Night ----------
startWith('legend');
state.pickNumber = 0;
let allLegendary = true;
for (let i = 0; i < 4; i++) {
    Game.forcePick();
    if (state.pick.buff.rarity !== 'legendary' || state.pick.sabotage.rarity !== 'legendary') allLegendary = false;
    Game.choosePick('buff');
}
check('Legend Night: every pick is legendary', allLegendary);

// ---------- 4. Streak ----------
startWith('streak', { length: 5 });
player.score = 10; rival.score = 40;
player.bestStreak = 6; rival.bestStreak = 3;
run(6);
check('Streak: the longest streak wins, even 30 points behind', state.mode === 'gameover' && state.result === 'win' && !state.overtime);
startWith('streak', { length: 5 });
player.score = 50; rival.score = 10;
player.bestStreak = 4; rival.bestStreak = 4;
run(6);
check('...a tied longest streak goes to overtime, whatever the score', state.overtime);

// ---------- 5. No Green ----------
startWith('nogreen');
check('No Green: no green window for anyone', Game.greenZone(player, 0, 0) === null && Game.greenZone(rival, 0, 0) === null);

// ---------- 6. Hot Crowd ----------
startWith(null);
state.fans = 0;
Game.pullFans(player, 0.1);
const normalPull = state.fans;
state.fans = 1; player.crowdFire = false;
const normalZone = Game.greenZone(player, 0, 0);
startWith('hotcrowd');
state.fans = 0;
Game.pullFans(player, 0.1);
const hotPull = state.fans;
state.fans = 1; player.crowdFire = false;
const hotZone = Game.greenZone(player, 0, 0);
check('Hot Crowd: the fan meter moves twice as fast', Math.abs(hotPull - 2 * normalPull) < 1e-9);
check('...and a crowd on your side widens your green twice as much', Math.abs((hotZone.hi - hotZone.lo) - (normalZone.hi - normalZone.lo) - 2 * 3) < 1e-6 ||
    hotZone.hi - hotZone.lo > normalZone.hi - normalZone.lo + 4, `${(normalZone.hi - normalZone.lo).toFixed(1)} -> ${(hotZone.hi - hotZone.lo).toFixed(1)}`);

// ---------- 7. Double ----------
startWith('double');
Game.forcePick();
check('Double: a pick shows 4 cards and asks for 2', state.pick.buff2 && state.pick.sabotage2 && state.pick.need === 2);
Game.choosePick('buff');
check('...one card is not enough', state.mode === 'picking');
Game.choosePick('buff');
check('...the same card cannot be taken twice', state.mode === 'picking');
Game.choosePick('sabotage2');
check('...two cards and the game goes on, with both cards', state.mode === 'playing' && player.cardsUsed.length === 2);
startWith('double', { twoPlayer: true, rival: null });
Game.forcePick();
Game.choosePick('buff', player); Game.choosePick('sabotage', player);
Game.choosePick('buff2', rival);
check('...in 2 Players it waits for both players to take 2', state.mode === 'picking');
Game.choosePick('sabotage2', rival);
check('...then both get their 2 cards', state.mode === 'playing' && player.cardsUsed.length === 2 && rival.cardsUsed.length === 2);

// ---------- 8. Crunch Time ----------
startWith('crunch', { length: 5 });
player.score = 60; rival.score = 0;
run(6);
check('Crunch Time: overtime even 60 points ahead', state.overtime && state.mode === 'picking');
check('...with a free legendary for each player at its start', player.received.length === 1 && rival.received.length === 1 &&
    player.received[0].card.rarity === 'legendary' && player.received[0].card.side === 'buff');
Game.choosePick('skip');
state.nextPickAt = Infinity;
run(29);
const beforeHalf = player.received.length;
run(2);
check('...and another one at 30 seconds', beforeHalf === player.received.length - 1 && rival.received.length >= 2);
run(40);
check('...then the game ends after the 1 minute', state.mode === 'gameover');

// ---------- 9. Right Is Wrong ----------
startWith('rightwrong');
player.spot = 1;                                // a corner three
Game.throwBall(player, 5, 0, 0, 0); run(3);     // a miss...
check('Right Is Wrong: a miss scores what a make from that spot is worth', player.score === 3 && player.streak === 1, 'score ' + player.score);
Game.throwBall(player, Game.makeWindow(player, 1, 0, 0).best, 0, 0, 0); run(3);     // ...and a make
check('...and a make counts as a miss', player.score === 3 && player.streak === 0);

// ---------- 10. Take a Chance ----------
startWith('chance');
Game.forcePick();
state.pick.buff = card('bank');                 // a common...
state.pick.random = () => 0.01;                 // ...rerolled into another common
Game.rerollPick('buff');
check('Take a Chance: a reroll that is not higher loses the card', state.pick.buff === null);
Game.choosePick('buff');
check('...and a lost card cannot be taken', state.mode === 'picking');
state.pick.sabotage = card('fast');             // a common...
state.pick.random = () => 0.99;                 // ...rerolled into a legendary
Game.rerollPick('sabotage');
const upgraded = state.pick.sabotage;
check('...a higher reroll replaces it', upgraded && upgraded.rarity === 'legendary' && upgraded.side === 'sabotage');
state.pick.random = () => 0.01;
Game.rerollPick('sabotage');
check('...each card rerolls only once', state.pick.sabotage === upgraded);
Game.choosePick('sabotage');
check('...and the new card can be taken', state.mode === 'playing' && player.cardsUsed[0] === upgraded);
startWith('chance');
Game.forcePick();
state.pick.random = () => 0.01;
state.pick.buff = card('bank'); state.pick.sabotage = card('fast');
Game.rerollPick('buff'); Game.rerollPick('sabotage');
check('...losing both cards ends the pick with nothing (and no skip bonus)', state.mode === 'playing' && player.cardsUsed.length === 0 && !player.skippedLast);
startWith(null);
Game.forcePick();
const before = state.pick.buff;
Game.rerollPick('buff');
check('without Take a Chance there are no rerolls', state.pick.buff === before);

finish();

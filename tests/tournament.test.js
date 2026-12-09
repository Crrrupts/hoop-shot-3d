// Run with:  node tests/tournament.test.js
// Checks the 3-Point Contest as a contest of 6 (tournament.js): the field,
// the AI shooters' skill, skipped turns, the cut to 3 finalists, the final
// and the tiebreaks.
globalThis.Physics = require('../physics.js');
const Game = require('../game.js');
const T = require('../tournament.js');
const { check, finish } = require('./check.js');

// A repeatable random number source, so a failure can be run again the same way
function seeded(seed) {
    return function () {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
    };
}
const you = [{ name: 'You', moneyRack: 5 }];

// ---------- Matching game.js ----------
check('same clock and pace as game.js', T.CLOCK === Game.CONTEST.length && T.BALL_TIME === Game.CONTEST.ballTime &&
    T.MOVE_TIME === Game.CONTEST.moveTime && T.PER_RACK === Game.CONTEST.perRack && T.RACKS === Game.CONTEST.spots.length);
check('ball values: 1, and 2 for the money ball', T.ballValue(0, 5) === 1 && T.ballValue(4, 5) === 2 && T.ballValue(9, 5) === 2);
check('ball values: every ball of the money rack is 2', [20, 21, 22, 23, 24].every((i) => T.ballValue(i, 5) === 2) && T.ballValue(5, 2) === 2);
check('a perfect round is 34', T.scoreOf(new Array(25).fill('make'), 3) === 34);

// ---------- The field ----------
let t = T.create({ humans: you, difficulty: 'Medium', random: seeded(1) });
check('field: 6 shooters', t.contestants.length === 6);
check('field: you and 5 AI shooters', t.contestants.filter((c) => c.human).length === 1 && t.contestants.filter((c) => !c.human).length === 5);
check('field: 2 people take turns against 4 AI shooters',
    T.create({ humans: [{ name: 'Player 1' }, { name: 'Player 2' }], random: seeded(2) }).contestants.filter((c) => !c.human).length === 4);
check('field: every AI has a different name', new Set(t.contestants.map((c) => c.name)).size === 6);

// ---------- Up to 6 people ----------
const people = (n) => Array.from({ length: n }, (_, i) => ({ name: 'P' + (i + 1), moneyRack: 1 + (i % 5) }));
for (const n of [3, 4, 5]) {
    const field = T.create({ humans: people(n), random: seeded(20 + n) }).contestants;
    check(`field: ${n} people and ${6 - n} AI shooters`, field.length === 6 && field.filter((c) => c.human).length === n);
}
const six = T.create({ humans: people(6), random: seeded(26) });
check('field: 6 people and no AI shooters', six.contestants.length === 6 && six.contestants.every((c) => c.human));
check('field: each person keeps their money rack', six.contestants.every((c, i) => c.moneyRack === 1 + (i % 5)));
check('field: more than 6 people are cut to 6', T.create({ humans: people(8), random: seeded(27) }).contestants.length === 6);
const sixTurns = six.order.slice();
for (const c of sixTurns) T.record(six, c, { score: 10 + sixTurns.indexOf(c), made: 8, rack: [] });
T.finishRound(six);
check('6 people: round 1 sends the top 3 people to the final', six.finalists.length === 3 && six.finalists.every((c) => c.human));

// ---------- Names ----------
check('names: typed names are kept', T.playerNames(['Sam', 'Ana']).join() === 'Sam,Ana');
check('names: a blank name becomes Player N', T.playerNames(['Sam', '  ', '']).join() === 'Sam,Player 2,Player 3');
check('names: spaces are tidied', T.playerNames(['  Big   Al  ']).join() === 'Big Al');
check('names: never longer than ' + T.NAME_LENGTH, T.playerNames(['Abcdefghijklmnopqrstuvwxyz'])[0].length === T.NAME_LENGTH);
check('names: the same name twice gets a number', T.playerNames(['Sam', 'sam', 'Sam']).join() === 'Sam,sam 2,Sam 3');
const clash = T.create({ humans: [{ name: 'Dre Collins' }, { name: 'Theo Grant' }], random: seeded(28) });
check('names: no AI shooter takes a name a person typed', clash.contestants.filter((c) => c.name === 'Dre Collins' || c.name === 'Theo Grant').every((c) => c.human));
check('field: every AI has its own look and money rack', t.contestants.filter((c) => !c.human).every((c) =>
    c.look && c.look.shirt && c.moneyRack >= 1 && c.moneyRack <= 5));
let alwaysMixed = true, kinds = { cold: 0, good: 0, great: 0 };
for (let s = 0; s < 200; s++) {
    const field = T.create({ humans: you, difficulty: 'Medium', random: seeded(100 + s) }).contestants.filter((c) => !c.human);
    const tiers = field.map((c) => c.tier);
    if (tiers.indexOf('cold') < 0 || tiers.indexOf('great') < 0) alwaysMixed = false;
    for (const c of field) {
        kinds[c.tier]++;
        const range = T.TIERS[c.tier].accuracy;
        if (c.accuracy < range[0] || c.accuracy > range[1]) alwaysMixed = false;
    }
}
check('field: always at least one cold shooter and one sharpshooter', alwaysMixed);
check('field: all three kinds turn up often', kinds.cold > 150 && kinds.good > 150 && kinds.great > 150, JSON.stringify(kinds));
function greatShare(difficulty) {
    let great = 0;
    for (let s = 0; s < 200; s++) great += T.create({ humans: you, difficulty, random: seeded(900 + s) }).contestants.filter((c) => c.tier === 'great').length;
    return great / 1000;
}
check('field: Hard has more sharpshooters than Easy', greatShare('Hard') > greatShare('Easy') + 0.15,
    greatShare('Easy').toFixed(2) + ' vs ' + greatShare('Hard').toFixed(2));

// ---------- Skipped turns: realistic scores ----------
function averageScore(tier, rounds) {
    let sum = 0, low = 99, high = 0;
    const random = seeded(tier.length * 77);
    const box = T.create({ humans: [], random: random });
    for (let r = 0; r < rounds; r++) {
        const kind = T.TIERS[tier];
        const c = { tier: tier, accuracy: (kind.accuracy[0] + kind.accuracy[1]) / 2, pace: (kind.pace[0] + kind.pace[1]) / 2,
            clutch: kind.clutch, form: kind.form, moneyRack: 5 };
        const score = T.simulate(box, c).score;
        sum += score; low = Math.min(low, score); high = Math.max(high, score);
    }
    return { avg: sum / rounds, low, high };
}
const cold = averageScore('cold', 400), good = averageScore('good', 400), great = averageScore('great', 400);
const show = (s) => `avg ${s.avg.toFixed(1)}, ${s.low}-${s.high}`;
check('AI: a cold shooter scores about 8-13 of 34', cold.avg > 8 && cold.avg < 13, show(cold));
check('AI: a good shooter scores about 13-18', good.avg > 13 && good.avg < 18, show(good));
check('AI: a sharpshooter scores about 19-24', great.avg > 19 && great.avg < 24, show(great));
check('AI: scores vary from round to round', great.high - great.low >= 8, show(great));
const slow = { accuracy: 0.5, pace: 3, clutch: 0, form: 0, moneyRack: 5 };
const slowRound = T.simulate(t, slow);
check('AI: a very slow shooter runs out of time with balls left', slowRound.rack.indexOf('left') >= 0 && slowRound.rack[0] !== 'left');
const partial = { rack: ['make', 'make', 'miss', 'make', 'air'].concat(new Array(20).fill(null)), timeLeft: 50,
    plan: { accuracy: 0, pace: 1, clutch: 0, rackForm: [0, 0, 0, 0, 0] } };
const rest = T.simulate(t, { moneyRack: 5 }, partial);
check('skip partway: balls already made stay made', rest.rack[0] === 'make' && rest.rack[1] === 'make' && rest.rack[2] === 'miss' && rest.rack[3] === 'make');
check('skip partway: a ball in the air gets a result', rest.rack[4] === 'make' || rest.rack[4] === 'miss');
check('skip partway: the score counts the made balls', rest.score >= 3, rest.score);

// ---------- A whole contest ----------
function playOut(contest, humanScore) {
    let guard = 0;
    while (!contest.done && guard++ < 50) {
        if (T.roundOver(contest)) { T.finishRound(contest); continue; }
        const c = T.current(contest);
        if (c.human) {
            const rack = new Array(25).fill('miss');
            for (let i = 0; i < 25 && T.scoreOf(rack, c.moneyRack) < humanScore; i++) rack[i] = 'make';
            T.record(contest, c, { score: T.scoreOf(rack, c.moneyRack), made: rack.filter((b) => b === 'make').length, rack });
        } else {
            T.record(contest, c, T.simulate(contest, c));
        }
    }
}
t = T.create({ humans: you, random: seeded(7) });
const firstUp = T.current(t);
check('round 1: everyone shoots once, in a shuffled order', t.order.length === 6 && new Set(t.order).size === 6 && !!firstUp);
playOut(t, 34);
check('the end: the contest finishes', t.done && !!t.champion);
check('the cut: 3 finalists', t.finalists.length === 3);
check('the cut: the finalists are the top 3 of round 1', T.standings(t, 0).slice(0, 3).every((c) => t.finalists.indexOf(c) >= 0));
check('the cut: only finalists shoot the final', t.contestants.every((c) => (c.scores[1] !== null) === (t.finalists.indexOf(c) >= 0)));
check('the final: a perfect shooter wins it', t.champion.human === true && t.champion.scores[1] === 34);
const order = T.places(t);
check('places: 6 places, finalists first', order.length === 6 && order.slice(0, 3).every((c) => t.finalists.indexOf(c) >= 0));
check('places: the champion is 1st', order[0] === t.champion);

t = T.create({ humans: you, random: seeded(8) });
playOut(t, 0);
const youShooter = t.contestants.find((c) => c.human);
check('a round of 0 does not make the final', t.finalists.indexOf(youShooter) < 0 && t.done);
check('...and the AI shooters finish the contest without you', t.champion && !t.champion.human);

// The final goes lowest qualifier first, the round-1 leader last
t = T.create({ humans: you, random: seeded(9) });
let g = 0;
while (!T.roundOver(t) && g++ < 10) {
    const c = T.current(t);
    T.record(t, c, c.human ? { score: 20, made: 15, rack: [] } : T.simulate(t, c));
}
T.finishRound(t);
check('the final: the round-1 leader shoots last', t.round === 1 && t.order[2] === T.standings(t, 0)[0] && t.order[0] === T.standings(t, 0)[2]);

// ---------- Tiebreaks ----------
t = T.create({ humans: you, random: seeded(10) });
const [a, b] = t.contestants;
a.scores[0] = 18; a.makes[0] = 12;
b.scores[0] = 18; b.makes[0] = 14;
t.contestants.slice(2).forEach((c, i) => { c.scores[0] = 10 - i; c.makes[0] = 8; });
check('tiebreak: the same score goes to more makes', T.standings(t, 0)[0] === b && T.tiedWith(t, 0, b, a));
b.makes[0] = 12; a.coin = 0.9; b.coin = 0.1;
check('tiebreak: then a coin flip', T.standings(t, 0)[0] === a);

finish();

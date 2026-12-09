// Run with:  node tests/net.test.js
// Checks the parts of online play that need no network (net.js): room codes,
// names, and that messages from the other computer are checked before use.
const Net = require('../net.js');
const { check, finish } = require('./check.js');

// ---------- Room codes ----------
const codes = [];
for (let i = 0; i < 300; i++) codes.push(Net.makeCode());
check('codes: ' + Net.CODE_LENGTH + ' characters', codes.every((c) => c.length === Net.CODE_LENGTH));
check('codes: only letters and numbers that cannot be mixed up', codes.every((c) => /^[A-HJ-NP-Z2-9]+$/.test(c)) && !/[01OIL]/.test(Net.CODE_LETTERS));
check('codes: different each time', new Set(codes).size > 290);
check('codes: a code is valid', codes.every(Net.validCode));
check('codes: typing is forgiving (small letters, spaces, dashes)', Net.cleanCode(' ab-c d e ') === 'ABCDE');
check('codes: letters a code never has are dropped', Net.cleanCode('A0B1C') === 'ABC');
check('codes: at most ' + Net.CODE_LENGTH + ' characters', Net.cleanCode('ABCDEFGH') === 'ABCDE');
check('codes: too short is not valid', !Net.validCode('ABC') && !Net.validCode('') && !Net.validCode(null));
check('codes: small letters are not valid until cleaned', !Net.validCode('abcde') && Net.validCode(Net.cleanCode('abcde')));
check('codes: the room id includes the protocol, so two versions never meet', Net.peerId('ABCDE') === 'hoopshot3d-v' + Net.PROTOCOL + '-ABCDE');

// ---------- Names ----------
check('names: trimmed and tidied', Net.cleanName('  Big   Al ') === 'Big Al');
check('names: at most ' + Net.NAME_LENGTH + ' letters', Net.cleanName('Abcdefghijklmnopq').length === Net.NAME_LENGTH);
check('names: a blank name gets a stand-in', Net.cleanName('   ', 'Host') === 'Host' && Net.cleanName(null) === 'Player');

// ---------- Messages from the other computer ----------
const ok = (m) => Net.checkMessage(m) !== null;
check('messages: a hello is accepted', ok({ t: 'hello', name: 'Sam', protocol: 1, money: 3 }));
check('messages: a hello without the money spot is ignored (an older game)', !ok({ t: 'hello', name: 'Sam', protocol: 1 }));
check('messages: ping, pong, wave and bye are accepted', ok({ t: 'ping', at: 5 }) && ok({ t: 'pong', at: 5 }) && ok({ t: 'wave' }) && ok({ t: 'bye' }));
check('messages: an unknown type is ignored', !ok({ t: 'giveMeGold', amount: 9999 }));
check('messages: a missing field is ignored', !ok({ t: 'hello', name: 'Sam', money: 3 }) && !ok({ t: 'ping' }));
check('messages: a field of the wrong kind is ignored', !ok({ t: 'hello', name: 42, protocol: 1, money: 3 }) && !ok({ t: 'ping', at: 'soon' }));
check('messages: not-a-number is ignored', !ok({ t: 'ping', at: NaN }) && !ok({ t: 'ping', at: Infinity }));
check('messages: non-objects are ignored', !ok(null) && !ok('hello') && !ok(7) && !ok([{ t: 'wave' }]));
check('messages: an object without a type is ignored', !ok({ name: 'Sam' }));
check('messages: inherited names are not types', !ok({ t: 'toString' }) && !ok({ t: 'constructor' }));
check('messages: a huge message is ignored', !ok({ t: 'hello', name: 'x'.repeat(10000), protocol: 1, money: 3 }));

// ---------- Find a match ----------
check('matchmaking: 10 waiting spots, each its own id', Net.QUEUE_SLOTS === 10 && new Set([...Array(10).keys()].map(Net.queueId)).size === 10);
check('matchmaking: the spots include the protocol, so two versions never meet', Net.queueId(0) === 'hoopshot3d-v' + Net.PROTOCOL + '-queue-0');
check('matchmaking: a spot never looks like a room code', !Net.validCode(Net.queueId(3).slice(-5)) || Net.queueId(3) !== Net.peerId(Net.queueId(3).slice(-5)));
const names = [];
for (let i = 0; i < 300; i++) names.push(Net.makeOnlineName());
check('online names: two words, at most ' + Net.NAME_LENGTH + ' letters', names.every((n) => n.split(' ').length === 2 && n.length <= Net.NAME_LENGTH));
check('online names: plenty of different ones', new Set(names).size > 100);
check('online names: made only from the word lists', names.every((n) => Net.NAME_WORDS[0].includes(n.split(' ')[0]) && Net.NAME_WORDS[1].includes(n.split(' ')[1])));

// ---------- Match messages ----------
const start = { t: 'start', court: 'ymca', seed: 2176782335, home: 'host', moneyRackAt: 61.5, length: 120, difficulty: 'Hard' };
check('match: a start with the biggest seed is accepted', ok(start));
check('match: a shot is accepted', ok({ t: 'shot', id: 1, spot: 3, points: 2, pos: [0.1, 2.1, 5.2], vel: [0, 4.5, -6.1], wind: [0.3, 0, 0] }));
check('match: a shot with a broken position is ignored', !ok({ t: 'shot', id: 1, spot: 3, points: 2, pos: [0, 2], vel: [0, 4, -6], wind: [0, 0, 0] }) &&
    !ok({ t: 'shot', id: 1, spot: 3, points: 2, pos: [0, 'x', 5], vel: [0, 4, -6], wind: [0, 0, 0] }) &&
    !ok({ t: 'shot', id: 1, spot: 3, points: 2, pos: [0, 2, 5], vel: [0, 4, 1e9], wind: [0, 0, 0] }));
check('match: a result is accepted', ok({ t: 'result', id: 1, make: true, swish: false, bank: false, airball: false, points: 2, score: 14, streak: 3, best: 5 }));
check('match: a result with a made-up kind of make is ignored', !ok({ t: 'result', id: 1, make: 'yes', swish: false, bank: false, airball: false, points: 2, score: 14, streak: 3, best: 5 }));
check('modifiers: a reroll is accepted', ok({ t: 'reroll', n: 3, slot: 'buff2' }));
check('match: a start without the difficulty is ignored (an older game)', !ok(Object.assign({}, start, { difficulty: undefined })));
check('match: clock, done, overtime, end and rematch are accepted', ok({ t: 'clock', timeLeft: 88.2, overtime: false, fans: -0.4 }) &&
    ok({ t: 'done', score: 40 }) && ok({ t: 'overtime' }) && ok({ t: 'end', hostScore: 40, guestScore: 31 }) && ok({ t: 'rematch' }));
check('match: an absurd number is ignored', !ok({ t: 'done', score: 1e12 }));
check('picks: a pick and a choice are accepted', ok({ t: 'pick', n: 2 }) && ok({ t: 'chose', n: 2, slot: 'sabotage' }));
check('picks: a choice without its pick number is ignored', !ok({ t: 'chose', slot: 'buff' }));

finish();

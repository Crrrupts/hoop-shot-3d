// modifiers.js — match modifiers (the "third roll").
//
// Once per Quick Match or 2 Players game, a third reel spins next to the two
// power-up cards at one of the first four picks and lands on a modifier.
// There is no choice: the same modifier applies to both players for the rest
// of the game, and its name and effect stay on screen. It does nothing until
// it shows up. Never in the campaign.
//
// To add a modifier, add an object to LIST:
//   id     a short name used in code
//   name   shown on the reel and the HUD
//   text   one line saying what it does, shown on screen
//   start  (optional) function (game) { ... } run once when it shows up.
//          game is everything game.js exposes (Game.state, Game.player,
//          Game.SETTINGS, ...). game.js can also check Game.state.modifier.id
//          wherever a rule needs to change.

const Modifiers = (function () {

    // Justin's 10 modifiers (9 active) (docs/powerups-v2.md). Most are checked in game.js
    // with hasMod('id'); a few also have a start().
    const LIST = [
        { id: 'permanent', name: 'Permanent Power-ups',
          text: 'Every power-up lasts all game, even ones that ran out',
          start: (game) => game.makeAllPermanent() },
        { id: 'banknight', name: 'Bank Night',
          text: 'Bank shots are worth x2 points' },
        { id: 'legend',    name: 'Legend Night',
          text: 'Every pick is legendary' },
        { id: 'streak',    name: 'Streak',
          text: 'The longest streak of the game wins, not the score' },
        { id: 'nogreen',   name: 'No Green',
          text: 'No green windows for anyone' },
        { id: 'hotcrowd',  name: 'Hot Crowd',
          text: 'The fan meter moves twice as fast and counts twice as much' },
        { id: 'double',    name: 'Double',
          text: 'Every pick shows 4 cards and you take 2' },
        { id: 'crunch',    name: 'Crunch Time',
          text: 'Always 1 minute of overtime, with a free legendary at its start and at 30s' },
        { id: 'rightwrong', name: 'Right Is Wrong', off: true,   // turned off by Justin (12/10)
          text: 'Misses count as makes and makes count as misses' },
        { id: 'chance',    name: 'Take a Chance',
          text: 'Reroll a card: a higher rarity, or you lose it' }
    ];

    // Which of the first four picks the modifier shows up at (percent).
    // Most likely the 2nd pick. Justin: change these numbers freely (they must add up to 100).
    const SHOW_AT = [15, 50, 20, 15];       // pick 1, pick 2, pick 3, pick 4

    // Choose the pick number (1-4) the modifier will show up at. random() is 0..1.
    function rollShowAt(random) {
        let roll = random() * 100;
        for (let i = 0; i < SHOW_AT.length; i++) {
            if (roll < SHOW_AT[i]) return i + 1;
            roll -= SHOW_AT[i];
        }
        return SHOW_AT.length;
    }

    // Modifiers that can come up. A modifier marked off: true stays in the
    // list (its code still works, and tests can force it) but is never rolled.
    const ACTIVE = LIST.filter((m) => !m.off);

    // Choose the modifier itself (every active one is equally likely)
    function roll(random) {
        return ACTIVE[Math.floor(random() * ACTIVE.length)];
    }

    function byId(id) { return LIST.find((m) => m.id === id); }

    return { LIST, ACTIVE, SHOW_AT, rollShowAt, roll, byId };
})();

if (typeof module !== 'undefined') module.exports = Modifiers;

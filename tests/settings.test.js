// Run with:  node tests/settings.test.js
// Checks the saved settings (settings.js): the defaults, keeping values in
// range, saving and loading, moving the old Sound / Music boxes over, reset,
// and haptics.
const { check, finish } = require('./check.js');

// A pretend localStorage and navigator (Node has neither)
const store = {};
globalThis.localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
};
const buzzes = [];
// (newer Node has its own navigator, so replace it rather than assign)
Object.defineProperty(globalThis, 'navigator', { value: { vibrate: (p) => { buzzes.push(p); return true; } }, configurable: true, writable: true });

// An old save from before the Settings screen: sound off, music on
store['hoopshot3d-save'] = JSON.stringify({ gold: 10, sound: false, music: true });
const Settings = require('../settings.js');

// ---------- Moving the old boxes over ----------
check('old save: Sound off becomes 0% sound', Settings.get('sound') === 0);
check('old save: Music on stays 100%', Settings.get('music') === 100);
check('old save: everything else is the default', Settings.get('difficulty') === 2 && Settings.get('sensitivity') === 100 && Settings.get('haptics') === true);

// ---------- Defaults ----------
const D = Settings.DEFAULTS;
check('defaults: full volume, Medium, normal mouse, Shooter camera', D.music === 100 && D.sound === 100 && D.difficulty === 2 && D.sensitivity === 100 && D.camera === 0);
check('defaults: haptics and screen shake on, FPS off', D.haptics === true && D.shake === true && D.fps === false && D.hapticStrength === 100);

// ---------- Keeping values in range ----------
Settings.set('music', 150);
check('a volume over 100 is 100', Settings.get('music') === 100);
Settings.set('sound', -5);
check('a volume under 0 is 0 (off)', Settings.get('sound') === 0);
Settings.set('sensitivity', '72');
check('numbers from a slider are read and rounded to whole numbers', Settings.get('sensitivity') === 72);
Settings.set('sensitivity', 5);
check('sensitivity has a floor (the crosshair always moves)', Settings.get('sensitivity') === Settings.RANGES.sensitivity[0]);
Settings.set('difficulty', 7);
check('difficulty stays 1-3', Settings.get('difficulty') === 3);
Settings.set('camera', 'orbit');
check('a broken value gets the default', Settings.get('camera') === 0);
Settings.set('shake', 'no');
check('a switch only takes true or false', Settings.get('shake') === true);
Settings.set('nonsense', 3);
check('an unknown setting is ignored', Settings.get('nonsense') === undefined);

// ---------- Saving and loading ----------
Settings.set('music', 40);
Settings.set('fps', true);
Settings.set('camera', 2);
const saved = JSON.parse(store['hoopshot3d-settings']);
check('settings are saved apart from progress', saved.music === 40 && saved.fps === true && JSON.parse(store['hoopshot3d-save']).gold === 10);
Settings.set('music', 90);
store['hoopshot3d-settings'] = JSON.stringify(Object.assign(saved, { sound: 'loud', sensitivity: 999 }));
Settings.load();
check('loading brings back the saved values', Settings.get('music') === 40 && Settings.get('fps') === true && Settings.get('camera') === 2);
check('loading fixes broken or out-of-range values', Settings.get('sound') === D.sound && Settings.get('sensitivity') === 200);
check('a saved settings file wins over the old Sound box', Settings.get('sound') !== 0);

// ---------- Change listeners ----------
const heard = [];
Settings.onChange((name, value) => heard.push(name + '=' + value));
Settings.set('sound', 55);
Settings.set('sound', 55);
check('a change is announced once (setting the same value again is quiet)', heard.join() === 'sound=55');

// ---------- Reset ----------
heard.length = 0;
Settings.reset();
check('reset puts every default back', Object.keys(D).every((k) => Settings.get(k) === D[k]));
check('reset announces what changed', heard.includes('sound=100') && heard.includes('fps=false') && heard.includes('camera=0'));
check('reset is saved', JSON.parse(store['hoopshot3d-settings']).music === 100);

// ---------- Haptics ----------
buzzes.length = 0;
Settings.vibrate(40);
check('haptics: a buzz at full strength', buzzes[0] === 40);
Settings.set('hapticStrength', 50);
Settings.vibrate([30, 60, 30]);
check('haptics: half strength halves the buzzes, not the gaps', JSON.stringify(buzzes[1]) === '[15,60,15]');
Settings.set('haptics', false);
check('haptics off: no buzz', Settings.vibrate(40) === false && buzzes.length === 2);
Settings.set('haptics', true);
delete globalThis.navigator.vibrate;
check('a device that cannot vibrate is fine', Settings.vibrate(40) === false);

finish();

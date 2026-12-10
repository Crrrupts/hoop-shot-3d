// ---------- State ----------
let charging = false;
let power = 0;

// Power comes from how long the key has been held, measured with the
// browser's clock, not counted up frame by frame. So holding for the same
// time always gives the same power, even if the game drops frames.
function chargedPower(start, rate, now) {
    return Math.max(0, Math.min(100, (now - start) / 1000 * rate));
}
// Slow Green power-up: inside the green zone the meter moves slower.
// window.meterSlow(which) (main.js) gives { lo, hi, factor } or null. While it
// is on, the power is added up a few milliseconds at a time instead.
function slowStep(p, ms, rate, slow) {
    for (let t = 0; t < ms; t += 4) {
        const step = Math.min(4, ms - t) / 1000 * rate;
        p += slow && p >= slow.lo && p <= slow.hi ? step * slow.factor : step;
    }
    return Math.min(100, p);
}
function meterSlowFor(which) {
    return typeof window.meterSlow === 'function' ? window.meterSlow(which) : null;
}
// One player's charge, moved on to time `now` (ms). c = { power, start, rate, at, stepped }
function advanceCharge(c, which, now) {
    const slow = meterSlowFor(which);
    if (c.stepped) c.power = slowStep(c.power, now - c.at, c.rate, slow);
    else {
        c.power = chargedPower(c.start, c.rate, now);
        if (slow) c.stepped = true;             // from here on, add it up step by step
    }
    c.at = now;
    return c.power;
}
const charge1 = { power: 0, start: 0, rate: 0, at: 0, stepped: false, autoAt: 0 };
const charge2 = { power: 0, start: 0, rate: 0, at: 0, stepped: false, autoAt: 0 };
// which = 0 for you, 1 for Player 2
function beginCharge(c, which, start, rate) {
    c.power = 0; c.start = start; c.at = start; c.rate = rate; c.stepped = false;
    // Auto Release sabotage: the meter lets go by itself somewhere from 25% to 100%
    c.autoAt = meterModsFor(which).autoRelease ? 25 + Math.random() * 75 : 0;
}
// Freeze Out and Auto Release (window.meterMods in main.js)
function meterModsFor(which) {
    return (typeof window.meterMods === 'function' && window.meterMods(which)) || {};
}
// What the meter bar shows while charging: nothing moves under Freeze Out
function shownPower(which, p) {
    return meterModsFor(which).frozen ? 0 : p;
}
let lastTime = 0;

// Aim: -1 (left/down) to 1 (right/up), 0 = center
let aimX = 0;
let aimY = 0;

// Shooting spots
const TOTAL_SPOTS = 5;
let currentSpot = 3;                    // start at the top of the key (the easiest shot)

// Cameras
const CAMERAS = ['Shooter', 'Ball Follow', 'Orbit'];
let currentCamera = 0;

// Difficulty (1 = Easy, 2 = Medium, 3 = Hard)
// These numbers are starting values, we tune them later.
// Harder = faster meter, a smaller green window and a stronger rival (see RIVALS in game.js).
// Easy also shows the golden aim dot.
// The moving hoop is a power-up, not part of Hard.
const DIFFICULTY_SETTINGS = {
    // chargeSpeed = how fast the power meter fills, in percent per second
    // greenSize = how wide the meter's green window is, times normal
    1: { name: 'Easy',   chargeSpeed: 60,  greenSize: 1.3 },
    2: { name: 'Medium', chargeSpeed: 80,  greenSize: 1 },
    3: { name: 'Hard',   chargeSpeed: 110, greenSize: 0.75 }
};
let difficulty = 2;

const GAME_SECONDS = 120;
const gameCanvas = document.getElementById('game-canvas');
const diffSlider = document.getElementById('difficulty-slider');

// Game code can call this to read the current settings
function getDifficultySettings() {
    return DIFFICULTY_SETTINGS[difficulty];
}

// ---------- Keyboard ----------
document.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
        e.preventDefault();
        // only charge while a game is running (not in menus or a power-up pick)
        // (not while the match menu is open online, where the match goes on)
        const playing = typeof Game === 'undefined' || (Game.state.mode === 'playing' && !(window.matchMenuOpen && window.matchMenuOpen()));
        if (!e.repeat && playing) {
            charging = true;
            // game.js sets chargeSpeedScale for the Steady Hands and Fast Meter power-ups
            beginCharge(charge1, 0, e.timeStamp, getDifficultySettings().chargeSpeed * (window.chargeSpeedScale || 1));
        }
    }

    // A = previous spot, D = next spot (wraps around). Only in the sandbox:
    // in a match the game moves you on after 5 shots from each spot.
    const freeSpots = typeof Game === 'undefined' || Game.state.freeSpots;
    if (!e.repeat && freeSpots && e.code === 'KeyA') changeSpot(-1);
    if (!e.repeat && freeSpots && e.code === 'KeyD') changeSpot(1);

    // C = next camera
    if (!e.repeat && e.code === 'KeyC') switchCamera();

    // R = restart
    if (!e.repeat && e.code === 'KeyR') restartGame();
});

document.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
        if (!charging) return;          // Space was not charging a shot
        release1(advanceCharge(charge1, 0, e.timeStamp));      // exactly how long it was held
    }
});
// Let go of the shot (Space released, or Auto Release)
function release1(p) {
    charging = false;
    // Hand the shot to the game code (game.js)
    if (typeof window.onShoot === 'function') window.onShoot(p, aimX, aimY);
    power = 0;
    updatePowerMeter(power);
}

// ---------- Spots ----------
function changeSpot(direction) {
    currentSpot += direction;
    if (currentSpot > TOTAL_SPOTS) currentSpot = 1;
    if (currentSpot < 1) currentSpot = TOTAL_SPOTS;
}

// ---------- Cameras ----------
function switchCamera() {
    currentCamera = (currentCamera + 1) % CAMERAS.length;
    updateCamera(CAMERAS[currentCamera]);
}

// ---------- Difficulty ----------
diffSlider.addEventListener('input', (e) => {
    difficulty = Number(e.target.value);
    diffSlider.blur(); // so Space and A/D keep working after using the slider
});

// The daily challenge and challenge codes play on a fixed difficulty: set the
// slider to it and lock it for the match. null puts back the player's own choice.
let ownDifficulty = null;           // the slider value before it was fixed
function setFixedDifficulty(name) {
    if (name) {
        const key = Object.keys(DIFFICULTY_SETTINGS).find((k) => DIFFICULTY_SETTINGS[k].name === name);
        if (!key) return;
        if (ownDifficulty === null) ownDifficulty = difficulty;
        showDifficulty(Number(key));
        diffSlider.disabled = true;
    } else if (ownDifficulty !== null) {
        showDifficulty(ownDifficulty);
        ownDifficulty = null;
        diffSlider.disabled = false;
    }
}
function showDifficulty(value) {
    difficulty = value;
    diffSlider.value = value;
    diffSlider.dispatchEvent(new Event('input'));      // ui.js updates the label
    diffSlider.blur();
}

// ---------- Restart ----------
function restartGame() {
    // Input state
    charging = false;
    power = 0;
    currentSpot = 3;
    currentCamera = 0;
    charging2 = false;
    power2 = 0;
    aim2X = 0;
    aim2Y = 0;

    // HUD
    updateScore(0);
    updateStreak(0);
    updateTime(GAME_SECONDS);
    updateCamera(CAMERAS[currentCamera]);
    updatePowerMeter(0);

    // Let the game code (Justin's) reset ball, score and timer too
    if (typeof window.onRestart === 'function') window.onRestart();

}

// ---------- Aiming with a crosshair ----------
// Each player has a crosshair on the screen (canvas pixels). Putting it on
// the rim is perfect aim; main.js turns its position into aimX / aimY.
// After a shot it jumps to a new place near the rim (main.js), so you aim again.
// Player 1 moves it with the mouse, Player 2 with the arrow keys.
const crosshairs = [{ x: 400, y: 300 }, { x: 600, y: 300 }];

// The part of the canvas a player sees: everything, or one half in two-player
function viewRect(index) {
    const two = typeof Game !== 'undefined' && Game.state.twoPlayer;
    const w = Layout.WIDTH, h = Layout.HEIGHT;          // stage pixels, whatever the window size
    if (!two) return { x: 0, y: 0, width: w, height: h };
    return { x: index === 0 ? 0 : w / 2, y: 0, width: w / 2, height: h };
}
function keepCrosshairInView(index) {
    const r = viewRect(index), c = crosshairs[index];
    c.x = Math.max(r.x + 8, Math.min(r.x + r.width - 8, c.x));
    c.y = Math.max(r.y + 8, Math.min(r.y + r.height - 8, c.y));
}

// Move a crosshair to a new place (main.js does this after every shot)
function moveCrosshair(index, x, y) {
    crosshairs[index].x = x;
    crosshairs[index].y = y;
    keepCrosshairInView(index);
    if (index === 0) {
        // remember how far the crosshair now is from the real mouse pointer
        drift.x = crosshairs[0].x - mouseSpot.x;
        drift.y = crosshairs[0].y - mouseSpot.y;
        const far = Math.hypot(drift.x, drift.y);
        if (far > MAX_DRIFT) { drift.x *= MAX_DRIFT / far; drift.y *= MAX_DRIFT / far; }
        if (!pointerLocked()) { crosshairs[0].x = mouseSpot.x + drift.x; crosshairs[0].y = mouseSpot.y + drift.y; keepCrosshairInView(0); }
    }
}

// Player 1's mouse. There are two ways it can drive the crosshair:
//
// 1. Pointer lock (the normal way). The browser hides the pointer and keeps
//    it inside the game, and tells us only how far the mouse moved. The
//    pointer can never leave the game or hit the edge of the screen.
//    Press Esc to get the mouse back.
//
// 2. No lock (the browser refused, or you pressed Esc). The crosshair sits at
//    the mouse pointer plus a "drift". A jump after a shot sets the drift, and
//    it stays until the next jump, so the crosshair does not slide back to the
//    pointer by itself. It is kept to MAX_DRIFT pixels, so the pointer can
//    always bring the crosshair anywhere in the view.
const mouseSpot = { x: 400, y: 300 };       // where the real pointer is, in canvas pixels
const drift = { x: 0, y: 0 };               // crosshair minus pointer (only used without the lock)
let wantLock = false;                       // lock again at the next key or click (after a pick)
let lockAskedAt = -1e9;                     // when the lock was last asked for (ms)
const MAX_DRIFT = 180;                      // the most the crosshair can be from the pointer (no lock)
const MAX_JUMP = 400;                       // a movement bigger than this (screen pixels) in one event is a glitch

function pointerLocked() {
    return document.pointerLockElement === gameCanvas;
}
function lockPointer() {
    if (pointerLocked() || !gameCanvas.requestPointerLock) return;
    lockAskedAt = performance.now();
    try {
        const asked = gameCanvas.requestPointerLock();
        if (asked && asked.catch) asked.catch(() => {});       // refused: we carry on without the lock
    } catch (e) { /* refused */ }
}
function unlockPointer() {
    if (pointerLocked()) document.exitPointerLock();
}

// Reverse sabotage: moving the mouse (or arrows) moves the crosshair the other
// way. Slow Motion: it moves at half speed. Returns the factor for movement.
function aimMove(which) {
    const mods = meterModsFor(which);
    return (mods.reverse ? -1 : 1) * (mods.aimSpeed === undefined ? 1 : mods.aimSpeed);
}
// Without the pointer lock the crosshair follows the pointer, so under
// Reverse it is mirrored across the middle of the view instead.
function mirrorIfReversed() {
    if (!meterModsFor(0).reverse) return;
    const r = viewRect(0);
    crosshairs[0].x = 2 * (r.x + r.width / 2) - crosshairs[0].x;
    crosshairs[0].y = 2 * (r.y + r.height / 2) - crosshairs[0].y;
}

document.addEventListener('mousemove', (e) => {
    if (typeof Camera !== 'undefined' && Camera.looking()) return;      // HORSE: dragging to look around, not aiming
    const rect = gameCanvas.getBoundingClientRect();
    // The stage may be scaled up or down to fit the window. Mouse movement is
    // in screen pixels, so divide by the scale to move the crosshair the same
    // distance on screen as the mouse moved.
    const scale = Layout.scale();
    if (pointerLocked()) {
        if (typeof Game === 'undefined' || Game.state.mode !== 'playing') return;
        // Skip any single jump no hand could make (a browser glitch).
        if (Math.abs(e.movementX) > MAX_JUMP || Math.abs(e.movementY) > MAX_JUMP) return;
        // Reverse turns the mouse around; Slow Motion makes it slower; the
        // Mouse sensitivity setting scales it (settings.js)
        const move = aimMove(0) * (typeof Settings !== 'undefined' ? Settings.get('sensitivity') / 100 : 1);
        crosshairs[0].x += e.movementX / scale * move;
        crosshairs[0].y += e.movementY / scale * move;
    } else {
        // While the lock is being set up, the browser reports the hidden
        // pointer at the top-left corner (0, 0). Ignore positions for a moment
        // so the crosshair does not jump into the corner.
        if (performance.now() - lockAskedAt < 500) return;
        mouseSpot.x = (e.clientX - rect.left) / scale;
        mouseSpot.y = (e.clientY - rect.top) / scale;
        crosshairs[0].x = mouseSpot.x + drift.x;
        crosshairs[0].y = mouseSpot.y + drift.y;
        mirrorIfReversed();
    }
    keepCrosshairInView(0);
});

// Clicking the game locks the pointer. A match also locks it when it starts
// (main.js), except in the sandbox, where you need the mouse for the panel.
gameCanvas.addEventListener('mousedown', () => {
    if (typeof Game !== 'undefined' && Game.state.mode === 'playing' && !Game.state.contestAI) lockPointer();
});
// After a power-up pick the lock comes back at your next key press
document.addEventListener('keydown', () => {
    if (wantLock && typeof Game !== 'undefined' && Game.state.mode === 'playing' && !Game.state.contestAI) { wantLock = false; lockPointer(); }
});
// When the lock ends, carry on from where the crosshair is
document.addEventListener('pointerlockchange', () => {
    if (!pointerLocked()) { drift.x = 0; drift.y = 0; mouseSpot.x = crosshairs[0].x; mouseSpot.y = crosshairs[0].y; }
});

// ---------- Loop ----------
function inputLoop(time) {
    const dt = (time - lastTime) / 1000;
    lastTime = time;

    // Free the mouse whenever a match is not being played (menus, power-up picks, results)
    const playing = typeof Game !== 'undefined' && Game.state.mode === 'playing';
    if (!playing && pointerLocked()) { unlockPointer(); wantLock = true; }
    // Without the lock, the crosshair keeps its place by the real pointer
    // (moving with the pointer even when the mouse is still, e.g. after a jump)
    if (!pointerLocked() && (drift.x || drift.y)) {
        crosshairs[0].x = mouseSpot.x + drift.x;
        crosshairs[0].y = mouseSpot.y + drift.y;
        mirrorIfReversed();
        keepCrosshairInView(0);
    }

    if (charging) {
        power = advanceCharge(charge1, 0, performance.now());
        if (charge1.autoAt && power >= charge1.autoAt) release1(power);      // Auto Release
        else updatePowerMeter(shownPower(0, power));
    }
    requestAnimationFrame(inputLoop);
}
requestAnimationFrame(inputLoop);

// ---------- Player 2 (two-player mode, same keyboard) ----------
// Arrow keys: move the crosshair | hold Enter: power, release to shoot
let charging2 = false;
let power2 = 0;
let aim2X = 0;                  // -1..1 like aimX / aimY (set by main.js from Player 2's crosshair)
let aim2Y = 0;
const AIM2_SPEED = 260;         // how fast the arrow keys move Player 2's crosshair (pixels per second)
const held2 = { ArrowLeft: false, ArrowRight: false, ArrowUp: false, ArrowDown: false };

function twoPlayerPlaying() {
    return typeof Game !== 'undefined' && Game.state.twoPlayer && Game.state.mode === 'playing';
}

document.addEventListener('keydown', (e) => {
    if (typeof Game === 'undefined' || !Game.state.twoPlayer) return;
    if (e.code in held2 || e.code === 'Enter') e.preventDefault();      // no page scrolling or button presses
    if (!twoPlayerPlaying()) return;
    if (e.code in held2) held2[e.code] = true;
    if (e.code === 'Enter' && !e.repeat) {
        charging2 = true;
        beginCharge(charge2, 1, e.timeStamp, getDifficultySettings().chargeSpeed * (window.chargeSpeedScale2 || 1));
    }
});

document.addEventListener('keyup', (e) => {
    if (e.code in held2) held2[e.code] = false;
    if (e.code === 'Enter') {
        if (!charging2) return;
        release2(advanceCharge(charge2, 1, e.timeStamp));
    }
});
function release2(p) {
    charging2 = false;
    if (typeof window.onShoot2 === 'function') window.onShoot2(p, aim2X, aim2Y);
    power2 = 0;
    updatePowerMeter2(power2);
}


let lastTime2 = 0;
function inputLoop2(time) {
    const dt = Math.min((time - lastTime2) / 1000, 0.1);
    lastTime2 = time;
    if (twoPlayerPlaying()) {
        // arrow keys slide Player 2's crosshair
        const move = aimMove(1);       // (Reverse, Slow Motion)
        crosshairs[1].x += ((held2.ArrowRight ? 1 : 0) - (held2.ArrowLeft ? 1 : 0)) * AIM2_SPEED * move * dt;
        crosshairs[1].y += ((held2.ArrowDown ? 1 : 0) - (held2.ArrowUp ? 1 : 0)) * AIM2_SPEED * move * dt;
        keepCrosshairInView(1);
        if (charging2) {
            power2 = advanceCharge(charge2, 1, performance.now());
            if (charge2.autoAt && power2 >= charge2.autoAt) release2(power2);      // Auto Release
            else updatePowerMeter2(shownPower(1, power2));
        }
    }
    requestAnimationFrame(inputLoop2);
}
requestAnimationFrame(inputLoop2);

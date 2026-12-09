// settings.js — the Settings screen (the basketball button, top right) and
// the saved settings: music and sound volume, difficulty, mouse sensitivity,
// starting camera, haptics, screen shake, the FPS counter and fullscreen.
//
// Settings are saved on this computer apart from your progress (cards.js),
// so resetting one never clears the other. The rest of the game reads them
// with Settings.get(name); a change is applied at once.
//
// The first part (the values) also runs in Node for the tests; the second
// part (the screen) only runs in the browser.

const Settings = (function () {
    const SAVE_KEY = 'hoopshot3d-settings';
    const DEFAULTS = {
        music: 100,             // background music volume, 0-100 (%)
        sound: 100,             // sound effects volume, 0-100 (%)
        difficulty: 2,          // 1 Easy, 2 Medium, 3 Hard (input.js DIFFICULTY_SETTINGS)
        sensitivity: 100,       // how far the crosshair moves for a mouse move, 25-200 (%)
        camera: 0,              // the camera each match starts with: 0 Shooter, 1 Ball Follow, 2 Orbit
        haptics: true,          // vibrate on makes, sabotages and the buzzer (on devices that can)
        hapticStrength: 100,    // 25-100 (%)
        shake: true,            // the small camera shake when you score
        fps: false              // a frames-per-second counter in the corner
    };
    // the allowed range of each number
    const RANGES = { music: [0, 100], sound: [0, 100], difficulty: [1, 3], sensitivity: [25, 200], camera: [0, 2], hapticStrength: [25, 100] };

    let values = Object.assign({}, DEFAULTS);
    const listeners = [];

    // Keep a value inside its range and of the right kind; anything broken gets the default
    function clean(name, value) {
        const fallback = DEFAULTS[name];
        if (typeof fallback === 'boolean') return typeof value === 'boolean' ? value : fallback;
        const n = Number(value);
        if (!isFinite(n)) return fallback;
        const range = RANGES[name];
        return Math.round(Math.max(range[0], Math.min(range[1], n)));
    }

    function load() {
        let saved = null;
        try { saved = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { /* no storage */ }
        if (!saved) {
            // Before this screen, Sound and Music were two on/off boxes kept with your progress
            try {
                const old = JSON.parse(localStorage.getItem('hoopshot3d-save') || 'null');
                if (old) saved = { sound: old.sound === false ? 0 : 100, music: old.music === false ? 0 : 100 };
            } catch (e) { /* ignore */ }
        }
        values = Object.assign({}, DEFAULTS);
        for (const name of Object.keys(DEFAULTS)) {
            if (saved && name in saved) values[name] = clean(name, saved[name]);
        }
    }
    function store() {
        try { localStorage.setItem(SAVE_KEY, JSON.stringify(values)); } catch (e) { /* ignore */ }
    }

    function get(name) { return values[name]; }
    function set(name, value) {
        if (!(name in DEFAULTS)) return;
        const before = values[name];
        values[name] = clean(name, value);
        store();
        if (values[name] !== before) listeners.forEach((fn) => fn(name, values[name]));
    }
    function reset() {
        const before = values;
        values = Object.assign({}, DEFAULTS);
        store();
        for (const name of Object.keys(DEFAULTS)) {
            if (values[name] !== before[name]) listeners.forEach((fn) => fn(name, values[name]));
        }
    }
    function onChange(fn) { listeners.push(fn); }

    // Haptics: a buzz of about this many milliseconds (or a pattern), scaled by
    // the strength. Phones and tablets that can vibrate do; most laptops can't.
    function vibrate(pattern) {
        if (!values.haptics || typeof navigator === 'undefined' || !navigator.vibrate) return false;
        const k = values.hapticStrength / 100;
        const scaled = [].concat(pattern).map((ms, i) => i % 2 === 0 ? Math.max(5, Math.round(ms * k)) : ms);   // buzzes scale, gaps stay
        try { return navigator.vibrate(scaled.length === 1 ? scaled[0] : scaled); } catch (e) { return false; }
    }

    load();
    const logic = { DEFAULTS, RANGES, get, set, reset, onChange, clean, load, vibrate, all: () => Object.assign({}, values) };
    if (typeof document === 'undefined') return logic;

    // ================= The Settings screen (browser only) =================
    const $ = (id) => document.getElementById(id);
    const overlay = $('settings-overlay');
    const ball = $('settings-btn');
    let cameFromPause = false;

    // ---------- Apply each setting to the game ----------
    function applyAudio() {
        GameAudio.setVolume(values.sound / 100);
        GameAudio.setMusicVolume(values.music / 100);
    }
    function applyDifficulty() {
        // input.js and ui.js listen to the slider (it also stays locked during a daily challenge)
        const slider = $('difficulty-slider');
        if (Number(slider.value) !== values.difficulty && !slider.disabled) {
            slider.value = values.difficulty;
            slider.dispatchEvent(new Event('input'));
        }
    }
    function applyCamera() {
        currentCamera = values.camera;
        updateCamera(CAMERAS[currentCamera]);
    }
    function applyFps() {
        document.body.classList.toggle('show-fps', values.fps);
    }
    applyAudio();
    applyDifficulty();
    applyCamera();
    applyFps();
    onChange((name) => {
        if (name === 'sound' || name === 'music') applyAudio();
        if (name === 'difficulty') applyDifficulty();
        if (name === 'camera') applyCamera();
        if (name === 'fps') applyFps();
        if (name === 'haptics' || name === 'hapticStrength') vibrate(40);       // feel the new strength
        fill();
    });

    // Moving the difficulty slider saves the choice. Only a person moving it
    // counts (isTrusted): a daily challenge sets it from code for one match and
    // puts it back after, and that is not saved.
    $('difficulty-slider').addEventListener('input', (e) => {
        if (e.isTrusted && Number(e.target.value) !== values.difficulty) set('difficulty', e.target.value);
    });

    // Each match starts on your chosen camera (C still changes it during play)
    Game.on((name, data) => {
        if (name === 'start') applyCamera();
        // ---------- Haptics ----------
        const you = Game.player;
        if (name === 'basket' && data.shooter === you) vibrate(data.swish ? 45 : 25);
        if (name === 'powerup' && data.target === you && data.user !== you) vibrate([30, 60, 30]);   // a sabotage hits you
        if (name === 'buzzer') vibrate(120);
        if (name === 'gameover' && data.result === 'win') vibrate([60, 80, 60, 80, 140]);
    });

    // ---------- The screen ----------
    // Show the numbers and switches as they are now
    function fill() {
        for (const input of overlay.querySelectorAll('[data-setting]')) {
            const name = input.dataset.setting;
            if (input.type === 'checkbox') input.checked = values[name];
            else input.value = values[name];
            const out = overlay.querySelector(`[data-shows="${name}"]`);
            if (out) out.textContent = values[name] === 0 && (name === 'music' || name === 'sound') ? 'Off' : values[name] + '%';
        }
        $('set-strength-row').classList.toggle('off', !values.haptics);
        $('set-strength').disabled = !values.haptics;
    }
    for (const input of overlay.querySelectorAll('[data-setting]')) {
        const save = () => set(input.dataset.setting, input.type === 'checkbox' ? input.checked : input.value);
        input.addEventListener('input', save);
        input.addEventListener('change', save);
    }

    function open(fromPause) {
        cameFromPause = !!fromPause;
        fill();
        // the difficulty is chosen between matches (and a daily challenge fixes it)
        const mode = Game.state.mode, inMatch = mode === 'paused' || mode === 'playing';
        const slider = $('difficulty-slider');
        $('set-diff-note').textContent = slider.disabled ? 'Set for this match (a challenge, or the host of an online match).'
            : inMatch ? 'You can change it between matches.' : 'Harder: a faster meter, a smaller green window, a better rival.';
        if (inMatch && !slider.disabled) { slider.disabled = true; slider.dataset.lockedHere = '1'; }
        if (fromPause) $('pause-overlay').style.display = 'none';
        overlay.style.display = 'flex';
        $('settings-done').focus();
    }
    function close() {
        overlay.style.display = 'none';
        const slider = $('difficulty-slider');
        if (slider.dataset.lockedHere) { slider.disabled = false; delete slider.dataset.lockedHere; applyDifficulty(); }     // (a Reset during the match)
        if (document.activeElement) document.activeElement.blur();      // keep Space for shooting
        if (cameFromPause && inMatchMenu()) $('pause-overlay').style.display = 'flex';
        cameFromPause = false;
    }
    function isOpen() { return overlay.style.display === 'flex'; }
    // Opened from the pause menu, and that menu is still there to go back to
    // (online the match menu does not pause: the match goes on)
    function inMatchMenu() {
        return Game.state.mode === 'paused' || (!!Game.state.online && Game.state.mode === 'playing' && !!window.matchMenuOpen && window.matchMenuOpen());
    }

    ball.addEventListener('click', (e) => { e.currentTarget.blur(); open(false); });
    $('pause-settings').addEventListener('click', (e) => { e.target.blur(); open(true); });
    $('settings-done').addEventListener('click', close);
    $('settings-reset').addEventListener('click', () => {
        const slider = $('difficulty-slider'), locked = slider.disabled;
        reset();
        if (locked) fill();          // (the difficulty saved is Medium; the slider shows it next time)
    });
    // While the screen is open the game's keys (R, C, Space ...) do nothing.
    // Esc closes it (and only that: it does not also resume a paused match).
    document.addEventListener('keydown', (e) => {
        if (!isOpen()) return;
        e.stopImmediatePropagation();
        if (e.code === 'Escape' || e.code === 'KeyP') { e.preventDefault(); close(); }
    }, true);

    // The basketball shows on the menus; during a match the Menu button opens Settings instead
    setInterval(() => {
        const m = Game.state.mode;
        ball.style.display = (m === 'menu' || m === 'gameover') && !isOpen() ? 'block' : 'none';
        if (isOpen() && cameFromPause && !inMatchMenu()) close();       // the match ended or was left
    }, 150);

    return Object.assign(logic, { open, close, isOpen });
})();

if (typeof module !== 'undefined') module.exports = Settings;

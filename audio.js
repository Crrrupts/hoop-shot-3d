// audio.js — every sound in the game.
//
// The rest of the game only ever calls  window.playSound(name, detail).
// Each sound is made in code with the Web Audio API (beeps, thumps and
// filtered noise), so the game needs no sound files. These are placeholders:
// a real file listed in sounds/list.js replaces the sound with the same name.
//
// Browsers only allow sound after the first key press or click, so the
// audio starts up at the player's first input.

const GameAudio = (function () {

    let context = null;             // the Web Audio "sound card", made at the first sound
    let master = null;              // volume control everything passes through
    let muted = false;
    let volume = 1;                 // the Sound effects setting, 0-1 (settings.js)
    const LOUDNESS = 0.5;           // the master level at 100%
    // Ears hear loudness on a log scale, so a slider that scaled the sound in a
    // straight line hardly seemed to change it until near the bottom. Squaring
    // the slider makes 50% about a quarter as loud (-12 dB) and 10% about -40 dB.
    const curve = (v) => v * v;
    const files = {};               // name -> the decoded sound files for it (when the team supplies them)
    const lastPlayed = {};          // name -> when it last played (to skip pile-ups)
    let played = 0;                 // how many sounds have started (used by the tests)

    function start() {
        if (context) return true;
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return false;
        context = new AudioContext();
        master = context.createGain();
        master.gain.value = muted ? 0 : LOUDNESS * curve(volume);
        master.connect(context.destination);
        makeNoise();
        loadFiles();
        return true;
    }
    // Setting up sound takes a moment, so it happens at the player's first key
    // press or click (usually in the menu), not in the middle of the first shot.
    function warmUp() {
        start();
        if (context && context.state === 'suspended') context.resume();
        window.removeEventListener('pointerdown', warmUp, true);
        window.removeEventListener('keydown', warmUp, true);
    }
    window.addEventListener('pointerdown', warmUp, true);
    window.addEventListener('keydown', warmUp, true);

    // ---------- Building blocks ----------
    // A note: a wave at a pitch that can slide, fading out.
    //   type 'sine' (soft), 'triangle', 'square' (buzzy) or 'sawtooth' (harsh)
    function tone(type, from, to, seconds, volume, delay) {
        const t = context.currentTime + (delay || 0);
        const wave = context.createOscillator(), level = context.createGain();
        wave.type = type;
        wave.frequency.setValueAtTime(from, t);
        if (to !== from) wave.frequency.exponentialRampToValueAtTime(to, t + seconds);
        level.gain.setValueAtTime(volume, t);
        level.gain.exponentialRampToValueAtTime(0.001, t + seconds);
        wave.connect(level);
        level.connect(master);
        wave.start(t);
        wave.stop(t + seconds + 0.02);
    }

    // A burst of hiss (random noise) through a filter: whooshes, crowds, nets.
    //   filter 'lowpass' (dull), 'highpass' (airy) or 'bandpass' (hollow, voice-like)
    //   swell = seconds to fade in before fading out (0 = starts at full)
    let noiseBuffer = null;
    function makeNoise() {                      // two seconds of random hiss, made once
        noiseBuffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    function noise(filter, from, to, seconds, volume, swell, delay) {
        if (!noiseBuffer) makeNoise();
        const t = context.currentTime + (delay || 0);
        const source = context.createBufferSource(), shape = context.createBiquadFilter(), level = context.createGain();
        source.buffer = noiseBuffer;
        source.loop = true;
        shape.type = filter;
        shape.frequency.setValueAtTime(from, t);
        if (to !== from) shape.frequency.exponentialRampToValueAtTime(to, t + seconds);
        if (swell) {
            level.gain.setValueAtTime(0.001, t);
            level.gain.exponentialRampToValueAtTime(volume, t + swell);
        } else {
            level.gain.setValueAtTime(volume, t);
        }
        level.gain.exponentialRampToValueAtTime(0.001, t + seconds);
        source.connect(shape);
        shape.connect(level);
        level.connect(master);
        source.start(t, Math.random());
        source.stop(t + seconds + 0.02);
    }

    // ---------- The sounds ----------
    // One recipe per name. detail is whatever the game passed along.
    const SOUNDS = {
        // the menus: a crisp click when you press a button (d.back: a lower click for Back)
        click:  (d) => {
            const pitch = d && d.back ? 0.75 : 1;
            tone('sine', 1900 * pitch, 700 * pitch, 0.05, 0.22);              // the bright "tick"
            tone('triangle', 260 * pitch, 140 * pitch, 0.07, 0.25);           // a soft thump under it
            noise('highpass', 4000, 3000, 0.025, 0.12);                        // a tiny snap at the start
        },
        // the ball
        shoot:  () => noise('bandpass', 500, 1500, 0.16, 0.25, 0.05),                          // whoosh off the hands
        swish:  () => noise('highpass', 2500, 5000, 0.28, 0.4, 0.02),                          // the net, on every make
        rim:    () => { tone('square', 620, 600, 0.18, 0.12); tone('triangle', 930, 900, 0.22, 0.12); },    // clank
        board:  () => { tone('sine', 120, 70, 0.16, 0.5); noise('lowpass', 400, 200, 0.08, 0.2); },        // thud
        floor:  () => tone('sine', 160, 60, 0.13, 0.5),                                        // bounce
        pole:   () => tone('triangle', 300, 260, 0.2, 0.2),
        // streaks and the clock
        chime:  (d) => {                                                                       // rises with the streak
            const step = Math.min((d && d.streak) || 1, 12);
            const pitch = 523 * Math.pow(2, (step - 1) * 2 / 12);
            tone('sine', pitch, pitch, 0.35, 0.3);
            tone('triangle', pitch * 2, pitch * 2, 0.2, 0.1);
        },
        fire:   () => noise('lowpass', 300, 1800, 0.5, 0.45, 0.25),                            // catching fire
        hiss:   () => noise('highpass', 5000, 2500, 0.5, 0.3),                                 // the fire goes out
        // last 10 seconds: a wall clock, tick ... tock (d.tock: the lower one of the pair)
        tick:   (d) => {
            const tock = d && d.tock;
            noise('bandpass', tock ? 2300 : 3200, tock ? 2000 : 2800, 0.03, 0.6);         // the escapement's click
            tone('triangle', tock ? 1150 : 1550, tock ? 950 : 1300, 0.025, 0.16);          // a little metal ring
            tone('sine', tock ? 290 : 400, tock ? 170 : 240, 0.08, 0.38);                  // the wooden case
        },
        // the power-up pick, like a slot machine
        reel:   () => tone('square', 1500, 1500, 0.025, 0.05),                                 // each click of a spinning card
        land:   () => { tone('triangle', 520, 520, 0.12, 0.18); tone('sine', 1040, 1040, 0.1, 0.08); },
        fanfare: (d) => {                                                                      // rare or better: more notes for rarer cards
            const notes = { rare: [523, 659], epic: [523, 659, 784], legendary: [523, 659, 784, 1047], mythic: [523, 659, 784, 1047, 1319] };
            const list = notes[d && d.rarity] || notes.rare;
            list.forEach((pitch, i) => tone('triangle', pitch, pitch, 0.25, 0.22, i * 0.09));
            if (list.length >= 4) noise('highpass', 6000, 9000, 0.6, 0.15, 0.05, 0.3);      // sparkle
        },
        buzzer: () => { tone('sawtooth', 220, 220, 0.9, 0.3); tone('square', 110, 110, 0.9, 0.2); },
        // the crowd
        cheer:  (d) => noise('bandpass', 900, 1600, d && d.big ? 1.4 : 0.9, d && d.big ? 0.5 : 0.35, 0.15),
        groan:  () => { tone('sawtooth', 200, 140, 0.5, 0.08); noise('lowpass', 500, 250, 0.5, 0.2, 0.08); },
        gasp:   () => noise('highpass', 1500, 3000, 0.3, 0.3, 0.12),                           // so close
        boo:    () => { tone('sawtooth', 150, 110, 0.8, 0.12); tone('sawtooth', 158, 118, 0.8, 0.1); },
        stomp:  () => { tone('sine', 80, 45, 0.12, 0.6); noise('lowpass', 250, 120, 0.06, 0.25); },
        airball: () => {                                                                       // "air - ball"
            tone('triangle', 392, 392, 0.3, 0.2);
            tone('triangle', 330, 330, 0.45, 0.2, 0.34);
        }
    };

    // ---------- Real files from the team ----------
    // sounds/list.js names the files. Each replaces the sound with the same
    // name (swish.wav replaces 'swish'). Variations end in -2, -3 ...
    // (swish-2.wav): the game picks one of them at random each time, so
    // the same sound twice in a row does not sound copied.
    function loadFiles() {
        for (const fileName of (window.SOUND_FILES || [])) {
            const name = fileName.replace(/\.[^.]+$/, '').replace(/-\d+$/, '');     // swish-2.wav -> 'swish'
            fetch('sounds/' + fileName)
                .then((response) => response.arrayBuffer())
                .then((bytes) => context.decodeAudioData(bytes))
                .then((sound) => { (files[name] = files[name] || []).push(sound); })
                .catch(() => { /* a missing or broken file: keep the sound made in code */ });
        }
    }

    // A real file plays at its own pitch, except these: the streak chime goes
    // up one note for each make in a row (up to 8), like the made-in-code one.
    const FILE_PITCH = {
        chime: (d) => Math.pow(2, (Math.min((d && d.streak) || 1, 9) - 1) / 12)
    };

    // ---------- What the game calls ----------
    function playSound(name, detail) {
        if (muted || !SOUNDS[name] && !files[name]) return;
        if (!start()) return;
        if (context.state === 'suspended') context.resume();
        // the same sound twice within a few hundredths of a second is one sound
        const now = performance.now();
        if (lastPlayed[name] && now - lastPlayed[name] < 40) return;
        lastPlayed[name] = now;
        played++;
        if (files[name]) {
            const source = context.createBufferSource();
            const takes = files[name];
            source.buffer = takes[Math.floor(Math.random() * takes.length)];     // one of its variations
            if (FILE_PITCH[name]) source.playbackRate.value = FILE_PITCH[name](detail);
            source.connect(master);
            source.start();
        } else {
            SOUNDS[name](detail);
        }
    }
    window.playSound = playSound;

    function setMuted(on) {
        muted = on;
        if (master) master.gain.value = muted ? 0 : LOUDNESS * curve(volume);
    }
    // The Sound effects slider in Settings (0-1; 0 is off)
    function setVolume(v) {
        volume = Math.max(0, Math.min(1, v));
        setMuted(volume === 0);
    }

    // ---------- Background music ----------
    // Two looping tracks named in sounds/list.js (MUSIC_FILES): one for the
    // menus and one for matches. There is no music made in code: with no file
    // there is simply no music. main.js calls updateMusic every frame with the
    // game's mode; when the mode changes, one track fades out and the other in.
    // The Music slider in Settings sets how loud (0 is off; settings.js saves it).
    const MUSIC_VOLUME = { menu: 0.4, game: 0.22, paused: 0.1 };     // the game track sits under the sound effects
    const FADE_SECONDS = 0.8;
    const tracks = {};              // 'menu' / 'game' -> an <audio> element, made when first needed
    let musicOn = true;
    let musicVolume = 1;            // the Music setting, 0-1
    let unlocked = false;           // the browser allows playing only after the first click or key
    let lastMusicTime = 0;

    function trackFor(which) {
        const file = (window.MUSIC_FILES || {})[which];
        if (!file) return null;
        if (!tracks[which]) {
            const audio = new Audio('sounds/' + file);
            audio.loop = true;
            audio.volume = 0;
            audio.addEventListener('error', () => { audio.broken = true; });     // a missing file: no music there
            tracks[which] = audio;
        }
        return tracks[which].broken ? null : tracks[which];
    }

    // mode = Game.state.mode ('menu', 'playing', 'picking', 'paused', 'gameover')
    function updateMusic(mode) {
        const now = performance.now();
        const dt = Math.min(0.1, (now - (lastMusicTime || now)) / 1000);
        lastMusicTime = now;
        const which = mode === 'playing' || mode === 'picking' || mode === 'paused' ? 'game' : 'menu';
        // (the normal match music drops under the last-10-seconds music)
        const loudness = (mode === 'paused' ? MUSIC_VOLUME.paused : MUSIC_VOLUME[which]) * curve(musicVolume) * (suspense ? 0.2 : 1);
        for (const name of ['menu', 'game']) {
            const audio = trackFor(name);
            if (!audio) continue;
            const target = musicOn && name === which ? loudness : 0;
            // slide the volume toward its target, a full fade taking FADE_SECONDS
            const step = dt / FADE_SECONDS * Math.max(MUSIC_VOLUME.menu, MUSIC_VOLUME.game);
            audio.volume = Math.max(0, Math.min(1, audio.volume + Math.max(-step, Math.min(step, target - audio.volume))));
            if (target > 0 && audio.paused && unlocked) audio.play().catch(() => { /* not allowed yet */ });
            if (target === 0 && audio.volume === 0 && !audio.paused) audio.pause();
        }
    }
    window.addEventListener('pointerdown', () => { unlocked = true; }, true);
    window.addEventListener('keydown', () => { unlocked = true; }, true);

    function setMusicOn(on) { musicOn = on; }

    // ---------- The last 10 seconds: tense music, made in code ----------
    // A heartbeat pulse that speeds up, a dark drone that slowly opens up, a
    // high string-like figure that climbs a semitone at a time and a rising
    // hiss, all aimed at the buzzer. It follows the Music setting, and the
    // normal match music drops under it. main.js calls updateSuspense every
    // frame: it starts when 10 seconds are left and stops at the buzzer, a
    // pause or the end (and picks up where the clock is after a pause).
    const SUSPENSE_SECONDS = 10;
    const SUSPENSE_LOUDNESS = 0.5;
    let suspense = null;                // { out, sources } while it plays
    function startSuspense(secondsLeft) {
        if (!start()) return;
        if (context.state === 'suspended') context.resume();
        if (!noiseBuffer) makeNoise();
        const t0 = context.currentTime, end = t0 + secondsLeft;
        const p0 = 1 - secondsLeft / SUSPENSE_SECONDS;          // how far in it starts (0 = 10 s left)
        const out = context.createGain();
        out.gain.setValueAtTime(0.0001, t0);
        out.gain.exponentialRampToValueAtTime(SUSPENSE_LOUDNESS * Math.max(0.001, curve(musicVolume)), t0 + 0.4);
        out.connect(context.destination);
        const sources = [];
        // the drone: two low saws a hair apart (a slow beat) and a fifth, through a filter that opens
        const filter = context.createBiquadFilter();
        filter.type = 'lowpass';
        filter.Q.value = 7;
        filter.frequency.setValueAtTime(180 + 1200 * p0 * p0, t0);
        filter.frequency.exponentialRampToValueAtTime(1500, end);
        const droneLevel = context.createGain();
        droneLevel.gain.value = 0.16;
        filter.connect(droneLevel);
        droneLevel.connect(out);
        for (const pitch of [55, 55.4, 82.4]) {
            const wave = context.createOscillator();
            wave.type = 'sawtooth';
            wave.frequency.value = pitch;
            wave.connect(filter);
            wave.start(t0);
            wave.stop(end + 0.1);
            sources.push(wave);
        }
        // the heartbeat, from 120 to about 220 beats a minute, and the climbing figure on the half beats
        const figure = [440, 523.25, 659.25, 523.25];          // A, C, E, C (A minor)
        let t = t0, beat = 0;
        while (t < end - 0.05) {
            const p = p0 + (t - t0) / SUSPENSE_SECONDS;
            const gap = 0.5 - 0.23 * p;
            const kick = context.createOscillator(), kickLevel = context.createGain();
            kick.type = 'sine';
            kick.frequency.setValueAtTime(75, t);
            kick.frequency.exponentialRampToValueAtTime(42, t + 0.14);
            kickLevel.gain.setValueAtTime(0.75, t);
            kickLevel.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
            kick.connect(kickLevel);
            kickLevel.connect(out);
            kick.start(t);
            kick.stop(t + 0.18);
            sources.push(kick);
            const lift = Math.pow(2, Math.floor(p * 6) / 12);    // up a semitone every 1.7 seconds or so
            for (const half of [0, 1]) {
                const nt = t + half * gap / 2;
                const note = context.createOscillator(), shape = context.createBiquadFilter(), level = context.createGain();
                note.type = 'sawtooth';
                note.frequency.value = figure[(beat * 2 + half) % figure.length] * lift;
                shape.type = 'bandpass';
                shape.frequency.value = 1400;
                shape.Q.value = 1.5;
                level.gain.setValueAtTime(0.05 + 0.07 * p, nt);
                level.gain.exponentialRampToValueAtTime(0.001, nt + 0.11);
                note.connect(shape);
                shape.connect(level);
                level.connect(out);
                note.start(nt);
                note.stop(nt + 0.13);
                sources.push(note);
            }
            t += gap;
            beat++;
        }
        // the riser: hiss that climbs and swells into the buzzer
        const hiss = context.createBufferSource(), hissShape = context.createBiquadFilter(), hissLevel = context.createGain();
        hiss.buffer = noiseBuffer;
        hiss.loop = true;
        hissShape.type = 'highpass';
        hissShape.frequency.setValueAtTime(700 + 3000 * p0, t0);
        hissShape.frequency.exponentialRampToValueAtTime(5200, end);
        hissLevel.gain.setValueAtTime(0.004 + 0.05 * p0, t0);
        hissLevel.gain.exponentialRampToValueAtTime(0.09, end);
        hiss.connect(hissShape);
        hissShape.connect(hissLevel);
        hissLevel.connect(out);
        hiss.start(t0);
        hiss.stop(end + 0.1);
        sources.push(hiss);
        suspense = { out: out, sources: sources };
    }
    function stopSuspense(fade) {
        if (!suspense) return;
        const s = suspense, t = context.currentTime;
        suspense = null;
        s.out.gain.cancelScheduledValues(t);
        s.out.gain.setValueAtTime(Math.max(0.0001, s.out.gain.value), t);
        s.out.gain.exponentialRampToValueAtTime(0.0001, t + (fade || 0.15));
        setTimeout(() => {
            for (const node of s.sources) { try { node.stop(); } catch (e) { /* already stopped */ } }
            s.out.disconnect();
        }, ((fade || 0.15) + 0.1) * 1000);
    }
    // on: a match is running (not paused, no buzzer yet); secondsLeft: the clock
    function updateSuspense(on, secondsLeft) {
        const want = on && secondsLeft > 0.05 && secondsLeft <= SUSPENSE_SECONDS && musicVolume > 0 && unlocked;
        if (want && !suspense) startSuspense(secondsLeft);
        else if (!want && suspense) stopSuspense(secondsLeft <= 0.05 ? 0.06 : 0.3);   // cut at the buzzer, fade otherwise
        else if (suspense) suspense.out.gain.setTargetAtTime(SUSPENSE_LOUDNESS * Math.max(0.001, curve(musicVolume)), context.currentTime, 0.1);
    }
    function setMusicVolume(v) {
        musicVolume = Math.max(0, Math.min(1, v));
        musicOn = musicVolume > 0;
        // 0 is off at once (no fade): stop the tracks and the last-10-seconds music now
        if (!musicOn) {
            for (const name of Object.keys(tracks)) { tracks[name].volume = 0; tracks[name].pause(); }
            if (suspense) stopSuspense(0.06);
        }
    }

    return {
        SOUNDS, playSound, setMuted, setVolume, updateMusic, setMusicOn, setMusicVolume, updateSuspense,
        suspensePlaying: function () { return !!suspense; },
        volume: function () { return volume; },
        musicVolume: function () { return musicVolume; },
        isMusicOn: function () { return musicOn; },
        musicTrack: function (which) { return tracks[which] || null; },
        isMuted: function () { return muted; },
        playedCount: function () { return played; },
        hasFile: function (name) { return !!files[name]; },
        state: function () { return context ? context.state : 'not started'; }
    };
})();

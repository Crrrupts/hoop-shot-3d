// main.js — the frame loop
//
// Each frame: update the game and physics, move the cameras, then hand
// everything to the renderer:  window.renderScene(scene)
//   scene.balls      every ball to draw. Each has pos [x, y, z], spinAxis and
//                    spinAngle (radius Physics.BALL_RADIUS)
//   scene.hoops      the hoops (yours, then the rival's). See Physics.createHoop
//   scene.views      the pictures to draw this frame. One player: your view
//                    on the whole canvas plus the small rival view. Two
//                    players: split screen, Player 1 left and Player 2 right.
//                    Each view = { camera, rect, fog, blackout, hoopX, balls }
//                      balls    (optional) draw these balls in this view instead (instant replays)
//                      camera   { eye, at, up, fov, near, far } for lookAt/perspective
//                      rect     'full', 'left', 'right' or 'inset'
//                      fog / blackout   power-ups used on that view's player
//                      hoopX    where that player's hoop stands (for the Blackout spotlight)
//   scene.tint       [r, g, b] multiplies the picture's colors (Inferno turns it red-orange)
//   scene.ballSkin   id of the ball card to draw for your balls (cards.js)
//   scene.state      Game.state (mode, player, rival, ...)

(function () {
    let last = performance.now();

    // The full court's far hoop (HORSE): scenery, drawn turned around, never in the physics
    let farHoop = null;
    function farHoopFor(layout) {
        if (!layout.farHoop) return null;
        if (!farHoop) { farHoop = Physics.createHoop(layout.farHoop.base[0], layout.farHoop.base[2]); farHoop.facing = -1; }
        return farHoop;
    }

    // The balls waiting in each shooter's hands (drawn, but not in the physics yet)
    const playerHand = { pos: [0, 0, 0], spinAxis: [1, 0, 0], spinAngle: 0, mine: true };
    const rivalHand = { pos: [0, 0, 0], spinAxis: [1, 0, 0], spinAngle: 0 };

    // ---------- Aiming ----------
    // Perfect aim is the crosshair on the rim (a little to the side in wind).
    // Moving it AIM_PIXELS away is full aim (aimX or aimY of 1 or -1).
    const AIM_PIXELS = 110;

    // Where perfect aim is on the screen for a player (canvas pixels)
    function aimTarget(shooter, index) {
        const rim = window.worldToScreen(Physics.rimCenter(shooter.hoop), index);
        // (true: a wind change spreads the golden dot's work over a few frames)
        return { x: rim.x + Game.perfectAim(shooter, true) * AIM_PIXELS, y: rim.y, rimX: rim.x };
    }

    // Turn a crosshair's position into aimX / aimY (-1..1) and show the HUD marks
    function updateAim(shooter, index) {
        const playing = Game.state.mode === 'playing';
        const target = aimTarget(shooter, index), spot = crosshairs[index];
        // Auto Aim power-up: the crosshair sits on the perfect aim
        if (playing && PowerUps.has(shooter, 'autoaim')) moveCrosshair(index, target.x, target.y);
        // Shaky Hands and rain make the crosshair shake; in the 3-Point Contest it
        // also sways, more slowly. The aim is exactly where it is drawn.
        const shake = playing ? Game.aimShake(shooter) : 0, t = performance.now() / 1000;
        const sway = playing ? Game.aimSway(shooter) : 0, s = t * Game.CONTEST.swaySpeed;
        const cross = { x: spot.x + shake * Math.sin(t * 9.1 + index) + sway * Math.sin(s * 9.1 + index),
                        y: spot.y + shake * Math.cos(t * 7.3 + index) + sway * Math.cos(s * 7.3 + index) };
        const clamp = (v) => Math.max(-1, Math.min(1, v));
        const ax = clamp((cross.x - target.rimX) / AIM_PIXELS);
        const ay = clamp(-(cross.y - target.y) / AIM_PIXELS);       // up on the screen = a higher arc
        if (index === 0) { aimX = ax; aimY = ay; } else { aim2X = ax; aim2Y = ay; }
        showCrosshair(index, playing ? cross : null);
        // the golden dot (where to aim) shows on Easy or with the Guide Line power-up
        // (not in HORSE: it would point at the plain aim during a bank or bounce call)
        const help = (getDifficultySettings().name === 'Easy' || PowerUps.has(shooter, 'guide')) && !Game.state.horse;
        showAimDot(index, playing && help ? target : null);
    }

    // After a shot the crosshair jumps somewhere near the rim, so you have to
    // aim again: 50-100 pixels from perfect aim, in any direction. Not in the
    // 3-Point Contest (its crosshair sways instead), the sandbox (for testing
    // a spot) or under Auto Aim (it puts the crosshair on the aim anyway).
    const JUMP_NEAR = 50, JUMP_FAR = 100;
    function jumpCrosshair(shooter, index) {
        if (Game.state.contest || Game.state.options.mode === 'sandbox' || PowerUps.has(shooter, 'autoaim')) return;
        const target = aimTarget(shooter, index);
        const angle = Math.random() * Math.PI * 2, dist = JUMP_NEAR + Math.random() * (JUMP_FAR - JUMP_NEAR);
        moveCrosshair(index, target.x + Math.cos(angle) * dist, target.y + Math.sin(angle) * dist);
    }
    Game.on(function (name, data) {
        if (name === 'shoot' && data.shooter === Game.activeShooter()) jumpCrosshair(data.shooter, 0);     // (HORSE: whoever's turn it is)
        if (name === 'shoot' && data.shooter === Game.rival && Game.state.twoPlayer) jumpCrosshair(Game.rival, 1);
        if (name === 'start') {
            // start each match with the crosshairs in the middle of each view
            for (const i of [0, 1]) { const r = viewRect(i); moveCrosshair(i, r.x + r.width / 2, r.height * 0.6); }
            // keep the mouse inside the game while you play (not in the sandbox: its panel needs the mouse)
            if (Game.state.options.mode !== 'sandbox' && !Game.state.contestAI) lockPointer();     // (nor while watching an AI contestant)
        }
    });

    // ---------- Power meter zone ----------
    // The green zone is the power that scores for where you are aiming right
    // now, so it moves and changes size as you move the crosshair. It is
    // hidden only under the Blind Meter sabotage (the difficulty changes its size: Game.greenZone).
    const zoneKeys = ['', ''];
    const zoneAims = ['', ''], zoneTimes = [0, 0];
    function updateZones(shooter, which) {
        const show = Game.state.mode === 'playing' && Game.zoneVisible(shooter);
        const aim = which === 0 ? [aimX, aimY] : [aim2X, aim2Y];
        // Working out a zone for a new aim takes a few milliseconds, so while
        // the crosshair is moving do it at most 20 times a second. (The shot
        // itself always uses the exact aim at release.)
        const now = performance.now();
        const aimKey = aim[0].toFixed(2) + ',' + aim[1].toFixed(2);
        // (a wall call's flights are long: its zone is worked out at most ~7 times a second)
        const minGap = shooter.call && shooter.call.type === 'wall' ? 150 : 50;
        if (show && aimKey !== zoneAims[which]) {
            if (now - zoneTimes[which] < minGap) return;
            zoneTimes[which] = now;
            zoneAims[which] = aimKey;
        }
        // (the crowd makes it bigger or smaller: Game.greenZone)
        const zone = show ? Game.greenZone(shooter, aim[0], aim[1]) : null;
        // White Window's white bands and Tricky's fake windows (Game.meterBands)
        const bands = zone ? Game.meterBands(shooter, zone) : [];
        const key = JSON.stringify([zone, bands]);
        if (key === zoneKeys[which]) return;        // nothing changed
        zoneKeys[which] = key;
        setSweetZone(zone, which);
        setMeterBands(bands, which);
    }

    // How a power meter behaves right now (input.js asks): Freeze Out, Auto Release
    window.meterMods = function (which) {
        if (typeof Game === 'undefined' || Game.state.mode !== 'playing') return {};
        return Game.meterMods(which === 0 ? Game.player : Game.rival);
    };

    // Ice Court: the crosshair keeps sliding, in a direction that slowly turns
    function iceSlide(shooter, index, dt) {
        const ice = PowerUps.power(shooter, 'ice');
        if (!ice || Game.state.mode !== 'playing') return;
        const t = performance.now() / 1000, speed = 70 * ice;          // pixels per second
        const angle = t * 0.8 + index * 2.1 + Math.sin(t * 0.37) * 2;
        moveCrosshair(index, crosshairs[index].x + Math.cos(angle) * speed * dt, crosshairs[index].y + Math.sin(angle) * speed * 0.6 * dt);
    }
    // Earthquake: that player's camera shakes (a copy of the rig, moved a little)
    function quakeCamera(shooter, rig) {
        const quake = PowerUps.power(shooter, 'quake');
        if (!quake || Game.state.mode !== 'playing') return rig;
        const t = performance.now() / 1000, s = 0.07 * quake;
        const shake = [s * Math.sin(t * 31), s * Math.sin(t * 23 + 1), s * Math.sin(t * 27 + 2)];
        return Object.assign({}, rig, {
            eye: rig.eye.map((v, i) => v + shake[i]),
            at: rig.at.map((v, i) => v + shake[i] * 1.6)
        });
    }

    // Slow Green power-up: input.js asks this while a shot charges. It gives the
    // green zone and how much slower the meter moves inside it, or null.
    // The zone is worked out again at most 20 times a second, like above.
    const slowCache = [{ key: '', at: 0, zone: null }, { key: '', at: 0, zone: null }];
    window.meterSlow = function (which) {
        if (typeof Game === 'undefined' || Game.state.mode !== 'playing') return null;
        const shooter = which === 0 ? Game.player : Game.rival;
        if (!shooter || !PowerUps.has(shooter, 'slowgreen')) return null;
        const aim = which === 0 ? [aimX, aimY] : [aim2X, aim2Y];
        const key = aim[0].toFixed(2) + ',' + aim[1].toFixed(2), c = slowCache[which], now = performance.now();
        if ((key !== c.key && now - c.at >= 50) || now - c.at >= 250) {
            c.key = key; c.at = now;
            c.zone = Game.greenZone(shooter, aim[0], aim[1]);
        }
        if (!c.zone) return null;
        const factor = Math.max(0.25, 1 - PowerUps.power(shooter, 'slowgreen'));
        return { lo: c.zone.lo, hi: c.zone.hi, factor: factor };
    };

    const ZONE_BUDGET_MS = 3;

    // ---------- Frame stats ----------
    // The Show FPS setting shows frames per second in the corner. Adding
    // ?stats to the page address shows more: the slowest frame in the last
    // second and how long the game's own code took per frame (for checking
    // speed on a laptop).
    const fullStats = /[?&]stats/.test(location.search);
    const statsBox = document.createElement('div');
    statsBox.id = 'frame-stats';
    if (fullStats) statsBox.className = 'full';
    document.body.appendChild(statsBox);
    const stats = { frames: 0, worstGap: 0, codeTotal: 0, worstCode: 0, since: performance.now() };
    function recordStats(gap, code) {
        stats.frames++;
        stats.worstGap = Math.max(stats.worstGap, gap);
        stats.codeTotal += code;
        stats.worstCode = Math.max(stats.worstCode, code);
        const now = performance.now();
        if (now - stats.since < 1000) return;
        statsBox.textContent = !fullStats ? `${stats.frames} fps` : `${stats.frames} fps | slowest frame ${stats.worstGap.toFixed(0)} ms | ` +
            `game code ${(stats.codeTotal / stats.frames).toFixed(1)} ms avg, ${stats.worstCode.toFixed(1)} ms max | ` +
            `${Crowd.getFans().length} fans | ${Math.round(window.rendererStats() / stats.frames)} objects drawn per frame`;
        Object.assign(stats, { frames: 0, worstGap: 0, codeTotal: 0, worstCode: 0, since: now });
    }

    function frame(now) {
        const gap = now - last, codeStart = performance.now();
        // slow motion for buzzer beaters (effects.js decides when)
        const dt = Math.min((now - last) / 1000, 0.1) * Effects.timeScale();
        last = now;

        Game.update(dt);
        GameAudio.updateMusic(Game.state.mode);       // background music for the menus or the match (audio.js)
        // the last 10 seconds of the clock: tense music (not in the tutorial or sandbox, which have no clock)
        GameAudio.updateSuspense(Game.state.mode === 'playing' && !Game.state.buzzer && !Game.state.practice, Game.state.timeLeft);
        const paused = Game.state.mode === 'paused';
        if (!paused) Replay.record(dt); // remember where the balls are, for instant replays
        Replay.update(dt);
        if (Game.state.mode !== 'picking' && !paused) Effects.update(dt);
        Camera.update(dt);

        const player = Game.player, rival = Game.rival, two = Game.state.twoPlayer;
        const active = Game.activeShooter(), horse = !!Game.state.horse;      // HORSE: whoever's turn it is
        iceSlide(player, 0, dt);
        if (two) iceSlide(rival, 1, dt);
        const aimStart = performance.now();
        updateAim(active, 0);
        if (two) updateAim(rival, 1); else { showCrosshair(1, null); showAimDot(1, null); }
        // Working out a green zone can take a few milliseconds. If the golden
        // dot already used up this frame's share (the wind changed), the zone
        // waits for the next frame, so one frame never does both.
        if (performance.now() - aimStart < ZONE_BUDGET_MS) {
            updateZones(active, 0);
            if (two) updateZones(rival, 1);
        }

        // the ball in each shooter's hands follows their pose (shooter.js).
        // For a moment after a release the hands are empty.
        const balls = player.balls.concat(rival.balls);
        playerHand.pos = Shooter.ballPosition(player);
        rivalHand.pos = Shooter.ballPosition(rival);
        if (Shooter.holdingBall(player)) balls.push(playerHand);
        if (Shooter.holdingBall(rival)) balls.push(rivalHand);

        // which pictures to draw
        function viewOf(shooter, rig, rect) {
            return {
                camera: quakeCamera(shooter, rig), rect: rect, hoopX: shooter.hoop.base[0],
                fog: PowerUps.has(shooter, 'fog'), blackout: PowerUps.has(shooter, 'blackout'),
                mirror: horse && PowerUps.has(shooter, 'mirror'),     // the HORSE Mirror condition
                storm: Game.stormFor(shooter),          // rain and wind from weather cards on this player
                clone: PowerUps.has(shooter, 'clone') ? shooter : null     // the Clone power-up's second shooter
            };
        }
        let views = two
            ? [viewOf(player, Camera.rigs[0], 'left'), viewOf(rival, Camera.rigs[1], 'right')]
            : horse
                ? [viewOf(active, Camera.rigs[0], 'full')]                // HORSE: one court, no rival view
                : [viewOf(player, Camera.rigs[0], 'full'), { camera: Camera.rivalView(), rect: 'inset', hoopX: rival.hoop.base[0], storm: Game.stormFor(rival), clone: PowerUps.has(rival, 'clone') ? rival : null }];
        if (Game.state.contest) views = views.slice(0, 1);     // the 3-Point Contest: one shooter, no rival view
        // screen sabotages (darkness, flashlight, ...) drawn over each player's view (ui.js)
        const playingNow = Game.state.mode === 'playing' || Game.state.mode === 'paused';
        setViewEffects(0, playingNow ? Game.viewLooks(active) : []);
        setViewEffects(1, playingNow && two ? Game.viewLooks(rival) : []);
        // Freeze Out: the iced-over meter
        setMeterFrozen(0, playingNow && PowerUps.has(player, 'freezeout'));
        setMeterFrozen(1, playingNow && two && PowerUps.has(rival, 'freezeout'));
        // Reverse: the meter fills from the top down
        setMeterReversed(0, playingNow && PowerUps.has(player, 'reverse'));
        setMeterReversed(1, playingNow && two && PowerUps.has(rival, 'reverse'));
        // an instant replay: full screen after the buzzer, or in the small view
        // during the game. Its view draws only the replay ball (view.balls).
        const replay = Replay.view();
        if (replay) {
            const replayView = { camera: replay.camera, rect: replay.full ? 'full' : 'inset', hoopX: replay.hoopX, balls: replay.balls };
            if (replay.full) views = [replayView];
            else views[1] = replayView;
        }

        window.renderScene({
            balls: balls,
            hoops: horse ? [player.hoop].concat(farHoopFor(Arena.current()) ? [farHoopFor(Arena.current())] : []) : [player.hoop, rival.hoop],
            views: views,
            tint: Effects.getTint(),
            ballSkin: Cards.activeBall(),
            state: Game.state
        });
        recordStats(gap, performance.now() - codeStart);
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
})();

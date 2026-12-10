// camera.js — eye/at/up for the camera views
//
// renderer.js feeds a camera's eye, at and up into lookAt(), and its fov,
// near and far into perspective().
// The view type comes from input.js (currentCamera, C key):
//   0 = Shooter, 1 = Ball Follow, 2 = Orbit
// There is one camera "rig" per person: Camera.rigs[0] follows you. In
// two-player, Camera.rigs[1] follows Player 2 (split screen).
// Camera.rivalView() is a fixed camera on the rival's hoop for the small inset view.

const Camera = (function () {
    const FOV = 45, NEAR = 0.1, FAR = 100;
    const SMOOTH = 6;                   // higher = snappier camera moves

    // The orbit camera swings in front of the hoop, from one corner of the
    // court to the other. It never goes behind the hoop.
    const ORBIT_LIMIT = 70 * Math.PI / 180;     // the corner spots are 70 degrees to each side
    let orbitAngle = 0;                 // radians around the hoop (0 = straight in front)
    let orbitDirection = 1;             // which way it is swinging
    let orbitDragging = false;

    // HORSE: the turn-start overview over the full court (arena.js says where).
    // Dragging the mouse turns it around the court's centre; the wheel zooms.
    let overviewYaw = 0;                // radians
    let overviewZoom = 1;               // 0.6 .. 1.4 of the default distance
    const OVERVIEW_ZOOM = [0.6, 1.4];
    // HORSE free look: drag the mouse to turn the view any way (all the way
    // around, up at the ceiling, down at the floor). It stays where you leave it
    // so you can walk around looking; Space (to shoot) or Tab snaps it back.
    let lookYaw = 0, lookPitch = 0, lookDragging = false;
    const PITCH_LIMIT = 1.5;
    function horseLooking() {
        return typeof Horse !== 'undefined' && Horse.active() && Horse.cameraMode() === 'shooter';
    }
    function resetLook() { lookYaw = 0; lookPitch = 0; }
    function horseOverview() {
        return typeof Horse !== 'undefined' && Horse.active() && Horse.cameraMode() === 'overview';
    }

    function mode() {
        return (typeof currentCamera !== 'undefined') ? currentCamera : 0;
    }

    // A camera that follows one shooter. getInput() returns that person's
    // { charging, power } from input.js (for the push-in and the Heckler shake).
    function makeRig(getShooter, getInput) {
        const rig = { eye: [0, 2.6, 7], at: [0, 2.8, 0], up: [0, 1, 0], fov: FOV, near: NEAR, far: FAR };
        const eyeS = rig.eye.slice(), atS = rig.at.slice();      // the smoothed view, before any free look

        // Behind the shooter, looking at the rim
        function shooterView() {
            const shooter = getShooter();
            const p = Game.spotPosition(shooter.spot, shooter);
            const rim = Physics.rimCenter(shooter.hoop);
            const dx = p[0] - rim[0], dz = p[2] - rim[2];
            const d = Math.hypot(dx, dz) || 1;
            return {
                // far enough back to see the shooter's head, shoulders and arms
                // (up on a step of the stands, the camera climbs with them)
                eye: [p[0] + dx / d * 3.5, Game.releaseHeight(shooter) + 0.95, p[2] + dz / d * 3.5],
                at: [rim[0], 2.45, rim[2]]
            };
        }

        // High over the court at the start of a HORSE turn (see Arena.overview)
        function overviewView() {
            const base = Arena.overview();
            if (!base) return shooterView();
            const c = [0, 0, Arena.FULL.halfCourtZ];
            const dx = (base.eye[0] - c[0]) * overviewZoom, dz = (base.eye[2] - c[2]) * overviewZoom;
            const cs = Math.cos(overviewYaw), sn = Math.sin(overviewYaw);
            return {
                eye: [c[0] + dx * cs - dz * sn, base.eye[1] * overviewZoom, c[2] + dx * sn + dz * cs],
                at: base.at.slice()
            };
        }

        // Behind and above the shooter's newest ball while it flies
        function followView() {
            const balls = getShooter().balls;
            const ball = balls[balls.length - 1];
            if (!ball || ball.touchedFloor) return shooterView();
            const b = ball.pos;
            const hs = Math.hypot(ball.vel[0], ball.vel[2]) || 1;
            const dir = [ball.vel[0] / hs, 0, ball.vel[2] / hs];
            return {
                eye: [b[0] - dir[0] * 2.5, Math.max(b[1] + 0.8, 1.0), b[2] - dir[2] * 2.5],
                at: b.slice()
            };
        }

        // Circles the shooter's hoop slowly; drag the mouse to spin it yourself
        function orbitView() {
            const r = 9, x = getShooter().hoop.base[0];
            return {
                eye: [x + Math.sin(orbitAngle) * r, 4.5, Math.cos(orbitAngle) * r],
                at: [x, 2.0, 0]
            };
        }

        rig.update = function (dt) {
            const m = mode();
            // when the game is over the camera pulls back to the wide orbit view
            const over = Game.state.mode === 'gameover';
            const target = over ? orbitView()
                : horseOverview() && getShooter === rigs0Shooter ? overviewView()
                : m === 1 ? followView() : m === 2 ? orbitView() : shooterView();
            const k = 1 - Math.exp(-SMOOTH * dt);
            for (let i = 0; i < 3; i++) {
                eyeS[i] += (target.eye[i] - eyeS[i]) * k;
                atS[i] += (target.at[i] - atS[i]) * k;
            }
            const input = getInput();
            // HORSE free look turns the view around the eye; a shot always aims straight
            const mine = getShooter === rigs0Shooter;
            if (mine && input.charging) resetLook();
            const turn = mine && Game.state.horse && (lookYaw || lookPitch);
            for (let i = 0; i < 3; i++) { rig.eye[i] = eyeS[i]; rig.at[i] = atS[i]; }
            if (turn) {
                const fx = atS[0] - eyeS[0], fy = atS[1] - eyeS[1], fz = atS[2] - eyeS[2];
                const len = Math.hypot(fx, fy, fz) || 1;
                const yaw = Math.atan2(fx, fz) + lookYaw;
                const pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, Math.asin(fy / len) + lookPitch));
                rig.at[0] = eyeS[0] + Math.cos(pitch) * Math.sin(yaw) * len;
                rig.at[1] = eyeS[1] + Math.sin(pitch) * len;
                rig.at[2] = eyeS[2] + Math.cos(pitch) * Math.cos(yaw) * len;
            }
            // Heckler power-up: a loud fan shakes the camera (only while charging a shot)
            if (Game.state.mode === 'playing' && PowerUps.has(getShooter(), 'heckler') && input.charging) {
                for (let i = 0; i < 3; i++) rig.at[i] += (Math.random() - 0.5) * 0.12;
            }
            // tiny shake when the home crowd's player scores (effects.js)
            const shake = Effects.getShake();
            for (let i = 0; i < 3; i++) rig.at[i] += (Math.random() - 0.5) * shake;
            // slow push-in while charging a shot: the lens narrows a little
            const charge = input.charging ? input.power / 100 : 0;
            rig.fov += ((FOV - 3 * charge) - rig.fov) * k;
        };
        return rig;
    }

    const rigs0Shooter = () => Game.activeShooter();
    const rigs = [
        makeRig(rigs0Shooter, () => ({ charging: charging, power: power })),      // you (or whoever is up in HORSE)
        makeRig(() => Game.rival, () => ({ charging: charging2, power: power2 }))
    ];

    function update(dt) {
        if (!orbitDragging) {
            orbitAngle += orbitDirection * 0.2 * dt;
            if (Math.abs(orbitAngle) >= ORBIT_LIMIT) orbitDirection = orbitAngle > 0 ? -1 : 1;     // turn around at a corner
        }
        orbitAngle = Math.max(-ORBIT_LIMIT, Math.min(ORBIT_LIMIT, orbitAngle));
        rigs[0].update(dt);
        if (Game.state.twoPlayer) rigs[1].update(dt);
    }

    // Fixed camera in front of the rival's hoop (for the small inset view)
    function rivalView() {
        return {
            eye: [Game.rival.hoop.base[0] - 2.2, 3.3, 5.2],
            at: [Game.rival.hoop.base[0], 2.7, 0],
            up: [0, 1, 0], fov: FOV, near: NEAR, far: FAR
        };
    }

    // Mouse drag spins the orbit view (only while it is active) and turns the
    // HORSE overview; the wheel zooms the overview.
    const canvas = document.getElementById('game-canvas');
    let lastX = 0, lastY = 0;
    canvas.addEventListener('mousedown', (e) => {
        if (mode() === 2 || horseOverview()) { orbitDragging = true; lastX = e.clientX; }
        else if (horseLooking() && !(typeof charging !== 'undefined' && charging)) { lookDragging = true; lastX = e.clientX; lastY = e.clientY; }
    });
    window.addEventListener('mouseup', () => { orbitDragging = false; lookDragging = false; });
    window.addEventListener('keydown', (e) => {
        if (e.code === 'Tab' || (e.code === 'Space' && !e.repeat)) resetLook();
    });
    window.addEventListener('mousemove', (e) => {
        if (lookDragging) {
            const locked = !!document.pointerLockElement;
            const dx = locked ? e.movementX : e.clientX - lastX, dy = locked ? e.movementY : e.clientY - lastY;
            lastX = e.clientX; lastY = e.clientY;
            lookYaw -= dx * 0.005;
            lookPitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, lookPitch - dy * 0.005));
            return;
        }
        if (!orbitDragging) return;
        // under pointer lock (a match) clientX stands still: use the movement
        const moved = document.pointerLockElement ? e.movementX : e.clientX - lastX;
        lastX = e.clientX;
        if (horseOverview()) overviewYaw -= moved * 0.006;
        else orbitAngle -= moved * 0.01;
    });
    canvas.addEventListener('wheel', (e) => {
        if (!horseOverview()) return;
        e.preventDefault();
        overviewZoom = Math.max(OVERVIEW_ZOOM[0], Math.min(OVERVIEW_ZOOM[1], overviewZoom + (e.deltaY > 0 ? 0.1 : -0.1)));
    }, { passive: false });

    return { FOV, NEAR, FAR, rigs, update, rivalView, looking: () => lookDragging, resetLook };
})();

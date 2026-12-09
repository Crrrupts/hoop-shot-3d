// arena.js — the shape of the world: where the floor is, how high the stands
// are, where you may stand, and what a ball bounces off.
//
// Two layouts:
//   race   the race modes' two half courts side by side (what the game has
//          always drawn). The ball keeps its old death rule (bounds = null).
//   full   the HORSE court: one real 28 m by 15 m court with the main hoop at
//          the origin facing +z, a scenery hoop at the far end, stands along
//          both sidelines and walls around (indoors), or flat ground and the
//          sky (outdoors). Shooters may stand anywhere inside.
//
// Everyone asks here instead of keeping their own numbers: game.js for the
// release height, horse.js for where you may walk, physics.js for the boxes,
// renderer.js and crowd.js for what to draw, camera.js for the overview.

const Arena = (function () {
    const POLE_CLEARANCE = 0.8;         // nobody stands this close to a hoop's pole
    const WALL_MARGIN = 0.3;            // how far from a wall you may stand

    // The full court, metres. The main hoop's base is (0, 0, 0); the court runs along +z.
    const FULL = {
        x0: -7.5, x1: 7.5,              // sidelines
        z0: -1.575, z1: 26.425,         // baselines (the rim is 1.575 m in from each)
        oob: 1.5,                       // out-of-bounds strip before the stands
        steps: 8, stepHeight: 0.4, stepDepth: 0.65,
        wallGap: 2,                     // from the back of the stands to the side walls
        endGap: 3.5,                    // from each baseline to the end walls
        wallHeight: 12, wallThickness: 0.5,
        farHoopZ: 24.85,                // the scenery hoop's base
        halfCourtZ: 12.425, centreRadius: 1.8
    };
    const STANDS_X = FULL.x1 + FULL.oob;                            // 9.0: where the first step starts
    const WALL_X = STANDS_X + FULL.steps * FULL.stepDepth + FULL.wallGap;    // 16.2
    const WALL_Z0 = FULL.z0 - FULL.endGap, WALL_Z1 = FULL.z1 + FULL.endGap; // -5.075, 29.925

    // Round one's HORSE rectangle, now the race layout's walk area (nothing
    // walks in a race mode, but the clamp keeps its old answer).
    const RACE_WALK = { halfWidth: 7, near: 1.5, far: 10 };

    function makeFull(outdoor) {
        const steps = [], walls = [];
        if (!outdoor) {
            for (let k = 0; k < FULL.steps; k++) {
                const inner = STANDS_X + k * FULL.stepDepth, outer = inner + FULL.stepDepth;
                const top = FULL.stepHeight * (k + 1);
                steps.push({ min: [inner, 0, FULL.z0], max: [outer, top, FULL.z1], side: 1 });
                steps.push({ min: [-outer, 0, FULL.z0], max: [-inner, top, FULL.z1], side: -1 });
            }
            const t = FULL.wallThickness, h = FULL.wallHeight;
            walls.push({ min: [WALL_X, 0, WALL_Z0 - t], max: [WALL_X + t, h, WALL_Z1 + t] });
            walls.push({ min: [-WALL_X - t, 0, WALL_Z0 - t], max: [-WALL_X, h, WALL_Z1 + t] });
            walls.push({ min: [-WALL_X - t, 0, WALL_Z1], max: [WALL_X + t, h, WALL_Z1 + t] });
            walls.push({ min: [-WALL_X - t, 0, WALL_Z0 - t], max: [WALL_X + t, h, WALL_Z0] });
        }
        return {
            name: 'full', outdoor: outdoor,
            bounds: { x0: -WALL_X, x1: WALL_X, z0: WALL_Z0, z1: WALL_Z1 },
            court: { x0: FULL.x0, x1: FULL.x1, z0: FULL.z0, z1: FULL.z1 },
            farHoop: { base: [0, 0, FULL.farHoopZ], facing: -1 },
            poles: [[0, 0], [0, FULL.farHoopZ]],
            steps: steps, walls: walls
        };
    }
    function makeRace() {
        return {
            name: 'race', outdoor: false,
            x0: -7.5, x1: 22.5, hoopXs: [0, 15],      // the two tiles' width and where the hoops stand (crowd.js)
            bounds: null,
            court: { x0: -RACE_WALK.halfWidth, x1: RACE_WALK.halfWidth, z0: RACE_WALK.near, z1: RACE_WALK.far },
            farHoop: null,
            poles: [],
            steps: [], walls: []
        };
    }

    let layout = makeRace();

    function set(name, outdoor) {
        layout = name === 'full' ? makeFull(!!outdoor) : makeRace();
        return layout;
    }
    function current() { return layout; }
    function name() { return layout.name; }

    // How high the ground is here: 0 on the floor, a step's top in the stands.
    function standHeight(x, z) {
        if (layout.name !== 'full' || layout.outdoor) return 0;
        if (z < FULL.z0 || z > FULL.z1) return 0;
        const k = Math.floor((Math.abs(x) - STANDS_X) / FULL.stepDepth);
        if (k < 0 || k >= FULL.steps) return 0;
        return FULL.stepHeight * (k + 1);
    }

    // The nearest place you may stand to pos [x, z]
    function clamp(pos) {
        if (layout.name !== 'full') {
            return [
                Math.max(-RACE_WALK.halfWidth, Math.min(RACE_WALK.halfWidth, pos[0])),
                Math.max(RACE_WALK.near, Math.min(RACE_WALK.far, pos[1]))
            ];
        }
        const b = layout.bounds;
        let x = Math.max(b.x0 + WALL_MARGIN, Math.min(b.x1 - WALL_MARGIN, pos[0]));
        let z = Math.max(b.z0 + WALL_MARGIN, Math.min(b.z1 - WALL_MARGIN, pos[1]));
        for (const [px, pz] of layout.poles) {
            const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz);
            if (d >= POLE_CLEARANCE) continue;
            if (d < 1e-9) { z = pz + POLE_CLEARANCE; continue; }      // right on the pole: step out in front
            x = px + dx / d * POLE_CLEARANCE;
            z = pz + dz / d * POLE_CLEARANCE;
        }
        return [x, z];
    }

    // The solid boxes a ball bounces off (world coordinates)
    function boxes() {
        const list = [];
        for (const s of layout.steps) list.push({ min: s.min, max: s.max, surface: 'stand' });
        for (const w of layout.walls) list.push({ min: w.min, max: w.max, surface: 'wall' });
        return list;
    }

    // The turn-start camera: high above the near baseline, the whole court in frame
    function overview() {
        if (layout.name !== 'full') return null;
        return { eye: [0, 19, -16], at: [0, 0, FULL.halfCourtZ - 2] };
    }

    return { FULL, POLE_CLEARANCE, set, current, name, standHeight, clamp, boxes, overview };
})();

if (typeof module !== 'undefined') module.exports = Arena;

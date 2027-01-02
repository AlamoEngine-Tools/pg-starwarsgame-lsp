// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { axisRange } from "./turretHandles";
import {
    elevationRadius,
    knobPoint,
    knobRadius,
    reachOf,
    stopTicks,
    trackPlane,
    trackPoint,
    trackPoints,
    trackRadius,
    trackSegments,
    turretReach,
} from "./turretTrack";

function close(actual: number, expected: number, what: string): void {
    assert.ok(
        Math.abs(actual - expected) < 1e-6,
        `${what}: ${actual} is not ${expected}`,
    );
}

describe("trackPlane", () => {
    it("puts traverse and elevation in their own planes, and there is no third", () => {
        assert.equal(trackPlane(axisRange("yaw", 45)), "traverse");
        assert.equal(trackPlane(axisRange("pitch", 45)), "elevation");
    });
});

describe("trackPoint", () => {
    // Zero is straight ahead, along local +X - the same zero the fire bones use and the same one
    // the aim readout counts from.
    it("puts zero degrees on the bone forward axis", () => {
        assert.deepEqual(trackPoint("traverse", 0, 10), [10, 0, 0]);
        assert.deepEqual(trackPoint("elevation", 0, 10), [10, 0, 0]);
    });

    it("swings traverse across Y, which is the lateral axis", () => {
        const [x, y, z] = trackPoint("traverse", 90, 10);

        close(x, 0, "x");
        close(y, 10, "y");
        assert.equal(z, 0);
    });

    // Positive pitch is nose UP, matching the viewport's own elevation convention.
    it("swings elevation into +Z, which is up", () => {
        const [x, y, z] = trackPoint("elevation", 90, 10);

        close(x, 0, "x");
        assert.equal(y, 0);
        close(z, 10, "z");
    });

    it("keeps every point on the radius, whatever the angle", () => {
        for (const degrees of [0, 17, 45, 123, -80, 200]) {
            const [x, y, z] = trackPoint("traverse", degrees, 7);

            close(Math.hypot(x, y, z), 7, `radius at ${degrees}`);
        }
    });
});

describe("trackPoints", () => {
    /**
     * The track spans the legal range and nothing more. A full circle on a turret bounded to plus
     * or minus 45 would claim a reach the unit has not got, and the reader has to see the stop
     * before reaching it rather than by pushing against it.
     */
    it("spans exactly the legal range on a bounded axis", () => {
        const points = trackPoints(axisRange("yaw", 45), 10, 8);

        assert.equal(points.length, 9);
        assert.deepEqual(points[0], trackPoint("traverse", -45, 10));
        assert.deepEqual(
            points[points.length - 1],
            trackPoint("traverse", 45, 10),
        );
    });

    // A closed ring's last point IS its first, and drawing both leaves a seam.
    it("closes a free axis into a full ring without repeating a point", () => {
        const points = trackPoints(axisRange("yaw", 360), 10, 8);

        assert.equal(points.length, 8);
        assert.notDeepEqual(points[0], points[points.length - 1]);
    });

    it("gives a free axis the whole circle", () => {
        const points = trackPoints(axisRange("yaw", 180), 10, 4);

        assert.equal(points.length, 4);
        close(points[1][1], 10, "a quarter turn lands on +Y");
    });
});

describe("trackSegments", () => {
    it("pairs the points up into segments", () => {
        // 8 spans between 9 points, two ends each, three numbers each.
        assert.equal(
            trackSegments(axisRange("yaw", 45), 10, 8).length,
            8 * 2 * 3,
        );
    });

    it("adds the closing segment on a free axis, and only there", () => {
        assert.equal(
            trackSegments(axisRange("yaw", 360), 10, 8).length,
            8 * 2 * 3,
        );
        assert.equal(
            trackSegments(axisRange("yaw", 45), 10, 8).length,
            8 * 2 * 3,
        );
    });
});

describe("stopTicks", () => {
    it("marks both ends of a bounded axis", () => {
        // Two ticks, two ends each, three numbers each.
        assert.equal(stopTicks(axisRange("yaw", 45), 10, 2).length, 2 * 2 * 3);
    });

    // The absence IS the information: a track with no ticks is a turret with no stops.
    it("marks nothing on an axis that has no stops", () => {
        assert.deepEqual(stopTicks(axisRange("yaw", 360), 10, 2), []);
        assert.deepEqual(stopTicks(axisRange("yaw", 0), 10, 2), []);
    });

    it("crosses the track rather than sitting beside it", () => {
        const ticks = stopTicks(axisRange("yaw", 90), 10, 4);
        const inner = Math.hypot(ticks[0], ticks[1], ticks[2]);
        const outer = Math.hypot(ticks[3], ticks[4], ticks[5]);

        close(inner, 8, "inner end");
        close(outer, 12, "outer end");
    });
});

describe("knobPoint", () => {
    it("sits on the track, at the angle the turret is pointed", () => {
        assert.deepEqual(
            knobPoint(axisRange("yaw", 45), 30, 10),
            trackPoint("traverse", 30, 10),
        );
        assert.deepEqual(
            knobPoint(axisRange("pitch", 45), -20, 10),
            trackPoint("elevation", -20, 10),
        );
    });
});

describe("trackRadius", () => {
    // Around the turret it turns. Measured on a mod's Star Destroyer: its turrets reach 15 units
    // from their bone on a hull 1,232 units across, and a track sized from the hull stood 74 units
    // out, five turrets wide. A tenth outside the reach: at a quarter the AT-AT's knob stood a
    // quarter of its head's length off the gun tips.
    it("sits just outside what the turret carries, whatever the size of the hull", () => {
        close(trackRadius(1232, 16), 17.6, "a turret on a 1,232-unit hull");
        close(trackRadius(40, 16), 17.6, "the same turret on a 40-unit hull");
    });

    // A turret bone with no geometry of its own: the hull is all there is to size it against.
    it("is a small part of the hull for a turret that carries nothing", () => {
        close(trackRadius(600, 0), 36, "600-unit hull");
        close(trackRadius(200, 0), 12, "200-unit hull");
    });

    it("never shrinks below something a pointer can hit where the hull decides", () => {
        assert.equal(trackRadius(0, 0), 6);
        assert.equal(trackRadius(10, 0), 6);
    });

    /**
     * The fraction was measured, not chosen: at 0.18 the Gargantuan's six tracks each reached about
     * a third of the hull and grew into one another. A track must stay well inside the hull it sits
     * on, because the count it has to survive is dozens rather than six.
     */
    it("keeps a track small enough that many of them stay separable", () => {
        assert.ok(
            trackRadius(600, 0) < 600 / 8,
            `${trackRadius(600, 0)} is not a small part of the hull`,
        );
    });
});

describe("knobRadius", () => {
    // Measured on the T4B tank: a traverse track of 23.53 on a model 60.76 across. Its knob, at 3.1
    // hundredths of the model, keeps the share of its track.
    it("is eight hundredths of its track", () => {
        close(
            knobRadius(23.53, 60.76),
            0.08 * 23.53,
            "the T4B tank's traverse knob",
        );
        close(
            knobRadius(16.99, 1231.88),
            0.08 * 16.99,
            "a turret of a capital ship",
        );
    });

    // Measured on a turret whose bone is the model's root bone: tracks of 35.89 and 46.65 on a model
    // 71.48 across, whose knobs came to 4.0 and 5.2 hundredths of it.
    it("is never more than 3.2 hundredths of the model's span", () => {
        close(
            knobRadius(35.89, 71.48),
            0.032 * 71.48,
            "a traverse track round the whole model",
        );
        close(knobRadius(46.65, 71.48), 0.032 * 71.48, "its elevation track");
    });

    it("keeps its share of a model drawn at another size", () => {
        close(
            knobRadius(358.9, 714.8),
            10 * knobRadius(35.89, 71.48),
            "ten times the model",
        );
    });
});

describe("elevationRadius", () => {
    // Both knobs stand on their bone's forward axis at rest. Measured on the shipped models: the
    // AT-AT turns and elevates on one bone, and with both tracks at one size its knobs stood on one
    // point, where the traverse knob took every grab. Where both are easy to take they stand 0.32
    // (AT-ST) and 0.36 (Rebel anti-aircraft turret) of the traverse radius apart.
    it("runs outside the traverse track on a turret that turns and elevates about one point", () => {
        close(
            elevationRadius(20, 20, [0, 0, 0], [1, 0, 0]),
            26,
            "one bone, one size",
        );
    });

    // Measured on the Gargantuan's main turrets: a barrel bone a little in front of the turret bone,
    // whose own track put its knob 2 units from the traverse knob, on tracks of 26 and 36.
    it("keeps its knob three tenths of the traverse radius from the traverse knob", () => {
        const radius = elevationRadius(26, 36, [12, 0, 0], [1, 0, 0]);

        close(12 + radius - 36, 0.3 * 36, "how far apart the knobs stand");
    });

    it("grows outwards, never back into the turret", () => {
        close(
            elevationRadius(18, 20, [0, 0, 0], [1, 0, 0]),
            26,
            "a track that stood just inside the traverse track",
        );
    });

    // The T4B tank's barrel bone stands at one of its gun tips, beside the turret's axis: as its own
    // bone sizes it, its knob is 0.44 of the traverse radius from the traverse knob.
    it("stays as its own bone sizes it where its knob stands clear", () => {
        assert.equal(elevationRadius(12, 28, [23, 9, 0], [1, 0, 0]), 12);
        assert.equal(elevationRadius(4, 20, [0, 0, 0], [1, 0, 0]), 4);
    });

    it("measures along the way the elevation bone points", () => {
        // A bone that points up from below the traverse knob: its knob climbs past it.
        close(
            elevationRadius(19, 20, [20, 0, -19], [0, 0, 1]),
            25,
            "up through the traverse knob",
        );
    });

    it("counts in the traverse bone's units where the elevation bone is drawn at another size", () => {
        // A bone drawn twice as large: its track of 10 stands 20 out.
        close(
            elevationRadius(10, 20, [0, 0, 0], [2, 0, 0]),
            13,
            "a bone twice the size",
        );
    });
});

describe("reachOf", () => {
    const cube = { min: { x: -2, y: -2, z: -2 }, max: { x: 2, y: 2, z: 2 } };

    it("is how far the farthest corner of what a turret carries is from its bone", () => {
        close(reachOf([cube]), Math.sqrt(12), "a cube about the bone");
        close(
            reachOf([
                cube,
                { min: { x: 0, y: -1, z: 0 }, max: { x: 12, y: 4, z: 3 } },
            ]),
            13,
            "a barrel reaching forward",
        );
    });

    it("is nothing for a turret that carries nothing", () => {
        assert.equal(reachOf([]), 0);
    });
});

describe("turretReach", () => {
    const head = {
        min: { x: -1.8, y: -8.3, z: -6.4 },
        max: { x: 18.4, y: 8.3, z: 5 },
    };
    const flash = {
        min: { x: 16.5, y: -1.1, z: -8.5 },
        max: { x: 28.4, y: 6.9, z: -0.6 },
    };

    // Measured on the AT-AT: the head its turret bone carries reaches 21 units, and its muzzle
    // flashes, on bones the model file hides, reach 30. Sized by the flashes, the track stood at
    // twice the gun tips.
    it("is how far the pieces the model file shows reach, whatever else the bone carries", () => {
        close(
            turretReach([
                { box: head, shown: true },
                { box: flash, shown: false },
            ]),
            reachOf([head]),
            "a head with a hidden muzzle flash in front of it",
        );
    });

    // A turret the file keeps switched off until something shows it still has a size of its own.
    it("counts every piece of a turret whose file shows none of them", () => {
        close(
            turretReach([
                { box: head, shown: false },
                { box: flash, shown: false },
            ]),
            reachOf([head, flash]),
            "a turret that ships hidden",
        );
    });

    it("is nothing for a turret that carries nothing", () => {
        assert.equal(turretReach([]), 0);
    });
});

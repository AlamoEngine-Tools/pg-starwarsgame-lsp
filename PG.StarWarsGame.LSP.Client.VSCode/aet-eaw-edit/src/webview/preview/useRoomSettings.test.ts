// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    type CameraBinding,
    type CameraPreset,
    DEFAULT_VIEWER_SETTINGS,
    type LightRig,
    type ViewerSettings,
} from "../../shared/viewerSettings";
import { roomReducer } from "./useRoomSettings";

const isPreset = (view: string): boolean =>
    ["threeQuarter", "front", "side", "top"].includes(view);

/** A room with every value away from its default. */
const changed: ViewerSettings = {
    version: DEFAULT_VIEWER_SETTINGS.version + 1,
    grid: false,
    floor: true,
    floorLevel: 5,
    wireframe: true,
    heat: false,
    heatDebug: true,
    bloom: true,
    background: "sky",
    drawDistance: 4,
    lights: { sun: "moved" } as unknown as LightRig,
    cameraPresets: [{ id: "mine" }] as unknown as CameraPreset[],
    collapsedPanels: ["world"],
    cameraBindings: [{ kind: "SpaceUnit" }] as unknown as CameraBinding[],
    wind: { heading: 90, speed: 5 },
    weatherIntensity: 0.5,
    skeleton: true,
    boneLabels: "all",
    fireArcs: true,
    effectShaders: true,
    particles: false,
    particleSpeed: 2,
    cameraPreset: "front",
};

describe("the room", () => {
    it("puts every value back to its default, the camera preset included", () => {
        // The fixture has to change every value, or a value added later passes unseen.
        for (const key of Object.keys(
            DEFAULT_VIEWER_SETTINGS,
        ) as (keyof ViewerSettings)[]) {
            assert.notDeepEqual(
                changed[key],
                DEFAULT_VIEWER_SETTINGS[key],
                `${key} is not changed`,
            );
        }

        assert.deepEqual(
            roomReducer(changed, { type: "reset" }),
            DEFAULT_VIEWER_SETTINGS,
        );
    });

    it("restores what was stored, and a camera only when it names a preset", () => {
        assert.deepEqual(
            roomReducer(DEFAULT_VIEWER_SETTINGS, {
                type: "restored",
                stored: changed,
                isPreset,
            }),
            changed,
        );
        assert.equal(
            roomReducer(DEFAULT_VIEWER_SETTINGS, {
                type: "restored",
                stored: { ...changed, cameraPreset: "camera:1" },
                isPreset,
            }).cameraPreset,
            "",
        );
    });

    it("changes one value, and nothing when it is the same", () => {
        const gridless = roomReducer(DEFAULT_VIEWER_SETTINGS, {
            type: "set",
            key: "grid",
            value: false,
        });

        assert.equal(gridless.grid, false);
        assert.equal(
            roomReducer(gridless, { type: "set", key: "grid", value: false }),
            gridless,
        );
    });
});

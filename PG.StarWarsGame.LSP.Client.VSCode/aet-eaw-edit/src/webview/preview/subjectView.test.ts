// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { PreviewScene } from "../../protocol/modelPreview";
import { writtenElsewhere } from "../../shared/messageText";
import type { SubjectState } from "../../shared/subjectState";
import { modeAfterScene } from "./previewMode";
import {
    freshSubjectView,
    type SceneArrival,
    type SubjectView,
    subjectViewReducer,
} from "./subjectView";

/** A scene with only what the subject's state reads from it. */
function scene(subject: string, factions: string[] = []): PreviewScene {
    return {
        kind: "SpaceUnit",
        subject,
        problems: [{ severity: "warning", message: `${subject} warns` }],
        factions: factions.map((name) => ({ name })),
        hardpoints: [],
        particles: [],
        weapons: [],
        abilities: [],
        parts: [],
    } as unknown as PreviewScene;
}

function arrival(
    over: Partial<SceneArrival> & { scene: PreviewScene },
): SceneArrival {
    return {
        refresh: false,
        stored: null,
        faction: null,
        customColour: null,
        expectedParts: 2,
        modelDetail: null,
        ...over,
    };
}

const first = scene("Star_Destroyer", ["Empire"]);
const second = scene("Corellian_Corvette");

/** The first subject's state with every value the reader or the host can set changed. */
const touched: SubjectView = {
    scene: first,
    problems: [
        { severity: "error", message: writtenElsewhere("A part failed") },
    ],
    tally: {
        expectedParts: 30,
        arrivedParts: 30,
        requestedAssets: 12,
        settledAssets: 12,
        timedOut: true,
    },
    modelDetail: {
        model: "Star_Destroyer",
    } as unknown as SubjectView["modelDetail"],
    mode: "gameplay",
    animation: "Idle_00",
    boneFilter: "HP_",
    boneFilterMode: "regex",
    collapsed: new Set(["Root"]),
    openEffectGroups: new Set(["family:engines"]),
    effectFilter: "pe_",
    effectFilterMode: "wildcard",
    emitters: ["Smoke"],
    hiddenEmitters: new Set([0]),
    hiddenWeapons: new Set(["HP_Laser_01"]),
    activeAbilities: new Set(["Tractor_Beam"]),
    projectileSearch: "Proj_",
    projectileNote: "Proj_Ion could not be read.",
    attackerProjectile: "Proj_Ship_Laser",
    sweeping: new Set(["HP_Laser_01"]),
    alt: 2,
    lod: 1,
    destroyed: new Set(["HP_Laser_01"]),
    faction: "Empire",
    customColour: "#ff0000",
    attachmentIssues: [
        "HP_Laser_01 - No bone",
    ] as unknown as SubjectView["attachmentIssues"],
    hasWeather: true,
};

describe("the subject on screen", () => {
    it("keeps no value of one subject on the next", () => {
        const fresh = freshSubjectView();
        // The fixture has to change every value, or a value added later passes unseen.
        for (const key of Object.keys(fresh) as (keyof SubjectView)[]) {
            assert.notDeepEqual(
                touched[key],
                fresh[key],
                `${key} is not touched`,
            );
        }

        const next = subjectViewReducer(touched, {
            type: "sceneArrived",
            arrival: arrival({ scene: second }),
        });

        assert.deepEqual(next, {
            ...fresh,
            scene: second,
            problems: second.problems,
            tally: { ...fresh.tally, expectedParts: 2 },
            mode: modeAfterScene(
                touched.mode,
                "SpaceUnit",
                {
                    animations: 0,
                    hardpoints: 0,
                    particles: 0,
                    weapons: 0,
                    abilities: 0,
                },
                false,
            ),
        });
    });

    it("puts back where the subject was left, and wears the chosen tint where it can", () => {
        const stored = {
            alt: 1,
            lod: null,
            destroyed: ["HP_Engine"],
            hiddenEmitters: [3],
            animation: "Move_00",
            filterText: "Engine",
            filterMode: "wildcard",
            collapsed: ["Hull"],
            hidden: [],
        } as unknown as SubjectState;

        const next = subjectViewReducer(freshSubjectView(), {
            type: "sceneArrived",
            arrival: arrival({
                scene: first,
                stored,
                faction: "Empire",
                customColour: "#00ff00",
            }),
        });

        assert.deepEqual(next.destroyed, new Set(["HP_Engine"]));
        assert.deepEqual(next.hiddenEmitters, new Set([3]));
        assert.equal(next.animation, "Move_00");
        assert.equal(next.boneFilter, "Engine");
        assert.equal(next.boneFilterMode, "wildcard");
        assert.deepEqual(next.collapsed, new Set(["Hull"]));
        assert.equal(next.faction, "Empire");
        assert.equal(next.customColour, "#00ff00");
    });

    it("drops a chosen faction the subject does not have", () => {
        const next = subjectViewReducer(freshSubjectView(), {
            type: "sceneArrived",
            arrival: arrival({ scene: second, faction: "Empire" }),
        });

        assert.equal(next.faction, "");
    });

    it("keeps the lens through a refresh", () => {
        const next = subjectViewReducer(touched, {
            type: "sceneArrived",
            arrival: arrival({ scene: first, refresh: true }),
        });

        assert.equal(next.mode, "gameplay");
    });

    it("keeps the unfolded effect groups through a refresh", () => {
        const next = subjectViewReducer(touched, {
            type: "sceneArrived",
            arrival: arrival({ scene: first, refresh: true }),
        });

        assert.deepEqual(next.openEffectGroups, new Set(["family:engines"]));
    });

    it("keeps the search of the effect groups through a refresh, and drops it for a new subject", () => {
        const refreshed = subjectViewReducer(touched, {
            type: "sceneArrived",
            arrival: arrival({ scene: first, refresh: true }),
        });
        const next = subjectViewReducer(touched, {
            type: "sceneArrived",
            arrival: arrival({ scene: second }),
        });

        assert.equal(refreshed.effectFilter, "pe_");
        assert.equal(refreshed.effectFilterMode, "wildcard");
        assert.equal(next.effectFilter, "");
        assert.equal(next.effectFilterMode, "text");
    });

    it("changes one value, and nothing when it is the same", () => {
        const fresh = freshSubjectView();
        const picked = subjectViewReducer(fresh, {
            type: "set",
            key: "animation",
            value: "Idle_00",
        });
        const counted = subjectViewReducer(picked, {
            type: "set",
            key: "tally",
            value: (current) => ({
                ...current,
                arrivedParts: current.arrivedParts + 1,
            }),
        });

        assert.equal(picked.animation, "Idle_00");
        assert.equal(counted.tally.arrivedParts, 1);
        assert.equal(
            subjectViewReducer(picked, {
                type: "set",
                key: "animation",
                value: "Idle_00",
            }),
            picked,
        );
    });
});

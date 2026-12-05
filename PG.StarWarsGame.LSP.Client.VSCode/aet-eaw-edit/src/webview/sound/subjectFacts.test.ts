// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type {
    SoundPlayerSound,
    SoundPlayerSubject,
} from "../../protocol/panels/soundPlayer";
import { subjectFacts, subjectKindLabel } from "./subjectFacts";

function sound(name: string, role: SoundPlayerSound["role"]): SoundPlayerSound {
    return {
        name,
        path: `Data/Audio/SFX/${name}`,
        role,
        data: null,
        error: null,
    };
}

function subject(
    kind: SoundPlayerSubject["kind"],
    sounds: SoundPlayerSound[],
    presets: string[] = [],
): SoundPlayerSubject {
    return {
        type: "subject",
        kind,
        name: kind === "file" ? "Example_Blast_01.wav" : "Example_Blast_SFX",
        reason: null,
        presets,
        playSequentially: false,
        origin: null,
        originName: null,
        layers: [],
        revealReason: null,
        sounds,
    };
}

describe("the sound player's header (#499)", () => {
    it("says a file is a sound file, and an event what it is and how many sounds it holds", () => {
        assert.equal(
            subjectKindLabel(subject("file", [sound("a.wav", "main")])),
            "Sound file",
        );
        assert.equal(
            subjectKindLabel(subject("sfxEvent", [sound("a.wav", "main")])),
            "SFX event - 1 sound",
        );
        assert.equal(
            subjectKindLabel(
                subject("sfxEvent", [
                    sound("pre.wav", "pre"),
                    sound("a.wav", "main"),
                    sound("b.wav", "main"),
                ]),
            ),
            "SFX event - 3 sounds",
        );
    });

    it("holds a file's path in its details", () => {
        assert.deepEqual(
            subjectFacts(subject("file", [sound("a.wav", "main")])),
            [["Path", "Data/Audio/SFX/a.wav"]],
        );
    });

    it("holds what an event copies and how many sounds each of its lists holds", () => {
        assert.deepEqual(
            subjectFacts(
                subject(
                    "sfxEvent",
                    [
                        sound("pre.wav", "pre"),
                        sound("a.wav", "main"),
                        sound("a.wav", "main"),
                    ],
                    ["Preset_Blast", "Preset_Base"],
                ),
            ),
            [
                ["Copies", "Preset_Blast -> Preset_Base"],
                ["Pre samples", "1"],
                ["Samples", "2"],
                ["Post samples", "0"],
            ],
        );
        assert.deepEqual(subjectFacts(subject("sfxEvent", []))[0], [
            "Copies",
            "No preset",
        ]);
    });
});

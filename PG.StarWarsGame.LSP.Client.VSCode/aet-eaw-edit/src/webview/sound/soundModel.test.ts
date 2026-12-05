// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    cardFacts,
    channelsLabel,
    durationLabel,
    factsLine,
    headerFacts,
    peaks,
    playheadAt,
    roleGroups,
    rulerTicks,
    volumeGain,
    volumeLabel,
} from "./soundModel";

/** A RIFF/WAVE header with one fmt chunk and an empty data chunk, as the games ship their effects. */
function wav(
    tag: number,
    channels: number,
    rate: number,
    bits: number,
): Uint8Array {
    const bytes = new Uint8Array(44);
    const view = new DataView(bytes.buffer);
    bytes.set([0x52, 0x49, 0x46, 0x46], 0);
    view.setUint32(4, 36, true);
    bytes.set([0x57, 0x41, 0x56, 0x45, 0x66, 0x6d, 0x74, 0x20], 8);
    view.setUint32(16, 16, true);
    view.setUint16(20, tag, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, (rate * channels * bits) / 8, true);
    view.setUint16(32, (channels * bits) / 8, true);
    view.setUint16(34, bits, true);
    bytes.set([0x64, 0x61, 0x74, 0x61], 36);
    return bytes;
}

/** An MPEG audio frame header, after an ID3v2 tag when asked. */
function mp3(header: number[], id3 = false): Uint8Array {
    const tag = id3 ? [0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 2, 0, 0] : [];
    return new Uint8Array([...tag, ...header, 0, 0, 0, 0]);
}

describe("headerFacts", () => {
    it("reads a WAV's encoding, sample rate and channels from its fmt chunk", () => {
        assert.deepEqual(headerFacts(wav(1, 1, 22050, 16)), {
            container: "WAV",
            encoding: "PCM 16-bit",
            sampleRate: 22050,
            channels: 1,
        });
        assert.equal(
            headerFacts(wav(0x11, 2, 44100, 4))?.encoding,
            "IMA ADPCM",
        );
    });

    it("reads an MP3's MPEG version, layer, sample rate and channels from its first frame", () => {
        // MPEG-1 Layer III, 128 kbit/s, 44.1 kHz, joint stereo - after an ID3v2 tag.
        assert.deepEqual(headerFacts(mp3([0xff, 0xfb, 0x90, 0x44], true)), {
            container: "MP3",
            encoding: "MPEG-1 Layer III",
            sampleRate: 44100,
            channels: 2,
        });
        // The same frame in mono.
        assert.equal(headerFacts(mp3([0xff, 0xfb, 0x90, 0xc4]))?.channels, 1);
    });

    it("reads nothing from bytes that are neither", () => {
        assert.equal(headerFacts(new Uint8Array([1, 2, 3, 4, 5, 6])), null);
    });
});

describe("peaks", () => {
    it("gives each column the lowest and highest sample it covers", () => {
        const samples = new Float32Array([0.1, -0.5, 0.25, 0.9, -0.2, 0]);
        assert.deepEqual(
            Array.from(peaks(samples, 2)),
            [-0.5, 0.25, -0.2, 0.9].map((v) => Math.fround(v)),
        );
    });

    it("gives a column that falls between two samples the nearer one, so no column is empty", () => {
        const result = peaks(new Float32Array([0.5, -0.5]), 4);
        assert.equal(result.length, 8);
        assert.ok(Array.from(result).every((v) => v !== 0));
    });
});

describe("factsLine", () => {
    it("says the container, rate, channels, duration and size, as the dock's header does", () => {
        assert.equal(
            factsLine({
                container: "WAV",
                encoding: "PCM 16-bit",
                sampleRate: 22050,
                channels: 1,
                duration: 1.82,
                size: 79872,
            }),
            "WAV - 22,050 Hz - Mono - 1.82 s - 78 KB",
        );
    });
});

describe("labels", () => {
    it("says a sound card's facts on two lines, each a list of whole facts: what it sounds like, then how it is stored", () => {
        assert.deepEqual(
            cardFacts({
                container: "WAV",
                encoding: "PCM 16-bit",
                sampleRate: 22050,
                channels: 1,
                duration: 1.82,
                size: 79_872,
            }),
            [
                ["WAV", "22,050 Hz", "Mono", "1.82 s"],
                ["PCM 16-bit", "78 KB"],
            ],
        );
        assert.deepEqual(
            cardFacts({
                container: "WAV",
                encoding: "Format tag 0x1234",
                sampleRate: 22050,
                channels: 1,
                duration: null,
                size: 1_024,
            }),
            [
                ["WAV", "22,050 Hz", "Mono"],
                ["Format tag 0x1234", "1 KB"],
            ],
        );
    });

    it("names one and two channels, and counts more", () => {
        assert.deepEqual([1, 2, 6].map(channelsLabel), [
            "Mono",
            "Stereo",
            "6 channels",
        ]);
    });

    it("says a duration in seconds to two places, and a long one in minutes", () => {
        assert.deepEqual([0.5, 1.824, 75.25].map(durationLabel), [
            "0.50 s",
            "1.82 s",
            "1:15.25",
        ]);
    });
});

describe("playheadAt", () => {
    // The stage's ruler (#499): round steps, as many as fit without their labels touching.
    describe("rulerTicks", () => {
        it("marks a short sound every half second across a wide stage", () => {
            assert.deepEqual(rulerTicks(1.82, 600), [
                { at: 0, label: "0.0 s" },
                { at: 0.5, label: "0.5 s" },
                { at: 1, label: "1.0 s" },
                { at: 1.5, label: "1.5 s" },
            ]);
        });

        it("marks a long one in whole seconds, and fewer of them on a narrow stage", () => {
            assert.deepEqual(
                rulerTicks(12, 300).map((t) => t.label),
                ["0 s", "5 s", "10 s"],
            );
        });

        it("marks nothing where there is nothing to measure", () => {
            assert.deepEqual(rulerTicks(0, 600), []);
            assert.deepEqual(rulerTicks(2, 0), []);
        });
    });

    const playing = {
        playing: true,
        from: 0.5,
        since: 10,
        speed: 1,
        loop: false,
    };

    it("stands where it was paused", () => {
        assert.equal(playheadAt({ ...playing, playing: false }, 99, 2), 0.5);
    });

    it("runs from where it started at the speed set", () => {
        assert.equal(playheadAt(playing, 11, 2), 1.5);
        assert.equal(playheadAt({ ...playing, speed: 0.5 }, 11, 2), 1);
    });

    it("stops at the end of a sound played once, and wraps one that loops", () => {
        assert.equal(playheadAt(playing, 20, 2), 2);
        assert.equal(playheadAt({ ...playing, loop: true }, 12, 2), 0.5);
    });
});

describe("volume", () => {
    it("tapers the slider as the ear hears it: half way is a quarter of the gain", () => {
        assert.equal(volumeGain(0), 0);
        assert.equal(volumeGain(0.5), 0.25);
        assert.equal(volumeGain(1), 1);
    });

    it("keeps the gain inside silence and the recording's own level", () => {
        assert.equal(volumeGain(-0.2), 0);
        assert.equal(volumeGain(1.5), 1);
    });

    it("reads the slider as a percentage", () => {
        assert.equal(volumeLabel(0.5), "50%");
        assert.equal(volumeLabel(0), "0%");
    });
});

describe("roleGroups (#499)", () => {
    const sound = (role: "pre" | "main" | "post") => ({ role });

    it("groups an event's sounds by list, in the order a play takes them, keeping each sound's index", () => {
        assert.deepEqual(
            roleGroups([
                sound("pre"),
                sound("pre"),
                sound("main"),
                sound("post"),
                sound("post"),
                sound("post"),
            ]),
            [
                { role: "pre", indices: [0, 1] },
                { role: "main", indices: [2] },
                { role: "post", indices: [3, 4, 5] },
            ],
        );
    });

    it("leaves out an empty pre or post list and keeps the primary list even when empty", () => {
        assert.deepEqual(roleGroups([sound("main"), sound("main")]), [
            { role: "main", indices: [0, 1] },
        ]);
        assert.deepEqual(roleGroups([sound("pre")]), [
            { role: "pre", indices: [0] },
            { role: "main", indices: [] },
        ]);
        assert.deepEqual(roleGroups([]), [{ role: "main", indices: [] }]);
    });

    it("keeps a repeated sound once per slot, as the engine lists it", () => {
        assert.deepEqual(
            roleGroups([sound("pre"), sound("pre"), sound("pre")]),
            [
                { role: "pre", indices: [0, 1, 2] },
                { role: "main", indices: [] },
            ],
        );
    });
});

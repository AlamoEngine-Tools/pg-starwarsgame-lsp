// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What a sound file says about itself, its waveform and where its playhead stands (#499): the parts of
// the Mod Browser's sound tiles and the sound player that need no audio device, so they are tested here.
//
// Measured on what both games ship, all of it packed: RIFF WAV with 16-bit PCM at 11,025, 22,050 and
// 44,100 Hz, and MPEG-1 Layer III at 44,100 Hz - speech mono, music stereo.

import * as l10n from "@vscode/l10n";

import type { SoundRole } from "../../protocol/panels/soundPlayer";
import { fileSize } from "../modBrowserModel";

/** What a sound's header says: read without decoding, so a file no decoder plays still has its facts. */
export interface HeaderFacts {
    /** `WAV` or `MP3`. */
    container: string;
    /** `PCM 16-bit`, `IMA ADPCM`, `MPEG-1 Layer III`. */
    encoding: string;
    sampleRate: number;
    channels: number;
}

/** A sound's facts: its header's, its decoded length and its file's size. */
export interface SoundFacts extends HeaderFacts {
    /** Seconds, as the decoder counts them; null when no decoder plays the file. */
    duration: number | null;
    /** The file's size in bytes. */
    size: number;
}

const RIFF = 0x52494646;
const WAVE = 0x57415645;
const FMT = 0x666d7420;

/** The WAVE format tags with a name of their own; any other is said by its number. */
function wavEncoding(tag: number, bits: number): string {
    switch (tag) {
        case 0x0001:
        case 0xfffe:
            return l10n.t("PCM {0}-bit", bits);
        case 0x0002:
            return "MS ADPCM";
        case 0x0003:
            return l10n.t("Float {0}-bit", bits);
        case 0x0011:
            return "IMA ADPCM";
        case 0x0055:
            return l10n.t("MPEG Layer III");
        default:
            return l10n.t(
                "Format tag {0}",
                `0x${tag.toString(16).padStart(4, "0")}`,
            );
    }
}

function wavFacts(view: DataView): HeaderFacts | null {
    let at = 12;
    while (at + 8 <= view.byteLength) {
        const id = view.getUint32(at);
        const size = view.getUint32(at + 4, true);
        if (id === FMT && at + 24 <= view.byteLength) {
            return {
                container: "WAV",
                encoding: wavEncoding(
                    view.getUint16(at + 8, true),
                    view.getUint16(at + 22, true),
                ),
                channels: view.getUint16(at + 10, true),
                sampleRate: view.getUint32(at + 12, true),
            };
        }
        at += 8 + size + (size & 1);
    }
    return null;
}

/** An MPEG audio frame header's sample rates, by version bits: MPEG-1, MPEG-2, MPEG-2.5. */
const MPEG_RATES: Record<number, readonly number[]> = {
    3: [44100, 48000, 32000],
    2: [22050, 24000, 16000],
    0: [11025, 12000, 8000],
};
const MPEG_VERSIONS: Record<number, string> = { 3: "1", 2: "2", 0: "2.5" };
const MPEG_LAYERS: Record<number, string> = { 3: "I", 2: "II", 1: "III" };

function mp3Facts(bytes: Uint8Array): HeaderFacts | null {
    let at = 0;
    // An ID3v2 tag first: its size is four 7-bit bytes after the ten-byte header's flags.
    if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
        at =
            10 +
            ((bytes[6] << 21) | (bytes[7] << 14) | (bytes[8] << 7) | bytes[9]);
    }
    for (; at + 4 <= bytes.length; at++) {
        if (bytes[at] !== 0xff || (bytes[at + 1] & 0xe0) !== 0xe0) {
            continue;
        }
        const version = (bytes[at + 1] >> 3) & 3;
        const layer = (bytes[at + 1] >> 1) & 3;
        const rate = (bytes[at + 2] >> 2) & 3;
        if (version === 1 || layer === 0 || rate === 3) {
            continue;
        }
        return {
            container: "MP3",
            encoding: l10n.t(
                "MPEG-{0} Layer {1}",
                MPEG_VERSIONS[version],
                MPEG_LAYERS[layer],
            ),
            sampleRate: MPEG_RATES[version][rate],
            // Channel mode 3 is a single channel; stereo, joint stereo and dual channel are two.
            channels: bytes[at + 3] >> 6 === 3 ? 1 : 2,
        };
    }
    return null;
}

/** What a sound file's header says, or null for bytes that are neither a WAV nor an MP3. */
export function headerFacts(bytes: Uint8Array): HeaderFacts | null {
    if (bytes.length >= 12) {
        const view = new DataView(
            bytes.buffer,
            bytes.byteOffset,
            bytes.byteLength,
        );
        if (view.getUint32(0) === RIFF && view.getUint32(8) === WAVE) {
            return wavFacts(view);
        }
    }
    return mp3Facts(bytes);
}

/**
 * The lowest and the highest sample under each of `columns` columns, as pairs: a column's two values
 * are where its line runs from and to. A column narrower than a sample takes the nearest one, so a
 * short sound drawn wide has no gaps.
 */
export function peaks(samples: Float32Array, columns: number): Float32Array {
    const out = new Float32Array(columns * 2);
    const n = samples.length;
    if (n === 0) {
        return out;
    }
    for (let c = 0; c < columns; c++) {
        const start = Math.min(n - 1, Math.floor((c * n) / columns));
        const end = Math.max(start + 1, Math.floor(((c + 1) * n) / columns));
        let low = samples[start];
        let high = low;
        for (let i = start + 1; i < end && i < n; i++) {
            const s = samples[i];
            if (s < low) {
                low = s;
            } else if (s > high) {
                high = s;
            }
        }
        out[c * 2] = low;
        out[c * 2 + 1] = high;
    }
    return out;
}

/** `Mono`, `Stereo`, `6 channels`. */
export function channelsLabel(channels: number): string {
    return channels === 1
        ? l10n.t("Mono")
        : channels === 2
          ? l10n.t("Stereo")
          : l10n.t("{0} channels", channels);
}

/** `1.82 s`; past a minute `1:15.25`. */
export function durationLabel(seconds: number): string {
    if (seconds < 60) {
        return l10n.t("{0} s", seconds.toFixed(2));
    }
    const minutes = Math.floor(seconds / 60);
    return `${minutes}:${(seconds - minutes * 60).toFixed(2).padStart(5, "0")}`;
}

/** `22,050 Hz`. */
export function rateLabel(rate: number): string {
    return l10n.t("{0} Hz", rate.toLocaleString("en-US"));
}

/** The facts in one line, as the player's dock header says them: `WAV - 22,050 Hz - Mono - 1.82 s - 78 KB`. */
export function factsLine(facts: SoundFacts): string {
    return [
        facts.container,
        rateLabel(facts.sampleRate),
        channelsLabel(facts.channels),
        ...(facts.duration === null ? [] : [durationLabel(facts.duration)]),
        fileSize(facts.size),
    ].join(" - ");
}

/**
 * A sound card's facts, on two lines: what it sounds like - `WAV`, `22,050 Hz`, `Mono`, `1.82 s` - and
 * how it is stored - `PCM 16-bit`, `78 KB`. Each a list of whole facts, so a narrow card breaks a line
 * between two facts and never inside one. A sound no decoder plays has no length to say.
 */
export function cardFacts(facts: SoundFacts): [string[], string[]] {
    return [
        [
            facts.container,
            rateLabel(facts.sampleRate),
            channelsLabel(facts.channels),
            ...(facts.duration === null ? [] : [durationLabel(facts.duration)]),
        ],
        [facts.encoding, fileSize(facts.size)],
    ];
}

/** A mark on the stage's time ruler: where it stands, in seconds, and what it reads. */
export interface RulerTick {
    at: number;
    label: string;
}

/** The steps a ruler counts in, in seconds: round numbers, finest first. */
const RULER_STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60];

/** The width a tick and its label need, in pixels, so neighbouring labels never touch. */
const TICK_SPACE = 80;

/**
 * The marks of a ruler `width` pixels wide over `duration` seconds: the finest round step whose marks all
 * fit, from the start to the last mark inside the sound.
 */
export function rulerTicks(duration: number, width: number): RulerTick[] {
    return rangeTicks(0, duration, width);
}

/**
 * The marks of a ruler `width` pixels wide from `from` to `to` seconds: the finest round step whose marks
 * all fit, from the first round mark at or after `from` to the last at or before `to`.
 */
export function rangeTicks(
    from: number,
    to: number,
    width: number,
): RulerTick[] {
    const span = to - from;
    if (span <= 0 || width <= 0) {
        return [];
    }
    const fit = Math.max(1, Math.floor(width / TICK_SPACE));
    const step =
        RULER_STEPS.find((s) => span / s <= fit) ??
        Math.ceil(span / fit / 60) * 60;
    const decimals = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
    const ticks: RulerTick[] = [];
    // `+ 0` turns the -0 that rounding a start of 0 up gives back into 0.
    const first = Math.ceil(from / step - 1e-9) + 0;
    for (let i = first; i * step <= to + 1e-9; i++) {
        const at = Math.round(i * step * 1e6) / 1e6;
        ticks.push({ at, label: l10n.t("{0} s", at.toFixed(decimals)) });
    }
    return ticks;
}

/** Where playback stands: started from `from` seconds at clock time `since`, or paused at `from`. */
export interface PlayState {
    playing: boolean;
    /** The playhead's place, in seconds of the sound, when playback last started or stopped. */
    from: number;
    /** The clock time, in seconds, playback last started at. */
    since: number;
    /** The playback rate: 1 is as recorded. */
    speed: number;
    loop: boolean;
}

/** The playhead at clock time `now`: it runs at the speed set, stops at the end, or wraps when looping. */
export function playheadAt(
    state: PlayState,
    now: number,
    duration: number,
): number {
    if (!state.playing) {
        return state.from;
    }
    const at = state.from + (now - state.since) * state.speed;
    if (state.loop && duration > 0) {
        return at % duration;
    }
    return Math.min(at, duration);
}

/**
 * The gain a volume slider's place stands for: its square, the taper a fader has, so the slider's middle sounds
 * half as loud rather than barely quieter. From silence to the recording's own level, never above it.
 */
export function volumeGain(volume: number): number {
    const clamped = Math.min(1, Math.max(0, volume));
    return clamped * clamped;
}

/** `50%`: where the volume slider stands. */
export function volumeLabel(volume: number): string {
    return l10n.t("{0}%", Math.round(volume * 100));
}

/** The lists an SFX event plays from, in the order a play takes them; a sound file is one primary. */
export const ROLE_ORDER: readonly SoundRole[] = ["pre", "main", "post"];

/** One list of a subject's sounds: its role and the indices of its sounds in the subject. */
export interface RoleGroup {
    role: SoundRole;
    indices: number[];
}

/**
 * A subject's sounds by list, in the order a play takes them, for the stage and the dock alike. A repeated
 * sound keeps one slot per listing, as the engine appends without deduplicating. A file and most events
 * have no pre or post samples: those lists are left out rather than shown empty; the primary list stays.
 */
export function roleGroups(
    sounds: readonly { role: SoundRole }[],
): RoleGroup[] {
    return ROLE_ORDER.map((role) => ({
        role,
        indices: sounds.flatMap((sound, i) => (sound.role === role ? [i] : [])),
    })).filter((group) => group.indices.length > 0 || group.role === "main");
}

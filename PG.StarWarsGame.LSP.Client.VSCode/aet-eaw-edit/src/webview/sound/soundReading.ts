// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A sound file read once for everything that shows or plays it (#499): the samples the browser's audio
// decoder makes of it, and what the file says about itself - or why no decoder plays it. The Mod Browser's
// Waveform and Sound tiles and the sound player start from one reading, so their facts agree.

import * as l10n from "@vscode/l10n";

import { headerFacts, type SoundFacts } from "./soundModel";

/** A sound's samples and facts, or the reason there are no samples. */
export interface SoundReading {
    /** The decoded samples, or null when no decoder plays the file. */
    audio: AudioBuffer | null;
    /** What the file says about itself; null when its header is neither a WAV's nor an MP3's. */
    facts: SoundFacts | null;
    reason: string | null;
}

/** The rate a file is decoded at when its header names none: the games' highest. */
const FALLBACK_RATE = 44100;

/**
 * Decodes a sound at the rate its header gives, so the samples are the file's own and not resampled to
 * the audio device's. The browser's decoder is the one the player plays with, so a file it reads here is
 * a file that plays.
 */
export async function readSound(bytes: Uint8Array): Promise<SoundReading> {
    const header = headerFacts(bytes);
    try {
        const context = new OfflineAudioContext(
            1,
            1,
            header?.sampleRate ?? FALLBACK_RATE,
        );
        // decodeAudioData takes the buffer it is given, so it gets a copy of its own.
        const audio = await context.decodeAudioData(bytes.slice().buffer);
        return {
            audio,
            facts: {
                container: header?.container ?? l10n.t("Unknown"),
                encoding: header?.encoding ?? l10n.t("Unknown"),
                sampleRate: header?.sampleRate ?? audio.sampleRate,
                channels: header?.channels ?? audio.numberOfChannels,
                duration: audio.duration,
                size: bytes.length,
            },
            reason: null,
        };
    } catch {
        return {
            audio: null,
            facts: header && { ...header, duration: null, size: bytes.length },
            reason: header
                ? l10n.t("No decoder plays {0}", header.encoding)
                : l10n.t("Not a WAV or an MP3 file"),
        };
    }
}

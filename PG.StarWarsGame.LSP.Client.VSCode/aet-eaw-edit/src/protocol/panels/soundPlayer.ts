// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The sound player's messages (#499): SoundPlayerPanel and soundPlayer.tsx.

import type { SymbolLayer } from "../modBrowser";

/** The bundle is listening; the subject can be sent. */
export interface SoundPlayerReady {
    type: "ready";
}

/** Shows the subject's file in the file manager. */
export interface SoundPlayerReveal {
    type: "reveal";
}

/** Puts the subject's name on the clipboard. */
export interface SoundPlayerCopyName {
    type: "copyName";
}

export type SoundPlayerToHost =
    SoundPlayerReady | SoundPlayerReveal | SoundPlayerCopyName;

/**
 * Which of an SFX event's lists a sound comes from: at most one pre sample plays before the primary and
 * one post sample after it. A sound file is a primary.
 */
export type SoundRole = "pre" | "main" | "post";

/** One sound the subject plays: its bytes, or why there are none. */
export interface SoundPlayerSound {
    name: string;
    /** Its game-relative path. */
    path: string;
    role: SoundRole;
    /** A primary sample's text, its `Text_ID` key and the text it names; none where there is no pairing. */
    text?: { key: string; text: string | null } | null;
    data: Uint8Array | null;
    error: string | null;
}

/**
 * What the player plays: a sound file, which is one sound, or an SFX event, which plays its samples. The
 * stage and the dock take a subject rather than a file, so both fit the same player.
 */
export interface SoundPlayerSubject {
    type: "subject";
    /** What the subject is, which the dock header says under its name. */
    kind: "file" | "sfxEvent";
    name: string;
    /** Why the subject plays nothing - an event not found, or one whose samples are not known - or none. */
    reason: string | null;
    /** The presets an SFX event copies, nearest first; empty for a file and an event that copies none. */
    presets: string[];
    /** An SFX event's samples play in turn rather than drawn: its `Play_Sequentially`. */
    playSequentially: boolean;
    /** The entry's origin as the Mod Browser has it - `game`, `project`, `layer:N` - or none when no entry has the path. */
    origin: string | null;
    originName: string | null;
    /** The project's layers, which name an origin as the Mod Browser names it. */
    layers: SymbolLayer[];
    /** Why Reveal does nothing - the reveal action's reason - or none when the file is on disk. */
    revealReason: string | null;
    /** The sounds, in the order the transport steps through them. */
    sounds: SoundPlayerSound[];
}

export type SoundPlayerToWebview = SoundPlayerSubject;

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What the sound player's dock header says about its subject (#499): what it is, under its name, and the
// facts its details card holds. A sound file's facts are on its card; the details hold where it is. An
// SFX event's are its own: the presets it copies and how many sounds each of its lists holds.

import * as l10n from "@vscode/l10n";

import type { SoundPlayerSubject } from "../../protocol/panels/soundPlayer";

/** `Sound file`; `SFX event - 3 sounds`. */
export function subjectKindLabel(subject: SoundPlayerSubject): string {
    if (subject.kind === "file") {
        return l10n.t("Sound file");
    }
    return subject.sounds.length === 1
        ? l10n.t("SFX event - 1 sound")
        : l10n.t("SFX event - {0} sounds", subject.sounds.length);
}

/** The details card's facts, as label and value. */
export function subjectFacts(subject: SoundPlayerSubject): [string, string][] {
    if (subject.kind === "file") {
        return [[l10n.t("Path"), subject.sounds[0]?.path ?? ""]];
    }
    const count = (role: string) =>
        String(subject.sounds.filter((s) => s.role === role).length);
    return [
        [
            l10n.t("Copies"),
            subject.presets.length > 0
                ? subject.presets.join(" -> ")
                : l10n.t("No preset"),
        ],
        [l10n.t("Pre samples"), count("pre")],
        [l10n.t("Samples"), count("main")],
        [l10n.t("Post samples"), count("post")],
    ];
}

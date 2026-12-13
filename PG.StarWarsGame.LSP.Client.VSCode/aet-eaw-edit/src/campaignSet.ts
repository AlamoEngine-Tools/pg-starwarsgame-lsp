// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What a Campaign_Set may be called. Pure: no `vscode` import, so the unit harness covers it.

import * as l10n from "@vscode/l10n";

import type { SymbolSpot } from "./protocol/modBrowser";
import { type MessageText, sentence } from "./shared/messageText";

/** A rename of a set, as the Mod Browser asks for it: its name, and where one member writes it. */
export interface SetRename {
    readonly set: string;
    readonly at: SymbolSpot;
}

/**
 * Why `next` cannot be a set's new name, or nothing when it can. The rules are the server's own for
 * a grouping value: it is XML text, so not empty and none of the characters that end a text node.
 */
export function setNameProblem(
    next: string,
    current: string,
): MessageText | undefined {
    const name = next.trim();
    if (name.length === 0) {
        return sentence(l10n.t("The name is empty."));
    }
    if (name === current) {
        return sentence(l10n.t("The set already has this name."));
    }
    if (/[<>&]/.test(name)) {
        return sentence(l10n.t("A set name cannot hold '<', '>' or '&'."));
    }
    return undefined;
}

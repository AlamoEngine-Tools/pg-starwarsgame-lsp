// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The setting that says how many rows a list of the Mod Browser loads (#378).
//
// Shared because both sides read it: the extension host reads the setting, which only it can, and
// the webview is told the number. Free of `vscode` so both can import it.

/** The setting's key. */
export const MAX_ROWS_SETTING = "aet-eaw-edit.editors.modBrowserMaxRows";

/** The setting's default, as package.json declares it. */
export const DEFAULT_MAX_ROWS = 5000;

/**
 * How many rows a list opens with and one answer holds, or null once the setting is emptied: every
 * list is then loaded whole. Anything that is no count of rows is the default.
 */
export function maxRowsFrom(setting: unknown): number | null {
    if (setting === null) {
        return null;
    }
    return typeof setting === "number" &&
        Number.isInteger(setting) &&
        setting > 0
        ? setting
        : DEFAULT_MAX_ROWS;
}

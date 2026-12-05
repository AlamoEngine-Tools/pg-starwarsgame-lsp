// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import * as fs from "fs";
import { samePath } from "./pathKey";

/**
 * A directory as the disk spells it, so a document selector matches VS Code's spelling.
 *
 * Only the spelling is taken from the disk. A directory reached through a junction or a symbolic
 * link stays where it was opened: VS Code names a file under the path the window opened it at, so
 * a selector naming the link's target selected none of the project's files.
 */
export function onDiskSpelling(
    directory: string,
    realpath: (path: string) => string = fs.realpathSync.native,
): string {
    try {
        const spelled = realpath(directory).replace(/\\/g, "/");
        return samePath(spelled, directory) ? spelled : directory;
    } catch {
        return directory;
    }
}

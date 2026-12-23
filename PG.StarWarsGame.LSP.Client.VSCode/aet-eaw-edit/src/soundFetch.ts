// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A sound's bytes for a webview, by its path (#499): the resolver's lookup on the server, the bytes off
// its pipe here. The Mod Browser's sound tiles and the sound player ask the same way and get the same
// answer.

import type { LspGateway } from "./lsp/lspGateway";
import { logLine } from "./log";
import { transferPayload, type TransferPayload } from "./previewTransfer";

export interface SoundBytes extends TransferPayload {
    /** The extension the file was found under. */
    format: string | null;
}

/** One sound, by its game-relative path. */
export async function fetchSound(
    gateway: LspGateway,
    path: string,
    have?: string,
): Promise<SoundBytes> {
    const result = await gateway.request("aet/getSound", { path, have });
    return {
        format: result.ok ? (result.value.format ?? null) : null,
        ...(await transferPayload(
            have,
            result.ok ? result.value : { error: result.message },
            logLine,
        )),
    };
}

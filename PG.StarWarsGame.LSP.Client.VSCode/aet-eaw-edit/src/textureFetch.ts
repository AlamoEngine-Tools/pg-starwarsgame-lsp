// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A texture's bytes for a webview, by its name: the game's texture lookup on the server, the bytes off
// its pipe here. The model preview asks for the textures a scene names, the Mod Browser for the one
// an entry is (#498); both ask the same way and get the same answer.

import type { LspGateway } from "./lsp/lspGateway";
import { logLine } from "./log";
import { transferPayload, type TransferPayload } from "./previewTransfer";

export interface TextureBytes extends TransferPayload {
    /** The extension the file was found under, which picks no decoder: the bytes do. */
    format: string | null;
}

/** How a texture is asked for. */
export interface TextureAsk {
    /** The version of the copy already held, if one is held. */
    have?: string;
    /** Whether an icon the mega texture packs answers the name where no file does. */
    megaTexture?: boolean;
}

/** One texture, or the word that the copy asked with still stands. */
export async function fetchTexture(
    gateway: LspGateway,
    name: string,
    { have, megaTexture }: TextureAsk = {},
): Promise<TextureBytes> {
    const result = await gateway.request("aet/getModelTexture", {
        name,
        have,
        megaTexture,
    });
    return {
        format: result.ok ? (result.value.format ?? null) : null,
        ...(await transferPayload(
            have,
            result.ok ? result.value : { error: result.message },
            logLine,
        )),
    };
}

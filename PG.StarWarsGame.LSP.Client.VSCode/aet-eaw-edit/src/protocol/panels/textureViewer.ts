// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The texture viewer's messages (#498): TextureViewerPanel and textureViewer.tsx.

import type { SymbolLayer } from "../modBrowser";

/** The bundle is listening; the texture can be sent. */
export interface TextureViewerReady {
    type: "ready";
}

/** Shows the texture's file in the file manager. */
export interface TextureViewerReveal {
    type: "reveal";
}

/** Puts the texture's name on the clipboard. */
export interface TextureViewerCopyName {
    type: "copyName";
}

export type TextureViewerToHost =
    TextureViewerReady | TextureViewerReveal | TextureViewerCopyName;

/** The texture the viewer shows: where it comes from, and its bytes or why there are none. */
export interface TextureViewerSubject {
    type: "subject";
    name: string;
    /** The entry's origin as the Mod Browser has it - `game`, `project`, `layer:N` - or none when no entry has the name. */
    origin: string | null;
    originName: string | null;
    /** The project's layers, which name an origin as the Mod Browser names it. */
    layers: SymbolLayer[];
    /** Why Reveal does nothing - the reveal action's reason - or none when the file is on disk. */
    revealReason: string | null;
    data: Uint8Array | null;
    error: string | null;
}

export type TextureViewerToWebview = TextureViewerSubject;

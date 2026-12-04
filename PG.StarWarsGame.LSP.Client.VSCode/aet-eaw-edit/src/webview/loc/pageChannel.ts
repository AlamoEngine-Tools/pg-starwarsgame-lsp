// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// How a localisation grid reaches its host (#384). Pure - it takes the transport it speaks over -
// so the envelope is unit-tested without a webview.
//
// The standalone editor's webview is the grid's alone: its messages travel as they are. As a page
// of the Mod Browser the grid shares a webview with the browser, whose host already answers
// `ready` with an outline and sends `refresh` to everything listening. So a page's messages travel
// in an envelope that names the page, both ways: the grid never hears the browser's messages, the
// browser never takes the grid's for its own, and two pages never answer for each other.

import type { LocalisationEditorToHost } from "../../protocol/panels/localisationEditor";
import {
    LOCALISATION_ENVELOPE,
    type ModBrowserLocalisationToHost,
} from "../../protocol/panels/modBrowser";
import type { Transport } from "../shared/vscodeApi";

/** A grid's way to its host: what it posts, and what it hears back. */
export interface LocChannel {
    post(message: LocalisationEditorToHost<unknown>): void;
    /** Subscribes to what the host sends this grid; returns the unsubscribe. */
    listen(handler: (message: unknown) => void): () => void;
}

/** The standalone editor's channel: the webview's transport as it is. */
export function directChannel(transport: Transport): LocChannel {
    return {
        post: (message) => transport.post(message),
        listen: (handler) => transport.listen(handler),
    };
}

/** The channel of one localisation page of the Mod Browser: every message in the page's envelope. */
export function pageChannel(transport: Transport, page: string): LocChannel {
    return {
        post(message) {
            const envelope: ModBrowserLocalisationToHost = {
                type: LOCALISATION_ENVELOPE,
                page,
                message,
            };
            transport.post(envelope);
        },
        listen: (handler) =>
            transport.listen((data) => {
                if (typeof data !== "object" || data === null) {
                    return;
                }
                const envelope = data as {
                    type?: unknown;
                    page?: unknown;
                    message?: unknown;
                };
                if (
                    envelope.type === LOCALISATION_ENVELOPE &&
                    envelope.page === page
                ) {
                    handler(envelope.message);
                }
            }),
    };
}

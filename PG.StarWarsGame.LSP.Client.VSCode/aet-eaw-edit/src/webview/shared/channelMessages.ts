// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Listening to a channel, for a component that is handed one.
//
// Apart from `vscodeApi`, which takes the page's API as it is imported: the story graph and the
// localisation grids run wherever a page mounts them, and never reach for the page themselves. A page
// listens through `useHostMessages`, which is this on the page's own transport.

import { useEffect, useRef } from "react";

/** What messages can be heard on: the page's transport, or one editor's channel on it. */
export interface MessageSource {
    /** Subscribes to the host's messages; returns the unsubscribe. */
    listen(handler: (message: unknown) => void): () => void;
}

/** Whether what arrived is a message of ours: every one carries its type. */
export function isMessage(message: unknown): message is { type: string } {
    return (
        typeof message === "object" &&
        message !== null &&
        typeof (message as { type?: unknown }).type === "string"
    );
}

/**
 * Hands the messages of `source` to `handler`, typed by what the host sends on it.
 *
 * The handler may change from render to render; the subscription does not, so a message is never
 * dropped between an unsubscribe and the next subscribe. The first message is asked for in an effect
 * AFTER this hook, so it is heard.
 */
export function useChannelMessages<T extends { type: string }>(
    source: MessageSource,
    handler: (message: T) => void,
): void {
    const current = useRef(handler);
    current.current = handler;
    useEffect(
        () =>
            source.listen((message) => {
                if (isMessage(message)) {
                    current.current(message as T);
                }
            }),
        [source],
    );
}

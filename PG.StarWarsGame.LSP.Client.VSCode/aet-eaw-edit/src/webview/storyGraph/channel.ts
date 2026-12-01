// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// How a story graph reaches its host (#385). Pure - it takes the transport it speaks over - so it
// is unit-tested without a webview.
//
// The graph is a component, and the page that mounts it hands it its channel. The graph's own
// webview is the graph's alone, so there the channel is the webview's transport as it is.

import type { StoryGraphToHost } from "../../protocol/panels/storyGraph";
import type { Transport } from "../shared/vscodeApi";

/** A graph's way to its host: what it posts, and what it hears back. */
export interface StoryGraphChannel {
    post(message: StoryGraphToHost): void;
    /** Subscribes to what the host sends this graph; returns the unsubscribe. */
    listen(handler: (message: unknown) => void): () => void;
}

/** The standalone graph's channel: the webview's transport as it is. */
export function directChannel(transport: Transport): StoryGraphChannel {
    return {
        post: (message) => transport.post(message),
        listen: (handler) => transport.listen(handler),
    };
}

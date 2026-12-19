// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The channel of the localisation grid a component is part of (#384). The page that shows the grid
// provides it. There is no default: the webview around a grid is the Mod Browser's, whose host would
// take a grid's bare message for one of the browser's own.

import { createContext, useContext } from "react";

import type { LocChannel } from "./pageChannel";

/** How a grid reaches its host. The page provides it; a grid outside a page has none. */
export const LocChannelContext = createContext<LocChannel | null>(null);

/** The channel of the grid this component is part of. */
export function useLocChannel(): LocChannel {
    const channel = useContext(LocChannelContext);
    if (channel === null) {
        throw new Error("A grid is shown outside a localisation page.");
    }

    return channel;
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Mod Browser's line to its host: what it posts, the requests the host relays to the project's
// server, and the pictures and sounds it reads for its tiles.

import { GET_MODEL_DETAIL } from "../../protocol/modelPreview";
import type { GetModelDetailResult } from "../../protocol/modelPreview";
import { createRequester } from "../shared/hostRequest";
import { poster, transport } from "../shared/vscodeApi";
import { createReadings } from "../modBrowserReadings";
import type { ModBrowserToHost } from "../../protocol/panels/modBrowser";

export const post = poster<ModBrowserToHost>();

/**
 * One request to this panel's project's server, relayed by the panel; null when the server answered
 * nothing, or did not answer in time - the relay used to wait for ever on a lost reply.
 */
export const request = createRequester(transport);

/** A model's detail for its preview's tree: one function, so the tile asks once per model. */
export function loadModelDetail(
    model: string,
): Promise<GetModelDetailResult | null> {
    return request(GET_MODEL_DETAIL, {
        modelReference: model,
    });
}

/**
 * The entries' pictures and sounds for their tiles: a texture's Picture and Texture tiles share one
 * reading, a sound's Waveform and Sound tiles another, and a refresh lets them all go.
 */
export const readings = createReadings(transport);

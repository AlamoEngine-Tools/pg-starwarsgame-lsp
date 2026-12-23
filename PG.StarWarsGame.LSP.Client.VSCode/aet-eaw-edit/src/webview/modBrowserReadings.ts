// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The Mod Browser's pictures and sounds (#498, #499): an entry's bytes from the host, read once for
// the tiles that show them, the newest few kept.
//
// Asked through the page's asker, so an answer that never comes gives the tile its reason once the
// wait is over - asked by hand, it left the tile waiting for ever.

import * as l10n from "@vscode/l10n";

import type {
    ModBrowserRequestSound,
    ModBrowserRequestTexture,
    ModBrowserSound,
    ModBrowserTexture,
} from "../protocol/panels/modBrowser";
import { pathKey } from "../pathKey";
import { createAsker, type RequesterOptions } from "./shared/hostRequest";
import type { Transport } from "./shared/vscodeApi";
import { readSound, type SoundReading } from "./sound/soundReading";
import { readTexture, type TextureReading } from "./texture/textureReading";

/** How many readings of each kind are kept: a texture's two tiles share one, and a few tabs' stay at hand. */
export const READINGS_KEPT = 8;

/**
 * How long a picture or a sound is waited for. Longer than a request: the host gives a transfer up
 * only once no byte has come for half a minute, so a large file still arriving takes longer than
 * that, and its answer is still worth having.
 */
export const READING_TIMEOUT_MS = 300_000;

/** An entry's pictures and sounds, by the name or the path a tile asks for. */
export interface Readings {
    texture(name: string): Promise<TextureReading>;
    sound(path: string): Promise<SoundReading>;
    /** Lets every reading go: the index changed, so what was read may be stale. */
    forget(): void;
}

/** Readings by key, the newest `READINGS_KEPT` of them held; a key is asked for once while held. */
function kept<R>(
    keyOf: (asked: string) => string,
    read: (asked: string) => Promise<R>,
): { (asked: string): Promise<R>; forget(): void } {
    const held = new Map<string, Promise<R>>();
    const reading = (asked: string): Promise<R> => {
        const key = keyOf(asked);
        const known = held.get(key);
        if (known !== undefined) {
            return known;
        }

        const fresh = read(asked);
        held.set(key, fresh);
        while (held.size > READINGS_KEPT) {
            held.delete(held.keys().next().value!);
        }
        return fresh;
    };
    return Object.assign(reading, { forget: () => held.clear() });
}

function isMessage(message: unknown): message is { type: unknown } {
    return typeof message === "object" && message !== null;
}

/** The pictures and sounds of a page whose host answers over `transport`. */
export function createReadings(
    transport: Transport,
    options: RequesterOptions = {},
): Readings {
    const waited = { timeoutMs: READING_TIMEOUT_MS, ...options };
    const askTexture = createAsker<string, ModBrowserTexture>(
        transport,
        {
            post: (name, request): ModBrowserRequestTexture => ({
                type: "requestTexture",
                name,
                request,
            }),
            answer: (message) =>
                isMessage(message) && message.type === "texture"
                    ? {
                          id: (message as ModBrowserTexture).request,
                          value: message as ModBrowserTexture,
                      }
                    : undefined,
        },
        waited,
    );
    const askSound = createAsker<string, ModBrowserSound>(
        transport,
        {
            post: (path, request): ModBrowserRequestSound => ({
                type: "requestSound",
                path,
                request,
            }),
            answer: (message) =>
                isMessage(message) && message.type === "sound"
                    ? {
                          id: (message as ModBrowserSound).request,
                          value: message as ModBrowserSound,
                      }
                    : undefined,
        },
        waited,
    );

    const reason = (answer: { error: string | null } | null): string =>
        answer === null
            ? l10n.t("No answer in time")
            : (answer.error ?? l10n.t("No file found"));

    const texture = kept(
        (name) => name.toLowerCase(),
        async (name) => {
            const answer = await askTexture(name);
            return answer?.data
                ? readTexture(answer.data)
                : { texture: null, facts: null, reason: reason(answer) };
        },
    );
    const sound = kept(pathKey, async (path) => {
        const answer = await askSound(path);
        return answer?.data
            ? readSound(answer.data)
            : { audio: null, facts: null, reason: reason(answer) };
    });

    return {
        texture,
        sound,
        forget: () => {
            texture.forget();
            sound.forget();
        },
    };
}

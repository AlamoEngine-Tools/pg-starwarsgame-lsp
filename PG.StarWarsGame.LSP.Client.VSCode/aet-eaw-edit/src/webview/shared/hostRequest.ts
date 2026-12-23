// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A webview's request to its panel's project's server, answered through the panel (#208).
//
// Two pages had built this by hand: the Mod Browser's waited for ever on a reply that never came, and
// the story graph's guarded its one method with a timeout of its own. One requester now does it for
// every page: an id per request, the response matched on it, and null when the host answers nothing
// or does not answer in time - so a dropped reply is an empty answer, never a page that hangs.
//
// The asks for bytes - a picture, a sound - travel as messages of their own, because bytes do not
// ride the relayed JSON requests. They go through the same asker all the same: built by hand, they
// were the last asks of a page that could wait for ever.

import type { HostRequest, HostResponse } from "../../protocol/panels/common";
import type {
    RequestMethod,
    RequestParams,
    RequestResult,
    StoryChainParams,
} from "../../protocol/requests";
import type { Transport } from "./vscodeApi";

/** Long enough for a large page of a list; a reply that takes longer is treated as lost. */
export const REQUEST_TIMEOUT_MS = 30_000;

/** How the requester waits. The timers are injectable so a test can fire them by hand. */
export interface RequesterOptions {
    timeoutMs?: number;
    setTimer?(fn: () => void, ms: number): unknown;
    clearTimer?(handle: unknown): void;
}

/**
 * What a page sends for a method: its params without the campaign faction, which only the page's
 * panel knows and adds on the way through.
 */
export type PageRequestParams<M extends RequestMethod> = Omit<
    RequestParams<M>,
    keyof StoryChainParams
>;

/** One request; null when the server answered nothing, failed, or did not answer in time. */
export type Requester = <M extends RequestMethod>(
    method: M,
    params?: PageRequestParams<M>,
    timeoutMs?: number,
) => Promise<RequestResult<M> | null>;

function isResponse(message: unknown): message is HostResponse {
    return (
        typeof message === "object" &&
        message !== null &&
        (message as { type?: unknown }).type === "response" &&
        typeof (message as { id?: unknown }).id === "number"
    );
}

/**
 * How one kind of ask travels: the message posted for a key under an id, and the id and the answer a
 * message from the host carries - undefined for a message that answers no ask of this kind.
 */
export interface AskShape<K, A> {
    post(key: K, id: number): unknown;
    answer(message: unknown): { id: number; value: A } | undefined;
}

/** One ask; null when the host answered nothing or did not answer in time. */
export type Asker<K, A> = (key: K, timeoutMs?: number) => Promise<A | null>;

/** An asker over one transport, with its own id sequence. */
export function createAsker<K, A>(
    transport: Transport,
    shape: AskShape<K, A>,
    options: RequesterOptions = {},
): Asker<K, A> {
    const setTimer =
        options.setTimer ??
        ((fn: () => void, ms: number): unknown => setTimeout(fn, ms));
    const clearTimer =
        options.clearTimer ??
        ((handle: unknown): void =>
            clearTimeout(handle as ReturnType<typeof setTimeout>));
    const waiting = new Map<number, (answer: A | null) => void>();
    let next = 1;

    transport.listen((message) => {
        const answered = shape.answer(message);
        if (answered === undefined) {
            return;
        }
        // Only an answer to an ask this asker made has someone waiting for it.
        const answer = waiting.get(answered.id);
        if (answer !== undefined) {
            waiting.delete(answered.id);
            answer(answered.value);
        }
    });

    return (
        key: K,
        timeoutMs = options.timeoutMs ?? REQUEST_TIMEOUT_MS,
    ): Promise<A | null> =>
        new Promise((resolve) => {
            const id = next++;
            const timer = setTimer(() => {
                if (waiting.delete(id)) {
                    resolve(null);
                }
            }, timeoutMs);
            waiting.set(id, (answer) => {
                clearTimer(timer);
                resolve(answer);
            });
            transport.post(shape.post(key, id));
        });
}

/** A requester over one transport, with its own id sequence. */
export function createRequester(
    transport: Transport,
    options: RequesterOptions = {},
): Requester {
    const ask = createAsker<Omit<HostRequest, "type" | "id">, unknown>(
        transport,
        {
            post: ({ method, params }, id): HostRequest => ({
                type: "request",
                id,
                method,
                params,
            }),
            answer: (message) =>
                isResponse(message)
                    ? { id: message.id, value: message.result ?? null }
                    : undefined,
        },
        options,
    );

    return <M extends RequestMethod>(
        method: M,
        params?: PageRequestParams<M>,
        timeoutMs?: number,
    ): Promise<RequestResult<M> | null> =>
        ask({ method, params }, timeoutMs) as Promise<RequestResult<M> | null>;
}

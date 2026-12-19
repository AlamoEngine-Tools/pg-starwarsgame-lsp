// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { startFlowLoop } from "./flowLoop";

/** A loop on stand-ins: frames run when the test says, the clock reads what it is set to. */
function rig(
    options: { hidden?: boolean; reduced?: boolean; flows?: boolean } = {},
) {
    const frames = new Map<number, () => void>();
    let nextId = 1;
    let clock = 1000;
    const drawn: number[] = [];
    const cleared: number[] = [];
    const kicks: (() => void)[] = [];
    let subscribed = 0;
    const canvas = {
        width: 10,
        height: 10,
        getContext: () => ({ clearRect: () => cleared.push(1) }),
    } as unknown as HTMLCanvasElement;
    const stop = startFlowLoop({
        canvas: () => canvas,
        handle: () => ({
            drawFlowTo: (_c: HTMLCanvasElement, elapsed: number) => {
                drawn.push(elapsed);
                return options.flows ?? true;
            },
        }),
        hidden: options.hidden ?? false,
        reduced: options.reduced ?? false,
        now: () => clock,
        requestFrame: (frame) => {
            frames.set(nextId, frame);
            return nextId++;
        },
        cancelFrame: (id) => frames.delete(id),
        redrawOn: [
            (kick) => {
                kicks.push(kick);
                subscribed++;
                return () => subscribed--;
            },
        ],
    });
    const runFrames = (): void => {
        for (const [id, frame] of [...frames]) {
            frames.delete(id);
            frame();
        }
    };
    return {
        stop,
        drawn,
        cleared,
        frames,
        kick: () => kicks.forEach((k) => k()),
        tick: (ms: number) => (clock += ms),
        runFrames,
        subscribed: () => subscribed,
    };
}

// The overlay restarted its loop on every render of the story graph, and with it the animation.
describe("the flow loop", () => {
    it("measures the flow from its start, across frames and redraws", () => {
        const loop = rig();
        loop.runFrames();
        loop.tick(250);
        loop.runFrames();
        loop.tick(250);
        loop.kick();
        loop.runFrames();
        assert.deepEqual(loop.drawn, [0, 250, 500]);
        loop.stop();
    });

    it("stops: cancels its frame and every subscription", () => {
        const loop = rig();
        assert.equal(loop.subscribed(), 1);
        loop.stop();
        assert.equal(loop.frames.size, 0);
        assert.equal(loop.subscribed(), 0);
    });

    it("draws nothing while hidden, and clears what was there", () => {
        const loop = rig({ hidden: true });
        loop.runFrames();
        assert.deepEqual(loop.drawn, []);
        assert.equal(loop.cleared.length, 1);
        loop.stop();
    });

    it("draws one still frame when motion is reduced", () => {
        const loop = rig({ reduced: true });
        loop.runFrames();
        loop.tick(500);
        loop.runFrames();
        assert.deepEqual(loop.drawn, [0]);
        loop.stop();
    });

    it("asks for no further frame once nothing flows", () => {
        const loop = rig({ flows: false });
        loop.runFrames();
        assert.equal(loop.frames.size, 0);
        loop.stop();
    });
});

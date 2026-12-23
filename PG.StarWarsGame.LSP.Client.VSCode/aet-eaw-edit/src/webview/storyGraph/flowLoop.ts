// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The loop that animates the simulation's flow along the edges, apart from the component that
// mounts it, so it can be run on stand-ins. Its clock runs from when it starts: the overlay starts
// it once per mount, and a redraw - a pan, a geometry change, a theme switch - continues the
// animation rather than restarting it.

/** What draws the flow: whether any is left to animate. */
export interface FlowDrawer {
    drawFlowTo(canvas: HTMLCanvasElement, elapsed: number): boolean;
}

export interface FlowLoopDeps {
    /** The canvas, while it is mounted. */
    canvas: () => HTMLCanvasElement | null;
    /** The editor that draws the flow, while there is one. */
    handle: () => FlowDrawer | null;
    hidden: boolean;
    /** A still frame instead of an animation. */
    reduced: boolean;
    now: () => number;
    requestFrame: (frame: () => void) => number;
    cancelFrame: (id: number) => void;
    /** What asks for a redraw: each subscribes and returns its unsubscribe. */
    redrawOn: ReadonlyArray<(redraw: () => void) => () => void>;
}

/** Starts the loop and returns what stops it. */
export function startFlowLoop(deps: FlowLoopDeps): () => void {
    let frameId = 0;
    const started = deps.now();

    const frame = (): void => {
        frameId = 0;
        const canvas = deps.canvas();
        const handle = deps.handle();
        if (!canvas || !handle) {
            return;
        }
        if (deps.hidden) {
            canvas
                .getContext("2d")
                ?.clearRect(0, 0, canvas.width, canvas.height);
            return;
        }
        const flows = handle.drawFlowTo(
            canvas,
            deps.reduced ? 0 : deps.now() - started,
        );
        if (flows && !deps.reduced) {
            frameId = deps.requestFrame(frame);
        }
    };
    const redraw = (): void => {
        if (!frameId) {
            frameId = deps.requestFrame(frame);
        }
    };

    redraw();
    const unsubscribes = deps.redrawOn.map((subscribe) => subscribe(redraw));
    return () => {
        if (frameId) {
            deps.cancelFrame(frameId);
            frameId = 0;
        }
        unsubscribes.forEach((unsubscribe) => unsubscribe());
    };
}

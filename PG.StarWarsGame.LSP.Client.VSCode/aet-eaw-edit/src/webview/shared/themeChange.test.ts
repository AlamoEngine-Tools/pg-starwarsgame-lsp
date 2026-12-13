// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { onThemeChange } from "./themeChange";

class FakeObserver {
    static made: FakeObserver[] = [];

    readonly watched: { target: Node; options?: MutationObserverInit }[] = [];
    disconnected = false;

    constructor(readonly callback: () => void) {
        FakeObserver.made.push(this);
    }

    observe(target: Node, options?: MutationObserverInit): void {
        this.watched.push({ target, options });
    }

    disconnect(): void {
        this.disconnected = true;
    }
}

function watch(listener: () => void = () => undefined): {
    observer: FakeObserver;
    root: Node;
    body: Node;
    stop: () => void;
} {
    FakeObserver.made = [];
    const root = { name: "html" } as unknown as Node;
    const body = { name: "body" } as unknown as Node;
    const stop = onThemeChange(
        listener,
        { documentElement: root, body },
        FakeObserver,
    );

    return { observer: FakeObserver.made[0], root, body, stop };
}

describe("onThemeChange", () => {
    it("watches the colour variables on the root and the theme the body names", () => {
        const { observer, root, body } = watch();

        assert.equal(FakeObserver.made.length, 1);
        assert.deepEqual(observer.watched, [
            {
                target: root,
                options: { attributes: true, attributeFilter: ["style"] },
            },
            {
                target: body,
                options: {
                    attributes: true,
                    attributeFilter: ["class", "data-vscode-theme-id"],
                },
            },
        ]);
    });

    it("tells the listener once per change the editor makes", () => {
        let told = 0;
        const { observer } = watch(() => told++);

        assert.equal(told, 0);
        observer.callback();
        observer.callback();

        assert.equal(told, 2);
    });

    it("stops watching when the returned function is called", () => {
        const { observer, stop } = watch();

        assert.equal(observer.disconnected, false);
        stop();

        assert.equal(observer.disconnected, true);
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    askObjectName,
    type PickBox,
    pickOrTyped,
    runningProject,
} from "./commandSteps";

const gateway = (running: boolean) => ({ requireRunning: () => running });

describe("runningProject", () => {
    it("acts on the project picked while its server runs", () => {
        const lsp = gateway(true);
        assert.deepEqual(
            runningProject("a", () => lsp),
            { projectKey: "a", lsp },
        );
    });

    it("stops when no project was picked, without asking for a gateway", () => {
        let asked = false;
        const found = runningProject(null, () => {
            asked = true;
            return gateway(true);
        });
        assert.equal(found, null);
        assert.equal(asked, false);
    });

    // The gateway has already said that the server is not running.
    it("stops when the project's server is not running", () => {
        assert.equal(
            runningProject("a", () => gateway(false)),
            null,
        );
    });
});

describe("askObjectName", () => {
    it("takes the name given, trimmed, without asking", async () => {
        let asked = false;
        const name = await askObjectName(
            " Generic_Star_Destroyer ",
            () => {
                asked = true;
                return Promise.resolve("other");
            },
            "Title",
            "Prompt",
        );
        assert.equal(name, "Generic_Star_Destroyer");
        assert.equal(asked, false);
    });

    it("asks when no name is given and takes the typed one, trimmed", async () => {
        const name = await askObjectName(
            "",
            () => Promise.resolve(" AT_AT_Walker "),
            "Title",
            "Prompt",
        );
        assert.equal(name, "AT_AT_Walker");
    });

    it("comes to nothing when the question is dismissed or left blank", async () => {
        for (const typed of [undefined, "   "]) {
            assert.equal(
                await askObjectName(
                    undefined,
                    () => Promise.resolve(typed),
                    "Title",
                    "Prompt",
                ),
                null,
            );
        }
    });

    it("asks with the title and prompt given and refuses a blank name", async () => {
        let shown:
            Parameters<Parameters<typeof askObjectName>[1]>[0] | undefined;
        await askObjectName(
            undefined,
            (options) => {
                shown = options;
                return Promise.resolve(undefined);
            },
            "Preview Assembled Unit",
            "Name of the GameObject to assemble",
        );
        assert.equal(shown?.title, "Preview Assembled Unit");
        assert.equal(shown?.prompt, "Name of the GameObject to assemble");
        assert.equal(shown?.validateInput?.("  "), "Object name is required.");
        assert.equal(shown?.validateInput?.("X"), null);
    });
});

/** A quick pick that the test accepts or hides by hand. */
function fakePick<T>(): PickBox<T> & {
    accept(active: T | undefined, typed: string): void;
    dismiss(): void;
    disposed: boolean;
} {
    let onAccept = () => {};
    let onHide = () => {};
    const pick = {
        title: undefined as string | undefined,
        placeholder: undefined as string | undefined,
        matchOnDescription: false,
        items: [] as readonly T[],
        activeItems: [] as readonly T[],
        value: "",
        disposed: false,
        onDidAccept(listener: () => void) {
            onAccept = listener;
        },
        onDidHide(listener: () => void) {
            onHide = listener;
        },
        show() {},
        hide() {
            onHide();
        },
        dispose() {
            pick.disposed = true;
        },
        accept(active: T | undefined, typed: string) {
            pick.activeItems = active === undefined ? [] : [active];
            pick.value = typed;
            onAccept();
        },
        dismiss() {
            onHide();
        },
    };
    return pick;
}

describe("pickOrTyped", () => {
    const shown = {
        title: "View Texture",
        placeholder: "Texture file name",
        items: [{ label: "Splash.dds" }],
    };
    const answer = (active: { label: string } | undefined, typed: string) =>
        active?.label ?? (typed.trim() || null);

    it("shows the list with its title and placeholder, matching on the description", () => {
        const pick = fakePick<{ label: string }>();
        void pickOrTyped(pick, shown, answer);
        assert.equal(pick.title, "View Texture");
        assert.equal(pick.placeholder, "Texture file name");
        assert.equal(pick.matchOnDescription, true);
        assert.deepEqual(pick.items, shown.items);
    });

    it("answers with the row in front, and disposes the list", async () => {
        const pick = fakePick<{ label: string }>();
        const asked = pickOrTyped(pick, shown, answer);
        pick.accept({ label: "Splash.dds" }, "spl");
        assert.equal(await asked, "Splash.dds");
        assert.equal(pick.disposed, true);
    });

    // The list is the server's catalogue; a file saved a moment ago may not be in it yet.
    it("answers with what was typed when no row is in front", async () => {
        const pick = fakePick<{ label: string }>();
        const asked = pickOrTyped(pick, shown, answer);
        pick.accept(undefined, "New_Texture.dds");
        assert.equal(await asked, "New_Texture.dds");
    });

    it("comes to nothing when the list is dismissed, and disposes it", async () => {
        const pick = fakePick<{ label: string }>();
        const asked = pickOrTyped(pick, shown, answer);
        pick.dismiss();
        assert.equal(await asked, null);
        assert.equal(pick.disposed, true);
    });
});

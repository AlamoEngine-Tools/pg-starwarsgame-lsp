// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { MementoScope } from "./mementoSlot";
import type { StateGateway } from "./savedState";
import { DEFAULT_ENCYCLOPEDIA_SCREEN } from "./shared/encyclopediaScreens";
import { DEFAULT_PROJECT_SETTINGS } from "./shared/projectSettings";
import {
    createStores,
    encyclopediaScreenParams,
    readProjectSettings,
    saveDialogGeometry,
    savePanelSize,
    saveProjectSettings,
} from "./stores";

/** A memento over a plain map. */
function memento(initial: Record<string, unknown> = {}) {
    const values = new Map<string, unknown>(Object.entries(initial));
    const scope: MementoScope = {
        get: <T>(key: string) => values.get(key) as T | undefined,
        update: (key, value) => {
            values.set(key, value);
            return Promise.resolve();
        },
    };
    return { values, scope };
}

/** A server that never comes: everything a store is asked stays in memory, as in a window with no project. */
const offline = {
    whenReady: () => new Promise<boolean>(() => {}),
    request: () => new Promise(() => {}),
} as unknown as StateGateway;

function stores(project = "d:/mods/a/a.pgproj") {
    const global = memento();
    const workspace = memento();
    return {
        global: global.values,
        workspace: workspace.values,
        stores: createStores(global.scope, workspace.scope).project(
            project,
            offline,
        ),
    };
}

describe("stores", () => {
    /**
     * The three values read before any project exists stay where they always were; a value written
     * under another key is a value every existing install loses on the update. Nothing else writes a
     * memento any more - the other five went to the server's documents (#505).
     */
    it("keeps only the three window values in the mementos, under their keys", () => {
        const { stores: s, global, workspace } = stores();

        saveDialogGeometry(s, "localisation/dialog/add-language", {
            xRatio: 0.1,
            yRatio: 0.2,
            width: 400,
            height: 300,
        });
        savePanelSize(s, "storyGraph.dock", 320);
        s.viewerSettings.save({});
        saveProjectSettings(s, "d:/mods/a/a.pgproj", {});
        s.encyclopediaScreen.save(DEFAULT_ENCYCLOPEDIA_SCREEN);
        s.chosenProject.save("d:/mods/a/a.pgproj");
        s.projectOfferDeclined.save(["d:/mods/b"]);
        s.whatsNewSeenVersion.save("0.6.0");

        assert.deepEqual([...global.keys()].sort(), [
            "aet-eaw-edit.projectOfferDeclined",
            "whatsNew.seenVersion",
        ]);
        assert.deepEqual([...workspace.keys()].sort(), [
            "aet-eaw-edit.chosenProject",
        ]);
    });
});

describe("project settings", () => {
    it("answers a project that stored nothing with the defaults", () => {
        const { stores: s } = stores("d:/mods/c/c.pgproj");

        assert.deepEqual(
            readProjectSettings(s, "d:/mods/c/c.pgproj"),
            DEFAULT_PROJECT_SETTINGS,
        );
    });

    it("normalises what it stores, so a bad value never comes back", () => {
        const { stores: s } = stores();

        saveProjectSettings(s, "d:/mods/a/a.pgproj", {
            faction: 42,
            presets: "no",
        });

        const settings = readProjectSettings(s, "d:/mods/a/a.pgproj");
        assert.equal(settings.faction, null);
        assert.deepEqual(settings.presets, []);
    });
});

describe("dialog geometry", () => {
    const placed = { xRatio: 0.1, yRatio: 0.2, width: 400, height: 300 };

    it("keeps each dialog's placement apart", () => {
        const { stores: s } = stores();

        saveDialogGeometry(s, "credits", placed);
        saveDialogGeometry(s, "convert", { ...placed, width: 600 });

        assert.deepEqual(s.dialogGeometry.read(), {
            credits: placed,
            convert: { ...placed, width: 600 },
        });
    });

    it("keeps the placement a dialog had when a broken one arrives", () => {
        const { stores: s } = stores();
        saveDialogGeometry(s, "credits", placed);

        saveDialogGeometry(s, "credits", { ...placed, width: Number.NaN });
        saveDialogGeometry(s, "credits", "wide");

        assert.deepEqual(s.dialogGeometry.read(), { credits: placed });
    });
});

describe("panel layout", () => {
    it("records one size and leaves the others", () => {
        const { stores: s } = stores();

        savePanelSize(s, "storyGraph.dock", 320);
        savePanelSize(s, "preview.dock", 280);

        assert.deepEqual(s.panelLayout.read(), {
            "storyGraph.dock": 320,
            "preview.dock": 280,
        });
    });
});

describe("encyclopedia screen", () => {
    it("names the stored screen as the request takes it", () => {
        const { stores: s } = stores();

        assert.deepEqual(encyclopediaScreenParams(s), {
            screenWidth: DEFAULT_ENCYCLOPEDIA_SCREEN.width,
            screenHeight: DEFAULT_ENCYCLOPEDIA_SCREEN.height,
        });
    });
});

describe("window values", () => {
    // A panel reads what it shows once the documents have been read, so it never starts from defaults
    // it would then save back over what is stored.
    it("says when a project's documents have been read", async () => {
        const global = memento();
        const answering = {
            whenReady: () => Promise.resolve(true),
            request: (method: string) =>
                Promise.resolve({
                    ok: true,
                    value:
                        method === "aet/getUserState"
                            ? {
                                  docks: [
                                      {
                                          path: "story/dock",
                                          value: { width: 222 },
                                      },
                                  ],
                                  rooms: [],
                                  screens: [],
                              }
                            : {
                                  pins: [],
                                  dialogs: [],
                                  weaponBenches: [],
                                  factions: [],
                              },
                }),
        } as unknown as StateGateway;
        const s = createStores(global.scope, memento().scope).project(
            "d:/mods/a/a.pgproj",
            answering,
        );

        await s.loaded();

        assert.equal(s.panelLayout.read()["story.dock"], 222);
    });

    it("has no chosen project and no seen version until one is stored", () => {
        const { stores: s } = stores();

        assert.equal(s.chosenProject.read(), undefined);
        assert.equal(s.whatsNewSeenVersion.read(), undefined);
        assert.deepEqual(s.projectOfferDeclined.read(), []);
    });

    it("reads back the folders declined, dropping what is not a folder", () => {
        const global = memento({
            "aet-eaw-edit.projectOfferDeclined": ["d:\\mods\\a", 7, null],
        });
        const s = createStores(global.scope, memento().scope);

        assert.deepEqual(s.projectOfferDeclined.read(), ["d:\\mods\\a"]);
    });
});

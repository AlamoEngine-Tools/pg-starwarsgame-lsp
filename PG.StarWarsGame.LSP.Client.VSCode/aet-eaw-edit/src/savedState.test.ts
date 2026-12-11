// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { MementoScope } from "./mementoSlot";
import type { UserStateDto, ViewStateDto } from "./protocol";
import {
    LEGACY_KEYS,
    ProjectSavedState,
    type StateGateway,
    UserSavedState,
} from "./savedState";
import { SETTINGS_VERSION } from "./shared/viewerSettings";

const PROJECT = "d:/mods/a/a.pgproj";
const PLACED = { xRatio: 0.1, yRatio: 0.2, width: 400, height: 300 };

/** Two dialogs' UI paths, as the localisation editor names them; the host never imports the webview. */
const DIALOG_IDS = {
    addLanguage: "localisation/dialog/add-language",
    exportDat: "localisation/dialog/export-dat",
} as const;

/** A memento over a plain map. */
function memento(initial: Record<string, unknown> = {}) {
    const values = new Map<string, unknown>(Object.entries(initial));
    const scope: MementoScope = {
        get: <T>(key: string) => values.get(key) as T | undefined,
        update: (key, value) => {
            if (value === undefined) {
                values.delete(key);
            } else {
                values.set(key, value);
            }
            return Promise.resolve();
        },
    };
    return { values, scope };
}

interface Call {
    method: string;
    params: Record<string, unknown>;
}

function emptyView(): ViewStateDto {
    return { pins: [], dialogs: [], weaponBenches: [], factions: [] };
}

function emptyUser(): UserStateDto {
    return { docks: [], rooms: [], screens: [], canvases: [] };
}

/**
 * A server holding one project's personal document and the user document, answering the four
 * requests the way the real handlers do: one entry at a path, none when no value is given.
 */
function server(
    view = emptyView(),
    user = emptyUser(),
    ready = Promise.resolve(true),
) {
    const calls: Call[] = [];
    const put = <T>(
        entries: { path: string; value: T }[],
        path: string,
        value: T | null | undefined,
    ) => {
        const kept = entries.filter((e) => e.path !== path);
        return value ? [...kept, { path, value }] : kept;
    };
    const gateway = {
        whenReady: () => ready,
        request: (method: string, params: Record<string, unknown> = {}) => {
            calls.push({ method, params });
            const p = params as Record<string, never>;
            switch (method) {
                case "aet/getViewState":
                    return Promise.resolve({ ok: true, value: view });
                case "aet/setViewEntry":
                    view = {
                        ...view,
                        dialogs: put(view.dialogs, p.path, p.dialog),
                        weaponBenches: put(
                            view.weaponBenches,
                            p.path,
                            p.weaponBench,
                        ),
                        factions: put(view.factions, p.path, p.faction),
                    };
                    return Promise.resolve({ ok: true, value: view });
                case "aet/getUserState":
                    return Promise.resolve({ ok: true, value: user });
                case "aet/setUserEntry":
                    user = {
                        docks: put(user.docks, p.path, p.dock),
                        rooms: put(user.rooms, p.path, p.room),
                        screens: put(user.screens, p.path, p.screen),
                        canvases: put(user.canvases, p.path, p.canvas),
                    };
                    return Promise.resolve({ ok: true, value: user });
                default:
                    return Promise.resolve({
                        ok: false,
                        reason: "failed",
                        message: method,
                    });
            }
        },
    } as unknown as StateGateway;
    return {
        calls,
        gateway,
        sets: () => calls.filter((c) => c.method.startsWith("aet/set")),
    };
}

describe("project saved state", () => {
    it("reads a dialog placement from the project's personal document", async () => {
        const srv = server({
            ...emptyView(),
            dialogs: [{ path: DIALOG_IDS.addLanguage, value: PLACED }],
        });
        const state = new ProjectSavedState(
            PROJECT,
            srv.gateway,
            memento().scope,
        );

        await state.load();

        assert.deepEqual(
            state.dialogGeometry.read()[DIALOG_IDS.addLanguage],
            PLACED,
        );
        assert.deepEqual(srv.calls[0], {
            method: "aet/getViewState",
            params: { local: true },
        });
    });

    it("writes a changed placement as its one entry, typed, in the personal document", async () => {
        const srv = server();
        const state = new ProjectSavedState(
            PROJECT,
            srv.gateway,
            memento().scope,
        );
        await state.load();

        state.dialogGeometry.save({ [DIALOG_IDS.exportDat]: PLACED });
        await state.settled();

        assert.deepEqual(srv.sets(), [
            {
                method: "aet/setViewEntry",
                params: {
                    local: true,
                    path: DIALOG_IDS.exportDat,
                    dialog: { _type: "aetswg.DialogPlacement", ...PLACED },
                    weaponBench: null,
                    faction: null,
                },
            },
        ]);
        assert.deepEqual(
            state.dialogGeometry.read()[DIALOG_IDS.exportDat],
            PLACED,
        );
    });

    it("carries an old placement over under its UI path", async () => {
        const srv = server();
        const workspace = memento({
            [LEGACY_KEYS.dialogGeometry]: { "loc.add-language": PLACED },
        });
        const state = new ProjectSavedState(
            PROJECT,
            srv.gateway,
            workspace.scope,
        );

        await state.load();

        assert.equal(srv.sets().length, 1);
        assert.equal(
            srv.sets()[0].params.path,
            "localisation/dialog/add-language",
        );
        assert.deepEqual(
            state.dialogGeometry.read()["localisation/dialog/add-language"],
            PLACED,
        );
    });

    // The old record was the whole window's, and every project of the window placed its dialogs by
    // it. Retired after the first project took it, the second would lose it; so each project takes
    // it, and only the first time is a write.
    it("leaves the window's old placements for every other project of the window", async () => {
        const workspace = memento({
            [LEGACY_KEYS.dialogGeometry]: { "loc.add-language": PLACED },
        });
        const first = server();
        const second = server();

        await new ProjectSavedState(
            PROJECT,
            first.gateway,
            workspace.scope,
        ).load();
        const other = new ProjectSavedState(
            "d:/mods/b/b.pgproj",
            second.gateway,
            workspace.scope,
        );
        await other.load();

        assert.equal(second.sets().length, 1);
        assert.deepEqual(
            other.dialogGeometry.read()["localisation/dialog/add-language"],
            PLACED,
        );
    });

    it("never carries an old value over one the document already holds", async () => {
        const srv = server({
            ...emptyView(),
            dialogs: [
                {
                    path: DIALOG_IDS.addLanguage,
                    value: { ...PLACED, width: 999 },
                },
            ],
        });
        const workspace = memento({
            [LEGACY_KEYS.dialogGeometry]: { "loc.add-language": PLACED },
        });
        const state = new ProjectSavedState(
            PROJECT,
            srv.gateway,
            workspace.scope,
        );

        await state.load();

        assert.equal(srv.sets().length, 0);
        assert.equal(
            state.dialogGeometry.read()[DIALOG_IDS.addLanguage].width,
            999,
        );
    });

    it("reads the old value until the document has loaded", () => {
        const srv = server(
            emptyView(),
            emptyUser(),
            new Promise<boolean>(() => {}),
        );
        const workspace = memento({
            [LEGACY_KEYS.dialogGeometry]: { "loc.add-language": PLACED },
        });

        const state = new ProjectSavedState(
            PROJECT,
            srv.gateway,
            workspace.scope,
        );

        assert.deepEqual(
            state.dialogGeometry.read()[DIALOG_IDS.addLanguage],
            PLACED,
        );
    });

    // A panel opened before the server answered shows defaults, and a save it makes is a default
    // with one field changed. Sent once the server answered, it would overwrite what is stored.
    it("never sends a save made before the document was read", async () => {
        let ready!: (value: boolean) => void;
        const srv = server(
            {
                ...emptyView(),
                factions: [
                    {
                        path: "preview/faction",
                        value: { faction: "Rebel", customColour: null },
                    },
                ],
            },
            emptyUser(),
            new Promise<boolean>((resolve) => (ready = resolve)),
        );
        const state = new ProjectSavedState(
            PROJECT,
            srv.gateway,
            memento().scope,
        );

        state.projectSettings.save({
            [PROJECT]: { faction: "Empire", customColour: null },
        });
        ready(true);
        await state.settled();

        assert.deepEqual(srv.sets(), []);
        assert.equal(state.projectSettings.read()[PROJECT].faction, "Rebel");
    });

    it("reads the weapon bench and the faction as the project's settings", async () => {
        const attacker = {
            damage: 50,
            damageType: "Damage_Ion",
            shield: true,
            energy: false,
            hitpoint: false,
            blastDamage: 0,
            blastRange: 0,
            blastDropoff: false,
            blastDropoffTiers: 0,
        };
        const srv = server({
            ...emptyView(),
            weaponBenches: [
                {
                    path: "preview/weaponBench",
                    value: { attacker, presets: [] },
                },
            ],
            factions: [
                {
                    path: "preview/faction",
                    value: { faction: "Rebel", customColour: null },
                },
            ],
        });
        const state = new ProjectSavedState(
            PROJECT,
            srv.gateway,
            memento().scope,
        );

        await state.load();

        const settings = state.projectSettings.read()[PROJECT];
        assert.deepEqual(settings.attacker, attacker);
        assert.equal(settings.faction, "Rebel");
    });

    it("writes the project's settings as the weapon bench and the faction", async () => {
        const srv = server();
        const state = new ProjectSavedState(
            PROJECT,
            srv.gateway,
            memento().scope,
        );
        await state.load();

        state.projectSettings.save({
            [PROJECT]: { faction: "Empire", customColour: null },
        });
        await state.settled();

        const paths = srv.sets().map((c) => c.params.path);
        assert.deepEqual(paths.sort(), [
            "preview/faction",
            "preview/weaponBench",
        ]);
        assert.equal(state.projectSettings.read()[PROJECT].faction, "Empire");
    });

    it("carries over only its own project's old settings and leaves another project's", async () => {
        const srv = server();
        const workspace = memento({
            [LEGACY_KEYS.projectSettings]: {
                [PROJECT]: { faction: "Empire" },
                "d:/mods/b/b.pgproj": { faction: "Rebel" },
            },
        });
        const state = new ProjectSavedState(
            PROJECT,
            srv.gateway,
            workspace.scope,
        );

        await state.load();

        assert.equal(state.projectSettings.read()[PROJECT].faction, "Empire");
        assert.deepEqual(
            Object.keys(
                workspace.values.get(LEGACY_KEYS.projectSettings) as object,
            ),
            ["d:/mods/b/b.pgproj"],
        );
    });
});

describe("user saved state", () => {
    it("reads and writes a dock width under the dock's UI path", async () => {
        const srv = server(emptyView(), {
            ...emptyUser(),
            docks: [{ path: "storyGraph/dock", value: { width: 420 } }],
        });
        const state = new UserSavedState(memento().scope);
        await state.attach(srv.gateway);

        assert.equal(state.panelLayout.read()["storyGraph.dock"], 420);

        state.panelLayout.save({
            ...state.panelLayout.read(),
            "preview.dock": 300,
        });
        await state.settled();

        assert.deepEqual(srv.sets(), [
            {
                method: "aet/setUserEntry",
                params: {
                    path: "preview/dock",
                    dock: { _type: "aetswg.DockSize", width: 300 },
                    room: null,
                    screen: null,
                    canvas: null,
                },
            },
        ]);
    });

    it("shows the story graph's grid until it is turned off, and keeps that at the canvas's UI path", async () => {
        const srv = server();
        const state = new UserSavedState(memento().scope);
        await state.attach(srv.gateway);

        assert.deepEqual(state.storyCanvas.read(), { grid: true });

        state.storyCanvas.save({ grid: false });
        await state.settled();

        assert.deepEqual(srv.sets(), [
            {
                method: "aet/setUserEntry",
                params: {
                    path: "storyGraph/canvas",
                    dock: null,
                    room: null,
                    screen: null,
                    canvas: { _type: "aetswg.CanvasView", grid: false },
                },
            },
        ]);
        assert.deepEqual(state.storyCanvas.read(), { grid: false });

        const again = new UserSavedState(memento().scope);
        await again.attach(srv.gateway);
        assert.deepEqual(again.storyCanvas.read(), { grid: false });
    });

    it("writes the room without the old hand-rolled version, and reads it back current", async () => {
        const srv = server();
        const state = new UserSavedState(memento().scope);
        await state.attach(srv.gateway);

        state.viewerSettings.save({
            ...state.viewerSettings.read(),
            grid: false,
        });
        await state.settled();

        const room = srv.sets()[0].params.room as Record<string, unknown>;
        assert.equal(room._type, "aetswg.PreviewRoom");
        assert.equal("version" in room, false);
        assert.equal(state.viewerSettings.read().grid, false);
        assert.equal(state.viewerSettings.read().version, SETTINGS_VERSION);
    });

    it("carries the three old values over once and retires their slots", async () => {
        const srv = server();
        const global = memento({
            [LEGACY_KEYS.panelLayout]: { "storyGraph.dock": 333 },
            [LEGACY_KEYS.viewerSettings]: {
                version: SETTINGS_VERSION,
                grid: false,
            },
            [LEGACY_KEYS.encyclopediaScreen]: { width: 1920, height: 1080 },
        });
        const state = new UserSavedState(global.scope);

        await state.attach(srv.gateway);

        assert.deepEqual(
            srv
                .sets()
                .map((c) => c.params.path)
                .sort(),
            ["encyclopedia/screen", "preview/room", "storyGraph/dock"],
        );
        assert.deepEqual([...global.values.keys()], []);
        assert.equal(state.panelLayout.read()["storyGraph.dock"], 333);
        assert.equal(state.viewerSettings.read().grid, false);
    });

    it("keeps a change in memory while no server is there to hold it", () => {
        const state = new UserSavedState(memento().scope);

        state.panelLayout.save({ "story.dock": 250 });

        assert.equal(state.panelLayout.read()["story.dock"], 250);
    });

    it("never sends a save made before the document was read", async () => {
        let ready!: (value: boolean) => void;
        const srv = server(
            emptyView(),
            {
                ...emptyUser(),
                docks: [{ path: "preview/dock", value: { width: 500 } }],
            },
            new Promise<boolean>((resolve) => (ready = resolve)),
        );
        const state = new UserSavedState(memento().scope);
        const attached = state.attach(srv.gateway);

        state.viewerSettings.save({
            ...state.viewerSettings.read(),
            grid: false,
        });
        ready(true);
        await attached;
        await state.settled();

        assert.deepEqual(srv.sets(), []);
        assert.equal(state.panelLayout.read()["preview.dock"], 500);
    });
});

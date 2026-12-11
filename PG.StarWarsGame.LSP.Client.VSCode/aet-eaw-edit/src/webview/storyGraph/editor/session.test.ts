// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";

import { eventNodeId } from "../../staging";
import { StoryEditorBus } from "./bus";
import { EditorSession, type SessionEditor } from "./session";

const THREAD = "file:///mod/Data/XML/Story_Rebel.xml";

/** A bus whose page writes the name of every request it is handed into `log`. */
function page(log: string[]): StoryEditorBus {
    const note = (name: string) => (): void => {
        log.push(name);
    };
    return new StoryEditorBus({
        reachableFromRequested: note("reachableFromRequested"),
        openBattleRequested: note("openBattleRequested"),
        revealGalacticRequested: note("revealGalacticRequested"),
        graphDesynced: note("graphDesynced"),
        simNodePicked: note("simNodePicked"),
        status: note("status"),
        pendingChanged: note("pendingChanged"),
        previewRequested: note("previewRequested"),
        commandRequested: note("commandRequested"),
        stageConfirmRequested: note("stageConfirmRequested"),
        layoutChanged: note("layoutChanged"),
        waypointsChanged: note("waypointsChanged"),
        rewardWireReleased: note("rewardWireReleased"),
        xmlRequested: note("xmlRequested"),
        referenceRequested: note("referenceRequested"),
        paramOptions: () => Promise.resolve([]),
    });
}

/** An editor that records which nodes the session patched and measured again. */
function editor(): SessionEditor & { patched: string[]; refreshed: string[] } {
    const patched: string[] = [];
    const refreshed: string[] = [];
    return {
        patched,
        refreshed,
        patchEventNode: (nodeId) => {
            patched.push(nodeId);
        },
        refreshNode: (nodeId) => {
            refreshed.push(nodeId);
        },
    };
}

const count = (log: readonly string[], name: string): number =>
    log.filter((entry) => entry === name).length;

// A property edit: mirrored on the node at once, no preview needed.
const setPerpetual = (eventName: string): Record<string, unknown> => ({
    kind: "setPerpetual",
    threadUri: THREAD,
    eventName,
    flag: true,
});

// Structural commands: the server builds the preview graph.
const rename = (
    eventName: string,
    newName: string,
): Record<string, unknown> => ({
    kind: "renameEvent",
    threadUri: THREAD,
    eventName,
    newName,
});
const addPrereq = (
    eventName: string,
    prereq: string,
): Record<string, unknown> => ({
    kind: "addPrereq",
    threadUri: THREAD,
    eventName,
    prereq,
});

describe("EditorSession staging", () => {
    beforeEach(() => {
        mock.timers.enable({ apis: ["setTimeout"] });
    });
    afterEach(() => {
        mock.timers.reset();
    });

    it("queues staged commands in gesture order", () => {
        const session = new EditorSession(page([]));

        session.stage(setPerpetual("INTRO"));
        session.stage(setPerpetual("FINALE"));

        assert.deepEqual(session.pendingCommands, [
            setPerpetual("INTRO"),
            setPerpetual("FINALE"),
        ]);
        assert.equal(session.hasPendingChanges(), true);
    });

    it("tells the page each time the staged set changes", () => {
        const log: string[] = [];
        const session = new EditorSession(page(log));

        session.stage(setPerpetual("INTRO"));
        session.stage(setPerpetual("FINALE"));

        assert.equal(count(log, "pendingChanged"), 2);
    });

    // A gesture reads the node's label, which lags a staged rename until the preview lands.
    it("retargets a command to the event's latest staged name", () => {
        const session = new EditorSession(page([]));

        session.stage(rename("INTRO", "OPENING"));
        session.stage(setPerpetual("INTRO"));

        assert.equal(session.pendingCommands[1]?.eventName, "OPENING");
    });

    it("mirrors a staged property edit on the attached editor", () => {
        const session = new EditorSession(page([]));
        const target = editor();
        session.attach(target);

        session.stage(setPerpetual("INTRO"));

        assert.deepEqual(target.patched, [eventNodeId(THREAD, "INTRO")]);
    });

    it("stages with no editor attached", () => {
        const session = new EditorSession(page([]));

        session.stage(setPerpetual("INTRO"));

        assert.equal(session.pendingCommands.length, 1);
    });

    it("mirrors every staged command again over a rebuilt graph", () => {
        const session = new EditorSession(page([]));
        const target = editor();
        session.attach(target);
        session.stage(setPerpetual("INTRO"));
        session.stage(setPerpetual("FINALE"));
        target.patched.length = 0;

        session.reapplyStaged();

        assert.deepEqual(target.patched, [
            eventNodeId(THREAD, "INTRO"),
            eventNodeId(THREAD, "FINALE"),
        ]);
    });

    it("asks for one preview after a burst of structural commands", () => {
        const log: string[] = [];
        const session = new EditorSession(page(log));

        session.stage(addPrereq("FINALE", "INTRO"));
        session.stage(addPrereq("FINALE", "MIDDLE"));
        mock.timers.tick(39);
        assert.equal(count(log, "previewRequested"), 0);

        mock.timers.tick(1);
        assert.equal(count(log, "previewRequested"), 1);
    });

    it("asks for no preview after a property edit", () => {
        const log: string[] = [];
        const session = new EditorSession(page(log));

        session.stage(setPerpetual("INTRO"));
        mock.timers.tick(100);

        assert.equal(count(log, "previewRequested"), 0);
        assert.equal(session.pendingCommands.length, 1);
    });

    it("forgets the staged commands and their renames on clear", () => {
        const log: string[] = [];
        const session = new EditorSession(page(log));
        session.stage(rename("INTRO", "OPENING"));

        session.clearPending();

        assert.equal(session.pendingCommands.length, 0);
        assert.equal(session.hasPendingChanges(), false);
        assert.equal(count(log, "pendingChanged"), 2);

        session.stage(setPerpetual("INTRO"));
        assert.equal(session.pendingCommands[0]?.eventName, "INTRO");
    });

    it("asks for no preview once disposed", () => {
        const log: string[] = [];
        const session = new EditorSession(page(log));
        session.stage(addPrereq("FINALE", "INTRO"));
        assert.equal(session.pendingCommands.length, 1);

        session.dispose();
        mock.timers.tick(100);

        assert.equal(count(log, "previewRequested"), 0);
    });
});

describe("EditorSession sections", () => {
    it("folds one section of one node and has the editor measure that node again", () => {
        const session = new EditorSession(page([]));
        const target = editor();
        session.attach(target);

        session.toggleSection("a#intro", "trigger");

        assert.equal(session.isSectionCollapsed("a#intro", "trigger"), true);
        assert.equal(session.isSectionCollapsed("a#intro", "reward"), false);
        assert.equal(session.isSectionCollapsed("a#finale", "trigger"), false);
        assert.deepEqual(target.refreshed, ["a#intro"]);
    });

    it("unfolds a folded section on the second toggle", () => {
        const session = new EditorSession(page([]));
        session.toggleSection("a#intro", "general");
        assert.equal(session.isSectionCollapsed("a#intro", "general"), true);

        session.toggleSection("a#intro", "general");

        assert.equal(session.isSectionCollapsed("a#intro", "general"), false);
    });

    // A large campaign opens with Trigger and Reward folded, so the first paint touches less.
    it("folds the trigger and the reward of a node nobody folded yet", () => {
        const session = new EditorSession(page([]));

        session.foldByDefault("a#intro");

        assert.equal(session.isSectionCollapsed("a#intro", "general"), false);
        assert.equal(session.isSectionCollapsed("a#intro", "trigger"), true);
        assert.equal(session.isSectionCollapsed("a#intro", "reward"), true);
    });

    it("leaves a node the reader already folded or unfolded as it is", () => {
        const session = new EditorSession(page([]));
        session.toggleSection("a#intro", "trigger");
        session.toggleSection("a#intro", "trigger");

        session.foldByDefault("a#intro");

        assert.equal(session.isSectionCollapsed("a#intro", "trigger"), false);
        assert.equal(session.isSectionCollapsed("a#intro", "reward"), false);
    });
});

describe("EditorSession read-only threads", () => {
    it("names the project that owns a referenced thread", () => {
        const session = new EditorSession(page([]));

        session.setReadOnlyThreads(new Map([[THREAD, "Base Mod"]]));

        assert.equal(session.threadReadOnlyOwner(THREAD), "Base Mod");
        assert.equal(session.threadReadOnlyOwner("file:///own.xml"), null);
        assert.equal(session.threadReadOnlyOwner(null), null);
    });
});

// A corner set on a staged edge was gone after the next preview (see waypointOverlay).
describe("EditorSession waypoints", () => {
    const corner = {
        fromId: "a",
        toId: "b",
        kind: "Flag",
        waypoints: [{ x: 10, y: 20 }],
    };
    const key = "a>b|Flag";

    it("draws an edge's corners at once and hands them to the page", () => {
        const log: string[] = [];
        const session = new EditorSession(page(log));

        session.keepWaypoints(corner);

        assert.deepEqual(session.waypoints.get(key), [{ x: 10, y: 20 }]);
        assert.deepEqual(log, ["waypointsChanged"]);
    });

    it("keeps them over a preview that carries none, and sends nothing again", () => {
        const log: string[] = [];
        const session = new EditorSession(page(log));
        session.keepWaypoints(corner);
        log.length = 0;

        session.takeWaypoints([], [corner], false);

        assert.deepEqual(session.waypoints.get(key), [{ x: 10, y: 20 }]);
        assert.deepEqual(log, []);
    });

    it("sends them again with a graph that is not a preview, until the layout answers", () => {
        const log: string[] = [];
        const session = new EditorSession(page(log));
        session.keepWaypoints(corner);
        log.length = 0;

        session.takeWaypoints([], [corner], true);
        assert.deepEqual(log, ["waypointsChanged"]);

        session.takeWaypoints([corner], [corner], true);
        assert.deepEqual(log, ["waypointsChanged"]);
        assert.equal(session.unsavedWaypoints.size, 0);
        assert.deepEqual(session.waypoints.get(key), [{ x: 10, y: 20 }]);
    });
});

// What the module-level state could not do: a second editor on one page.
describe("two EditorSessions", () => {
    it("keep their staged commands and folded sections apart", () => {
        const first = new EditorSession(page([]));
        const second = new EditorSession(page([]));

        first.stage(setPerpetual("INTRO"));
        first.toggleSection("a#intro", "reward");
        first.setReadOnlyThreads(new Map([[THREAD, "Base Mod"]]));

        assert.equal(first.pendingCommands.length, 1);
        assert.equal(first.isSectionCollapsed("a#intro", "reward"), true);
        assert.equal(first.threadReadOnlyOwner(THREAD), "Base Mod");
        assert.deepEqual(second.pendingCommands, []);
        assert.equal(second.isSectionCollapsed("a#intro", "reward"), false);
        assert.equal(second.threadReadOnlyOwner(THREAD), null);
    });
});

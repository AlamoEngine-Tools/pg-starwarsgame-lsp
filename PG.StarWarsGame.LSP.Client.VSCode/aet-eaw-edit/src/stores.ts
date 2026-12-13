// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Everything the extension remembers between sessions, each value in its slot (#324).
//
// Built once on activation and handed on - a panel reaches it through its project - so no module
// keeps a memento of its own. The TIER of each value is decided here and nowhere else: `global`
// follows the person, `workspace` follows the mod. A value belongs to the workspace when the answer
// would be expected to change with the mod that is open.
//
// Three values stay in the mementos: they are read before any project exists - while a window
// chooses its project, in a folder with no project file, and on activation - so no project's
// document can hold them. The others live in the server's versioned documents (#505); see
// `savedState.ts`.
//
// Free of `vscode`, so it runs under the node test harness.

import {
    mementoSlot,
    type MementoScope,
    type MementoSlot,
} from "./mementoSlot";
import {
    type CanvasView,
    isGeometry,
    ProjectSavedState,
    type StateGateway,
    UserSavedState,
} from "./savedState";
import type { EncyclopediaScreen } from "./shared/encyclopediaScreens";
import type { StoredGeometry } from "./shared/modalGeometry";
import type { PanelLayout } from "./shared/panelLayout";
import {
    type ProjectSettings,
    projectSettingsFrom,
} from "./shared/projectSettings";
import type { SimulationView } from "./shared/simulationView";
import { names } from "./shared/storedValue";
import type { ViewerSettings } from "./shared/viewerSettings";

/** What every part of the extension remembers, whatever project it serves. */
export interface Stores {
    /**
     * How wide each editor's dock is and how tall its drawer, keyed `<surface>.<control>`. Per
     * person: a comfortable width is a property of the screen and the habit, not of the mod. In the
     * user state, under `<surface>/<control>`.
     */
    readonly panelLayout: MementoSlot<PanelLayout>;
    /**
     * The preview's room: the grid, the floor, the lights, the background. Per person - having to
     * set the light again in every mod is the annoyance this exists to remove. In the user state.
     */
    readonly viewerSettings: MementoSlot<ViewerSettings>;
    /** The screen the encyclopedia card is drawn for. Per person: the display the modder targets. In the user state. */
    readonly encyclopediaScreen: MementoSlot<EncyclopediaScreen>;
    /** Whether the story graph's canvas shows its dotted grid. Per person: a viewing habit. In the user state. */
    readonly storyCanvas: MementoSlot<CanvasView>;
    /** How the story simulator plays: its speed, auto-resume and lenses. Per person, as the grid. In the user state. */
    readonly simulation: MementoSlot<SimulationView>;
    /** The same for a story graph that just opened, with what its webview kept before 0.6.0 carried over once. */
    takeSimulation(
        old: unknown,
    ): Promise<{ view: SimulationView; carried: boolean }>;
    /** The key of the project last picked for this window, when one was. */
    readonly chosenProject: MementoSlot<string | undefined>;
    /** The folders whose project file offer was declined for good. */
    readonly projectOfferDeclined: MementoSlot<string[]>;
    /** The version whose What's New page was last shown, when one was. */
    readonly whatsNewSeenVersion: MementoSlot<string | undefined>;
    /**
     * The stores of one project: these, and the project's own saved state, read once from its
     * server. Every call also re-reads the user state through that server, so a dock width set in
     * another window is seen on the next panel rather than on the next start.
     */
    project(key: string, gateway: StateGateway): ProjectStores;
}

/** What a panel remembers for the project it belongs to, beside what everything remembers. */
export interface ProjectStores extends Stores {
    /**
     * Where each dialog was last put, by the dialog's UI path. Per project and per person: a project
     * whose credits file needs a tall dialog keeps one, and the team's checkout does not inherit it.
     */
    readonly dialogGeometry: MementoSlot<Record<string, StoredGeometry>>;
    /**
     * What the preview remembers about the project, by project key: the weapon bench, the faction
     * and its colour. Per project, because every field names something out of the mod's own tree -
     * a damage type set against one mod means nothing in the next.
     */
    readonly projectSettings: MementoSlot<Record<string, ProjectSettings>>;
    /**
     * Resolves once the project's document and the user's have been read, or the server never came.
     * A panel reads what it shows after this: a value read before it is a default, and the panel
     * would save it back.
     */
    loaded(): Promise<void>;
}

/** @param global `context.globalState`. @param workspace `context.workspaceState`. */
export function createStores(
    global: MementoScope,
    workspace: MementoScope,
): Stores {
    const user = new UserSavedState(global);
    const projects = new Map<string, ProjectStores>();
    const stores: Stores = {
        panelLayout: user.panelLayout,
        viewerSettings: user.viewerSettings,
        encyclopediaScreen: user.encyclopediaScreen,
        storyCanvas: user.storyCanvas,
        simulation: user.simulation,
        takeSimulation: (old) => user.takeSimulation(old),
        chosenProject: mementoSlot(
            "aet-eaw-edit.chosenProject",
            optionalString,
            workspace,
        ),
        projectOfferDeclined: mementoSlot(
            "aet-eaw-edit.projectOfferDeclined",
            names,
            global,
        ),
        whatsNewSeenVersion: mementoSlot(
            "whatsNew.seenVersion",
            optionalString,
            global,
        ),
        project: (key, gateway) => {
            void user.attach(gateway);
            let own = projects.get(key);
            if (own === undefined) {
                const state = new ProjectSavedState(key, gateway, workspace);
                own = {
                    ...stores,
                    dialogGeometry: state.dialogGeometry,
                    projectSettings: state.projectSettings,
                    loaded: () =>
                        Promise.all([state.load(), user.settled()]).then(
                            () => undefined,
                        ),
                };
                projects.set(key, own);
            }
            return own;
        },
    };
    return stores;
}

/**
 * Records one dialog's placement. One that is not four finite numbers is dropped and the dialog
 * keeps the placement it had: the payload crosses a webview boundary, and a NaN written once would
 * come back every session and put the dialog nowhere.
 */
export function saveDialogGeometry(
    stores: ProjectStores,
    id: string,
    geometry: unknown,
): void {
    if (isGeometry(geometry)) {
        stores.dialogGeometry.save({
            ...stores.dialogGeometry.read(),
            [id]: geometry,
        });
    }
}

/** Records one dock's or drawer's size. */
export function savePanelSize(
    stores: Stores,
    key: string,
    value: number,
): void {
    stores.panelLayout.save({ ...stores.panelLayout.read(), [key]: value });
}

/** What one project stored, defaulted field by field. */
export function readProjectSettings(
    stores: ProjectStores,
    projectKey: string,
): ProjectSettings {
    return projectSettingsFrom(stores.projectSettings.read()[projectKey]);
}

/** Records one project's settings and leaves every other project's as they are. */
export function saveProjectSettings(
    stores: ProjectStores,
    projectKey: string,
    settings: unknown,
): void {
    stores.projectSettings.save({
        ...stores.projectSettings.read(),
        [projectKey]: settings,
    });
}

/** The stored screen as `aet/getEncyclopediaEntry` takes it. */
export function encyclopediaScreenParams(stores: Stores): {
    screenWidth: number;
    screenHeight: number;
} {
    const screen = stores.encyclopediaScreen.read();
    return { screenWidth: screen.width, screenHeight: screen.height };
}

function optionalString(stored: unknown): string | undefined {
    return typeof stored === "string" ? stored : undefined;
}

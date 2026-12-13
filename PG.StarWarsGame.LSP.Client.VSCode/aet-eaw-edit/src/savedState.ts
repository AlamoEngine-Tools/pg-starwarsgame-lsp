// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What the panels keep between sessions, held in the server's versioned documents (#505).
//
// Five values used to live in the extension's mementos, with no version and no way forward when
// their shape changed. They now live in documents the server versions: per project, in the
// project's personal view state (`.aetswg/local/view.state.json`); per person, in the user state
// (`~/.aetswg/settings/user.state.json`). Each value is a data object whose `_type` maps it to its
// C# class - see `protocol/dataObjects.ts`.
//
// A slot here keeps the memento slot's two members, read and save, so no panel changes how it asks:
// reads are answered from what the server last sent, and a save is sent on. Until the first answer
// arrives a read falls back to the old memento value, so nothing jumps on the first start after the
// update. That first answer is also where the old value is carried over, once: written into the
// document when the document holds nothing at its path, then retired from the memento.
//
// Free of `vscode`, so it runs under the node test harness.

import type { LspGateway } from "./lsp/lspGateway";
import type { MementoScope, MementoSlot } from "./mementoSlot";
import { DATA_OBJECT_TYPES } from "./protocol/dataObjects";
import type {
    SetUserEntryParams,
    SetViewEntryParams,
    UserStateDto,
    ViewStateDto,
} from "./protocol/workspace";
import {
    type EncyclopediaScreen,
    encyclopediaScreenFrom,
} from "./shared/encyclopediaScreens";
import type { StoredGeometry } from "./shared/modalGeometry";
import { type PanelLayout, panelLayoutFrom } from "./shared/panelLayout";
import {
    type ProjectSettings,
    projectSettingsFrom,
} from "./shared/projectSettings";
import {
    simulationFromLegacy,
    simulationFromStored,
    simulationToStored,
    type SimulationView,
    simulationViewFrom,
} from "./shared/simulationView";
import { asRecord } from "./shared/storedValue";
import {
    SETTINGS_VERSION,
    type ViewerSettings,
    viewerSettingsFrom,
} from "./shared/viewerSettings";

/** The two members of a gateway this needs. */
export type StateGateway = Pick<LspGateway, "whenReady" | "request">;

/** The memento keys the five values used to live under. Read once, to carry them over, then retired. */
export const LEGACY_KEYS = {
    dialogGeometry: "aet-eaw-edit.dialogGeometry",
    panelLayout: "aet-eaw-edit.panelLayout",
    viewerSettings: "aet-eaw-edit.previewViewerSettings",
    projectSettings: "aet-eaw-edit.previewProjectSettings.byProject",
    encyclopediaScreen: "aet-eaw-edit.encyclopediaScreen",
} as const;

/** The UI paths of the elements whose state is one value each. Constants: a rename is a migration. */
export const UI_PATHS = {
    weaponBench: "preview/weaponBench",
    faction: "preview/faction",
    room: "preview/room",
    encyclopediaScreen: "encyclopedia/screen",
    storyCanvas: "storyGraph/canvas",
    simulation: "storyGraph/simulation",
} as const;

/** A dialog's old id, `loc.add-language`, as the UI path it is kept under now. */
export function legacyDialogPath(id: string): string {
    return id.startsWith("loc.")
        ? `localisation/dialog/${id.slice("loc.".length)}`
        : id;
}

/**
 * A dock's UI path from the key the webviews report it by: `storyGraph.dock` is kept under
 * `storyGraph/dock`. The key stays the webviews' own; only the stored form is a path.
 */
export function dockPath(key: string): string {
    return key.replace(/\.(?=[^.]*$)/, "/");
}

/** The key a webview knows a dock by, from the UI path it is kept under. */
export function dockKey(path: string): string {
    return path.replace(/\/(?=[^/]*$)/, ".");
}

/** Whether a value is a placement: four finite numbers. */
export function isGeometry(value: unknown): value is StoredGeometry {
    const candidate = asRecord(value);
    return (["xRatio", "yRatio", "width", "height"] as const).every(
        (field) =>
            typeof candidate[field] === "number" &&
            Number.isFinite(candidate[field]),
    );
}

/** The placements in a stored record, each reduced to its four numbers; anything else dropped. */
export function dialogGeometryFrom(
    stored: unknown,
): Record<string, StoredGeometry> {
    const placed: Record<string, StoredGeometry> = {};
    for (const [id, geometry] of Object.entries(asRecord(stored))) {
        if (isGeometry(geometry)) {
            placed[id] = {
                xRatio: geometry.xRatio,
                yRatio: geometry.yRatio,
                width: geometry.width,
                height: geometry.height,
            };
        }
    }
    return placed;
}

/** A value as the data object it is sent as. */
function typed<T extends object>(
    type: string,
    value: T,
): T & { _type: string } {
    return { _type: type, ...value };
}

function entryAt<T>(
    entries: readonly { path: string; value: T }[],
    path: string,
): T | undefined {
    return entries.find((e) => e.path === path)?.value;
}

function put<T>(
    entries: readonly { path: string; value: T }[],
    path: string,
    value: T,
): { path: string; value: T }[] {
    return [...entries.filter((e) => e.path !== path), { path, value }];
}

/**
 * What a panel keeps for its project: where each dialog was placed, and the preview's weapon bench
 * and faction. Kept in the project's PERSONAL view state - one person's, out of the team's version
 * control.
 */
export class ProjectSavedState {
    readonly dialogGeometry: MementoSlot<Record<string, StoredGeometry>>;
    /** By project key, as the panels ask for it; holds this project's settings only. */
    readonly projectSettings: MementoSlot<Record<string, ProjectSettings>>;

    private view: ViewStateDto | undefined;
    private chain: Promise<void>;
    /**
     * Whether the server has answered with the document. Until then a panel shows defaults or the
     * old value, and a save built on them would overwrite what the document holds - so it is kept in
     * memory and never sent.
     */
    private answered = false;
    private readonly loading: Promise<void>;

    constructor(
        private readonly projectKey: string,
        private readonly gateway: StateGateway,
        private readonly workspace: MementoScope,
    ) {
        this.loading = this.chain = this.loadOnce();
        this.dialogGeometry = {
            read: () => this.readDialogs(),
            save: (value) => this.saveDialogs(value),
        };
        this.projectSettings = {
            read: () => ({ [this.projectKey]: this.readSettings() }),
            save: (value) => this.saveSettings(value),
        };
    }

    /** Resolves once the document has been read and the old values carried over, or the server never came. */
    load(): Promise<void> {
        return this.loading;
    }

    /** Resolves once every save made so far has been answered. */
    settled(): Promise<void> {
        return this.chain;
    }

    private async loadOnce(): Promise<void> {
        if (!(await this.gateway.whenReady())) {
            return;
        }
        const got = await this.gateway.request("aet/getViewState", {
            local: true,
        });
        if (!got.ok) {
            return;
        }
        this.view = got.value;
        this.answered = true;
        await this.carryDialogsOver();
        await this.carrySettingsOver();
    }

    private async carryDialogsOver(): Promise<void> {
        const legacy = this.workspace.get<unknown>(LEGACY_KEYS.dialogGeometry);
        if (legacy === undefined || this.view === undefined) {
            return;
        }
        // The old record was the whole WINDOW's: every project the window ran placed its dialogs by
        // it. Retired after the first project took it, the next one would lose it - so each project
        // takes it into its own document, and the record is left for the others. Only a project's
        // first load writes: after that every path is already in its document.
        for (const [id, geometry] of Object.entries(
            dialogGeometryFrom(legacy),
        )) {
            const path = legacyDialogPath(id);
            if (entryAt(this.view.dialogs, path) === undefined) {
                await this.send({
                    path,
                    dialog: typed(DATA_OBJECT_TYPES.dialogPlacement, geometry),
                });
            }
        }
    }

    private async carrySettingsOver(): Promise<void> {
        const byProject = asRecord(
            this.workspace.get<unknown>(LEGACY_KEYS.projectSettings),
        );
        if (!(this.projectKey in byProject) || this.view === undefined) {
            return;
        }
        const empty =
            entryAt(this.view.weaponBenches, UI_PATHS.weaponBench) ===
                undefined &&
            entryAt(this.view.factions, UI_PATHS.faction) === undefined;
        const carried =
            !empty ||
            (await this.sendSettings(
                projectSettingsFrom(byProject[this.projectKey]),
            ));
        if (!carried) {
            return;
        }
        const { [this.projectKey]: _, ...others } = byProject;
        await this.workspace.update(
            LEGACY_KEYS.projectSettings,
            Object.keys(others).length > 0 ? others : undefined,
        );
    }

    private readDialogs(): Record<string, StoredGeometry> {
        const view = this.view ?? this.fromLegacy();
        return dialogGeometryFrom(
            Object.fromEntries(view.dialogs.map((e) => [e.path, e.value])),
        );
    }

    private saveDialogs(value: unknown): void {
        const current = this.readDialogs();
        for (const [path, geometry] of Object.entries(
            dialogGeometryFrom(value),
        )) {
            const before = current[path];
            if (
                before !== undefined &&
                (Object.keys(geometry) as (keyof StoredGeometry)[]).every(
                    (field) => before[field] === geometry[field],
                )
            ) {
                continue;
            }
            const view = this.view ?? this.fromLegacy();
            this.view = { ...view, dialogs: put(view.dialogs, path, geometry) };
            if (this.answered) {
                this.queue(() =>
                    this.send({
                        path,
                        dialog: typed(
                            DATA_OBJECT_TYPES.dialogPlacement,
                            geometry,
                        ),
                    }),
                );
            }
        }
    }

    private readSettings(): ProjectSettings {
        const view = this.view ?? this.fromLegacy();
        return projectSettingsFrom({
            ...entryAt(view.weaponBenches, UI_PATHS.weaponBench),
            ...entryAt(view.factions, UI_PATHS.faction),
        });
    }

    private saveSettings(value: unknown): void {
        const settings = projectSettingsFrom(asRecord(value)[this.projectKey]);
        const view = this.view ?? this.fromLegacy();
        this.view = {
            ...view,
            weaponBenches: put(view.weaponBenches, UI_PATHS.weaponBench, {
                attacker: settings.attacker,
                presets: settings.presets,
            }),
            factions: put(view.factions, UI_PATHS.faction, {
                faction: settings.faction,
                customColour: settings.customColour,
            }),
        };
        if (this.answered) {
            this.queue(() => this.sendSettings(settings));
        }
    }

    /**
     * What the old mementos hold for this project, as the document would: what is read before the
     * server first answers, and what a save made before then is applied to.
     */
    private fromLegacy(): ViewStateDto {
        const dialogs = Object.entries(
            dialogGeometryFrom(
                this.workspace.get<unknown>(LEGACY_KEYS.dialogGeometry),
            ),
        ).map(([id, value]) => ({ path: legacyDialogPath(id), value }));
        const byProject = asRecord(
            this.workspace.get<unknown>(LEGACY_KEYS.projectSettings),
        );
        if (!(this.projectKey in byProject)) {
            return { pins: [], dialogs, weaponBenches: [], factions: [] };
        }
        const settings = projectSettingsFrom(byProject[this.projectKey]);
        return {
            pins: [],
            dialogs,
            weaponBenches: [
                {
                    path: UI_PATHS.weaponBench,
                    value: {
                        attacker: settings.attacker,
                        presets: settings.presets,
                    },
                },
            ],
            factions: [
                {
                    path: UI_PATHS.faction,
                    value: {
                        faction: settings.faction,
                        customColour: settings.customColour,
                    },
                },
            ],
        };
    }

    private async sendSettings(settings: ProjectSettings): Promise<boolean> {
        const bench = await this.send({
            path: UI_PATHS.weaponBench,
            weaponBench: typed(DATA_OBJECT_TYPES.weaponBench, {
                attacker: settings.attacker,
                presets: settings.presets,
            }),
        });
        const faction = await this.send({
            path: UI_PATHS.faction,
            faction: typed(DATA_OBJECT_TYPES.previewFaction, {
                faction: settings.faction,
                customColour: settings.customColour,
            }),
        });
        return bench && faction;
    }

    /** Runs after the load and after every save before it, so the answers arrive in the order sent. */
    private queue(send: () => Promise<unknown>): void {
        this.chain = this.chain.then(send).then(
            () => undefined,
            () => undefined,
        );
    }

    private async send(
        entry: Pick<SetViewEntryParams, "path"> & Partial<SetViewEntryParams>,
    ): Promise<boolean> {
        if (!(await this.gateway.whenReady())) {
            return false;
        }
        const answered = await this.gateway.request("aet/setViewEntry", {
            local: true,
            dialog: null,
            weaponBench: null,
            faction: null,
            ...entry,
        });
        if (answered.ok) {
            this.view = answered.value;
        }
        return answered.ok;
    }
}

/**
 * What follows the person across every project: each dock's width, the preview's room, the
 * encyclopedia's screen, the story graph's grid and how its simulator plays. One for the extension; any project's server reaches the same file, so it
 * is read from whichever project last opened a panel.
 */
export class UserSavedState {
    readonly panelLayout: MementoSlot<PanelLayout>;
    readonly viewerSettings: MementoSlot<ViewerSettings>;
    readonly encyclopediaScreen: MementoSlot<EncyclopediaScreen>;
    /** What the story graph's canvas draws behind its nodes: the dotted grid. Per person, a viewing habit. */
    readonly storyCanvas: MementoSlot<CanvasView>;
    /** The story simulator's speed, auto-resume and lenses. */
    readonly simulation: MementoSlot<SimulationView>;

    private user: UserStateDto | undefined;
    private gateway: StateGateway | undefined;
    private chain: Promise<void> = Promise.resolve();
    /** Whether a refresh is waiting to run: panels open in bursts, and one read answers them all. */
    private refreshQueued = false;
    /**
     * Whether a server has answered with the document. Until then a panel shows defaults or the old
     * values, and a save built on them would overwrite what the document holds - so it is kept in
     * memory and never sent.
     */
    private answered = false;

    constructor(private readonly global: MementoScope) {
        this.panelLayout = {
            read: () => this.readLayout(),
            save: (value) => this.saveLayout(value),
        };
        this.viewerSettings = {
            read: () => this.readRoom(),
            save: (value) => this.saveRoom(value),
        };
        this.encyclopediaScreen = {
            read: () => this.readScreen(),
            save: (value) => this.saveScreen(value),
        };
        this.storyCanvas = {
            read: () => this.readCanvas(),
            save: (value) => this.apply(canvasEntry(canvasViewFrom(value))),
        };
        this.simulation = {
            read: () => this.readSimulation(),
            save: (value) =>
                this.apply(simulationEntry(simulationViewFrom(value))),
        };
    }

    /**
     * Reads the document through `gateway`, carries the old values over the first time, and sends
     * later saves there. Called when a panel opens, so another window's change is seen on the next one.
     */
    attach(gateway: StateGateway): Promise<void> {
        this.gateway = gateway;
        if (this.refreshQueued) {
            return this.chain;
        }
        this.refreshQueued = true;
        const run = (): Promise<void> => {
            this.refreshQueued = false;
            return this.refresh(this.gateway ?? gateway);
        };
        this.chain = this.chain.then(run, run);
        return this.chain;
    }

    /** Resolves once every save made so far has been answered. */
    settled(): Promise<void> {
        return this.chain;
    }

    /**
     * How the simulator plays, for a story graph that hands over what its webview kept before 0.6.0,
     * when it kept anything. Those values are carried into the document once; `carried` says the
     * document holds a view, so the webview can let its own go. With no server to take them they are
     * what the graph plays by, and stay where they are.
     */
    takeSimulation(
        old: unknown,
    ): Promise<{ view: SimulationView; carried: boolean }> {
        const take = async () => {
            const carried =
                old !== undefined &&
                this.user !== undefined &&
                this.answered &&
                (entryAt(this.user.simulations, UI_PATHS.simulation) !==
                    undefined ||
                    (await this.send(
                        simulationEntry(simulationFromLegacy(old)),
                    )));
            return {
                view:
                    carried || old === undefined
                        ? this.readSimulation()
                        : simulationFromLegacy(old),
                carried,
            };
        };
        const taken = this.chain.then(take, take);
        this.chain = taken.then(
            () => undefined,
            () => undefined,
        );
        return taken;
    }

    private async refresh(gateway: StateGateway): Promise<void> {
        if (!(await gateway.whenReady())) {
            return;
        }
        const got = await gateway.request("aet/getUserState");
        if (!got.ok) {
            return;
        }
        this.user = got.value;
        this.answered = true;
        await this.carryOver();
    }

    private async carryOver(): Promise<void> {
        const user = this.user;
        if (user === undefined) {
            return;
        }

        const layout = this.global.get<unknown>(LEGACY_KEYS.panelLayout);
        if (layout !== undefined) {
            let carried = true;
            for (const [key, width] of Object.entries(
                panelLayoutFrom(layout),
            )) {
                if (entryAt(user.docks, dockPath(key)) === undefined) {
                    carried =
                        (await this.send(dockEntry(key, width))) && carried;
                }
            }
            if (carried) {
                await this.global.update(LEGACY_KEYS.panelLayout, undefined);
            }
        }

        const room = this.global.get<unknown>(LEGACY_KEYS.viewerSettings);
        if (
            room !== undefined &&
            (entryAt(user.rooms, UI_PATHS.room) !== undefined ||
                (await this.send(roomEntry(viewerSettingsFrom(room)))))
        ) {
            await this.global.update(LEGACY_KEYS.viewerSettings, undefined);
        }

        const screen = this.global.get<unknown>(LEGACY_KEYS.encyclopediaScreen);
        if (
            screen !== undefined &&
            (entryAt(user.screens, UI_PATHS.encyclopediaScreen) !== undefined ||
                (await this.send(screenEntry(encyclopediaScreenFrom(screen)))))
        ) {
            await this.global.update(LEGACY_KEYS.encyclopediaScreen, undefined);
        }
    }

    private readLayout(): PanelLayout {
        if (this.user === undefined) {
            return panelLayoutFrom(
                this.global.get<unknown>(LEGACY_KEYS.panelLayout),
            );
        }
        return panelLayoutFrom(
            Object.fromEntries(
                this.user.docks.map((e) => [dockKey(e.path), e.value.width]),
            ),
        );
    }

    private saveLayout(value: unknown): void {
        const current = this.readLayout();
        for (const [key, width] of Object.entries(panelLayoutFrom(value))) {
            if (current[key] !== width) {
                this.apply(dockEntry(key, width));
            }
        }
    }

    private readRoom(): ViewerSettings {
        const room =
            this.user === undefined
                ? undefined
                : entryAt(this.user.rooms, UI_PATHS.room);
        return room === undefined
            ? viewerSettingsFrom(
                  this.user === undefined
                      ? this.global.get<unknown>(LEGACY_KEYS.viewerSettings)
                      : undefined,
              )
            : viewerSettingsFrom({ ...room, version: SETTINGS_VERSION });
    }

    private saveRoom(value: unknown): void {
        this.apply(roomEntry(viewerSettingsFrom(value)));
    }

    private readScreen(): EncyclopediaScreen {
        const screen =
            this.user === undefined
                ? this.global.get<unknown>(LEGACY_KEYS.encyclopediaScreen)
                : entryAt(this.user.screens, UI_PATHS.encyclopediaScreen);
        return encyclopediaScreenFrom(screen);
    }

    private saveScreen(value: unknown): void {
        this.apply(screenEntry(encyclopediaScreenFrom(value)));
    }

    /** New with the user document, so it has no memento to carry over: the default until a server answers. */
    private readCanvas(): CanvasView {
        return canvasViewFrom(
            this.user === undefined
                ? undefined
                : entryAt(this.user.canvases, UI_PATHS.storyCanvas),
        );
    }

    private readSimulation(): SimulationView {
        return simulationFromStored(
            this.user === undefined
                ? undefined
                : entryAt(this.user.simulations, UI_PATHS.simulation),
        );
    }

    /**
     * Takes a change into what is read at once and sends it on. With no server to send it to, it is
     * kept for the session only, as a memento slot never had to.
     */
    private apply(entry: UserEntry): void {
        const user = this.user ?? this.fromLegacy();
        this.user = {
            docks: entry.dock
                ? put(user.docks, entry.path, entry.dock)
                : user.docks,
            rooms: entry.room
                ? put(user.rooms, entry.path, entry.room)
                : user.rooms,
            screens: entry.screen
                ? put(user.screens, entry.path, entry.screen)
                : user.screens,
            canvases: entry.canvas
                ? put(user.canvases, entry.path, entry.canvas)
                : user.canvases,
            simulations: entry.simulation
                ? put(user.simulations, entry.path, entry.simulation)
                : user.simulations,
        };
        const gateway = this.gateway;
        if (gateway !== undefined && this.answered) {
            this.chain = this.chain.then(
                () => this.sendTo(gateway, entry).then(() => undefined),
                () => undefined,
            );
        }
    }

    /** What the old mementos hold, as the document would: the starting point before any server answered. */
    private fromLegacy(): UserStateDto {
        return {
            docks: Object.entries(
                panelLayoutFrom(
                    this.global.get<unknown>(LEGACY_KEYS.panelLayout),
                ),
            )
                .map(([key, width]) => dockEntry(key, width))
                .map(asStored("dock")),
            rooms: [roomEntry(this.readRoom())].map(asStored("room")),
            screens: [screenEntry(this.readScreen())].map(asStored("screen")),
            canvases: [],
            simulations: [],
        };
    }

    private send(entry: UserEntry): Promise<boolean> {
        return this.gateway === undefined
            ? Promise.resolve(false)
            : this.sendTo(this.gateway, entry);
    }

    private async sendTo(
        gateway: StateGateway,
        entry: UserEntry,
    ): Promise<boolean> {
        if (!(await gateway.whenReady())) {
            return false;
        }
        const answered = await gateway.request("aet/setUserEntry", {
            dock: null,
            room: null,
            screen: null,
            canvas: null,
            simulation: null,
            ...entry,
        });
        if (answered.ok) {
            this.user = answered.value;
        }
        return answered.ok;
    }
}

type UserEntry = Pick<SetUserEntryParams, "path"> & Partial<SetUserEntryParams>;

function dockEntry(key: string, width: number): UserEntry {
    return {
        path: dockPath(key),
        dock: typed(DATA_OBJECT_TYPES.dockSize, { width }),
    };
}

function roomEntry(settings: ViewerSettings): UserEntry {
    const { version: _, ...room } = settings;
    return {
        path: UI_PATHS.room,
        room: typed(DATA_OBJECT_TYPES.previewRoom, room),
    };
}

function screenEntry(screen: EncyclopediaScreen): UserEntry {
    return {
        path: UI_PATHS.encyclopediaScreen,
        screen: typed(DATA_OBJECT_TYPES.encyclopediaScreen, {
            width: screen.width,
            height: screen.height,
        }),
    };
}

/** What a graph canvas draws behind its nodes that is the reader's choice. */
export interface CanvasView {
    grid: boolean;
}

/** A stored canvas view, trusting nothing: the grid shows unless it was turned off. */
export function canvasViewFrom(value: unknown): CanvasView {
    return { grid: asRecord(value)?.grid !== false };
}

function canvasEntry(view: CanvasView): UserEntry {
    return {
        path: UI_PATHS.storyCanvas,
        canvas: typed(DATA_OBJECT_TYPES.canvasView, { grid: view.grid }),
    };
}

function simulationEntry(view: SimulationView): UserEntry {
    return {
        path: UI_PATHS.simulation,
        simulation: typed(
            DATA_OBJECT_TYPES.simulationView,
            simulationToStored(view),
        ),
    };
}

/** One kind of entry as the document lists it. */
function asStored<K extends "dock" | "room" | "screen">(kind: K) {
    return (entry: UserEntry) => ({
        path: entry.path,
        value: entry[kind] as NonNullable<SetUserEntryParams[K]>,
    });
}

// The assembled unit's preview, as the PRV tests read it: opening a unit, its model tree and its ability keys.
import { browser } from "@wdio/globals";
import { command } from "../protocol.js";

/** One row of the model tree, as the preview resolved it. */
export interface Row {
    id: string;
    kind: string;
    name: string;
    visible: boolean;
}

/** Opens a unit as 'EaWEdit: Preview Assembled Unit' does once its name is picked. */
export async function openUnit(unit: string): Promise<void> {
    await command("aet-eaw-edit.lsp.previewAssembledUnit", unit);
}

/** Waits until the model is on screen: its parts loaded and the cover gone, three readings running. */
export async function modelShown(): Promise<void> {
    let quiet = 0;
    await browser.waitUntil(
        async () => {
            const done: boolean = await browser.execute(() => {
                const v = (window as unknown as { aetDebugViewport?: { parts: Map<string, unknown> } }).aetDebugViewport;
                return v !== undefined && v.parts.size > 0 && document.querySelector(".load-cover") === null;
            });
            quiet = done ? quiet + 1 : 0;
            return quiet >= 3;
        },
        { timeout: 180_000, interval: 1000, timeoutMsg: "The model did not finish loading" },
    );
}

/** The model tree's rows. Run inside the preview. */
export async function rows(): Promise<Row[]> {
    return browser.execute(() =>
        (window as unknown as { aetDebugViewport: { rows: { treeItems(): Row[] } } }).aetDebugViewport.rows
            .treeItems()
            .map((r) => ({ id: r.id, kind: r.kind, name: r.name, visible: r.visible })),
    );
}

/** Whether each of these parts is drawn, by its name in the tree; a name with no row that is a part throws. */
export async function drawn(...names: string[]): Promise<Record<string, boolean>> {
    const all = (await rows()).filter((r) => r.kind !== "bone");
    return Object.fromEntries(
        names.map((name) => {
            const row = all.find((r) => r.name.toLowerCase() === name.toLowerCase());
            if (row === undefined) throw new Error(`No part ${name} among ${all.map((r) => r.name).join(", ")}`);
            return [name, row.visible];
        }),
    );
}

/** The ability keys of the command bar, by label. Run inside the preview, in Gameplay. */
export async function abilityKeys(): Promise<{ label: string; title: string; pressed: boolean; disabled: boolean }[]> {
    await browser.$(".ability-bar button.ability-key").waitForExist({ timeout: 60_000 });
    return browser.execute(() =>
        [...document.querySelectorAll<HTMLButtonElement>(".ability-bar button.ability-key")].map((b) => ({
            label: b.getAttribute("aria-label") ?? "",
            title: b.title,
            pressed: b.getAttribute("aria-pressed") === "true",
            disabled: b.disabled,
        })),
    );
}

/** Presses an ability's key. Run inside the preview, in Gameplay. */
export async function pressAbility(label: string): Promise<void> {
    await browser.execute((label: string) => {
        const keys = [...document.querySelectorAll<HTMLButtonElement>(".ability-bar button.ability-key")];
        const key = keys.find((b) => b.getAttribute("aria-label") === label);
        if (key === undefined) throw new Error(`No key ${label}`);
        key.click();
    }, label);
}

/** A group of the Effect groups tree, as its row reads. */
export interface EffectGroupRow {
    label: string;
    /** The count beside the label: 'x2', or '1 of 2' while only some of its effects play. */
    count: string;
    /** What the group's eye says: every effect of it plays, some do, or none does. */
    eye: "all" | "some" | "none";
    /** Unfolded: its effects are rows below it. */
    open: boolean;
}

/** One effect of an unfolded group. */
export interface EffectRow {
    /** The id of the model tree's row for the same effect. */
    row: string;
    name: string;
    /** The bone the effect's row stands under in the model tree. */
    bone: string;
    /** The row's tooltip: the whole of what a narrow dock cuts. */
    title: string;
    eye: "shown" | "hidden" | "inherited";
    selected: boolean;
}

/** The groups of the Effect groups tree, in the order drawn. Run inside the preview. */
export async function effectGroups(): Promise<EffectGroupRow[]> {
    return browser.execute(() =>
        [...document.querySelectorAll(".effect-tree .effect-group")].map((row) => {
            const eye = row.querySelector(".row-eye");
            return {
                label: (row.querySelector(".tree-name")?.textContent ?? "").trim(),
                count: (row.querySelector(".section-count")?.textContent ?? "").trim(),
                eye: eye?.classList.contains("eye-some") ? "some" : eye?.classList.contains("eye-shown") ? "all" : "none",
                open: row.classList.contains("open"),
            };
        }),
    ) as Promise<EffectGroupRow[]>;
}

/** The effects of the unfolded groups, in the order drawn. Run inside the preview. */
export async function effectRows(): Promise<EffectRow[]> {
    return browser.execute(() =>
        [...document.querySelectorAll(".effect-tree .effect-row")].map((row) => {
            const eye = row.querySelector(".row-eye");
            return {
                row: row.getAttribute("data-row") ?? "",
                name: (row.querySelector(".tree-name")?.textContent ?? "").trim(),
                bone: (row.querySelector(".tree-detail")?.textContent ?? "").trim(),
                title: row.getAttribute("title") ?? "",
                eye: eye?.classList.contains("eye-shown") ? "shown" : eye?.classList.contains("eye-inherited") ? "inherited" : "hidden",
                selected: row.classList.contains("selected"),
            };
        }),
    ) as Promise<EffectRow[]>;
}

/** Presses a part of a group's row, by the group's label. Run inside the preview. */
async function pressOnGroup(label: string, part: string): Promise<void> {
    await browser.execute(
        (label: string, part: string) => {
            const row = [...document.querySelectorAll(".effect-tree .effect-group")].find(
                (group) => (group.querySelector(".tree-name")?.textContent ?? "").trim() === label,
            );
            if (row === undefined) throw new Error(`No effect group ${label}`);
            row.querySelector<HTMLElement>(part)!.click();
        },
        label,
        part,
    );
}

/** Presses a group's eye: every effect of it off, or the ones that do not play on. Run inside the preview. */
export async function pressGroupEye(label: string): Promise<void> {
    await pressOnGroup(label, ".row-eye");
}

/** Folds a group open or shut by its twisty. Run inside the preview. */
export async function foldGroup(label: string): Promise<void> {
    await pressOnGroup(label, ".twisty");
}

/** Presses the eye of the effect row at a place in the Effect groups tree. Run inside the preview. */
export async function pressEffectEye(at: number): Promise<void> {
    await browser.execute((at: number) => {
        const row = document.querySelectorAll(".effect-tree .effect-row")[at];
        if (row === undefined) throw new Error(`No effect row ${at}`);
        row.querySelector<HTMLButtonElement>(".row-eye")!.click();
    }, at);
}

/** A turret's handle by the radius of each track and of the knob on it, in the scene's units. */
export interface TurretSizes {
    id: string;
    yawTrack: number;
    yawKnob: number;
    pitchTrack: number;
    pitchKnob: number;
}

/** The model's span and every turret handle's sizes, once a frame has placed the handles. Run inside the preview. */
export async function turretSizes(): Promise<{ span: number; handles: TurretSizes[] }> {
    await browser.waitUntil(
        async () =>
            browser.execute(
                () => (window as unknown as { aetDebugViewport: any }).aetDebugViewport.turret.turretHandleNodes.size > 0,
            ),
        { timeout: 30_000, interval: 250, timeoutMsg: "The unit has no turret handle" },
    );
    await browser.executeAsync((done: () => void) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    return browser.execute(() => {
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        const sizes = (part: any): { track: number; knob: number } => {
            const at = part.knob.position.clone();
            part.knob.geometry.computeBoundingSphere();
            return {
                track: part.radius * Math.abs(part.anchor.getWorldScale(at).x),
                knob: part.knob.geometry.boundingSphere.radius * Math.abs(part.knob.getWorldScale(at).x),
            };
        };
        const handles: TurretSizes[] = [];
        for (const [id, nodes] of v.turret.turretHandleNodes) {
            const yaw = sizes(nodes.yaw);
            const pitch = sizes(nodes.pitch);
            handles.push({ id, yawTrack: yaw.track, yawKnob: yaw.knob, pitchTrack: pitch.track, pitchKnob: pitch.knob });
        }
        return { span: v.cameraRig.modelSpan(), handles };
    });
}

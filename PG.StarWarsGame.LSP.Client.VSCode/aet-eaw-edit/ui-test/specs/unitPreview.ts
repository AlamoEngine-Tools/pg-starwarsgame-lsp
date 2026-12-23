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

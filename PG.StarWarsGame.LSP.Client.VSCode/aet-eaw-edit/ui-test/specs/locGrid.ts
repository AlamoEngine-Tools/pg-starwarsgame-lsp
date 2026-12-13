// The localisation and credits grids, as the SET and PRJ tests read them. All but the two openers run inside
// the grid's webview. The grid is the shared table (#384), inside the grid's frame.
import { browser } from "@wdio/globals";
import { openOutline, rail, railClick, railExpand } from "./modBrowser.js";
import { inShownWebview } from "./storyGraph.js";

/** The grid's table. */
export const GRID = ".grid-frame table.data-table";

/** The grid's rows as drawn - the ones in view, since the table draws no others. */
export const GRID_ROWS = `${GRID} tbody tr[data-row-key]`;

/** What the grid scrolls in. */
export const GRID_SCROLL = ".grid-frame .data-table-scroll";

/**
 * Opens a localisation file's grid the way a reader does (#386): the Localisation outline's Text or Credits,
 * the first language that holds the file, then the file. The file is named as the outline lists it - a set
 * of language files by the set's name. `project` is the window's project, where it runs several; `layer`
 * the one whose file it is, where a dependency's carries the same name.
 */
export async function openTextPage(file: string, project?: string, layer?: string): Promise<void> {
    await openOutline("Localisation", project);
    // A panel already open comes forward a moment after the click.
    await browser.pause(1000);
    const text = await inShownWebview(async () => {
        for (const list of ["Text", "Credits"]) {
            await browser.waitUntil(async () => (await rail()).some((n) => n.depth === 0 && n.label === list), {
                timeout: 120_000,
                timeoutMsg: `The Localisation outline has no list '${list}'`,
            });
            if ((await rail()).find((n) => n.depth === 0 && n.label === list)?.inert) {
                continue;
            }
            // The other list folded, so a row found is one of this list's: a text file and a credits
            // file open in different ways.
            await railFold(list === "Text" ? "Credits" : "Text");
            await railExpand(list, 0);
            for (const language of await languagesOf(list)) {
                await railExpand(language, 1);
                const row = await fileRow(file, layer);
                if (row !== null && list === "Credits") {
                    await (await browser.$(`nav.rail [data-index="${row}"]`)).doubleClick();
                    return false;
                }
                if (row !== null) {
                    // A text file opens with every language from its list, not beneath one of them.
                    return true;
                }
                // Folded again, so the next language's files are the only ones unfolded.
                await railFold(language);
            }
            await railFold(list);
        }
        throw new Error(`The Localisation outline lists no '${file}'${layer ? ` of ${layer}` : ""}`);
    });
    if (text) {
        await openTextFile(file, project, layer);
    }
}

/** The languages a list of the Localisation outline holds, as its rail lists them. */
async function languagesOf(list: string): Promise<string[]> {
    const nodes = await rail();
    const at = nodes.findIndex((n) => n.depth === 0 && n.label === list);
    const end = nodes.findIndex((n, i) => i > at && n.depth === 0);
    return nodes.slice(at + 1, end < 0 ? undefined : end).filter((n) => n.depth === 1).map((n) => n.label);
}

async function railFold(label: string): Promise<void> {
    await browser.execute((name: string) => {
        const row = Array.from(document.querySelectorAll('nav.rail [role="treeitem"][aria-expanded="true"]')).find(
            (n) => (n.querySelector(".label")?.textContent ?? "").trim() === name,
        );
        (row?.querySelector(".twisty") as HTMLElement | null)?.click();
    }, label);
    await browser.pause(200);
}

/** The unfolded file row of a name, and of a layer where one is given, by its index; null where there is none. */
async function fileRow(file: string, layer?: string): Promise<string | null> {
    return browser.execute(
        (name: string, of: string | null) => {
            const row = Array.from(document.querySelectorAll('nav.rail [role="treeitem"]')).find(
                (n) =>
                    n.querySelectorAll(".guide").length === 2 &&
                    (n.querySelector(".label")?.textContent ?? "").trim().toLowerCase() === name.toLowerCase() &&
                    (of === null || (n.querySelector(".aside")?.textContent ?? "").trim() === of),
            );
            return row?.getAttribute("data-index") ?? null;
        },
        file,
        layer ?? null,
    );
}

/**
 * Opens a text file beneath one of its languages (#386), as a reader after that language does: the grid
 * then shows that language alone. `shown` is for a browser that already has the outline in front: it is
 * not asked for again, which would leave the page that is open.
 */
export async function openTextPageUnder(language: string, file: string, project?: string, shown = false): Promise<void> {
    if (!shown) {
        await openOutline("Localisation", project);
        await browser.pause(1000);
    }
    await inShownWebview(async () => {
        await browser.waitUntil(async () => (await rail()).some((n) => n.depth === 0 && n.label === "Text"), {
            timeout: 120_000,
            timeoutMsg: "The Localisation outline has no list 'Text'",
        });
        await railExpand("Text", 0);
        // Folded first, so the language's files are the only ones unfolded.
        for (const other of await languagesOf("Text")) {
            await railFold(other);
        }
        await railExpand(language, 1);
        const row = await fileRow(file);
        if (row === null) {
            throw new Error(`'${language}' holds no '${file}'`);
        }
        await (await browser.$(`nav.rail [data-index="${row}"]`)).doubleClick();
    });
}

/**
 * Opens a text file itself, with every language (#386): the Text list's own Open file. Where the project
 * holds several text files the window asks which; `file` names it as the outline lists it, `layer` the
 * project whose file it is.
 */
export async function openTextFile(file: string, project?: string, layer?: string): Promise<void> {
    await openOutline("Localisation", project);
    await browser.pause(1000);
    await inShownWebview(async () => {
        await browser.waitUntil(async () => (await rail()).some((n) => n.depth === 0 && n.label === "Text"), {
            timeout: 120_000,
            timeoutMsg: "The Localisation outline has no list 'Text'",
        });
        await railClick("Text", 0);
        const open = await browser.$('.crumb-tools button[title^="Open file"]');
        await open.waitForExist({ timeout: 30_000, timeoutMsg: "The Text list offers no Open file" });
        await browser.execute((el: HTMLElement) => el.click(), open as unknown as HTMLElement);
    });
    // Several text files: the window asks which, outside the panel.
    const asked = await (await browser.$(".quick-input-widget .monaco-list-row"))
        .waitForDisplayed({ timeout: 4_000 })
        .then(
            () => true,
            () => false,
        );
    if (!asked) {
        return;
    }
    for (const row of await browser.$$(".quick-input-widget .monaco-list-row")) {
        const label = (await (await row.$(".label-name")).getText()).trim();
        const of = await row.$(".label-description");
        const description = (await of.isExisting()) ? (await of.getText()).trim() : "";
        if (label.toLowerCase() === file.toLowerCase() && (layer === undefined || description === layer)) {
            await row.click();
            return;
        }
    }
    throw new Error(`The window offers no text file '${file}'${layer ? ` of ${layer}` : ""}`);
}

/** The grid's column headers - a sortable text grid's and an ordered credits grid's alike. */
export async function columns(): Promise<string[]> {
    await (await browser.$(`${GRID} thead`)).waitForExist({ timeout: 120_000 });
    return browser.execute(
        (grid: string) =>
            Array.from(document.querySelectorAll(`${grid} thead th[data-column] .th-label`)).map((c) => (c.textContent ?? "").trim()),
        GRID,
    );
}

/** Whether the header offers sorting, as a text grid's does and an ordered credits grid's does not. */
export async function sortable(): Promise<boolean> {
    return browser.execute((grid: string) => document.querySelector(`${grid} thead th.sortable`) !== null, GRID);
}

/** The content tiles a credits file offers: label and badge. */
export async function contentTiles(): Promise<{ label: string; badge: string }[]> {
    return browser.execute(() =>
        Array.from(document.querySelectorAll(".dock-tile.with-badge")).map((t) => ({
            label: (t.querySelector(".tile-label")?.textContent ?? "").trim(),
            badge: (t.querySelector(".tile-badge")?.textContent ?? "").trim(),
        })),
    );
}

/** The grid's footer line: rows, rows filtered out, filters active. */
export async function footer(): Promise<string> {
    return browser.execute(() => (document.querySelector(".grid-footer")?.textContent ?? "").trim());
}

/** Every row drawn, its cells joined with ' | ' - an input cell (a key, a value) by its value. */
export async function rowTexts(): Promise<string[]> {
    return browser.execute(
        (rows: string) =>
            Array.from(document.querySelectorAll(rows)).map((r) =>
                Array.from(r.querySelectorAll("td:not(.head-end)"))
                    .map((c) => (c.querySelector("input")?.value ?? c.textContent ?? "").trim())
                    .join(" | "),
            ),
        GRID_ROWS,
    );
}

/** The grid's search plate, on the grid's lower right corner. */
const PLATE = ".grid-column .search-plate";

/** Types into the grid's search, opening its field first. Replaced by keys, as a reader does. */
export async function filterRows(text: string): Promise<void> {
    if (!(await (await browser.$(`${PLATE} .search-plate-field`)).isExisting())) {
        await browser.execute(
            (selector: string) => document.querySelector<HTMLButtonElement>(`${selector} .search-plate-toggle`)?.click(),
            PLATE,
        );
    }
    const field = await browser.$(`${PLATE} .search-plate-field`);
    await field.waitForExist({ timeout: 10_000 });
    await field.click();
    await browser.keys(["Control", "a"]);
    await browser.keys("Backspace");
    if (text !== "") await field.addValue(text);
    await browser.pause(1_000);
}

/** The Inherited quick filter on the search plate: its tooltip, and whether it is on. */
export async function inherited(): Promise<{ title: string; checked: boolean }> {
    return browser.execute((selector: string) => {
        const toggle = document.querySelector(`${selector} .search-plate-icons button:nth-child(2)`);
        return {
            title: toggle?.getAttribute("title") ?? "",
            checked: toggle?.getAttribute("aria-pressed") === "true",
        };
    }, PLATE);
}

export async function toggleInherited(): Promise<void> {
    await browser.execute(
        (selector: string) => document.querySelector<HTMLButtonElement>(`${selector} .search-plate-icons button:nth-child(2)`)?.click(),
        PLATE,
    );
    await browser.pause(1_000);
}

/** The languages the column menu offers. */
export async function columnChoices(): Promise<string[]> {
    await browser.execute(() =>
        document.querySelector<HTMLButtonElement>('button[title="Choose which language columns to show"]')?.click(),
    );
    await (await browser.$('.column-flyout[role="menu"]')).waitForExist({ timeout: 5_000 });
    const choices: string[] = await browser.execute(() =>
        Array.from(document.querySelectorAll(".column-flyout label.check-field")).map((l) => (l.textContent ?? "").trim()),
    );
    await browser.keys("Escape");
    return choices;
}

/**
 * The page toolbar's buttons after Save and Discard - what the page does to its file - by the name each
 * tooltip starts with, and whether it can be pressed.
 */
export async function fileActions(): Promise<Record<string, boolean>> {
    return browser.execute(() =>
        Object.fromEntries(
            Array.from(document.querySelectorAll<HTMLButtonElement>(".page-toolbar-start button"))
                .filter((b) => !b.classList.contains("toolbar-save") && !b.classList.contains("toolbar-discard"))
                .map((b) => [(b.getAttribute("title") ?? "").split(" - ")[0], !b.disabled]),
        ),
    );
}

/** Presses one of the page toolbar's file actions, by the name its tooltip starts with. */
export async function pressAction(label: string): Promise<void> {
    await browser.execute((name: string) => {
        const action = Array.from(document.querySelectorAll<HTMLButtonElement>(".page-toolbar-start button")).find(
            (b) => (b.getAttribute("title") ?? "").startsWith(`${name} - `),
        );
        if (!action) throw new Error(`No file action '${name}'`);
        action.click();
    }, label);
}

/**
 * Types a value into a row's language cell, by the row's key, and commits it as Enter does. A credits
 * row's key is its format, which the grid draws as a choice rather than a field; the first row of that
 * format is the one edited. The language is the column's place after the key: 1 for the first.
 */
export async function editCell(key: string, value: string, column = 1): Promise<void> {
    await browser.waitUntil(
        async () =>
            browser.execute(
                (wanted: string, at: number, rows: string) => {
                    for (const row of Array.from(document.querySelectorAll(rows))) {
                        const cells = Array.from(row.querySelectorAll("td:not(.head-end)"));
                        const keyField = cells[0]?.querySelector<HTMLInputElement | HTMLSelectElement>("input, select");
                        const keyText = (keyField?.value ?? cells[0]?.textContent ?? "").trim();
                        if (keyText !== wanted) continue;
                        const input = cells[at]?.querySelector("input");
                        if (!input) return false;
                        document.querySelectorAll("[data-aet-target]").forEach((e) => e.removeAttribute("data-aet-target"));
                        input.setAttribute("data-aet-target", "");
                        return true;
                    }
                    return false;
                },
                key,
                column,
                GRID_ROWS,
            ),
        { timeout: 60_000, timeoutMsg: `No row '${key}' with a language cell` },
    );
    // Selected and typed over, as a reader does: setValue appends to what a controlled input holds.
    const input = await browser.$("[data-aet-target]");
    await input.click();
    await browser.keys(["Control", "a"]);
    await browser.keys(value.split(""));
    await browser.keys("Enter");
    await browser.pause(500);
}

/** Presses Save in the dock header. */
export async function save(): Promise<void> {
    await browser.execute(() => document.querySelector<HTMLButtonElement>('button[title^="Save - "]')?.click());
}

/** The Save button's tooltip, which says what is staged. */
export async function saveTitle(): Promise<string> {
    return browser.execute(() => document.querySelector('button[title^="Save - "]')?.getAttribute("title") ?? "");
}

/** Confirms the panel's own dialog by its button's label. */
export async function confirmDialog(label: string): Promise<void> {
    const button = await browser.$(`//div[contains(@class,'modal')]//button[normalize-space()='${label}']`);
    await button.waitForExist({ timeout: 10_000 });
    await button.click();
}

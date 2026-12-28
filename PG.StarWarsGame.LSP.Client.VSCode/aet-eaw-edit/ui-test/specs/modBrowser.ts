// The Mod Browser panel, as the PRV tests read it. Everything but openOutline runs inside the panel's webview.
import { browser } from "@wdio/globals";
import { clickViewItem } from "../protocol.js";

/**
 * The Mod Browser's tab: its title, then the project's name - with one project too, since the project is all the tab
 * can name. A project without a name leaves the title alone.
 */
export const BROWSER_TAB = /^Mod Browser(?: - .+)?$/;

/** Opens a project's browser on an outline, as a click in the Mod Browser view does - under the project's row when several run. */
export async function openOutline(
    outline: "Game Data" | "Assets" | "Scripts" | "Schema" | "Localisation" | "Story",
    project?: string,
): Promise<void> {
    await (project === undefined ? clickViewItem("Mod Browser", outline) : clickViewItem("Mod Browser", project, outline));
}

/** The setting that says how many rows a list loads (#378). */
export const MAX_ROWS = "aet-eaw-edit.editors.modBrowserMaxRows";

/** Sets how many rows a list loads: a number, null for an emptied setting, "default" for one not set. Outside the panel. */
export async function setMaxRows(value: number | null | "default"): Promise<void> {
    await browser.executeWorkbench(
        (vscode, key: string, to: number | null | "default") =>
            vscode.workspace
                .getConfiguration()
                .update(key, to === "default" ? undefined : to, vscode.ConfigurationTarget.Global),
        MAX_ROWS,
        value,
    );
}

/** Waits until the table lists rows, bringing the table's own tab forward if an entry's is in front. */
export async function tableReady(timeout = 120_000): Promise<void> {
    await browser.execute(() => {
        const table = document.querySelector<HTMLElement>(".editor-tab.only-name:not(.on) .editor-tab-name");
        table?.click();
    });
    await browser.waitUntil(
        async () =>
            (await browser.execute(() => document.querySelectorAll("table.data-table tbody tr[data-row-key]").length)) > 0,
        { timeout, timeoutMsg: "The table lists nothing" },
    );
}

export async function columns(): Promise<string[]> {
    return browser.execute(() =>
        Array.from(document.querySelectorAll("table.data-table th .th-label")).map((t) => (t.textContent ?? "").trim()),
    );
}

export interface TableRow {
    cells: string[];
    /** The cells by their column's label, for a column whose place depends on the list. */
    byColumn: Record<string, string>;
    /** The tags in the Origin cell. */
    tags: string[];
    selected: boolean;
}

/** The rail and the table's scroller: each draws only the rows in view. */
export const RAIL = "nav.rail";
export const TABLE_SCROLL = ".data-table-scroll";

/** The rail and the table read as a reader reads them, by scrolling: each draws only the rows in view. */
interface Walker {
    rail(done: (nodes: RailNode[]) => void): void;
    rows(done: (rows: TableRow[]) => void): void;
    reveal(scroller: string, xpath: string, done: (found: boolean) => void): void;
}

/**
 * Puts the {@link Walker} into the panel's page, once for each page. Self-contained, since it runs there.
 * Every scroll is waited out until the list has drawn the rows it brought into view.
 */
function installWalker(): void {
    const page = window as unknown as { aetWalker?: Walker };
    if (page.aetWalker !== undefined) {
        return;
    }
    /** Scrolls a box to a place, and goes on once the list has drawn there. */
    const scrollTo = (box: HTMLElement, top: number, then: () => void): void => {
        const to = Math.max(0, Math.min(top, box.scrollHeight - box.clientHeight));
        if (Math.abs(box.scrollTop - to) < 1) {
            setTimeout(then, 0);
            return;
        }
        let gone = false;
        const go = (): void => {
            if (!gone) {
                gone = true;
                box.removeEventListener("scroll", go);
                // After the list's own scroll handler, which draws the rows now in view.
                setTimeout(then, 20);
            }
        };
        box.addEventListener("scroll", go);
        setTimeout(go, 500);
        box.scrollTop = to;
    };
    /** Every place of a box from its top, one view apart, with `visit` at each; the box then left as it was. */
    const walk = (box: HTMLElement | null, visit: () => void, done: () => void): void => {
        visit();
        if (box === null || box.scrollHeight <= box.clientHeight + 1) {
            done();
            return;
        }
        const kept = box.scrollTop;
        const step = (): void => {
            visit();
            if (box.scrollTop + box.clientHeight >= box.scrollHeight - 1) {
                scrollTo(box, kept, done);
            } else {
                scrollTo(box, box.scrollTop + box.clientHeight, step);
            }
        };
        scrollTo(box, 0, step);
    };
    const railNode = (n: Element): RailNode => ({
        label: (n.querySelector(".label")?.textContent ?? "").trim(),
        aside: (n.querySelector(".aside")?.textContent ?? "").trim(),
        count: (n.querySelector(".count")?.textContent ?? "").trim(),
        depth: n.querySelectorAll(".guide").length,
        title: n.getAttribute("title") ?? "",
        inert: n.classList.contains("inert"),
        selected: n.classList.contains("selected"),
        icon: n.querySelector(".node-icon svg, .node-icon .codicon") !== null,
    });
    const tableRow = (tr: Element, labels: string[]): TableRow => {
        const cells = Array.from(tr.querySelectorAll("td")).filter((td) => !td.classList.contains("row-actions-cell"));
        const texts = cells.map((td) =>
            Array.from(td.childNodes)
                .filter((n) => n.nodeType === 3 || !(n as Element).classList?.contains("tag"))
                .map((n) => n.textContent ?? "")
                .join("")
                .trim(),
        );
        return {
            cells: texts,
            byColumn: Object.fromEntries(labels.map((label, i) => [label, texts[i] ?? ""])),
            tags: Array.from(tr.querySelectorAll(".tag")).map((t) => (t.textContent ?? "").trim()),
            selected: tr.classList.contains("selected"),
        };
    };
    page.aetWalker = {
        rail: (done) => {
            const nav = document.querySelector<HTMLElement>("nav.rail");
            const seen = new Map<number, RailNode>();
            walk(
                nav,
                () =>
                    nav?.querySelectorAll('[role="treeitem"]').forEach((n) => {
                        const index = Number(n.getAttribute("data-index"));
                        if (!seen.has(index)) seen.set(index, railNode(n));
                    }),
                () => done([...seen].sort((a, b) => a[0] - b[0]).map(([, n]) => n)),
            );
        },
        rows: (done) => {
            const labels = Array.from(document.querySelectorAll("table.data-table th .th-label")).map((t) =>
                (t.textContent ?? "").trim(),
            );
            const boxes = Array.from(document.querySelectorAll<HTMLElement>(".data-table-scroll"));
            const read: TableRow[] = [];
            const next = (at: number): void => {
                const box = boxes[at];
                if (box === undefined) {
                    done(read);
                    return;
                }
                const seen = new Map<number, TableRow>();
                walk(
                    box,
                    () =>
                        box.querySelectorAll("table.data-table tbody tr[data-row-key]").forEach((tr) => {
                            const index = Number(tr.getAttribute("data-row-index"));
                            if (!seen.has(index)) seen.set(index, tableRow(tr, labels));
                        }),
                    () => {
                        read.push(...[...seen].sort((a, b) => a[0] - b[0]).map(([, r]) => r));
                        next(at + 1);
                    },
                );
            };
            next(0);
        },
        reveal: (scroller, xpath, done) => {
            const find = (): Element | null =>
                document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null)
                    .singleNodeValue as Element | null;
            const box = document.querySelector<HTMLElement>(scroller);
            if (find() !== null || box === null) {
                done(find() !== null);
                return;
            }
            const step = (): void => {
                const found = find();
                if (found !== null) {
                    // In the middle: a row at the rail's top edge lies under the rows it pins.
                    found.scrollIntoView({ block: "center" });
                    setTimeout(() => done(true), 100);
                } else if (box.scrollTop + box.clientHeight >= box.scrollHeight - 1) {
                    done(false);
                } else {
                    scrollTo(box, box.scrollTop + box.clientHeight, step);
                }
            };
            scrollTo(box, 0, step);
        },
    };
}

/**
 * Waits until the node an XPath names is drawn, scrolling the list it is in to it as a reader does. A node
 * already drawn is left where it is.
 */
export async function reveal(scroller: string, xpath: string): Promise<void> {
    await browser.waitUntil(
        async () => {
            await browser.execute(installWalker);
            return (await browser.executeAsync(
                (box: string, path: string, done: (found: boolean) => void) =>
                    (window as unknown as { aetWalker: Walker }).aetWalker.reveal(box, path, done),
                scroller,
                xpath,
            )) as boolean;
        },
        { timeout: 30_000, interval: 250, timeoutMsg: `Nothing in ${scroller} after scrolling it through: ${xpath}` },
    );
}

/** Every row of the table, drawn or not, in order. */
export async function rows(): Promise<TableRow[]> {
    await browser.execute(installWalker);
    return (await browser.executeAsync((done: (rows: TableRow[]) => void) =>
        (window as unknown as { aetWalker: Walker }).aetWalker.rows(done),
    )) as TableRow[];
}

/** What the table's foot offers by name, in order: its icon buttons have none. */
export async function footButtons(): Promise<string[]> {
    return browser.execute(() =>
        Array.from(document.querySelectorAll<HTMLButtonElement>(".data-table-foot button"))
            .map((b) => (b.textContent ?? "").trim())
            .filter((label) => label !== ""),
    );
}

/** The table's foot: its count line, and the Load more and Load all buttons. */
export async function foot(): Promise<{
    text: string;
    more: { disabled: boolean; title: string };
    all: { disabled: boolean; title: string };
}> {
    return browser.execute(() => {
        // By its label, not its place: the foot holds the clear control and the search plate as well.
        const button = (label: string): { disabled: boolean; title: string } => {
            const found = Array.from(document.querySelectorAll<HTMLButtonElement>(".data-table-foot button")).find(
                (b) => (b.textContent ?? "").trim() === label,
            );
            return { disabled: found?.disabled ?? true, title: found?.getAttribute("title") ?? "" };
        };
        return {
            text: (document.querySelector(".data-table-foot span")?.textContent ?? "").trim(),
            more: button("Load more"),
            all: button("Load all"),
        };
    });
}

export interface RailNode {
    label: string;
    /** What stands beside the name: a file's project, who plays a faction. */
    aside: string;
    count: string;
    depth: number;
    title: string;
    inert: boolean;
    selected: boolean;
    icon: boolean;
}

/** Every node of the rail, drawn or not, in order. */
export async function rail(): Promise<RailNode[]> {
    await browser.execute(installWalker);
    return (await browser.executeAsync((done: (nodes: RailNode[]) => void) =>
        (window as unknown as { aetWalker: Walker }).aetWalker.rail(done),
    )) as RailNode[];
}

/** The nodes of the rail it draws: those in view, the path above them, and the one the keys are on. */
async function drawnRail(): Promise<RailNode[]> {
    return browser.execute(() =>
        Array.from(document.querySelectorAll('nav.rail [role="treeitem"]')).map((n) => ({
            label: (n.querySelector(".label")?.textContent ?? "").trim(),
            aside: (n.querySelector(".aside")?.textContent ?? "").trim(),
            count: (n.querySelector(".count")?.textContent ?? "").trim(),
            depth: n.querySelectorAll(".guide").length,
            title: n.getAttribute("title") ?? "",
            inert: n.classList.contains("inert"),
            selected: n.classList.contains("selected"),
            icon: n.querySelector(".node-icon svg, .node-icon .codicon") !== null,
        })),
    );
}

/**
 * Clicks a rail node by its label - a list by default, at the rail's top, since an entry's relation can
 * carry a list's name ('Particle Systems' under a model).
 */
export async function railClick(label: string, depth = 0): Promise<void> {
    await reveal(RAIL, railNode(label, depth));
    const node = await browser.$(railNode(label, depth));
    // By script: the workbench's own labels over the panel's top edge took a pointer click meant for it.
    await browser.execute((el: HTMLElement) => el.click(), node as unknown as HTMLElement);
}

/**
 * Opens a rail entry the way Enter does. The script click of {@link railClick} selects without moving the
 * focus, and the rail takes its keys only while one of its rows holds it, so the row is focused first.
 */
export async function railOpen(label: string, depth = 0): Promise<void> {
    await railClick(label, depth);
    const node = await browser.$(railNode(label, depth));
    await browser.execute((el: HTMLElement) => el.focus(), node as unknown as HTMLElement);
    await browser.keys("Enter");
}

function railNode(label: string, depth?: number): string {
    const at = depth === undefined ? "" : `[count(.//span[contains(@class,'guide')])=${depth}]`;
    return (
        `//nav[contains(@class,'rail')]//*[@role='treeitem']${at}[.//span[contains(@class,'label') and ` +
        `translate(normalize-space(),'${UPPER}','${LOWER}')='${label.toLowerCase()}']]`
    );
}

/**
 * Expands a rail node by its twisty, and waits for what it holds. A node a table click has already opened
 * is left as it is.
 */
export async function railExpand(label: string, depth?: number): Promise<void> {
    const twisty = `${railNode(label, depth)}//span[contains(@class,'twisty')]`;
    await reveal(RAIL, twisty);
    const closed = await browser.$(`${twisty}[@title='Expand']`);
    if (await closed.isExisting()) {
        await closed.click();
    }
    // The node and the first row beneath it are drawn together.
    await browser.waitUntil(
        async () => {
            const nodes = await drawnRail();
            const at = nodes.findIndex((n) => n.label.toLowerCase() === label.toLowerCase());
            return at >= 0 && nodes[at + 1]?.depth > nodes[at].depth;
        },
        { timeout: 30_000, timeoutMsg: `'${label}' holds nothing in the rail` },
    );
}

/** The nodes one level below a rail node: an entry's relations, a relation's rows. */
export async function railChildren(label: string): Promise<RailNode[]> {
    const nodes = await rail();
    const at = nodes.findIndex((n) => n.label.toLowerCase() === label.toLowerCase());
    if (at < 0) return [];
    const children: RailNode[] = [];
    for (const node of nodes.slice(at + 1)) {
        if (node.depth <= nodes[at].depth) break;
        if (node.depth === nodes[at].depth + 1) children.push(node);
    }
    return children;
}

/**
 * How many nodes are one level below a rail node, drawn or not: the rail draws only the rows in view, and
 * each says how many stand beside it. 0 for a node not unfolded.
 */
export async function railChildCount(label: string): Promise<number> {
    return browser.execute((name: string) => {
        const nodes = Array.from(document.querySelectorAll<HTMLElement>('nav.rail [role="treeitem"]'));
        const at = nodes.findIndex((n) => (n.querySelector(".label")?.textContent ?? "").trim().toLowerCase() === name.toLowerCase());
        const child = nodes[at + 1];
        return at >= 0 && child && Number(child.getAttribute("aria-level")) === Number(nodes[at].getAttribute("aria-level")) + 1
            ? Number(child.getAttribute("aria-setsize"))
            : 0;
    }, label);
}

/** Double-clicks a rail node, the way a reader opens one. */
export async function railDoubleClick(label: string, depth?: number): Promise<void> {
    await reveal(RAIL, railNode(label, depth));
    const node = await browser.$(railNode(label, depth));
    await node.doubleClick();
}

/** The list's search plate, on the table's lower right corner. */
export const PLATE = ".data-table-foot .search-plate";

/** The search plate's pills, by the name their label starts with. */
export type PillName = "Origin" | "Behaves like" | "Affiliation";

/** Opens the search plate's field if it is closed. */
export async function searchPlate(): Promise<void> {
    const field = await browser.$(`${PLATE} .search-plate-field`);
    if (!(await field.isExisting())) {
        await (await browser.$(`${PLATE} .search-plate-toggle`)).click();
    }
    await field.waitForExist({ timeout: 10_000 });
}

/** Opens or closes the list of one of the plate's pills. */
async function pill(name: PillName): Promise<void> {
    await searchPlate();
    const button = await browser.$(`${PLATE} button.pill-list[aria-label^="${name} - "]`);
    await button.waitForExist({ timeout: 10_000 });
    await button.click();
}

/** The clear button of one of the plate's pills: what it says and whether it acts. */
export async function pillClear(name: PillName): Promise<{ title: string; live: boolean; behindMark: boolean } | null> {
    await searchPlate();
    return browser.execute(
        (plate: string, starts: string) => {
            const list = document.querySelector(`${plate} button.pill-list[aria-label^="${starts} - "]`);
            const frame = list?.closest(".pill-select");
            const button = frame?.querySelector<HTMLButtonElement>(".pill-clear");
            if (!frame || !button) return null;
            const box = button.getBoundingClientRect();
            return {
                title: button.title,
                live: !button.disabled,
                behindMark: box.left >= frame.querySelector(".pill-mark")!.getBoundingClientRect().right - 1,
            };
        },
        PLATE,
        name,
    );
}

/** Presses the clear button of one of the plate's pills with the pointer. */
export async function clearPill(name: PillName): Promise<void> {
    await searchPlate();
    await (await browser.$(`${PLATE} .pill-clear[title="Clear the filter - ${name}"]`)).click();
    await browser.pause(1_500);
}

/** How the open plate is laid out: its width, its pills against the three slots, and what is above what. */
export async function plateLayout(selector = PLATE): Promise<{
    width: number;
    /** Each pill's left edge and width as parts of the line it stands on, in slots of three. */
    slots: number[];
    even: boolean;
    /** From the pills' lower edge to the field's upper edge. */
    apart: number;
    /** From the plate's left edge to the first pill. */
    inset: number;
    magnifierLeft: number;
} | null> {
    return browser.execute((plate: string) => {
        const frame = document.querySelector<HTMLElement>(plate);
        const line = frame?.querySelector<HTMLElement>(".search-plate-pills");
        const field = frame?.querySelector<HTMLElement>(".search-plate-field");
        if (!frame || !line || !field) return null;
        const box = frame.getBoundingClientRect();
        const pills = Array.from(line.children).map((pill) => pill.getBoundingClientRect());
        const style = getComputedStyle(line);
        const left = line.getBoundingClientRect().left + parseFloat(style.paddingLeft);
        const inner = line.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        const gap = parseFloat(style.columnGap);
        const slot = (inner - 2 * gap) / 3;
        return {
            width: Math.round(box.width),
            slots: pills.map((pill) => Math.round((pill.left - left) / (slot + gap))),
            even: pills.every((pill) => Math.abs(pill.width - slot) <= 1),
            apart: Math.round(field.getBoundingClientRect().top - pills[0].bottom),
            inset: Math.round(pills[0].left - box.left),
            magnifierLeft: Math.round(frame.querySelector(".search-plate-toggle")!.getBoundingClientRect().left),
        };
    }, selector);
}

/** Drags the open plate's left edge by so many pixels; left is negative. */
export async function dragPlate(by: number, selector = PLATE): Promise<void> {
    const handle = await browser.$(`${selector} .search-plate-resize`);
    await handle.waitForExist({ timeout: 10_000 });
    await browser
        .action("pointer")
        .move({ origin: handle })
        .down()
        .move({ origin: "pointer", x: Math.trunc(by / 2), y: 0 })
        .move({ origin: "pointer", x: by - Math.trunc(by / 2), y: 0 })
        .up()
        .perform();
    await browser.pause(400);
}

/** Picks one row of an open pill's list, by how its label starts. */
async function pick(starts: string): Promise<void> {
    await (
        await browser.$(`//div[contains(@class,'pill-flyout')]//label[contains(@class,'check-field')][starts-with(normalize-space(), '${starts}')]`)
    ).click();
}

/** Puts the search back to nothing. */
export async function resetSearch(): Promise<void> {
    const reset = await browser.$(`${PLATE} .search-plate-reset`);
    if (await reset.isEnabled()) {
        await reset.click();
        await browser.pause(1_000);
    }
}

/** Searches the list by name, with the kinds and the origins picked that are named. */
export async function search(name: string, kinds: string[] = [], origins: string[] = []): Promise<void> {
    await resetSearch();
    await searchPlate();
    if (name !== "") {
        await (await browser.$(`${PLATE} .search-plate-field`)).setValue(name);
    }
    if (kinds.length > 0) {
        await pill("Behaves like");
        for (const kind of kinds) {
            await pick(`${kind} (`);
        }
        await pill("Behaves like");
    }
    if (origins.length > 0) {
        await pill("Origin");
        for (const origin of origins) {
            await pick(origin);
        }
        await pill("Origin");
    }
    await browser.pause(1_500);
}

/** Types a pattern into the plate's field and keeps every other part of the search as it is. */
export async function typePattern(text: string): Promise<void> {
    await searchPlate();
    await (await browser.$(`${PLATE} .search-plate-field`)).setValue(text);
    await browser.pause(1_500);
}

/** Picks the entries of one pill whose labels start so, and keeps every other part of the search as it is. */
export async function pickInPill(name: PillName, starts: string[]): Promise<void> {
    await pill(name);
    for (const entry of starts) {
        await pick(entry);
    }
    await pill(name);
    await browser.pause(1_500);
}

/** What one of the plate's pills shows as its value. */
export async function pillValue(name: PillName): Promise<string | null> {
    await searchPlate();
    return browser.execute(
        (plate: string, starts: string) =>
            document
                .querySelector(`${plate} button.pill-list[aria-label^="${starts} - "]`)
                ?.closest(".pill-select")
                ?.querySelector(".pill-value")
                ?.textContent?.trim() ?? null,
        PLATE,
        name,
    );
}

/** The pin row at the foot of a pill's list (#381): what it says, whether it acts, and whether the pick is the pin. */
export async function pinRow(
    name: PillName,
): Promise<{ label: string; live: boolean; pressed: boolean; title: string; marked: boolean } | null> {
    await pill(name);
    const read = await browser.execute(
        (plate: string, starts: string) => {
            const frame = document.querySelector(`${plate} button.pill-list[aria-label^="${starts} - "]`)?.closest(".pill-select");
            const row = frame?.querySelector<HTMLButtonElement>(".pill-flyout .pill-pin-row");
            if (!frame || !row) return null;
            return {
                label: (row.textContent ?? "").trim(),
                live: !row.disabled,
                pressed: row.getAttribute("aria-pressed") === "true",
                title: row.title,
                marked: frame.querySelector(".pill-pinned") !== null,
            };
        },
        PLATE,
        name,
    );
    await pill(name);
    return read;
}

/** Presses the pin row of a pill's list. */
export async function pressPinRow(name: PillName): Promise<void> {
    await pill(name);
    await (await browser.$(`${PLATE} .pill-flyout .pill-pin-row`)).click();
    await pill(name);
    await browser.pause(1_500);
}

/** The rows of the plate's Behaves like pill. */
export async function kindTags(): Promise<{ label: string; disabled: boolean; title: string; pressed: boolean }[]> {
    return pillTags("Behaves like");
}

/** The rows of one of the plate's pills. */
export async function pillTags(
    name: PillName,
): Promise<{ label: string; disabled: boolean; title: string; pressed: boolean }[]> {
    await pill(name);
    const listed = await browser.execute(() =>
        Array.from(document.querySelectorAll(".pill-flyout .check-field")).map((row) => {
            const box = row.querySelector("input")!;
            return {
                label: (row.textContent ?? "").trim(),
                disabled: box.disabled,
                title: row.getAttribute("title") ?? "",
                pressed: box.checked,
            };
        }),
    );
    await pill(name);
    return listed;
}

const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LOWER = "abcdefghijklmnopqrstuvwxyz";

/**
 * The table row of a name, matched without case: the asset lists spell a name as the catalog keys it,
 * which PRV-16 holds to the file's own spelling - every other test reads past it.
 */
export function rowOf(name: string): string {
    return (
        `//table[contains(@class,'data-table')]//tbody/tr[td[1][translate(normalize-space(text()),'${UPPER}','${LOWER}')=` +
        `'${name.toLowerCase()}']]`
    );
}

export async function selectRow(name: string): Promise<void> {
    await reveal(TABLE_SCROLL, rowOf(name));
    const row = await browser.$(rowOf(name));
    await row.click();
}

export async function openRow(name: string): Promise<void> {
    await reveal(TABLE_SCROLL, rowOf(name));
    const row = await browser.$(rowOf(name));
    await row.doubleClick();
}

export interface Tab {
    name: string;
    on: boolean;
    unpinned: boolean;
    title: string;
}

export async function tabs(): Promise<Tab[]> {
    return browser.execute(() =>
        Array.from(document.querySelectorAll(".editor-tabs .editor-tab")).map((t) => ({
            name: (t.querySelector(".editor-tab-name")?.textContent ?? "").trim(),
            on: t.classList.contains("on"),
            unpinned: t.classList.contains("unpinned"),
            title: t.querySelector(".editor-tab-name")?.getAttribute("title") ?? "",
        })),
    );
}

export interface Action {
    label: string;
    title: string;
    disabled: boolean;
}

/** The open entry's action column. */
export async function actions(): Promise<Action[]> {
    await (await browser.$("nav.preview-actions")).waitForExist({ timeout: 60_000 });
    return browser.execute(() =>
        Array.from(document.querySelectorAll("nav.preview-actions .dock-tile")).map((b) => ({
            label: (b.querySelector(".tile-label")?.textContent ?? "").trim(),
            title: b.getAttribute("title") ?? "",
            disabled: (b as HTMLButtonElement).disabled,
        })),
    );
}

/** A table row's own action buttons, by their titles ('<action> - <why not>' when disabled). */
export async function rowActions(name: string): Promise<{ title: string; disabled: boolean }[]> {
    const row = await browser.$(rowOf(name));
    await row.waitForExist({ timeout: 30_000 });
    // A table draws the actions of its hovered, focused and selected rows only, and draws them a
    // moment after the row becomes one: read at once, the row has none yet.
    await row.moveTo();
    await browser.waitUntil(async () => (await row.$$(".row-actions button").length) > 0, {
        timeout: 10_000,
        timeoutMsg: `The row '${name}' drew no actions`,
    });
    return browser.execute(
        (tr: HTMLElement) =>
            Array.from(tr.querySelectorAll(".row-actions button")).map((b) => ({
                title: b.getAttribute("title") ?? "",
                disabled: (b as HTMLButtonElement).disabled,
            })),
        row as unknown as HTMLElement,
    );
}

/** The open entry's panels by their names. */
export async function panels(): Promise<string[]> {
    return browser.execute(() =>
        Array.from(document.querySelectorAll("section.preview section.panel")).map(
            (p) =>
                p.getAttribute("aria-label") ??
                (p.querySelector(".entry-title") ? "Header" : (p.querySelector(".dock-section-name")?.textContent ?? "").trim()),
        ),
    );
}

/**
 * What a preview tile with nothing to show says, and whether it is out of scope (#347); null while the
 * tile shows content. Waited for: the page draws after the entry opens, and a pending tile is filled
 * after the page.
 */
export async function tileFace(panel: string): Promise<{ face: string; outOfScope: boolean } | null> {
    await browser.waitUntil(
        async () =>
            browser.execute(
                (name) =>
                    document.querySelector(`section.preview section.panel[aria-label="${name}"]:not([aria-busy="true"])`) !==
                    null,
                panel,
            ),
        { timeout: 30_000, timeoutMsg: `No ${panel} tile drew` },
    );
    return browser.execute((name) => {
        const tile = document.querySelector(`section.preview section.panel[aria-label="${name}"]`);
        const face = tile?.querySelector(".tile-face");
        return face
            ? { face: (face.textContent ?? "").trim(), outOfScope: tile!.classList.contains("out-of-scope") }
            : null;
    }, panel);
}

/** The open entry's header: its tags and its key-value rows. */
export async function entryHead(): Promise<{ title: string; tags: string[]; rows: Record<string, string> }> {
    // Read once the page has drawn it: opening a row only asks for the page.
    await browser.waitUntil(
        async () => browser.execute(() => document.querySelector("section.entry-head dt") !== null),
        { timeout: 30_000, timeoutMsg: "The entry's head never drew" },
    );
    return browser.execute(() => {
        const head = document.querySelector("section.entry-head");
        const rows: Record<string, string> = {};
        for (const dt of Array.from(head?.querySelectorAll("dt") ?? [])) {
            const own = Array.from(dt.childNodes)
                .filter((n) => n.nodeType === 3)
                .map((n) => n.textContent ?? "")
                .join("")
                .trim();
            const value = dt.querySelector("button, a") ?? dt.nextElementSibling;
            rows[own] = (value?.textContent ?? "").trim();
        }
        return {
            title: (head?.querySelector(".entry-title")?.textContent ?? "").trim(),
            tags: Array.from(head?.querySelectorAll(".tag") ?? []).map((t) => (t.textContent ?? "").trim()),
            rows,
        };
    });
}

/** An item of a context menu. */
export interface MenuItem {
    label: string;
    disabled: boolean;
    /** The key that does the same, or why a disabled item is. */
    side: string;
}

/** The context menu of a table row: each item's label, and whether it is disabled. */
export async function contextMenu(name: string): Promise<MenuItem[]> {
    return menuOf(rowOf(name));
}

/** The context menu of a rail node. */
export async function railMenu(label: string, depth?: number): Promise<MenuItem[]> {
    return menuOf(railNode(label, depth));
}

/** Opens a rail node's context menu and leaves it open. */
export async function railMenuOpen(label: string, depth?: number): Promise<void> {
    await menuOf(railNode(label, depth), false);
}

/** Picks an item of a rail node's context menu. */
export async function railMenuPick(label: string, item: string, depth?: number): Promise<void> {
    await menuOf(railNode(label, depth), false);
    await (await browser.$(`//*[@role='menuitem'][normalize-space(text())='${item}']`)).click();
}

/**
 * How the rows of an open list take its width: whether each runs from edge to edge of the block it stands
 * in, each block as wide as the list, and whether none lies over the next - what a row's highlight is
 * drawn on.
 */
export async function rowsFill(list: string, row: string): Promise<{ rows: number; full: boolean; apart: boolean }> {
    return browser.execute(
        (listSelector: string, rowSelector: string) => {
            const frame = document.querySelector<HTMLElement>(listSelector)!;
            const inner = (el: HTMLElement) => ({
                left: el.getBoundingClientRect().left + el.clientLeft,
                width: el.clientWidth,
            });
            const list = inner(frame);
            const rows = Array.from(frame.querySelectorAll<HTMLElement>(rowSelector));
            const boxes = rows.map((r) => r.getBoundingClientRect());
            return {
                rows: boxes.length,
                full: rows.every((r, at) => {
                    const block = r.parentElement!;
                    const own = inner(block);
                    return (
                        Math.abs(own.left - list.left) < 1 &&
                        Math.abs(block.offsetWidth - list.width) < 1 &&
                        Math.abs(boxes[at].left - own.left) < 1 &&
                        Math.abs(boxes[at].width - own.width) < 1
                    );
                }),
                // Within a block: a row scrolled out of a block still has a box past its edge.
                apart: boxes.every(
                    (b, at) =>
                        at === 0 ||
                        rows[at].parentElement !== rows[at - 1].parentElement ||
                        b.top >= boxes[at - 1].bottom - 0.5,
                ),
            };
        },
        list,
        row,
    );
}

/** Opens the context menu of a table row and says how its items take its width. */
export async function menuRowsFill(name: string): Promise<{ rows: number; full: boolean; apart: boolean }> {
    await menuOf(rowOf(name), false);
    const fill = await rowsFill(".row-menu", '[role="menuitem"]');
    await browser.keys("Escape");
    return fill;
}

/** Opens the list of one of the plate's pills and says how its rows take its width. */
export async function pillRowsFill(name: PillName): Promise<{ rows: number; full: boolean; apart: boolean }> {
    await pill(name);
    const fill = await rowsFill(".pill-flyout", ".check-field");
    await pill(name);
    return fill;
}

async function menuOf(selector: string, close = true): Promise<MenuItem[]> {
    const target = await browser.$(selector);
    await target.waitForExist({ timeout: 30_000 });
    await target.click({ button: "right" });
    await (await browser.$('[role="menuitem"]')).waitForExist({ timeout: 5_000 });
    const items: MenuItem[] = await browser.execute(() =>
        Array.from(document.querySelectorAll('[role="menuitem"]')).map((m) => ({
            label: Array.from(m.childNodes)
                .filter((n) => n.nodeType === 3)
                .map((n) => n.textContent ?? "")
                .join("")
                .trim(),
            disabled: (m as HTMLButtonElement).disabled,
            side: (m.querySelector(".keys")?.textContent ?? "").trim(),
        })),
    );
    if (close) await browser.keys("Escape");
    return items;
}

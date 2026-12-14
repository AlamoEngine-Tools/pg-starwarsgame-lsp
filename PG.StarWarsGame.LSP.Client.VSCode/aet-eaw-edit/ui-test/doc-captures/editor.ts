// The editor captures of the briefs: the overview, setup, XML, Lua and troubleshooting pages.
import fs from "node:fs";
import { browser } from "@wdio/globals";
import { command, copyBugReport, pickQuickItem } from "../protocol.js";
import { codeLenses } from "../specs/xmlEditor.js";
import { hoverWhen, references } from "../specs/luaEditor.js";
import {
    bufferText,
    type Capture,
    caret,
    Checks,
    edit,
    file,
    hoverAtCaret,
    hoverText,
    hoverToken,
    open,
    personal,
    record,
    run,
    type Scene,
    setSections,
    shot,
} from "./harness.js";

const EWOKS = "Data/XML/GroundIndigenous_Ewoks.xml";
const STORY_LUA = "Data/Scripts/Story/Story_Endor_Bigger.lua";
const AET_ID = /aetswg-\d{3}-\d{4}/;

// --- Steps ------------------------------------------------------------------

/** The rows the Problems view draws: a file row at level 1, its findings at level 2. */
export async function problemRows(): Promise<
    { level: number; text: string }[]
> {
    return browser.execute(() =>
        Array.from(
            document.querySelectorAll(
                ".part.panel .markers-panel .monaco-list-row",
            ),
        ).map((r) => ({
            level: Number(r.getAttribute("aria-level")),
            text: ((r as HTMLElement).innerText ?? "")
                .replace(/\s+/g, " ")
                .trim(),
        })),
    );
}

/** Every finding VS Code holds, as 'file:line code message'. */
async function heldFindings(): Promise<string[]> {
    return browser.executeWorkbench((vscode) =>
        vscode.languages
            .getDiagnostics()
            .flatMap(([uri, all]: [any, any[]]) =>
                all.map(
                    (d) =>
                        `${uri.path.split("/").pop()}:${d.range.start.line + 1} ${String(typeof d.code === "object" ? d.code.value : d.code)} ${d.message}`,
                ),
            ),
    );
}

/** Opens the Problems panel and waits until it lists `findings` findings; returns its rows. */
export async function showProblems(
    findings: number,
): Promise<{ level: number; text: string }[]> {
    await run("workbench.actions.view.problems");
    let rows: { level: number; text: string }[] = [];
    try {
        await browser.waitUntil(
            async () =>
                (rows = await problemRows()).filter((r) => r.level === 2)
                    .length === findings,
            { timeout: 60_000, interval: 1000 },
        );
    } catch {
        // Not thrown: the capture's own check names the difference, and the frame is kept for a look.
        console.log(
            `The Problems view lists ${rows.filter((r) => r.level === 2).length} findings, not ${findings}`,
        );
    }
    return rows;
}

/** The panel part's height in page pixels. */
async function panelHeight(): Promise<number> {
    return browser.execute(
        () =>
            document.querySelector(".part.panel")?.getBoundingClientRect()
                .height ?? 0,
    );
}

/**
 * Shrinks the panel until it holds `rows` tree rows and its header, a step at a time: with the panel
 * focused, "increase view height" grows the editors above it.
 */
export async function fitPanel(rows: number): Promise<void> {
    const needed = 35 + rows * 22;
    const wanted = needed + 12;
    let height = await panelHeight();
    for (let i = 0; i < 25 && height > wanted; i++) {
        await run("workbench.action.focusPanel");
        await run("workbench.action.increaseViewHeight");
        await browser.pause(150);
        const now = await panelHeight();
        if (now >= height) break;
        height = now;
    }
    // A step is taller than a row: the last one can take the panel past what its rows need.
    if (height < needed) {
        await run("workbench.action.focusPanel");
        await run("workbench.action.decreaseViewHeight");
        await browser.pause(150);
    }
}

/** Types text into the focused editor a key at a time, at a person's pace. */
async function typeSlowly(text: string, msPerKey = 120): Promise<void> {
    for (const ch of text) {
        await browser.keys(ch);
        await browser.pause(msPerKey);
    }
}

/** The labels the open suggest list draws. */
async function suggestions(): Promise<string[]> {
    return browser.execute(() =>
        Array.from(
            document.querySelectorAll(
                ".suggest-widget.visible .monaco-list-row",
            ),
        ).map((r) =>
            (
                r.querySelector(".label-name")?.textContent ??
                r.getAttribute("aria-label") ??
                ""
            ).trim(),
        ),
    );
}

/** Waits for the suggest list, then moves its focus to `label` with an arrow key. */
async function focusSuggestion(
    label: string,
    key: "ArrowDown" | "ArrowUp" = "ArrowDown",
): Promise<string[]> {
    let seen: string[] = [];
    await browser.waitUntil(
        async () => (seen = await suggestions()).length > 0,
        {
            timeout: 30_000,
            timeoutMsg: "No completion list opened",
        },
    );
    for (let i = 0; i < 40; i++) {
        const focused: string = await browser.execute(() =>
            (
                document.querySelector(
                    ".suggest-widget.visible .monaco-list-row.focused .label-name",
                )?.textContent ?? ""
            ).trim(),
        );
        if (focused === label) return seen;
        await browser.keys(key);
        await browser.pause(110);
        seen = [...new Set([...seen, ...(await suggestions())])];
    }
    throw new Error(`No '${label}' in the completion list: ${seen.join(", ")}`);
}

/** The text of the line the caret is on in the active editor. */
async function caretLine(): Promise<string> {
    return browser.executeWorkbench((vscode) => {
        const editor = vscode.window.activeTextEditor;
        return editor
            ? (editor.document.lineAt(editor.selection.active.line)
                  .text as string)
            : "";
    });
}

/** Steve's new unit as the XML tutorial adds it below Ewok_Hunter, `body` inside it. */
async function addNewUnit(body: string[]): Promise<void> {
    await edit(EWOKS, [
        {
            from: "</Indigenous_Unit>",
            to: [
                "</Indigenous_Unit>",
                "",
                '\t<Indigenous_Unit Name="Ewok_Hunter_Even_Huger">',
                ...body.map((l) => `\t\t${l}`),
                "\t</Indigenous_Unit>",
            ].join("\n"),
        },
    ]);
}

const editorScene = (...tabs: string[]): Scene => ({ tabs });

// --- PNG captures -------------------------------------------------------------

/** What the hero's Problems panel lists: the capture's three slips, then what the mod's own file holds. */
const HERO_FINDINGS = [
    "aetswg-006-0012",
    "aetswg-003-0006",
    "aetswg-001-0021",
    "aetswg-004-0027",
    "aetswg-001-0030",
];

const hero: Capture = {
    async run() {
        await open(EWOKS);
        await edit(EWOKS, [
            {
                after: 'Name="Ewok_Hunter_Even_Huger"',
                from: "<Scale_Factor>8.0</Scale_Factor>",
                to: "<Scale_Facter>8.0</Scale_Facter>",
            },
            {
                after: 'Name="Ewok_Chief_Absolute_Unit"',
                from: "<Tactical_Health>150000",
                to: "<Tactical_Health>a lot",
            },
            {
                after: 'Name="Ewok_Hunter"',
                from: "<Death_SFXEvent_Start_Die>Unit_Ewok_Death",
                to: "<Death_SFXEvent_Start_Die>SFX_Ewok_Roar_Louder",
            },
        ]);
        const rows = await showProblems(HERO_FINDINGS.length);
        await fitPanel(rows.length);
        await run("workbench.action.focusFirstEditorGroup");
        await caret("Max_Speed", { after: "<!-- Movement -->", offset: 2 });
        await browser.pause(1000);
        await hoverToken("Max_Speed");

        const checks = new Checks();
        const card = await hoverText();
        checks.that(
            /Max_Speed/.test(card),
            "the hover card is on Max_Speed",
            card.slice(0, 120),
        );
        const findings = (await problemRows())
            .filter((r) => r.level === 2)
            .map((f) => f.text);
        checks.that(
            findings.length === HERO_FINDINGS.length &&
                HERO_FINDINGS.every((id) =>
                    findings.some((f) => f.includes(id)),
                ),
            "the Problems panel lists the three slips and the file's two own findings",
            findings,
        );
        checks.that(
            findings.every((f) => AET_ID.test(f)),
            "each finding shows its aetswg- id",
            findings,
        );
        const icon: boolean = await browser.execute(
            () =>
                document.querySelector(
                    '.part.activitybar .action-item [aria-label^="Empire at War Edit"]',
                ) !== null,
        );
        checks.that(icon, "the Empire at War Edit icon is in the activity bar");
        await shot("overview/hero", checks, {
            tabs: ["GroundIndigenous_Ewoks.xml"],
            panel: "Problems",
            allow: ["hover"],
        });
    },
};

const projectOffer: Capture = {
    async run() {
        // The session opened the folder with its project file deleted; the server's offer is the subject,
        // so nothing clears the notifications before it arrives.
        await run("workbench.action.closePanel");
        await run("workbench.action.closeAuxiliaryBar");
        await run("workbench.view.explorer");
        await run("workbench.files.action.collapseExplorerFolders");
        await setSections(false, "Outline", "Timeline");
        const offer = /Mod without a project file/;
        let toast: { text: string; buttons: string[] } | null = null;
        await browser.waitUntil(
            async () =>
                (toast = await browser.execute(() => {
                    const t = Array.from(
                        document.querySelectorAll(
                            ".notifications-toasts .notification-toast",
                        ),
                    ).find((n) =>
                        /Mod without a project file/.test(n.textContent ?? ""),
                    );
                    return t
                        ? {
                              text: (
                                  t.querySelector(
                                      ".notification-list-item-message",
                                  )?.textContent ?? ""
                              ).trim(),
                              buttons: Array.from(
                                  t.querySelectorAll(".monaco-button"),
                              ).map((b) => (b.textContent ?? "").trim()),
                          }
                        : null;
                })) !== null,
            {
                timeout: 300_000,
                interval: 1000,
                timeoutMsg: "No project offer toast",
            },
        );
        // The driver starts VS Code with installed extensions disabled, and VS Code says so in a toast of
        // its own; that one is the harness's, not the frame's, and is cleared.
        await browser.execute(() => {
            for (const t of Array.from(
                document.querySelectorAll(
                    ".notifications-toasts .notification-toast",
                ),
            )) {
                if (/temporarily disabled/.test(t.textContent ?? ""))
                    t.querySelector<HTMLElement>(
                        ".codicon-notifications-clear",
                    )?.click();
            }
        });
        await browser.pause(1500);

        const checks = new Checks();
        const seen = toast as unknown as { text: string; buttons: string[] };
        checks.that(
            seen.buttons.includes("Create project file") &&
                seen.buttons.includes("Not for this folder"),
            "the offer shows Create project file and Not for this folder",
            seen.buttons,
        );
        const explorer: string[] = await browser.execute(() =>
            Array.from(
                document.querySelectorAll(
                    ".part.sidebar .explorer-folders-view .monaco-list-row",
                ),
            ).map((r) => (r.textContent ?? "").trim()),
        );
        checks.that(
            explorer.length > 1,
            "the Explorer shows the mod folder",
            explorer,
        );
        checks.that(
            !explorer.some((r) => /\.pgproj$/i.test(r)),
            "the Explorer shows no .pgproj",
            explorer,
        );
        checks.that(
            !fs.existsSync(file("StevesEwokMod.pgproj")),
            "no project file on disk",
        );
        await shot("setup/project-offer", checks, { tabs: [], toast: offer });
    },
};

const xmlHover: Capture = {
    async run() {
        await open(EWOKS);
        await addNewUnit([
            "<Variant_Of_Existing_Type>Ewok_Hunter</Variant_Of_Existing_Type>",
            "<Scale_Factor></Scale_Factor>",
        ]);
        await caret("<Scale_Factor></Scale_Factor>", {
            after: 'Name="Ewok_Hunter_Even_Huger"',
            offset: 3,
        });
        await browser.pause(1500);
        await hoverAtCaret();

        const checks = new Checks();
        const card = await hoverText();
        checks.that(
            /float/i.test(card),
            "the hover names the float type",
            card,
        );
        checks.that(
            card.split("\n").filter((l) => l.trim().length > 20).length > 0,
            "the hover has a description",
            card,
        );
        checks.that(
            /\w+::Scale_Factor/.test(card),
            "the hover names the tag's owning type",
            card,
        );
        await shot("xml/hover", checks, {
            ...editorScene("GroundIndigenous_Ewoks.xml"),
            allow: ["hover"],
        });
    },
};

const effectiveObject: Capture = {
    async run() {
        await open(EWOKS);
        await addNewUnit([
            "<Variant_Of_Existing_Type>Ewok_Hunter</Variant_Of_Existing_Type>",
            "",
            "<!-- Steve was being cautious -->",
            "<Scale_Factor>8.0</Scale_Factor>",
        ]);
        await caret("Ewok_Hunter_Even_Huger", { offset: 4 });
        await browser.pause(2000);
        await run(
            "aet-eaw-edit.lsp.showEffectiveObject",
            "Ewok_Hunter_Even_Huger",
        );
        let merged = "";
        await browser.waitUntil(
            async () =>
                (merged = await browser.executeWorkbench((vscode) => {
                    const editor = vscode.window.activeTextEditor;
                    return editor && editor.viewColumn === 2
                        ? (editor.document.getText() as string)
                        : "";
                })) !== "",
            {
                timeout: 60_000,
                timeoutMsg: "No merged document opened beside the source",
            },
        );
        await caret("<Scale_Factor>");
        await browser.pause(1500);

        const checks = new Checks();
        const groups: string[][] = await browser.executeWorkbench((vscode) =>
            vscode.window.tabGroups.all.map((g: any) =>
                g.tabs.map((t: any) => t.label),
            ),
        );
        checks.that(
            groups.length === 2,
            "the merged XML opens beside the source",
            groups,
        );
        checks.that(
            /<Scale_Factor>\s*8\.0\s*<\/Scale_Factor>/.test(merged),
            "the merged XML holds Scale_Factor 8.0",
            merged.slice(0, 200),
        );
        checks.that(
            /<Max_Speed>/.test(merged) && /TEXT_INDIG_EWOK/.test(merged),
            "the merged XML holds Ewok_Hunter's tags",
            merged.slice(0, 200),
        );
        await shot("xml/effective-object", checks, {
            tabs: ["GroundIndigenous_Ewoks.xml", /Ewok_Hunter_Even_Huger/],
        });
    },
};

const codeLens: Capture = {
    async run() {
        await open(EWOKS);
        await caret('<Indigenous_Unit Name="Ewok_Hunter">', { reveal: "top" });
        await run("editor.fold");
        const line = await caret('Name="Ewok_Hunter_Even_Huger"', {
            offset: 6,
        });
        await browser.pause(3000);

        const checks = new Checks();
        const lenses = await codeLenses(file(EWOKS));
        const counted = (name: string) => {
            const at = lenses.find(
                (l) =>
                    l.title.length > 0 &&
                    /reference/.test(l.title) &&
                    l.line === unitLine(name),
            );
            return at?.title ?? null;
        };
        const text = await bufferText(EWOKS);
        const unitLine = (name: string) =>
            text.slice(0, text.indexOf(`Name="${name}"`)).split("\n").length;
        for (const name of [
            "Ewok_Hunter",
            "Ewok_Hunter_Even_Huger",
            "Ewok_Chief_Absolute_Unit",
        ]) {
            checks.that(
                counted(name) !== null,
                `the code lens above ${name} shows a count`,
                lenses
                    .filter((l) => l.line === unitLine(name))
                    .map((l) => l.title),
            );
        }
        const refs = await references(file(EWOKS), {
            line: line + 1,
            text: "Ewok_Hunter_Even_Huger",
        });
        const inCompanies = refs.filter((r) =>
            r.toLowerCase().includes("groundcompanies_ewoks.xml"),
        );
        checks.that(
            inCompanies.length >= 4,
            "Ewok_Hunter_Even_Huger's count includes the four Company_Units entries",
            refs,
        );
        const drawn: string = await browser.execute(
            () =>
                (document.querySelector(".view-lines") as HTMLElement | null)
                    ?.innerText ?? "",
        );
        checks.that(
            [
                "Ewok_Hunter",
                "Ewok_Hunter_Even_Huger",
                "Ewok_Chief_Absolute_Unit",
            ].every((n) => drawn.includes(`Name="${n}"`)),
            "all three unit lines fit the editor",
        );
        await shot(
            "xml/code-lens",
            checks,
            editorScene("GroundIndigenous_Ewoks.xml"),
        );
    },
};

/** Waits until the Lua analyzer answers in the script, which it does once it has read the workspace. */
async function analyzerReady(): Promise<void> {
    await hoverWhen(
        file(STORY_LUA),
        { line: 23, text: "OnUpdate" },
        (cards) => cards.join("").length > 0,
        180_000,
    );
}

const stateMachine: Capture = {
    async run() {
        await open(STORY_LUA);
        await analyzerReady();
        await caret("message", { after: "function State_Waiting(", offset: 2 });
        await browser.pause(1000);
        const checks = new Checks();
        try {
            await hoverToken("message", 1);
        } catch {
            checks.that(false, "a hover card opens on the parameter message");
        }
        const card = await hoverText();
        checks.that(
            /OnEnter/.test(card) &&
                /OnUpdate/.test(card) &&
                /OnExit/.test(card),
            "the hover names the state message type with OnEnter, OnUpdate and OnExit",
            card,
        );
        await shot("lua/state-machine", checks, {
            ...editorScene("Story_Endor_Bigger.lua"),
            allow: ["hover"],
        });
    },
};

const analyzerHover: Capture = {
    async run() {
        await open(STORY_LUA);
        await analyzerReady();
        await caret("TestValid", {
            after: "function State_Waiting(",
            offset: 2,
        });
        await browser.pause(1000);
        await hoverToken("TestValid", 1);

        const checks = new Checks();
        const rows: string[] = await browser.execute(() =>
            Array.from(
                document.querySelectorAll(
                    ".monaco-editor .monaco-hover:not(.hidden) .hover-row",
                ),
            )
                .map((r) => (r as HTMLElement).innerText.trim())
                .filter((t) => t.length > 0),
        );
        const sections = rows.join("\n").split(/\n-{3,}\n|\n\s*\n(?=```)/);
        checks.that(
            /TestValid\(wrapper/.test(rows[0] ?? ""),
            "the engine function's card comes first",
            rows,
        );
        const last =
            rows
                .join("\n")
                .split("\n")
                .filter((l) => l.trim() !== "")
                .pop() ?? "";
        checks.that(
            rows.length > 0 &&
                /TestValid|function|\(global\)/.test(
                    sections[sections.length - 1] ?? "",
                ) &&
                !/^unknown$/i.test(last.trim()),
            "the analyzer's signature follows it",
            last,
        );
        await shot("lua/analyzer-hover", checks, {
            ...editorScene("Story_Endor_Bigger.lua"),
            allow: ["hover"],
        });
    },
};

/**
 * Puts whatever text the clipboard held back once `use` is done with it: the desktop the captures run on
 * shares it with the one in use. The text stays in the extension host.
 */
async function borrowingClipboard<T>(use: () => Promise<T>): Promise<T> {
    await browser.executeWorkbench(async (vscode) => {
        (globalThis as any).aetClipboard =
            await vscode.env.clipboard.readText();
    });
    try {
        return await use();
    } finally {
        await browser.executeWorkbench(async (vscode) => {
            await vscode.env.clipboard.writeText(
                (globalThis as any).aetClipboard ?? "",
            );
            delete (globalThis as any).aetClipboard;
        });
    }
}

const output: Capture = {
    run: () => borrowingClipboard(takeOutput),
};

async function takeOutput(): Promise<void> {
    const checks = new Checks();
    const report = await copyBugReport();
    checks.that(
        /EaWEdit|Empire at War Edit/i.test(report),
        "the clipboard holds the bug report",
        report.slice(0, 80),
    );
    await run("notifications.clearAll");
    await run("notifications.hideList");
    await run("workbench.action.files.newUntitledFile");
    // Pasted only once the clipboard is known to hold the report, never whatever else is on it.
    if (checks.failed.length === 0)
        await run("editor.action.clipboardPasteAction");
    // Not awaited: the command returns only once its picker is answered.
    await command("workbench.action.showOutputChannels");
    await pickQuickItem("Alamo Engine Tools - Empire at War Edit");
    await browser.pause(2000);
    // The first start-up lines alone: they name the workspace, the ones after them this machine's folders.
    await fitPanel(4);
    await run("workbench.action.focusPanel");
    await browser.keys(["Control", "Home"]);
    await browser.pause(1000);
    await run("workbench.action.focusFirstEditorGroup");

    const visible: string = await browser.execute(
        () =>
            (
                document.querySelector(
                    ".part.panel .view-lines",
                ) as HTMLElement | null
            )?.innerText ?? "",
    );
    checks.that(
        visible.trim().length > 0,
        "the output shows the server's lines",
    );
    checks.that(
        personal(visible) === null,
        "the visible output holds no path of this machine and no user name",
        personal(visible),
    );
    checks.that(
        report.length > 0 && personal(report) === null,
        "the report holds no path of this machine and no user name",
        personal(report),
    );
    await shot("troubleshooting/output", checks, {
        tabs: [/^Untitled|^### EaWEdit bug report info/],
        panel: "Output",
    });
}

// --- Recordings ---------------------------------------------------------------

const xmlCompletion: Capture = {
    async run() {
        await open(EWOKS);
        await addNewUnit([
            "<Variant_Of_Existing_Type></Variant_Of_Existing_Type>",
        ]);
        await caret("</Variant_Of_Existing_Type>", {
            after: 'Name="Ewok_Hunter_Even_Huger"',
        });
        await browser.pause(1500);
        let listed: string[] = [];
        await record(
            "xml/completion",
            6,
            async () => {
                await typeSlowly("Ewok_");
                listed = await focusSuggestion("Ewok_Hunter");
                await browser.pause(400);
                await browser.keys("Enter");
                await browser.pause(300);
            },
            async (checks) => {
                checks.that(
                    listed.includes("Ewok_Hunter") &&
                        listed.includes("Ewok_Hunter_B"),
                    "the list holds Ewok_Hunter and Ewok_Hunter_B",
                    listed,
                );
                const line = (await caretLine()).trim();
                checks.that(
                    line ===
                        "<Variant_Of_Existing_Type>Ewok_Hunter</Variant_Of_Existing_Type>",
                    "the line reads the accepted name",
                    line,
                );
            },
            editorScene("GroundIndigenous_Ewoks.xml"),
        );
    },
};

const xmlDefinition: Capture = {
    async run() {
        await open(EWOKS);
        await caret("Ewok_Hunter</Variant_Of_Existing_Type>", {
            after: 'Name="Ewok_Hunter_Even_Huger"',
        });
        await browser.pause(2000);
        const target = await browser.$(
            "(//div[contains(@class,'view-lines')]//div[contains(@class,'view-line')][contains(normalize-space(.),'<Variant_Of_Existing_Type>Ewok_Hunter<')]//span[normalize-space(text())='Ewok_Hunter'])[1]",
        );
        await target.waitForExist({
            timeout: 15_000,
            timeoutMsg: "No Ewok_Hunter drawn in Variant_Of_Existing_Type",
        });
        // By place: the editor draws the name anew as a link while Ctrl is held.
        const at = (await browser.execute((e: HTMLElement) => {
            const r = e.getBoundingClientRect();
            return {
                x: Math.round(r.x + r.width / 2),
                y: Math.round(r.y + r.height / 2),
            };
        }, target as never)) as unknown as { x: number; y: number };
        let peek: string[] = [];
        let landed = { file: "", line: "" };
        await record(
            "xml/definition",
            7,
            async () => {
                await browser
                    .action("pointer")
                    .move({ ...at, origin: "viewport", duration: 300 })
                    .perform(true);
                await browser.action("key").down("\uE009").perform(true);
                await browser
                    .action("pointer")
                    .move({ x: at.x + 2, y: at.y, origin: "viewport" })
                    .pause(700)
                    .down()
                    .pause(60)
                    .up()
                    .perform(true);
                await browser.releaseActions();
                await browser.pause(1000);
                landed = await browser.executeWorkbench((vscode) => {
                    const editor = vscode.window.activeTextEditor;
                    return editor
                        ? {
                              file: editor.document.uri.fsPath as string,
                              line: editor.document.lineAt(
                                  editor.selection.active.line,
                              ).text as string,
                          }
                        : { file: "", line: "" };
                });
                await browser.keys(["Shift", "F12"]);
                await browser.waitUntil(
                    async () =>
                        (peek = await browser.execute(() =>
                            Array.from(
                                document.querySelectorAll(
                                    ".peekview-widget .monaco-list-row",
                                ),
                            ).map((r) =>
                                (r.textContent ?? "")
                                    .replace(/\s+/g, " ")
                                    .trim(),
                            ),
                        )).length > 0,
                    { timeout: 3000, timeoutMsg: "No references peek" },
                );
                await browser.pause(300);
            },
            async (checks) => {
                checks.that(
                    landed.file.toLowerCase() === file(EWOKS).toLowerCase() &&
                        /<Indigenous_Unit Name="Ewok_Hunter">/.test(
                            landed.line,
                        ),
                    "the jump lands in the same file on Steve's Ewok_Hunter",
                    landed,
                );
                checks.that(
                    peek.some((r) => /Name="Ewok_Hunter"/.test(r)) &&
                        peek.some((r) => /Variant_Of_Existing_Type/.test(r)),
                    "the peek lists the definition and the variant that names it",
                    peek,
                );
            },
            { ...editorScene("GroundIndigenous_Ewoks.xml"), allow: ["peek"] },
        );
    },
};

const xmlRename: Capture = {
    async run() {
        await open(EWOKS);
        await caret('Name="Ewok_Hunter_Even_Huger"', { offset: 10 });
        await browser.pause(2000);
        let previewed: string[] = [];
        await record(
            "xml/rename",
            7,
            async () => {
                await browser.keys("F2");
                await browser.waitUntil(
                    () =>
                        browser.execute(
                            () =>
                                (document.activeElement?.closest(
                                    ".rename-box",
                                ) ?? null) !== null,
                        ),
                    {
                        timeout: 3000,
                        timeoutMsg: "The rename box never took the focus",
                    },
                );
                await browser.pause(400);
                await browser.keys(["Control", "a"]);
                await typeSlowly("Ewok_Hunter_Hugest", 90);
                await browser.keys(["Control", "Enter"]);
                await browser.waitUntil(
                    async () =>
                        (previewed = await browser.execute(() =>
                            Array.from(
                                document.querySelectorAll(
                                    ".part.panel .refactor-preview .monaco-list-row, .part.panel .monaco-list-row",
                                ),
                            ).map((r) =>
                                (r.textContent ?? "")
                                    .replace(/\s+/g, " ")
                                    .trim(),
                            ),
                        )).some((r) => /GroundCompanies_Ewoks\.xml/.test(r)),
                    {
                        timeout: 3500,
                        timeoutMsg: "No Refactor Preview listing the files",
                    },
                );
            },
            async (checks) => {
                checks.that(
                    previewed.some((r) =>
                        /GroundIndigenous_Ewoks\.xml/.test(r),
                    ) &&
                        previewed.some((r) =>
                            /GroundCompanies_Ewoks\.xml/.test(r),
                        ),
                    "the preview lists both files",
                    previewed,
                );
            },
            {
                ...editorScene("GroundIndigenous_Ewoks.xml"),
                panel: "Refactor Preview",
            },
        );
        await run("refactorPreview.discard").catch(() => undefined);
    },
};

const fixAll: Capture = {
    async run() {
        await open(EWOKS);
        const onDisk = fs.readFileSync(file(EWOKS), "utf8");
        await edit(EWOKS, [
            {
                after: 'Name="Ewok_Hunter_Even_Huger"',
                from: "\t</Indigenous_Unit>",
                to: "",
            },
            {
                after: 'Name="Ewok_Chief_Absolute_Unit"',
                from: "\t</Indigenous_Unit>",
                to: "",
            },
        ]);
        await browser.waitUntil(
            async () =>
                (await heldFindings()).some((f) =>
                    /^GroundIndigenous_Ewoks\.xml:\d+ aetswg-012-/.test(f),
                ),
            {
                timeout: 60_000,
                timeoutMsg: "No structure error",
            },
        );
        const errorLine: number = await browser.executeWorkbench(
            (vscode, target: string) => {
                const all = vscode.languages.getDiagnostics(
                    vscode.Uri.file(target),
                );
                // The structure's finding, not the first: the file has others of its own.
                const open = all.find((d: any) =>
                    /^aetswg-012-/.test(
                        String(
                            typeof d.code === "object" ? d.code.value : d.code,
                        ),
                    ),
                );
                return open ? (open.range.start.line as number) : -1;
            },
            file(EWOKS),
        );
        await browser.executeWorkbench((vscode, line: number) => {
            const editor = vscode.window.activeTextEditor;
            const position = new vscode.Position(line, 2);
            editor.selection = new vscode.Selection(position, position);
            editor.revealRange(
                new vscode.Range(position, position),
                vscode.TextEditorRevealType.InCenter,
            );
        }, errorLine);
        await browser.pause(1500);
        const title = "Fix all repairable XML structure problems in this file";
        let offered: string[] = [];
        await record(
            "xml/fix-all",
            6,
            async () => {
                await browser.keys(["Control", "."]);
                await browser.waitUntil(
                    async () =>
                        (offered = await browser.execute(() =>
                            Array.from(
                                document.querySelectorAll(
                                    ".action-widget .monaco-list-row",
                                ),
                            ).map((r) => (r.textContent ?? "").trim()),
                        )).some((t) => t.includes("Fix all repairable")),
                    {
                        timeout: 3000,
                        timeoutMsg: "No Fix all in the lightbulb menu",
                    },
                );
                // Long enough to read the menu.
                await browser.pause(1800);
                for (let i = 0; i < 15; i++) {
                    const focused: string = await browser.execute(() =>
                        (
                            document.querySelector(
                                ".action-widget .monaco-list-row.focused",
                            )?.textContent ?? ""
                        ).trim(),
                    );
                    if (focused.includes(title)) break;
                    await browser.keys("ArrowDown");
                    await browser.pause(120);
                }
                await browser.keys("Enter");
                await browser.pause(800);
            },
            async (checks) => {
                checks.that(
                    offered.some((t) => t.includes(title)),
                    "the lightbulb menu shows Fix all",
                    offered,
                );
                const now = await bufferText(EWOKS);
                // Deleting a tag leaves its line empty, and the repair writes a line of its own.
                const lines = (s: string) =>
                    s.split(/\r?\n/).filter((l) => l.trim() !== "");
                checks.that(
                    lines(now).join("\n") === lines(onDisk).join("\n"),
                    "after the fix, the buffer equals the file on disk but for empty lines",
                );
            },
            editorScene("GroundIndigenous_Ewoks.xml"),
        );
    },
};

const luaCompletion: Capture = {
    async run() {
        await open(STORY_LUA);
        await analyzerReady();
        await edit(STORY_LUA, [
            {
                from: 'Find_First_Object("Ewok_Hunter")',
                to: "Find_First_Object()",
            },
        ]);
        await caret("Find_First_Object()", {
            offset: "Find_First_Object(".length,
        });
        await browser.pause(1500);
        let listed: string[] = [];
        await record(
            "lua/completion",
            6,
            async () => {
                // The quote opens the list; typed inside an empty string, a letter alone does not.
                await typeSlowly('"Ewok');
                await browser.pause(300);
                // Down to the mod's variants at the end of the list, then back up to the one wanted.
                listed = await focusSuggestion("Ewok_Hunter_Even_Huger");
                await browser.pause(300);
                await focusSuggestion("Ewok_Hunter", "ArrowUp");
                await browser.pause(400);
                await browser.keys("Enter");
                await browser.pause(300);
            },
            async (checks) => {
                checks.that(
                    listed.includes("Ewok_Hunter_Even_Huger") &&
                        listed.includes("Ewok_Chief_Absolute_Unit"),
                    "the list holds the mod's Ewok_Hunter_Even_Huger and Ewok_Chief_Absolute_Unit",
                    listed,
                );
                const line = (await caretLine()).trim();
                checks.that(
                    line.includes('Find_First_Object("Ewok_Hunter")'),
                    'the line reads Find_First_Object("Ewok_Hunter")',
                    line,
                );
            },
            editorScene("Story_Endor_Bigger.lua"),
        );
    },
};

export const editorCaptures: Record<string, Capture> = {
    "overview/hero": hero,
    "setup/project-offer": projectOffer,
    "xml/completion": xmlCompletion,
    "xml/hover": xmlHover,
    "xml/definition": xmlDefinition,
    "xml/effective-object": effectiveObject,
    "xml/code-lens": codeLens,
    "xml/rename": xmlRename,
    "xml/fix-all": fixAll,
    "lua/completion": luaCompletion,
    "lua/state-machine": stateMachine,
    "lua/analyzer-hover": analyzerHover,
    "troubleshooting/output": output,
};

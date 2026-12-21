// PRV-108: a file opened from a project's Mod Browser is checked in that project. The library's squadron names a
// fighter only the child project defines: from the child's Mod Browser the link opens the child's read-only view of
// the library's file, named for the child, with the child's problems; from the library's own Mod Browser it opens
// the file itself, with the library's error for the fighter. Before, both links opened the file in the library's
// view, so the child's link showed the library's error.
import { browser, expect } from "@wdio/globals";
import { lspStatus } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { openOutline, openRow, railClick, search, tableReady } from "./modBrowser.js";

/** The Problems tile's row for the unknown tag, once the tile has its problems. */
const UNKNOWN_TAG_ROW =
    '//section[@aria-label="Problems" and not(@aria-busy="true")]' +
    '//div[contains(@class,"problem-row")][.//span[contains(@class,"problem-msg") and contains(., "Prv_Ctx_Unknown_Tag")]]';

/** A problem as the editor holds it. */
interface Problem {
    code: string;
    line: number;
    severity: number;
    message: string;
}

/** Opens the squadron from one project's Mod Browser and follows its unknown tag's link. */
async function followFrom(project: string): Promise<void> {
    await browser.executeWorkbench((vscode) => vscode.commands.executeCommand("workbench.action.closeAllEditors"));
    await openOutline("Game Data", project);
    await inNewestWebview(async () => {
        await tableReady();
        await railClick("Game Objects");
        await tableReady();
        await search("Prv_Ctx_Squadron");
        await openRow("Prv_Ctx_Squadron");
        const row = await browser.$(UNKNOWN_TAG_ROW);
        await row.waitForExist({ timeout: 60_000, timeoutMsg: `The Problems tile of ${project} lists no unknown tag` });
        await row.click();
    });
}

/** The tab the link opened and the problems the editor shows for it, once the unknown tag is among them. */
async function opened(): Promise<{ label: string; scheme: string; problems: Problem[] }> {
    let last: { label: string; scheme: string; problems: Problem[] } | null = null;
    await browser.waitUntil(
        async () => {
            last = (await browser.executeWorkbench((vscode) => {
                const editor = vscode.window.activeTextEditor;
                if (!editor) {
                    return null;
                }
                const problems = vscode.languages
                    .getDiagnostics(editor.document.uri)
                    .map((d: import("vscode").Diagnostic) => ({
                        code: typeof d.code === "object" ? String(d.code.value) : String(d.code ?? ""),
                        line: d.range.start.line,
                        severity: d.severity,
                        message: d.message,
                    }));
                return {
                    label: vscode.window.tabGroups.activeTabGroup.activeTab?.label ?? "",
                    scheme: editor.document.uri.scheme,
                    problems,
                };
            })) as { label: string; scheme: string; problems: Problem[] } | null;
            return last !== null && last.problems.some((p) => p.message.includes("Prv_Ctx_Unknown_Tag"));
        },
        { timeout: 60_000, timeoutMsg: `The opened file shows no unknown tag: ${JSON.stringify(last)}` },
    );
    return last!;
}

describe("PRV-108", () => {
    before(async () => {
        await browser.waitUntil(async () => (await lspStatus()) === "$(check) EaWEdit LSP: 2 projects ready", {
            timeout: 240_000,
            interval: 1000,
            timeoutMsg: "The two projects did not get ready",
        });
    });

    it("opens the library's squadron from the child in the child's view", async () => {
        await followFrom("Context Child");
        const view = await opened();
        expect(view.problems.filter((p) => p.code === "aetswg-001-0021")).toEqual([]);
        expect(view.label).toBe("Context Child - CtxLibUnits.xml");
    });

    it("opens the same squadron from the library with the library's error", async () => {
        await followFrom("Context Library");
        const file = await opened();
        expect(file.label).toBe("CtxLibUnits.xml");
        expect(file.scheme).toBe("file");
        expect(
            file.problems.some(
                (p) => p.code === "aetswg-001-0021" && p.line === 3 && p.message.includes("Prv_Ctx_Child_Fighter"),
            ),
        ).toBe(true);
    });
});

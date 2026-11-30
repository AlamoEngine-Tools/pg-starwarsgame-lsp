// PRV-90: the credits crawl opens from the Localisation page (#384) - the editor title bar offers the two
// crawl commands while the browser's tab shows a credits file and not while it shows a text file, the
// preview opens in a tab beside, and full screen plays the crawl over the whole tab. Runs on the vanilla
// FoC workspace, which ships one text file and one credits file.
import { browser, expect } from "@wdio/globals";
import { serverReady, tabLabels } from "../protocol.js";
import { inNewestWebview } from "./storyGraph.js";
import { columns as gridColumns } from "./locGrid.js";
import { openOutline, rail, railClick } from "./modBrowser.js";

const PREVIEW = "EaWEdit: Open Credits Preview to the Side";
const FULL_SCREEN = "EaWEdit: Play Credits Crawl Full Screen";

/** The rail's top-level list whose name matches, as the rail spells it. */
async function topList(name: RegExp): Promise<string> {
    let label: string | undefined;
    await browser.waitUntil(
        async () => {
            label = (await rail()).find((n) => n.depth === 0 && name.test(n.label))?.label;
            return label !== undefined;
        },
        { timeout: 60_000, timeoutMsg: `The rail lists nothing matching ${name}` },
    );
    return label as string;
}

/** The crawl commands the editor title bars offer, by their names. Run in the workbench. */
async function crawlActions(): Promise<string[]> {
    return browser.execute(() =>
        Array.from(document.querySelectorAll(".editor-group-container .title .editor-actions .action-label"))
            .map((a) => a.getAttribute("aria-label") ?? "")
            .filter((label) => /Credits/.test(label)),
    );
}

/** Shows a localisation file's page and waits for its grid. Run in the browser's webview. */
async function showPage(file: RegExp, columns: string[]): Promise<void> {
    await railClick(await topList(file));
    await browser.waitUntil(async () => JSON.stringify(await gridColumns()) === JSON.stringify(columns), {
        timeout: 60_000,
        timeoutMsg: `No grid with the columns ${columns.join(", ")}`,
    });
}

describe("PRV-90", () => {
    before(async () => {
        await serverReady();
    });

    it("offers the crawl in the title bar while the page is a credits file's, and only then", async () => {
        await openOutline("Localisation");
        await inNewestWebview(() => showPage(/^mastertextfile_english\.dat$/i, ["Key", "ENGLISH"]));
        expect(await crawlActions()).toEqual([]);

        await inNewestWebview(() => showPage(/^creditstext_english\.dat$/i, ["Format", "ENGLISH"]));
        await browser.waitUntil(async () => (await crawlActions()).length === 2, {
            timeout: 15_000,
            timeoutMsg: "The title bar does not offer the crawl on a credits page",
        });
        expect(await crawlActions()).toEqual([PREVIEW, FULL_SCREEN]);

        await inNewestWebview(() => showPage(/^mastertextfile_english\.dat$/i, ["Key", "ENGLISH"]));
        await browser.waitUntil(async () => (await crawlActions()).length === 0, {
            timeout: 15_000,
            timeoutMsg: "The title bar still offers the crawl on a text file's page",
        });
    });

    it("opens the crawl beside the browser, and plays it over the whole tab", async () => {
        await inNewestWebview(() => showPage(/^creditstext_english\.dat$/i, ["Format", "ENGLISH"]));
        const before = (await tabLabels()).length;
        await browser.executeWorkbench((vscode) => vscode.commands.executeCommand("aet-eaw-edit.lsp.previewCreditsCrawl"));
        await browser.waitUntil(async () => (await tabLabels()).length > before, {
            timeout: 30_000,
            timeoutMsg: "No crawl opened beside the browser",
        });
        expect((await tabLabels()).some((label) => label.startsWith("Preview:"))).toBe(true);
        expect((await tabLabels()).some((label) => label.startsWith("Loc:"))).toBe(false);

        await browser.executeWorkbench((vscode) =>
            vscode.commands.executeCommand("aet-eaw-edit.lsp.previewCreditsCrawlFullScreen"),
        );
        // Full screen is the crawl over the browser's own tab: the rail and the tabs are under it too.
        const workbench = await browser.getWorkbench();
        let covered = false;
        await browser.waitUntil(
            async () => {
                for (const view of await workbench.getAllWebviews()) {
                    await view.open();
                    try {
                        covered ||= await browser.execute(() => {
                            // The crawl's own box: its controls and, under them, the stage with the sky.
                            const crawl = document.querySelector(".starfield")?.closest(".stage")?.parentElement;
                            const box = crawl?.getBoundingClientRect();
                            // What a click would land on, across the tab: nothing of the browser - its
                            // rail, its tabs, the grid's search plate - shows through the crawl.
                            const stops = [0.02, 0.25, 0.5, 0.75, 0.98];
                            const onTop = stops.every((x) =>
                                stops.every(
                                    (y) =>
                                        crawl?.contains(
                                            document.elementFromPoint(x * window.innerWidth, y * window.innerHeight),
                                        ) === true,
                                ),
                            );
                            return (
                                document.querySelector("nav.rail") !== null &&
                                box !== undefined &&
                                onTop &&
                                box.left <= 0 &&
                                box.top <= 0 &&
                                box.width >= window.innerWidth &&
                                box.height >= window.innerHeight
                            );
                        });
                    } finally {
                        await view.close();
                    }
                }
                return covered;
            },
            { timeout: 30_000, timeoutMsg: "No crawl over the whole of the browser's tab" },
        );
    });
});

// STY-23: a story finding of level information is drawn as one, wherever it shows - with the information mark
// in the problem list and on the node, and marked as information at the parameter it is about, whose tooltip
// names the level. Before, the story graph drew every finding that was not an error as a warning.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { graphLoaded, inNewestWebview, openStoryGraph } from "./storyGraph.js";

/** The value the untested generic event is named by, which the finding's message names too. */
const VALUE = "ABILITY_SLOT";

interface Seen {
    /** The marks drawn on the problem row about the value, by their codicon. */
    row: string[];
    /** The marks in the node's header. */
    node: string[];
    /** The level the parameter's control is marked with, and its tooltip. */
    param: { marks: string[]; title: string } | null;
}

/** Where the finding shows. Run inside the panel. */
async function seen(): Promise<Seen> {
    return browser.execute((value: string) => {
        const marks = (root: Element | null | undefined): string[] =>
            Array.from(root?.querySelectorAll(".codicon-error, .codicon-warning, .codicon-info") ?? []).map(
                (mark) => ["error", "warning", "info"].find((level) => mark.classList.contains(`codicon-${level}`)) ?? "",
            );
        const row = Array.from(document.querySelectorAll(".problem-row")).find((r) =>
            (r.textContent ?? "").includes(value),
        );
        const node = document.querySelector('[data-testid="node"]');
        const control = Array.from(node?.querySelectorAll<HTMLInputElement>("input, select") ?? []).find(
            (c) => c.value === value,
        );
        return {
            row: marks(row),
            node: marks(node?.querySelector(".band, .node-head, header")),
            param: control
                ? {
                      marks: ["error", "warning", "info"].filter((level) => control.classList.contains(`diag-${level}`)),
                      title: control.closest("[title]")?.getAttribute("title") ?? control.getAttribute("title") ?? "",
                  }
                : null,
        };
    }, VALUE);
}

describe("STY-23", () => {
    before(async () => {
        await serverReady();
    });

    it("draws an information finding as information in the list, on the node and at the parameter", async () => {
        await openStoryGraph("Info_Campaign", "Empire");
        await inNewestWebview(async () => {
            await graphLoaded();
            await browser.execute(() => document.querySelector<HTMLButtonElement>("button.validate-btn")?.click());

            let found: Seen = { row: [], node: [], param: null };
            await browser.waitUntil(async () => (found = await seen()).row.length > 0, {
                timeout: 60_000,
                timeoutMsg: `No problem row names ${VALUE}`,
            });

            expect(found.row).toEqual(["info"]);
            expect(found.node).toEqual(["info"]);
            expect(found.param?.marks).toEqual(["info"]);
            expect(found.param?.title).toContain("Info: ");
        });
    });
});

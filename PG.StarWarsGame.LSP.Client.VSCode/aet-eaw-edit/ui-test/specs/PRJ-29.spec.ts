// PRJ-29: the extension shows ONE status bar item while its projects load - "EaWEdit", every project in its
// tooltip. Each server also reports its own startup as work-done progress, and the language client turns that into
// a window progress item of its own; 0.5.1 showed it next to ours as a second footer, "Star Wars LSP - starting".
// That progress is titled with the product's name today, so a second footer would begin with it as ours does.
import { browser, expect } from "@wdio/globals";
import { projectsReady } from "../protocol.js";

/** Records the most status bar items seen at once that begin with the product's name, and what several of them read. */
async function recordFooters(): Promise<void> {
    await browser.execute(() => {
        const w = window as unknown as {
            __aetFooters: { several: string[]; most: number };
            __aetFooterObserver?: MutationObserver;
        };
        w.__aetFooters = { several: [], most: 0 };
        const read = () => {
            const named = Array.from(document.querySelectorAll(".statusbar-item"))
                .map((item) => (item.textContent ?? "").trim())
                .filter((text) => text.startsWith("EaWEdit"));
            const together = named.join(" | ");
            if (named.length > 1 && !w.__aetFooters.several.includes(together)) w.__aetFooters.several.push(together);
            w.__aetFooters.most = Math.max(w.__aetFooters.most, named.length);
        };
        w.__aetFooterObserver?.disconnect();
        w.__aetFooterObserver = new MutationObserver(read);
        w.__aetFooterObserver.observe(document.body, { subtree: true, childList: true, characterData: true });
        read();
    });
}

describe("PRJ-29", () => {
    it("shows one status item while two projects load", async () => {
        await recordFooters();
        await projectsReady(2);
        const footers = (await browser.execute(
            () => (window as unknown as { __aetFooters: unknown }).__aetFooters,
        )) as { several: string[]; most: number };
        console.log(`PRJ-29 ${JSON.stringify(footers)}`);

        expect(footers.several).toEqual([]);
        expect(footers.most).toBe(1);
    });
});

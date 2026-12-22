// LUA-38 (#557): a script requires a base library and a utility library that requires the base library
// itself, and uses only the base library. The utility's require is the unused one: it is reported, faded,
// and removable, and the base library's own require is not called redundant for it.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { applyQuickFix, diagnosticsWhen, quickFixes } from "./xmlEditor.js";

const script = "C:\\temp\\aet-test-lua38\\Data\\Scripts\\GameObject\\AetUnusedUtil.lua";
const UNUSED_REQUIRE = "aetswg-006-0021";
const REDUNDANT_REQUIRE = "aetswg-006-0009";
const BASE_LINE = 1;
const UTIL_LINE = 2;
const HINT = 3;
const UNNECESSARY = 1;
const REMOVE = "Remove unused require";

describe("LUA-38", () => {
    before(async () => {
        await serverReady();
    });

    it("reports the utility's require as unused, and the base library's as needed", async () => {
        // Either finding on the requires is the sign that the script's requires have been checked.
        const all = await diagnosticsWhen(
            script,
            (found) => found.some((d) => d.code === UNUSED_REQUIRE || d.code === REDUNDANT_REQUIRE),
            120_000,
            "The script's requires were never checked",
        );
        console.log("LUA-38 findings: " + JSON.stringify(all));

        expect(all.filter((d) => d.code === REDUNDANT_REQUIRE)).toEqual([]);
        const unused = all.filter((d) => d.code === UNUSED_REQUIRE);
        expect(unused.map((d) => d.line)).toEqual([UTIL_LINE]);
        expect(unused[0].message).toContain("AetUtil/AetUtil");
        expect(unused[0].severity).toBe(HINT);
        expect(unused[0].tags).toEqual([UNNECESSARY]);
        // The script's pooled-state findings sit on line 1 too; no require finding does.
        expect(all.filter((d) => d.line === BASE_LINE && d.code.startsWith("aetswg-006-"))).toEqual([]);
    });

    it("removes the unused require", async () => {
        const fixes = await quickFixes(script, UTIL_LINE, "require");
        expect(fixes.map((f) => f.title)).toContain(REMOVE);

        await applyQuickFix(script, UTIL_LINE, "require", REMOVE);

        const text: string = await browser.executeWorkbench(async (vscode, target: string) => {
            const document = await vscode.workspace.openTextDocument(vscode.Uri.file(target));
            return document.getText();
        }, script);
        expect(text.split(/\r?\n/).slice(0, 2)).toEqual(['require("AetBase")', ""]);
    });
});

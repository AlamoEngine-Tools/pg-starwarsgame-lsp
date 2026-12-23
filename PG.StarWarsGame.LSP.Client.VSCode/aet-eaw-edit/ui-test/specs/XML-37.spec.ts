// XML-37: renaming an object rewrites its definition and every reference, and nothing else. The fixture has
// the three shapes that broke it: a list with comments before its names, one of them naming the same object;
// a reference in another case than the definition; and a definition whose Name is on the second line of its
// element, with spaces around the equals sign. Before, the rename wrote into the comment, which then no
// longer closed, and from a reference in another case it left the definition behind.
import fs from "node:fs";
import { browser, expect } from "@wdio/globals";
import { openFile, serverReady } from "../protocol.js";
import { type At, definition } from "./luaEditor.js";

const file = "C:\\temp\\aet-test-XML-rename\\Data\\XML\\Probe_Units.xml";

/** The file with one object renamed, as an author would do it by hand: every comment as it was. */
function byHand(text: string, from: string, to: string): string {
    return text.replace(new RegExp(`<!--[\\s\\S]*?-->|\\b${from}\\b`, "gi"), (hit) => (hit.startsWith("<!--") ? hit : to));
}

/** Renames from a position, and answers with the whole document after it. The file on disk stays. */
async function renamed(at: At, to: string): Promise<string> {
    return browser.executeWorkbench(
        async (vscode, target: string, at: At, to: string) => {
            const document = await vscode.workspace.openTextDocument(vscode.Uri.file(target));
            await vscode.window.showTextDocument(document, { preview: false });
            const column = document.lineAt(at.line - 1).text.lastIndexOf(at.text);
            if (column < 0) throw new Error(`'${at.text}' is not on line ${at.line}`);
            const edit = await vscode.commands.executeCommand(
                "vscode.executeDocumentRenameProvider",
                document.uri,
                new vscode.Position(at.line - 1, column + 1),
                to,
            );
            await vscode.workspace.applyEdit(edit);
            const text: string = document.getText();
            await vscode.commands.executeCommand("workbench.action.files.revert");
            return text;
        },
        file,
        at,
        to,
    );
}

/** The 1-based line that holds the text, which is on one line only. */
function lineOf(text: string, part: string): number {
    return text.split("\n").findIndex((l) => l.includes(part)) + 1;
}

describe("XML-37", () => {
    let text = "";

    before(async () => {
        await serverReady();
        text = fs.readFileSync(file, "utf8");
        await openFile(file);
        await browser.waitUntil(
            async () => (await definition(file, { line: lineOf(text, "\t\t\tProbe_Cruiser"), text: "Probe_Cruiser" })).length > 0,
            { timeout: 120_000, interval: 2_000, timeoutMsg: "The index never answered for Probe_Cruiser" },
        );
    });

    it("leaves the comments of a list alone", async () => {
        const at = { line: lineOf(text, "\t\t\tProbe_Cruiser"), text: "Probe_Cruiser" };
        expect(await renamed(at, "Heavy_Cruiser")).toBe(byHand(text, "Probe_Cruiser", "Heavy_Cruiser"));
    });

    it("renames the definition too, from a reference in another case", async () => {
        const at = { line: lineOf(text, "probe_cruiser"), text: "probe_cruiser" };
        expect(await renamed(at, "Heavy_Cruiser")).toBe(byHand(text, "Probe_Cruiser", "Heavy_Cruiser"));
    });

    it("finds a definition whose Name is on a line of its own", async () => {
        const at = { line: lineOf(text, "probe_cruiser"), text: "Probe_Frigate" };
        expect(await renamed(at, "Heavy_Frigate")).toBe(byHand(text, "Probe_Frigate", "Heavy_Frigate"));
    });
});

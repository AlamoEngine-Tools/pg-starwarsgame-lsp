// PRJ-34: a change that loads the project again leaves the index as a fresh start would. A file that was in
// the folder all along and is then listed in GameObjectFiles.xml is read again, a file taken off the list
// defines nothing any more, and a project that stops building on a library holds nothing of it.
import fs from "node:fs";
import path from "node:path";
import { browser, expect } from "@wdio/globals";
import { findings, insertLineAfter, openFile, revertAndClose, serverReady } from "../protocol.js";

const mod = "C:\\temp\\aet-test-PRJ-reload\\Mod";
const xml = path.join(mod, "Data", "XML");
const registry = path.join(xml, "GameObjectFiles.xml");
const refers = path.join(xml, "E2E_Reload_Refers.xml");
const project = path.join(mod, "reload.pgproj");
const UNRESOLVED = "aetswg-001-0021";

/** Whether the file of the two probes reports a name as unknown. */
async function unknown(name: string): Promise<boolean> {
    return (await findings(refers)).some((f) => f.code === UNRESOLVED && f.message.includes(`'${name}'`));
}

/** Waits until a name is unknown, or known. */
async function until(name: string, wanted: boolean, otherwise: string): Promise<void> {
    await browser.waitUntil(async () => (await unknown(name)) === wanted, {
        timeout: 60_000,
        interval: 1000,
        timeoutMsg: otherwise,
    });
}

/** The files Find All References lists for the unit the library refers to. */
async function referencesToTarget(): Promise<string[]> {
    return browser.executeWorkbench(async (vscode, file: string) => {
        const document = await vscode.workspace.openTextDocument(vscode.Uri.file(file));
        let line = 0;
        while (!document.lineAt(line).text.includes('Name="E2E_Reload_Target"')) {
            line++;
        }
        const character = document.lineAt(line).text.indexOf("E2E_Reload_Target") + 2;
        const found = await vscode.commands.executeCommand(
            "vscode.executeReferenceProvider",
            document.uri,
            new vscode.Position(line, character),
        );
        return (found ?? []).map((location: any) => location.uri.fsPath as string);
    }, refers);
}

const fromTheLibrary = (file: string) => /[\\/]Library[\\/]/i.test(file);

/**
 * What an author does before listing a file: it was open and was edited. The index holds it from then on at the
 * version the editor gave it, and a load has to replace it all the same.
 */
async function editAndClose(file: string): Promise<void> {
    await insertLineAfter(file, 0, "<!-- not saved -->");
    await revertAndClose(file);
}

describe("PRJ-34", () => {
    before(async () => {
        await serverReady();
        await editAndClose(path.join(xml, "E2E_Reload_Unlisted.xml"));
        await editAndClose(path.join(xml, "E2E_Reload_Listed.xml"));
        await openFile(refers);
        await until("E2E_Reload_Unlisted_Unit", true, "The unit of the file no registry lists is known at the start");
    });

    it("reads a file again once a registry lists it", async () => {
        const listing = fs.readFileSync(registry, "utf8");
        fs.writeFileSync(
            registry,
            listing.replace("</Game_Object_Files>", "\t<File>E2E_Reload_Unlisted.xml</File>\n</Game_Object_Files>"),
        );

        await until(
            "E2E_Reload_Unlisted_Unit",
            false,
            "Listed in GameObjectFiles.xml, E2E_Reload_Unlisted_Unit is still unknown",
        );
    });

    it("forgets what a file defined once no registry lists it", async () => {
        expect(await unknown("E2E_Reload_Listed_Unit")).toBe(false);
        const listing = fs.readFileSync(registry, "utf8");
        fs.writeFileSync(registry, listing.replace(/\t<File>E2E_Reload_Listed\.xml<\/File>\r?\n/, ""));

        await until(
            "E2E_Reload_Listed_Unit",
            true,
            "Taken off GameObjectFiles.xml, E2E_Reload_Listed_Unit still resolves",
        );
    });

    it("holds nothing of a library the project no longer builds on", async () => {
        expect((await referencesToTarget()).some(fromTheLibrary)).toBe(true);
        const file = JSON.parse(fs.readFileSync(project, "utf8"));
        file.projectReferences = [];
        fs.writeFileSync(project, JSON.stringify(file, null, 2));

        await browser.waitUntil(async () => !(await referencesToTarget()).some(fromTheLibrary), {
            timeout: 60_000,
            interval: 1000,
            timeoutMsg: "Without the reference to the library, Find All References still lists its file",
        });
    });
});

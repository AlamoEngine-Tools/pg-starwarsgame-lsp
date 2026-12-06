// PRJ-28 (#364): a monorepo - the library's project file at the repository root, the mods in
// subfolders, none of them referenced by the root - opened as the root plus two of its mods. Every
// project runs its own server; the root's server serves nothing inside the mods.
import { browser, expect } from "@wdio/globals";
import { findingOn, logChannels, openFile, outputChannels, projectsReady, viewTopLevel } from "../protocol.js";

const mono = "C:\\temp\\aet-test-PRJ-mono";
const coreUnits = `${mono}\\Data\\Xml\\CoreUnits.xml`;
const trUnits = `${mono}\\TR\\Data\\Xml\\TRUnits.xml`;

/** Every finding on a file, as the Problems view holds them. */
async function sourcesOf(file: string): Promise<string[]> {
    const all: { source: string }[] = await browser.executeWorkbench(
        (vscode, file: string) =>
            vscode.languages.getDiagnostics(vscode.Uri.file(file)).map((d: any) => ({ source: d.source ?? "" })),
        file,
    );
    return [...new Set(all.map((d) => d.source))].sort();
}

describe("PRJ-28", () => {
    before(async () => {
        await projectsReady(3);
    });

    it("starts one server per project, none served as a dependency", async () => {
        const log = outputChannels().get("EaWEdit") ?? "";
        expect(log).toMatch(/\] Projects: Mono Core, Mono Rev, Mono TR$/m);
        expect(log).not.toContain("served as a dependency");
        const channels = [...logChannels().keys()];
        for (const project of ["Mono Core", "Mono Rev", "Mono TR"]) {
            expect(channels).toContain(`Alamo Engine Tools - Empire at War Edit (${project})`);
        }
    });

    it("lists the three projects in the navigators", async () => {
        for (const view of ["Campaign Editor", "Localisation Editor", "Mod Browser"]) {
            const items = await viewTopLevel(view);
            expect(items.filter((i) => i.startsWith("Mono "))).toEqual(["Mono Core", "Mono Rev", "Mono TR"]);
        }
    });

    it("gives a mod's file to the mod's server alone, and the root's file to the root's", async () => {
        await openFile(trUnits);
        const tr = await findingOn(trUnits, 3, "aetswg-006-0012");
        expect(tr.source).toBe("aetswg (Mono TR)");
        await browser.pause(5_000);
        expect(await sourcesOf(trUnits)).toEqual(["aetswg (Mono TR)"]);

        await openFile(coreUnits);
        const core = await findingOn(coreUnits, 3, "aetswg-006-0012");
        expect(core.source).toBe("aetswg (Mono Core)");
        await browser.pause(5_000);
        expect(await sourcesOf(coreUnits)).toEqual(["aetswg (Mono Core)"]);
    });
});

// XML-36 (#543): two neighbouring units are both left open. Fix all closes each one where its indentation
// shows it ends, so the second unit stays beside the first and not inside it.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { applyQuickFix, diagnosticsWhen } from "./xmlEditor.js";

const file = "C:\\temp\\aet-test-XML-neighbours\\Data\\XML\\NeighbourUnits.xml";
const END_TAG_MISMATCH = "aetswg-012-3002";
/** The finding sits on the start tag of the innermost element left open: the second unit's. */
const SECOND_UNIT = 13;
const FIX_ALL = "Fix all repairable XML structure problems in this file";

/** The file's lines as the editor holds them, the blank ones left out. */
async function writtenLines(): Promise<string[]> {
    const text: string = await browser.executeWorkbench(async (vscode, target: string) => {
        const document = await vscode.workspace.openTextDocument(vscode.Uri.file(target));
        return document.getText();
    }, file);
    return text.split(/\r?\n/).filter((line) => line.trim() !== "");
}

describe("XML-36", () => {
    before(async () => {
        await serverReady();
    });

    it("closes each of two neighbouring units where it ends", async () => {
        await diagnosticsWhen(file, (all) => all.some((d) => d.code === END_TAG_MISMATCH && d.line === SECOND_UNIT));

        await applyQuickFix(file, SECOND_UNIT, "<Indigenous_Unit", FIX_ALL);

        expect(await writtenLines()).toEqual([
            '<?xml version="1.0"?>',
            "<Indigenous_Units>",
            '\t<Indigenous_Unit Name="Neighbour_Closed">',
            "\t\t<Scale_Factor>4.0</Scale_Factor>",
            "\t</Indigenous_Unit>",
            '\t<Indigenous_Unit Name="Neighbour_First">',
            "\t\t<Variant_Of_Existing_Type>Neighbour_Closed</Variant_Of_Existing_Type>",
            "\t\t<!-- Larger -->",
            "\t\t<Scale_Factor>8.0</Scale_Factor>",
            "\t</Indigenous_Unit>",
            '\t<Indigenous_Unit Name="Neighbour_Second">',
            "\t\t<Variant_Of_Existing_Type>Neighbour_Closed</Variant_Of_Existing_Type>",
            "\t\t<Scale_Factor>6.0</Scale_Factor>",
            "\t</Indigenous_Unit>",
            "</Indigenous_Units>",
        ]);
    });

    it("leaves no structural finding", async () => {
        await diagnosticsWhen(
            file,
            (all) => !all.some((d) => d.code.startsWith("aetswg-012-")),
            30_000,
            "The repaired file keeps a structural finding",
        );
    });
});

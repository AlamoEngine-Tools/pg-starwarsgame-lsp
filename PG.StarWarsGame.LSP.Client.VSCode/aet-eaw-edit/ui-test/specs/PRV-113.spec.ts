// PRV-113 (#452): a model file is shown as it marks its parts, and the rules of the game apply in the preview of
// a unit only. The hull of PRV-111's fixture marks its stealth part and its damage decals visible. Opened as a
// file, all of them are drawn; as the model of Prv_Cloak_Stealth the stealth part is hidden, since the unit is
// not cloaked, and so is the one decal a hardpoint names, since the hardpoint is not destroyed.
import { expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { openInPreview } from "./preview.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { drawn, modelShown, openUnit } from "./unitPreview.js";

const file = "C:/temp/aet-test-PRV-cloak/Data/Art/Models/Prv_cloak.alo";
const parts = ["BaseMesh", "stealth", "HP_Lft_TB_Blast", "HP_Rgt_TB_Blast", "engines"];

describe("PRV-113", () => {
    before(async () => {
        await serverReady();
    });

    it("draws every part the file marks visible when the file is opened", async () => {
        await openInPreview(file);
        await inNewestWebview(async () => {
            await modelShown();
            // The file marks 'engines' hidden.
            expect(await drawn(...parts)).toEqual({
                BaseMesh: true,
                stealth: true,
                HP_Lft_TB_Blast: true,
                HP_Rgt_TB_Blast: true,
                engines: false,
            });
        });
        await closeAll();
    });

    it("applies the rules of the game to the same model as a unit", async () => {
        await openUnit("Prv_Cloak_Stealth");
        await inNewestWebview(async () => {
            await modelShown();
            expect(await drawn(...parts)).toEqual({
                BaseMesh: true,
                stealth: false,
                HP_Lft_TB_Blast: false,
                HP_Rgt_TB_Blast: true,
                engines: false,
            });
        });
    });
});

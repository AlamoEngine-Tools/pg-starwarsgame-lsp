// XML-42 (#464): what the XML rules say about the values described for the rule list. A model name loads as the
// game loads it, an animation override is checked against animation files, a list name by name, and a member no
// enum has is named with its tag.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { diagnosticsWhen, findingLines } from "./xmlEditor.js";

const xml = "C:/temp/aet-test-XML-values/Data/XML/";

describe("XML-42", () => {
    before(async () => {
        await serverReady();
    });

    it("checks models, animation overrides and enum members", async () => {
        const all = await diagnosticsWhen(xml + "ValuesUnits.xml", (d) => d.some((x) => x.code === "aetswg-004-0026"));
        const loaded = (name: string): string =>
            `aetswg-004-0008 '${name}' is not an .alo for <Land_Model_Name>: The game loads 'NI_EWOK.alo' in its place.`;
        const none = "plays no animation, as the override replaces its own model's.";
        expect(findingLines(all)).toEqual([
            `4 ${loaded("NI_EWOK")}`,
            "5 aetswg-004-0027 15 of 15 animations do not fit model 'NI_EWOK'. Animation 'NI_EWOK_IDLE_00.ala' moves 20 of the model's 24 bones, and the game reads past its last bone for the rest.",
            `8 ${loaded("NI_EWOK.max")}`,
            `12 aetswg-004-0025 No animation file matches 'W_waypoint_beacon_<type>_00.ala' in 'Data/Art/Models/'. Object 'Values_Override_Without_Animations' ${none}`,
            `16 aetswg-004-0026 Model 'Aet_No_Such_Model' was not found, and no animation file matches 'Aet_No_Such_Model_<type>_00.ala' in 'Data/Art/Models/'. Object 'Values_Override_Of_Nothing' ${none}`,
            "19 aetswg-002-0006 'Aet_No_Such_Class' is not a known value for <Ship_Class>.",
            "23 aetswg-002-0020 'AET_NO_SUCH_MULTIPLIER' is not a known AbilityMultiplierType value for <Mod_Multiplier>.",
            "24 aetswg-002-0001 'AET_NO_SUCH_FLAG' is not a known AbilityFlagType value for <Mod_Flag>.",
        ]);
    });

    it("checks a list name by name, and the damage and armour types the game names itself", async () => {
        const all = await diagnosticsWhen(xml + "GameConstants.xml", (d) => d.some((x) => x.code === "aetswg-011-0021"));
        const missing = (name: string): string =>
            `3 aetswg-004-0005 Map file '${name}' was not found in the project, its dependencies or the game.`;
        const noMap = (name: string): string =>
            `3 aetswg-004-0006 '${name}' is not a valid map filename for <Quickmatch_Map_Exclusion_List>. Expected a .ted file.`;
        const armour = (name: string, tag: string): string =>
            `6 aetswg-011-0021 Default armour type '${name}' is not in <Armor_Types>: Damage to a type that sets no <${tag}> is not modified by armour.`;
        // Line 5 has a finding for each damage type the game names itself; one stands for the rest.
        const lines = findingLines(all).filter((l) => !l.startsWith("5 aetswg-011-0019 Built-in") || l.includes("'Damage_Fire'"));
        // The comma that ends the list names nothing, and Demo_Attract_Maps names a recording, not a map.
        expect(lines).toEqual([
            missing("Aet_Map.txt"),
            missing("Aet_Other_Map.txt"),
            noMap("Aet_Map.txt"),
            noMap("Aet_Other_Map.txt"),
            "5 aetswg-011-0019 Built-in damage type 'Damage_Fire' is not in <Damage_Types>: Armour does not modify its damage, and the Damage_To_Armor_Mod rows naming it are ignored.",
            "5 aetswg-011-0019 Default damage type 'Damage_Default' is written 'damage_default': The game matches the name with its letter case, so armour does not modify the damage of a type or ability that names no damage type.",
            armour("Armor_Default", "Armor_Type"),
            armour("Shield_Default", "Shield_Armor_Type"),
        ]);
    });

    it("takes the start of an icon name for no file", async () => {
        // <Alternate_Icon_Prefix> and <Tech_Level_Icon_Name>. Longer than the files above took to be checked.
        await diagnosticsWhen(xml + "ValuesFactions.xml", () => true);
        await browser.pause(5_000);
        expect(findingLines(await diagnosticsWhen(xml + "ValuesFactions.xml", () => true))).toEqual([]);
    });
});

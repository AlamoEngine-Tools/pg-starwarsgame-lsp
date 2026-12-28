// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    actionChoices,
    actionItems,
    actionReasonLabel,
    arrangeGroups,
    campaignSetMenu,
    branchesOf,
    columnTable,
    columnFiltersActive,
    factionChoices,
    FACTIONS_PIN_PATH,
    factLabel,
    fileSize,
    filterActive,
    filteredRows,
    footLabel,
    groupColumnLabel,
    groupIcon,
    groupRows,
    groupSummary,
    inPlaceFirst,
    keptOnRefresh,
    kindChoices,
    languageAbove,
    listColumns,
    listKind,
    listedInPlace,
    loadedKindCounts,
    loadedFactionCounts,
    MAX_TREE_DEPTH,
    nextOffset,
    NO_COLUMN_FILTERS,
    NO_FILTER,
    openLocationMessage,
    problemMessage,
    locationLabel,
    menuChoices,
    originChoices,
    originLabel,
    pageIcon,
    pageLabel,
    previewLayout,
    noteLabel,
    opensOutline,
    awayFromRest,
    ORIGIN_PIN_PATH,
    KINDS_PIN_PATH,
    originsOfPin,
    pinnedOrigins,
    restingFilter,
    restsAt,
    samePick,
    withPaths,
    pathAbove,
    pinnedLevels,
    pinnedTop,
    propertyLabel,
    propertyValue,
    RailPart,
    railPlaces,
    railRelations,
    railEntryName,
    railEntryTitle,
    railSpan,
    railStarts,
    reasonLabel,
    relationIcon,
    relationLabel,
    roleIcon,
    rowInertReason,
    rowTypeLabel,
    rowValueLabel,
    sameId,
    storyEntryIcon,
    newTilesNotice,
    pageDefinitionLabel,
    stackOrder,
    tileLabel,
    tileReasonLabel,
    withoutTile,
    ungroupedLabel,
    valueColumnLabel,
    walkRail,
    withCopies,
} from "./modBrowserModel";
import type { PreviewTile } from "../protocol/modBrowser";
import type { IconName } from "./shared/Icon";

/** The Schema outline's words and pictures (#270). */
describe("the Schema outline", () => {
    it("names its lists and relations", () => {
        assert.equal(pageLabel("schemaTypes"), "Types");
        assert.equal(pageLabel("schemaTags"), "Tags");
        assert.equal(pageLabel("behaviours"), "Behaviours");
        assert.equal(relationLabel("tags"), "Tags");
        assert.equal(relationLabel("objects"), "Game objects");
    });

    it("pictures a type, a tag and a behaviour", () => {
        assert.equal(pageIcon("schemaTypes"), "schemaType");
        assert.equal(pageIcon("schemaTags"), "tag");
        assert.equal(pageIcon("behaviours"), "behaviour");
        assert.equal(relationIcon("objects"), "gameObject");
    });

    // A list is pictured as the type it lists: the icon that type has everywhere it is drawn.
    it("pictures each list as the type it lists", () => {
        const lists: [string, IconName][] = [
            ["xml:GameObjectType", "gameObject"],
            ["xml:BinkMovie", "binkMovie"],
            ["xml:Campaign", "campaign"],
            ["xml:CommandBarComponent", "commandBarComponent"],
            ["xml:DynamicTrackFX", "dynamicTrack"],
            ["xml:Faction", "faction"],
            ["xml:GameConstants", "gameConstants"],
            ["xml:HardPoint", "hardpoint"],
            ["xml:HeroClashType", "heroClash"],
            ["xml:LightningTypeManager", "lightning"],
            ["xml:LightSource", "lightSource"],
            ["xml:MousePointerData", "mousePointer"],
            ["xml:MusicEvent", "musicEvent"],
            ["xml:RadarMap", "radarMap"],
            ["xml:SFXEvent", "sfxEvent"],
            ["xml:ShadowBlobMaterial", "shadowBlob"],
            ["xml:SpeechEvent", "speech"],
            ["xml:TargetingPrioritySet", "targetingPriority"],
            ["xml:TerrainDecalFX", "terrainDecal"],
            ["xml:TradeRoute", "tradeRoute"],
            ["xml:TradeRouteLines", "tradeRouteLines"],
            ["xml:WeatherPattern", "weather"],
            ["scripts:GameObject", "script"],
            ["scripts:Library", "scriptLibrary"],
            ["scripts:Story", "storyScripts"],
            ["scripts:AI", "aiScripts"],
            ["scripts:Evaluators", "evaluatorScripts"],
            ["scripts:FreeStore", "freeStoreScripts"],
            ["scripts:Interventions", "interventionScripts"],
            ["scripts:Miscellaneous", "miscScripts"],
            ["scripts:Other", "otherScripts"],
            ["models", "model"],
            ["particleSystems", "effects"],
            ["animations", "animation"],
            ["textures", "texture"],
            ["audio", "audio"],
            ["loc:text", "localisation"],
            ["loc:credits", "localisation"],
            ["schemaTypes", "schemaType"],
            ["enums", "enumeration"],
            ["behaviours", "behaviour"],
        ];
        assert.deepEqual(
            lists.map(([page]) => [page, pageIcon(page)]),
            lists,
        );
    });

    it("pictures a relation as the type it holds", () => {
        assert.equal(relationIcon("factions"), "faction");
        assert.equal(relationIcon("sfxEvents"), "sfxEvent");
        assert.equal(relationIcon("samples"), "audio");
        assert.equal(relationIcon("hardpoints"), "hardpoint");
        // A story's flags are flags, not factions.
        assert.equal(relationIcon("flags"), "flag");
    });

    it("names a tag's properties and its notes' kinds", () => {
        assert.equal(propertyLabel("valueType"), "Value type");
        assert.equal(propertyLabel("references"), "References");
        assert.equal(propertyLabel("repeats"), "Repeats");
        assert.equal(noteLabel("BuggedInEngine"), "Bugged in the engine");
        assert.equal(noteLabel("Since"), "Since");
    });

    // Whether an enum is built in or read from the game's files, said wherever its type is.
    it("says what kind of enum an enum is", () => {
        const enumRow = (type: string) => ({
            id: "DamageType",
            name: "DamageType",
            type,
            kinds: [],
            origin: "game",
            overrides: [],
            page: "enums",
        });
        assert.equal(rowTypeLabel(enumRow("fixed")), "Built in");
        assert.equal(rowTypeLabel(enumRow("dynamic")), "Dynamic");
        assert.equal(rowTypeLabel(enumRow("gameConstants")), "Game constants");
        assert.equal(
            rowTypeLabel({
                ...enumRow("GameObjectType"),
                page: "xml:GameObjectType",
            }),
            "GameObjectType",
        );
        assert.equal(propertyLabel("kind"), "Kind");
        assert.equal(
            propertyValue({ key: "kind", value: "dynamic" }),
            "Dynamic",
        );
        assert.equal(propertyValue({ key: "repeats", value: "" }), "Yes");
        assert.equal(
            propertyValue({ key: "valueType", value: "Float" }),
            "Float",
        );
    });

    it("names and pictures an enum's values", () => {
        assert.equal(relationLabel("values"), "Values");
        assert.equal(relationIcon("values"), "enumValue");
        assert.equal(pageIcon("enumValues"), "enumValue");
    });

    // An enum's values list keys and values as fields of their own; no value behaves like anything.
    it("gives an enum's values list a Value column", () => {
        assert.deepEqual(listColumns("xml:GameObjectType", undefined), [
            "name",
            "type",
            "kinds",
            "factions",
            "origin",
        ]);
        assert.deepEqual(listColumns("models", "models"), [
            "name",
            "type",
            "kinds",
            "origin",
        ]);
        assert.deepEqual(listColumns("enumValues", "values"), [
            "name",
            "value",
            "type",
            "origin",
        ]);
    });
});

/**
 * A kind's columns (#497): a list shows the columns of the kind its rows are of, the same at the top
 * and as a page beneath an entry, and keeps one arrangement for both.
 */
describe("the columns of a kind", () => {
    it("takes a list's kind from its page at the top, and from what a relation lists beneath an entry", () => {
        assert.equal(listKind("xml:TradeRoute"), "xml:TradeRoute");
        assert.equal(listKind("models"), "models");
        // A folder of the Scripts outline lists scripts.
        assert.equal(listKind("scripts:Story"), "luaScripts");
        assert.equal(
            listKind("campaignMap", "tradeRoutes", "xml:TradeRoute"),
            "xml:TradeRoute",
        );
        // Rows of several kinds are listed by the relation alone.
        assert.equal(listKind("models", "usedBy", null), "usedBy");
        assert.equal(listKind("models", "usedBy"), "usedBy");
    });

    it("shows a kind's columns at the top and beneath an entry alike", () => {
        for (const [page, relation, lists] of [
            ["xml:TradeRoute", "tradeRoutes", "xml:TradeRoute"],
            ["models", "models", "models"],
            ["xml:Campaign", "campaigns", "xml:Campaign"],
            ["xml:GameObjectType", "planets", "xml:GameObjectType"],
            ["luaScripts", "luaScript", "luaScripts"],
        ]) {
            const top = listKind(page);
            const beneath = listKind("xml:Faction", relation, lists);
            assert.deepEqual(
                listColumns(beneath, relation, "page"),
                listColumns(top, undefined),
                relation,
            );
            assert.equal(
                valueColumnLabel(beneath, relation),
                valueColumnLabel(top),
                relation,
            );
            assert.equal(columnTable(beneath), columnTable(top), relation);
        }
    });

    it("lists a trade route with its two ends at the top too", () => {
        assert.deepEqual(listColumns("xml:TradeRoute", undefined), [
            "name",
            "value",
            "origin",
        ]);
        assert.equal(valueColumnLabel("xml:TradeRoute"), "Ends");
    });

    // What a relation says of a row besides what the row is: a unit's count in a planet's starting
    // forces and the faction that starts with it, beside the columns every game object shows - its
    // affiliation among them, which is not the faction that starts with it.
    it("adds what a relation says of each row to its kind's columns", () => {
        assert.deepEqual(
            listColumns("xml:GameObjectType", "startingForces", "page"),
            ["name", "value", "group", "type", "kinds", "factions", "origin"],
        );
        assert.equal(
            valueColumnLabel("xml:GameObjectType", "startingForces"),
            "Count",
        );
    });

    // Who plays an animation (#293): the objects that play it as their own model's clip, and the
    // objects that borrow it - each of those says which of its models the clip moves.
    it("names who plays an animation, and the model a borrowed clip moves", () => {
        assert.equal(relationLabel("playedBy"), "Played by");
        assert.equal(
            relationLabel("playedThroughOverride"),
            "Played through the override",
        );
        assert.equal(
            tileLabel("playedThroughOverride"),
            "Played through the override",
        );
        assert.equal(relationIcon("playedBy"), "gameObject");
        assert.equal(relationIcon("playedThroughOverride"), "gameObject");
        assert.deepEqual(
            listColumns("xml:GameObjectType", "playedThroughOverride"),
            ["name", "value", "type", "kinds", "factions", "origin"],
        );
        assert.equal(
            valueColumnLabel("xml:GameObjectType", "playedThroughOverride"),
            "Model",
        );
        assert.deepEqual(listColumns("xml:GameObjectType", "playedBy"), [
            "name",
            "type",
            "kinds",
            "factions",
            "origin",
        ]);
    });

    it("keeps a kind's arrangement under the kind, and a list of several kinds under its relation", () => {
        assert.equal(columnTable("models"), "modBrowser.columns.models");
        assert.notEqual(columnTable("usedBy"), columnTable("models"));
    });
});

/** The rail's picture of each list and entry, by what it is (#270). */
describe("pageIcon", () => {
    it("pictures an entry by its type", () => {
        assert.equal(pageIcon("xml:GameObjectType"), "gameObject");
        assert.equal(pageIcon("xml:SFXEvent"), "sfxEvent");
        // A type no icon was picked for is pictured as what it is: a game object's type.
        assert.equal(pageIcon("xml:SomeModType"), "gameObject");
        assert.equal(pageIcon("models"), "model");
        assert.equal(pageIcon("particleSystems"), "effects");
        assert.equal(pageIcon("animations"), "animation");
        assert.equal(pageIcon("textures"), "texture");
        assert.equal(pageIcon("audio"), "audio");
        assert.equal(pageIcon("luaScripts"), "script");
        assert.equal(pageIcon("enums"), "enumeration");
    });

    // The Scripts outline's lists are the folders under Data/Scripts, each of scripts.
    it("pictures a folder of scripts as scripts", () => {
        assert.equal(pageIcon("scripts:GameObject"), "script");
    });
});

describe("relationIcon", () => {
    it("pictures a relation by what it holds", () => {
        assert.equal(relationIcon("models"), "model");
        assert.equal(relationIcon("model"), "model");
        assert.equal(relationIcon("sfxEvents"), "sfxEvent");
        assert.equal(relationIcon("samples"), "audio");
        assert.equal(relationIcon("speechEvents"), "speech");
        assert.equal(relationIcon("hardpoints"), "hardpoint");
        assert.equal(relationIcon("luaScript"), "script");
        assert.equal(relationIcon("requires"), "script");
        assert.equal(relationIcon("usedBy"), "references");
        assert.equal(relationIcon("referencedBy"), "references");
        assert.equal(relationIcon("overrides"), "definition");
    });

    // An object's own tags name the rest: a relation named after its tag.
    it("pictures any other relation as the tag naming it", () => {
        assert.equal(relationIcon("Projectile_Types"), "tag");
    });
});

/** The Mod Browser's words for the server's keys (#270). */
describe("pageLabel", () => {
    it("names a folder of scripts by the folder", () => {
        assert.equal(pageLabel("scripts:GameObject"), "GameObject");
        assert.equal(pageLabel("scripts:Other"), "Other");
    });

    it("names the game objects' list and keeps every other XML type's own name", () => {
        assert.equal(pageLabel("xml:GameObjectType"), "Game Objects");
        assert.equal(pageLabel("xml:SFXEvent"), "SFXEvent");
        assert.equal(pageLabel("particleSystems"), "Particle Systems");
        assert.equal(pageLabel("luaScripts"), "Lua Scripts");
    });

    it("keeps a key it does not know as written", () => {
        assert.equal(pageLabel("somethingNew"), "somethingNew");
    });
});

describe("relationLabel", () => {
    it("names each relation", () => {
        assert.equal(relationLabel("sfxEvents"), "SFX Events");
    });

    it("calls what names an entry its references, as the code lens does, for an object and an asset alike", () => {
        assert.equal(relationLabel("referencedBy"), "References");
        assert.equal(relationLabel("usedBy"), "References");
    });

    it("calls the definitions the winning one replaces its overrides", () => {
        assert.equal(relationLabel("overrides"), "Overrides");
    });
});

describe("originLabel", () => {
    const layers = [
        { rank: 0, name: "Vanilla" },
        { rank: 1, name: "Core" },
        { rank: 2, name: "Mod" },
    ];

    it("names every project by its name, the root one too, and the game", () => {
        assert.equal(originLabel("layer:2", "Mod", layers), "Mod");
        assert.equal(originLabel("layer:2", null, layers), "Mod");
        assert.equal(originLabel("layer:1", "Core", layers), "Core");
        assert.equal(originLabel("game", null, layers), "Game");
        assert.equal(originLabel("missing", null, layers), "Not found");
    });

    it("names a file no project declares by the root project, when there is one", () => {
        assert.equal(originLabel("project", null, layers), "Mod");
        assert.equal(originLabel("project", null, []), "This project");
    });

    it("names a layer by the outline's list when the row carries no name", () => {
        assert.equal(originLabel("layer:1", null, layers), "Core");
    });
});

describe("reasonLabel", () => {
    it("says why a relation lists nothing", () => {
        assert.equal(reasonLabel("none"), "None");
        assert.equal(reasonLabel("notInModFiles"), "Not in the mod's files");
        assert.equal(reasonLabel("definedOnce"), "Defined once");
        assert.equal(reasonLabel(null), "");
    });
});

describe("rowInertReason", () => {
    const row = {
        id: "x",
        name: "x",
        kinds: [],
        origin: "layer:0",
        overrides: [],
    };

    it("leaves a row with a page or a place to go to active", () => {
        assert.equal(rowInertReason({ ...row, page: "models" }), undefined);
        assert.equal(
            rowInertReason({
                ...row,
                location: { uri: "file:///a.xml", line: 3 },
            }),
            undefined,
        );
    });

    it("says why any other row does nothing", () => {
        assert.equal(
            rowInertReason({ ...row, origin: "missing" }),
            "Not found",
        );
        assert.equal(
            rowInertReason({ ...row, origin: "game", packed: true }),
            "Packed - no file to open",
        );
        assert.equal(rowInertReason(row), "No entry");
    });
});

describe("originChoices", () => {
    it("offers every layer, the root project first, then the game", () => {
        assert.deepEqual(
            originChoices([
                { rank: 0, name: "Core" },
                { rank: 1, name: "Mod" },
            ]),
            ["layer:1", "layer:0", "game"],
        );
    });
});

describe("locationLabel", () => {
    it("names the file and the one-based line", () => {
        assert.equal(
            locationLabel({
                uri: "file:///c:/mod/data/xml/Units_Space_Empire.xml",
                line: 211,
            }),
            "Units_Space_Empire.xml:212",
        );
    });

    it("decodes an escaped file name", () => {
        assert.equal(
            locationLabel({ uri: "file:///c:/mod/My%20Units.xml", line: 0 }),
            "My Units.xml:1",
        );
    });
});

describe("kindChoices", () => {
    const kinds = [
        { kind: "Hero", count: 0 },
        { kind: "SpaceUnit", count: 412 },
    ];

    it("offers every kind the server counted, with its count", () => {
        assert.deepEqual(
            kindChoices(kinds, []).map((c) => [c.kind, c.label]),
            [
                ["Hero", "Hero (0)"],
                ["SpaceUnit", "SpaceUnit (412)"],
            ],
        );
    });

    it("disables a kind the list holds none of, unless it is picked", () => {
        assert.deepEqual(
            kindChoices(kinds, []).map((c) => c.disabled),
            [true, false],
        );
        assert.deepEqual(
            kindChoices(kinds, ["Hero"]).map((c) => c.disabled),
            [false, false],
        );
    });
});

// #286: the Faction pill offers what the server counted, and keeps a pick the list names none of.
describe("factionChoices", () => {
    const factions = [
        { faction: "Empire", count: 12 },
        { faction: "Pirates", count: 0 },
    ];

    it("offers every faction the server counted, with its count", () => {
        assert.deepEqual(
            factionChoices(factions, []).map((c) => [c.faction, c.label]),
            [
                ["Empire", "Empire (12)"],
                ["Pirates", "Pirates (0)"],
            ],
        );
    });

    it("disables a faction the list holds none of, unless it is picked", () => {
        assert.deepEqual(
            factionChoices(factions, []).map((c) => c.disabled),
            [false, true],
        );
        assert.deepEqual(
            factionChoices(factions, ["pirates"]).map((c) => c.disabled),
            [false, false],
        );
    });

    it("offers a pick the list names nowhere, so it can be taken back", () => {
        assert.deepEqual(
            factionChoices(factions, ["Hutts"]).map((c) => [
                c.faction,
                c.label,
                c.disabled,
            ]),
            [
                ["Empire", "Empire (12)", false],
                ["Pirates", "Pirates (0)", true],
                ["Hutts", "Hutts (0)", false],
            ],
        );
    });
});

describe("actionChoices", () => {
    const summary = (groups: ReturnType<typeof actionChoices>) =>
        groups.map((g) =>
            g.map((c) => [c.action, c.label, c.disabled ? c.reason : null]),
        );

    it("puts open and go to definition first, the entry's actions next, copying its name last", () => {
        assert.deepEqual(
            summary(
                actionChoices(true, [
                    { action: "definition", reason: null },
                    { action: "previewUnit", reason: null },
                    { action: "encyclopedia", reason: "noEncyclopedia" },
                    { action: "effectiveObject", reason: "notAVariant" },
                ]),
            ),
            [
                [
                    ["open", "Open", null],
                    ["definition", "Go to definition", null],
                ],
                [
                    ["previewUnit", "Preview unit", null],
                    [
                        "encyclopedia",
                        "Show encyclopedia card",
                        "No encyclopedia text",
                    ],
                    [
                        "effectiveObject",
                        "Show effective object",
                        "Not a variant",
                    ],
                ],
                [["copyName", "Copy name", null]],
            ],
        );
    });

    it("puts the entry's default action first, alone in its group, ahead of opening it", () => {
        assert.deepEqual(
            summary(
                actionChoices(true, [
                    { action: "viewTexture", reason: null, default: true },
                    { action: "definition", reason: "binary" },
                    { action: "reveal", reason: "packed" },
                ]),
            ),
            [
                [["viewTexture", "View texture", null]],
                [
                    ["open", "Open", null],
                    ["definition", "Go to definition", "Not a text file"],
                ],
                [
                    [
                        "reveal",
                        "Reveal in File Explorer",
                        "Packed in the game's archives",
                    ],
                ],
                [["copyName", "Copy name", null]],
            ],
        );
    });

    it("puts a sound's player first, as its default action (#499)", () => {
        assert.deepEqual(
            summary(
                actionChoices(true, [
                    { action: "playSound", reason: null, default: true },
                    { action: "definition", reason: "binary" },
                ]),
            )[0],
            [["playSound", "Play sound", null]],
        );
    });

    it("says why a shipped SFX event does not play, and why one shows no effective object (#499)", () => {
        assert.deepEqual(
            summary(
                actionChoices(true, [
                    {
                        action: "playSound",
                        reason: "gameSamples",
                        default: true,
                    },
                ]),
            )[0],
            [["playSound", "Play sound", "Only the event's name is known"]],
        );
        assert.equal(actionReasonLabel("copiesNoPreset"), "Copies no preset");
    });

    it("names the key of the list that does the same, and none for a command of the editor", () => {
        const [first] = actionChoices(true, []);
        assert.deepEqual(
            first.map((c) => c.keys),
            ["Enter", undefined],
        );
    });

    it("waits for the server before going to a definition", () => {
        assert.deepEqual(summary(actionChoices(true, undefined))[0][1], [
            "definition",
            "Go to definition",
            "Loading...",
        ]);
    });

    it("offers only copying the name of a row that is no entry of its own", () => {
        assert.deepEqual(summary(actionChoices(false, undefined)), [
            [
                ["open", "Open", "No entry"],
                ["definition", "Go to definition", "No entry"],
            ],
            [["copyName", "Copy name", null]],
        ]);
    });

    it("says why an entry whose type has no preview does not open", () => {
        assert.deepEqual(
            summary(
                actionChoices(
                    true,
                    [{ action: "definition", reason: "binary" }],
                    { action: "open", reason: "noPreview" },
                ),
            )[0][0],
            ["open", "Open", "No preview for this type"],
        );
    });

    it("says why a planet offers no encyclopedia card", () => {
        const [, offered] = actionChoices(true, [
            { action: "definition", reason: null },
            { action: "encyclopedia", reason: "planet" },
        ]);
        assert.equal(offered[0].reason, "Not for a planet");
    });

    it("says why there is no definition to go to", () => {
        const reasonOf = (reason: string) =>
            actionChoices(true, [{ action: "definition", reason }])[0][1]
                .reason;
        assert.equal(reasonOf("shipped"), "Only the game defines it");
        assert.equal(reasonOf("binary"), "Not a text file");
        assert.equal(reasonOf("schema"), "Defined by the schema");
    });
});

describe("actionItems", () => {
    it("lines the actions up as the menu has them, without opening the entry", () => {
        assert.deepEqual(
            actionItems([
                { action: "definition", reason: "binary" },
                { action: "reveal", reason: null },
                { action: "viewTexture", reason: null, default: true },
            ]).map((c) => c.action),
            ["viewTexture", "definition", "reveal", "copyName"],
        );
        assert.deepEqual(
            actionItems([
                { action: "definition", reason: null },
                { action: "previewUnit", reason: null },
            ]).map((c) => c.action),
            ["definition", "previewUnit", "copyName"],
        );
    });
});

describe("a localisation file's actions (#386)", () => {
    it("are called what they do, and say why one cannot be done", () => {
        const choices = actionChoices(true, [
            { action: "openAsText", reason: "binary" },
            { action: "exportDat", reason: "alreadyDat" },
            { action: "convertFormat", reason: "dependency" },
        ]).flat();
        const of = (action: string) => {
            const { label, reason } = choices.find((c) => c.action === action)!;
            return [label, reason];
        };

        assert.deepEqual(of("openAsText"), ["Open as text", "Not a text file"]);
        assert.deepEqual(of("exportDat"), [
            "Export to DAT",
            "Already a compiled DAT",
        ]);
        assert.deepEqual(of("convertFormat"), [
            "Convert to another format...",
            "Read-only - a dependency's file",
        ]);
    });
});

describe("campaignSetMenu (#386)", () => {
    const at = { uri: "file:///mod/campaigns.xml", line: 6, column: 18 };

    it("renames at the first member the project may rewrite, a dependency's passed over", () => {
        const menu = campaignSetMenu([{ setAt: null }, { setAt: at }], true);

        assert.deepEqual(menu.setAt, at);
        assert.equal(menu.choice.label, "Rename set...");
        assert.equal(menu.choice.disabled, false);
    });

    it("stays, disabled with the reason, where there is nothing to rename", () => {
        const foreign = campaignSetMenu([{ setAt: null }, {}], true);
        assert.equal(foreign.choice.disabled, true);
        assert.equal(foreign.choice.reason, "No campaign in this project");

        const loose = campaignSetMenu([{ setAt: at }], false);
        assert.equal(loose.choice.disabled, true);
        assert.equal(loose.choice.reason, "No Campaign_Set");
    });
});

describe("menuChoices", () => {
    it("lists only what can be done, leaving no empty group behind", () => {
        const menu = menuChoices(
            actionChoices(true, [
                { action: "definition", reason: "binary" },
                { action: "previewModel", reason: null },
            ]),
        );

        assert.deepEqual(
            menu.map((g) => g.map((c) => c.action)),
            [["open"], ["previewModel"], ["copyName"]],
        );
    });

    it("offers only the name of a row that is no entry of its own", () => {
        assert.deepEqual(
            menuChoices(actionChoices(false, undefined)).map((g) =>
                g.map((c) => c.action),
            ),
            [["copyName"]],
        );
    });
});

/**
 * A value is copied by an entry of the row's menu, never by selecting the text a cell shows. In a
 * list the menu's last group copies the cell it was opened on, the name, and the row.
 */
describe("withCopies", () => {
    const menu = () =>
        menuChoices(
            actionChoices(true, [{ action: "previewModel", reason: null }]),
        );
    const copies = (groups: ReturnType<typeof menu>) =>
        groups.at(-1)?.map((c) => [c.action, c.label]);

    it("puts the cell's entry before the name's and the row's after it", () => {
        const groups = withCopies(menu(), {
            cell: { label: "Affiliation", text: "Rebel" },
            row: "A_Wing_Squadron\tRebel",
        });

        assert.deepEqual(copies(groups), [
            ["copyCell", "Copy Affiliation"],
            ["copyName", "Copy name"],
            ["copyRow", "Copy row"],
        ]);
        assert.equal(groups.length, menu().length);
    });

    it("has no entry for a cell where the menu was opened on none", () => {
        const groups = withCopies(menu(), {
            cell: null,
            row: "A_Wing_Squadron",
        });

        assert.deepEqual(copies(groups), [
            ["copyName", "Copy name"],
            ["copyRow", "Copy row"],
        ]);
    });

    it("leaves the menu of the tree as it is: there is no row of cells there", () => {
        assert.deepEqual(withCopies(menu(), undefined), menu());
    });
});

/**
 * The preview's grid is fixed - the adapter's columns and rows, each tile in its own cells - and only
 * stretches over the tab. What the width decides is where the actions go and how wide a cell is.
 */
describe("previewLayout", () => {
    it("keeps the actions beside the grid while the whole grid fits beside them at its least cell", () => {
        // Six least cells and five gaps are 800; padding, the gap and the action column add 228.
        assert.equal(previewLayout(1028, 6).actionsBeside, true);
        assert.equal(previewLayout(1027, 6).actionsBeside, false);
    });

    it("stretches the cells over what is left of the width", () => {
        // 1228 less the padding, the gap and the action column leaves 1000 for six cells and five gaps.
        assert.equal(previewLayout(1228, 6).cellWidth, (1000 - 5 * 16) / 6);
        // Above the grid, the actions leave it the full width less the padding.
        assert.equal(previewLayout(900, 6).cellWidth, (900 - 32 - 5 * 16) / 6);
    });

    it("stacks the tiles below the width the columns need at their least cell (#347)", () => {
        // Six least cells and five gaps are 800, and the padding 32: 832 still holds the grid.
        assert.equal(previewLayout(832, 6).stacked, false);
        assert.equal(previewLayout(831, 6).stacked, true);
        // One full-width column, less the padding.
        assert.equal(previewLayout(300, 6).cellWidth, 300 - 32);
    });
});

describe("stackOrder", () => {
    it("puts the tiles in reading order: by row, then by column (#347)", () => {
        const tile = (id: string, x: number, y: number) =>
            ({
                id,
                kind: "entries",
                x,
                y,
                width: 1,
                height: 1,
                entries: [],
            }) as PreviewTile;
        assert.deepEqual(
            stackOrder([
                tile("c", 2, 0),
                tile("d", 0, 2),
                tile("a", 0, 0),
                tile("b", 1, 0),
            ]).map((t) => t.id),
            ["a", "b", "c", "d"],
        );
    });
});

describe("tileLabel", () => {
    it("names a page's tiles, a relation tile by its relation (#347)", () => {
        assert.equal(tileLabel("identity"), "Header");
        assert.equal(tileLabel("problems"), "Problems");
        assert.equal(tileLabel("encyclopedia"), "Encyclopedia");
        assert.equal(tileLabel("relations"), "Relations");
        assert.equal(tileLabel("references"), "References");
        assert.equal(tileLabel("hardpoints"), "Hardpoints");
        assert.equal(tileLabel("activeAbilities"), "Active abilities");
        assert.equal(tileLabel("passiveAbilities"), "Passive abilities");
        // What the webview draws from a file itself.
        assert.equal(tileLabel("hierarchy"), "Model tree");
        assert.equal(tileLabel("picture"), "Picture");
        assert.equal(tileLabel("texture"), "Texture");
        assert.equal(tileLabel("waveform"), "Waveform");
        assert.equal(tileLabel("sound"), "Sound");
    });

    it("names a tile this build no longer knows by its id", () => {
        assert.equal(tileLabel("crew"), "crew");
    });
});

describe("tileReasonLabel", () => {
    it("says why a tile is empty or does not apply (#347)", () => {
        assert.equal(tileReasonLabel("noProblems"), "No problems");
        assert.equal(tileReasonLabel("notInProject"), "Not in this project");
        assert.equal(
            tileReasonLabel("planet"),
            "Planet cards are not supported yet",
        );
        assert.equal(tileReasonLabel("notAUnit"), "Not a unit");
        assert.equal(tileReasonLabel("notForAPlanet"), "Not for a planet");
        assert.equal(
            tileReasonLabel("notForAPlanetOrUpgrade"),
            "Not for a planet or an upgrade",
        );
        assert.equal(tileReasonLabel("noEncyclopedia"), "No encyclopedia text");
        assert.equal(
            tileReasonLabel("notInModFiles"),
            "Defined by the game only",
        );
        assert.equal(tileReasonLabel("noEnum"), "Not an enum");
        assert.equal(tileReasonLabel("none"), "None");
    });

    it("falls back to None for a reason this build does not know", () => {
        assert.equal(tileReasonLabel("somethingNew"), "None");
    });
});

describe("newTilesNotice", () => {
    it("names the tiles the page gained since its layout was saved (#347)", () => {
        assert.equal(newTilesNotice([]), null);
        assert.equal(newTilesNotice(["hardpoints"]), "1 new tile - Hardpoints");
        assert.equal(
            newTilesNotice(["hardpoints", "models"]),
            "2 new tiles - Hardpoints, Models",
        );
    });
});

describe("withoutTile", () => {
    it("takes one tile out of a layout and leaves the rest as it was (#347)", () => {
        const layout = {
            columns: 3,
            tiles: [
                {
                    id: "identity",
                    x: 0,
                    y: 0,
                    width: 1,
                    height: 2,
                    shown: true,
                },
                { id: "crew", x: 1, y: 0, width: 2, height: 2, shown: true },
            ],
        };
        assert.deepEqual(withoutTile(layout, "crew"), {
            columns: 3,
            tiles: [layout.tiles[0]],
        });
        assert.equal(layout.tiles.length, 2);
    });
});

describe("pageDefinitionLabel", () => {
    it("names the page a layout is kept for (#347)", () => {
        assert.equal(pageDefinitionLabel("unit"), "Unit page");
        assert.equal(pageDefinitionLabel("gameObject"), "Game object page");
        assert.equal(pageDefinitionLabel("planet"), "Planet page");
        assert.equal(pageDefinitionLabel("xml:SFXEvent"), "SFXEvent page");
        assert.equal(pageDefinitionLabel("models"), "Model page");
        assert.equal(pageDefinitionLabel("animations"), "Animation page");
        assert.equal(pageDefinitionLabel("story"), "Story page");
        assert.equal(pageDefinitionLabel("battle"), "Battle page");
    });
});

describe("factLabel", () => {
    it("names what a model's facts count", () => {
        assert.equal(factLabel("bones"), "Bones");
        assert.equal(factLabel("textures"), "Textures");
        assert.equal(factLabel("particleSystems"), "Particle Systems");
        assert.equal(factLabel("animations"), "Animations");
    });
});

describe("problemMessage", () => {
    it("words a problem the server found by its reason, naming what no file holds", () => {
        assert.equal(
            problemMessage({
                name: "sd_missing.dds",
                reason: "missingTexture",
            }),
            "Texture not found - sd_missing.dds",
        );
        assert.equal(
            problemMessage({
                name: "p_missing.alo",
                reason: "missingParticleSystem",
            }),
            "Particle system not found - p_missing.alo",
        );
    });

    it("says why the game never opens an animation, by its reason (#293)", () => {
        assert.equal(
            problemMessage({
                name: "ev_crowded_fly_00.ala",
                reason: "clipTypeUnknown",
            }),
            "The game opens no animation of this name - ev_crowded_fly_00.ala",
        );
        assert.equal(
            problemMessage({
                name: "ev_crowded_DIE_00.ala",
                reason: "clipTakeNotReached",
            }),
            "The game stops at a missing earlier take - ev_crowded_DIE_00.ala",
        );
    });

    it("leaves a diagnostic's message as it is", () => {
        assert.equal(
            problemMessage({ name: "Max_Speed is out of range" }),
            "Max_Speed is out of range",
        );
    });
});

describe("the reveal action", () => {
    const reveal = (reason: string | null) =>
        actionChoices(true, [
            { action: "definition", reason: "binary" },
            { action: "reveal", reason },
        ])[1][0];

    it("shows the file in the file manager", () => {
        assert.equal(reveal(null).label, "Reveal in File Explorer");
        assert.equal(reveal(null).disabled, false);
    });

    it("says why there is no file to show", () => {
        assert.equal(reveal("packed").reason, "Packed in the game's archives");
        assert.equal(
            reveal("megaTexture").reason,
            "Packed in the mega texture",
        );
        assert.equal(reveal("notFound").reason, "No file on disk");
    });
});

describe("fileSize", () => {
    it("reads a size in the unit it is closest to", () => {
        assert.equal(fileSize(512), "512 B");
        assert.equal(fileSize(1536), "1.5 KB");
        assert.equal(fileSize(5 * 1024 * 1024), "5 MB");
    });
});

// Picking the outline already shown reset the browser and asked for nothing, so it stayed on
// "Loading..." for good.
describe("opensOutline", () => {
    it("finds a target's row by its id in any case, as the server looks it up", () => {
        assert.equal(
            sameId("Sandbox_Rebel/Rebel", "SANDBOX_REBEL/rebel"),
            true,
        );
        assert.equal(
            sameId("Sandbox_Rebel/Rebel", "Sandbox_Rebel/Empire"),
            false,
        );
    });

    it("opens an outline the browser does not show", () => {
        assert.equal(opensOutline(null, "scripts"), true);
        assert.equal(opensOutline("assets", "scripts"), true);
    });

    it("keeps the browser as it is for the outline it shows", () => {
        assert.equal(opensOutline("scripts", "scripts"), false);
    });
});

// The search is what the server is asked for; the plate's reset is disabled while nothing is set.
describe("filterActive", () => {
    it("is false for the empty search", () => {
        assert.equal(filterActive(NO_FILTER), false);
        assert.equal(
            filterActive({
                query: "",
                mode: "text",
                kinds: [],
                factions: [],
                origins: [],
            }),
            false,
        );
    });

    it("is true once a name, a kind, a faction or an origin narrows the rows", () => {
        assert.equal(filterActive({ ...NO_FILTER, query: "Star" }), true);
        assert.equal(filterActive({ ...NO_FILTER, kinds: ["HeroUnit"] }), true);
        assert.equal(
            filterActive({ ...NO_FILTER, factions: ["Empire"] }),
            true,
        );
        assert.equal(filterActive({ ...NO_FILTER, origins: ["game"] }), true);
    });

    it("is false for a mode alone: it narrows nothing without a pattern", () => {
        assert.equal(filterActive({ ...NO_FILTER, mode: "regex" }), false);
    });
});

// #387: a column filter is the table's own, over the rows it has loaded.
describe("the column filters", () => {
    const row = (
        name: string,
        kinds: string[],
        origin: string,
        factions?: string[],
    ) => ({ id: name, name, kinds, origin, overrides: [], factions }) as never;
    const rows = [
        row("Star_Destroyer", ["SpaceUnit", "Hero"], "game", ["Empire"]),
        row("Hero_Ship", ["Hero"], "layer:1", ["EMPIRE", "Rebel"]),
        row("Core_Frigate", ["SpaceUnit"], "layer:0"),
    ];
    const names = (filters: Partial<typeof NO_COLUMN_FILTERS>) =>
        filteredRows(rows, { ...NO_COLUMN_FILTERS, ...filters }).map(
            (r) => r.name,
        );

    it("leave every row while none is set", () => {
        assert.equal(columnFiltersActive(NO_COLUMN_FILTERS), false);
        assert.deepEqual(names({}), [
            "Star_Destroyer",
            "Hero_Ship",
            "Core_Frigate",
        ]);
    });

    it("keep the rows whose name holds the text, without case", () => {
        assert.deepEqual(names({ name: "SHIP" }), ["Hero_Ship"]);
        assert.equal(
            columnFiltersActive({ ...NO_COLUMN_FILTERS, name: "x" }),
            true,
        );
    });

    it("keep the rows of any kind and of any origin picked, and both together", () => {
        assert.deepEqual(names({ kinds: ["Hero"] }), [
            "Star_Destroyer",
            "Hero_Ship",
        ]);
        assert.deepEqual(names({ origins: ["layer:1", "layer:0"] }), [
            "Hero_Ship",
            "Core_Frigate",
        ]);
        assert.deepEqual(names({ kinds: ["Hero"], origins: ["game"] }), [
            "Star_Destroyer",
        ]);
    });

    it("keep the rows of any faction picked, without case (#286)", () => {
        assert.deepEqual(names({ factions: ["empire"] }), [
            "Star_Destroyer",
            "Hero_Ship",
        ]);
        assert.deepEqual(names({ factions: ["Rebel"], kinds: ["Hero"] }), [
            "Hero_Ship",
        ]);
        assert.equal(
            columnFiltersActive({ ...NO_COLUMN_FILTERS, factions: ["Rebel"] }),
            true,
        );
    });

    it("count each faction over the loaded rows, in the server's order (#286)", () => {
        assert.deepEqual(
            loadedFactionCounts(rows, [
                { faction: "Empire", count: 40 },
                { faction: "Pirates", count: 3 },
                { faction: "Rebel", count: 30 },
            ]),
            [
                { faction: "Empire", count: 2 },
                { faction: "Pirates", count: 0 },
                { faction: "Rebel", count: 1 },
            ],
        );
    });

    it("count each kind over the loaded rows, in the server's order", () => {
        assert.deepEqual(
            loadedKindCounts(rows, [
                { kind: "SpaceUnit", count: 400 },
                { kind: "Planet", count: 9 },
                { kind: "Hero", count: 30 },
            ]),
            [
                { kind: "SpaceUnit", count: 2 },
                { kind: "Planet", count: 0 },
                { kind: "Hero", count: 2 },
            ],
        );
    });

    it("are named in the foot, which counts shown, loaded and listed rows", () => {
        assert.equal(footLabel(200, 200, 4312, false), "Showing 200 of 4,312");
        assert.equal(
            footLabel(12, 200, 4312, true),
            "Showing 12 of 200 loaded, 4,312 in total",
        );
    });
});

/** Load all (#378): one answer holds as many rows as the setting says, so the rest is asked for page by page. */
describe("loading everything a list holds", () => {
    it("goes on where the rows so far end", () => {
        assert.equal(nextOffset(200, 1000, 4312), 1200);
        assert.equal(nextOffset(1200, 1000, 4312), 2200);
    });

    it("stops once every row is there", () => {
        assert.equal(nextOffset(4200, 112, 4312), null);
        assert.equal(nextOffset(0, 0, 0), null);
    });

    it("stops at an answer without rows, whatever the total says", () => {
        assert.equal(nextOffset(1200, 0, 4312), null);
    });
});

/** A changed search, sort or refresh (#379): the list asks again for as many rows as it had loaded. */
describe("loading a list again as far as it was loaded", () => {
    it("goes on page by page until the rows loaded before are back", () => {
        assert.equal(nextOffset(0, 200, 4312, 600), 200);
        assert.equal(nextOffset(200, 200, 4312, 600), 400);
        assert.equal(nextOffset(400, 200, 4312, 600), null);
    });

    it("stops at what the search holds, below what was loaded", () => {
        assert.equal(nextOffset(0, 200, 350, 600), 200);
        assert.equal(nextOffset(200, 150, 350, 600), null);
    });

    it("asks for one page when no more than one was loaded", () => {
        assert.equal(nextOffset(0, 200, 4312, 200), null);
        assert.equal(nextOffset(0, 200, 4312, 0), null);
    });
});

/**
 * The Localisation and Story outlines (#384): the server names their pages by what they hold - a
 * file's path, a campaign's name - so the words are read off the key.
 */
describe("the Localisation and Story outlines", () => {
    it("names a story list by its campaign", () => {
        assert.equal(
            pageLabel("story:Full_Story_Campaign_Underworld"),
            "Full_Story_Campaign_Underworld",
        );
    });

    it("pictures a story's lists and entries as a campaign", () => {
        assert.equal(pageIcon("story:Galactic_Conquest"), "campaign");
    });

    it("calls the two localisation lists what they hold (#386)", () => {
        assert.equal(pageLabel("loc:text"), "Text");
        assert.equal(pageLabel("loc:credits"), "Credits");
        for (const page of ["loc:text", "loc:credits", "loc:files"]) {
            assert.equal(pageIcon(page), "localisation");
        }
        assert.equal(valueColumnLabel("enums"), "Value");
    });

    it("lists a language with its files, and a file with its languages", () => {
        for (const page of ["loc:text", "loc:credits"]) {
            assert.deepEqual(listColumns(page, undefined), [
                "name",
                "value",
                "origin",
            ]);
            assert.equal(valueColumnLabel(page), "Files");
        }
        assert.deepEqual(listColumns("loc:files", "files", "page"), [
            "name",
            "value",
            "origin",
        ]);
        assert.equal(valueColumnLabel("loc:files", "files"), "Languages");
        assert.equal(relationLabel("files"), "Files");
        assert.equal(relationIcon("files"), "localisation");
    });

    it("names the project beside a file: two projects' files share a name", () => {
        assert.deepEqual(
            railEntryName(
                { name: "MasterTextFile.csv", originName: "Core" },
                "files",
            ),
            { label: "MasterTextFile.csv", aside: "Core" },
        );
    });

    it("says why a language that several files hold does not open", () => {
        assert.equal(
            actionReasonLabel("severalFiles"),
            "In several files - pick one",
        );
    });

    it("gives a story's battles a name, their order and an origin", () => {
        assert.deepEqual(listColumns("battles", "battles"), [
            "name",
            "value",
            "origin",
        ]);
        assert.equal(relationLabel("battles"), "Battles");
        assert.equal(relationIcon("battles"), "tactical");
    });
});

/**
 * The path an entry is asked for with (#497): the entries above it in its dossier, root first. A
 * dossier starts at a row of an outline's list or of a reference; a page keeps the path.
 */
describe("pathAbove", () => {
    const outlineList = { kind: "list" as const };
    const page = { kind: "list" as const, parent: {}, role: "page" };
    const reference = { kind: "list" as const, parent: {}, role: "reference" };
    const campaign = {
        kind: "entry" as const,
        page: "xml:Campaign",
        row: { id: "GC" },
    };
    const faction = {
        kind: "entry" as const,
        page: "xml:Faction",
        row: { id: "Empire" },
    };
    const story = {
        kind: "entry" as const,
        page: "story:GC",
        row: { id: "GC/Empire" },
    };
    const script = {
        kind: "entry" as const,
        page: "luaScripts",
        row: { id: "file:///story.lua" },
    };

    it("is empty for a row of an outline's list: it is a root", () => {
        assert.deepEqual(pathAbove([outlineList]), []);
    });

    it("holds every entry picked through pages, root first", () => {
        assert.deepEqual(
            pathAbove([outlineList, campaign, page, faction, page]),
            [
                { page: "xml:Campaign", id: "GC" },
                { page: "xml:Faction", id: "Empire" },
            ],
        );
    });

    it("starts over at a reference: its rows are roots", () => {
        assert.deepEqual(
            pathAbove([
                outlineList,
                campaign,
                page,
                faction,
                page,
                story,
                reference,
            ]),
            [],
        );
        // And goes on from the root the reference led to.
        assert.deepEqual(
            pathAbove([
                outlineList,
                campaign,
                page,
                story,
                reference,
                script,
                page,
            ]),
            [{ page: "luaScripts", id: "file:///story.lua" }],
        );
    });

    it("takes a relation with no role as a reference, as a server before #497 lists it", () => {
        const unknown = { kind: "list" as const, parent: {} };
        assert.deepEqual(pathAbove([outlineList, campaign, unknown]), []);
    });
});

/** A list whose rows come in groups (#497): campaigns by their campaign set. */
describe("groupRows", () => {
    const row = (id: string, group?: string | null) => ({ id, group });

    it("is no groups for a list none of whose rows has one", () => {
        assert.deepEqual(groupRows([row("a"), row("b", null)]), []);
    });

    it("puts rows of no group first, then each group where it first appears", () => {
        const rows = [
            row("Demo", "Demos"),
            row("Loose"),
            row("GC_Rebel", "Conquest"),
            row("Demo_2", "Demos"),
        ];

        assert.deepEqual(
            groupRows(rows).map((g) => [g.name, g.rows.map((r) => r.id)]),
            [
                [null, ["Loose"]],
                ["Demos", ["Demo", "Demo_2"]],
                ["Conquest", ["GC_Rebel"]],
            ],
        );
    });
});

/** The campaign's and the faction's dossiers in the panel's words (#497). */
describe("the story dossiers", () => {
    it("names and pictures their pages", () => {
        assert.equal(relationLabel("factions"), "Factions");
        assert.equal(relationLabel("campaigns"), "Campaigns");
        assert.equal(relationIcon("factions"), "faction");
        assert.equal(relationIcon("campaigns"), "campaign");
    });

    it("gives a list of campaigns the faction each is played as and its set", () => {
        const columns = ["name", "value", "group", "origin"];
        assert.deepEqual(listColumns("xml:Campaign", undefined), columns);
        assert.deepEqual(listColumns("xml:Campaign", "campaigns"), columns);
        assert.equal(valueColumnLabel("xml:Campaign", undefined), "Played as");
        assert.equal(
            valueColumnLabel("xml:Campaign", "campaigns"),
            "Played as",
        );
        assert.equal(groupColumnLabel("campaigns"), "Set");
        // No other list has one.
        assert.equal(
            listColumns("xml:Faction", undefined).includes("group"),
            false,
        );
    });

    it("names and pictures a campaign's map and what it holds", () => {
        assert.equal(relationLabel("map"), "Campaign Map");
        assert.equal(relationLabel("planets"), "Planets");
        assert.equal(relationLabel("tradeRoutes"), "Trade Routes");
        assert.equal(relationLabel("startingForces"), "Starting Forces");
        assert.equal(relationIcon("map"), "map");
        assert.equal(relationIcon("planets"), "planet");
        assert.equal(relationIcon("tradeRoutes"), "tradeRoute");
        assert.equal(relationIcon("startingForces"), "unit");
    });

    it("gives each page of a path the column that says what the path knows", () => {
        assert.deepEqual(listColumns("stories", "factions"), [
            "name",
            "value",
            "origin",
        ]);
        assert.equal(valueColumnLabel("stories", "factions"), "Role");
        assert.deepEqual(listColumns("xml:TradeRoute", "tradeRoutes"), [
            "name",
            "value",
            "origin",
        ]);
        assert.equal(valueColumnLabel("xml:TradeRoute", "tradeRoutes"), "Ends");
        assert.equal(groupColumnLabel("startingForces"), "Faction");
        assert.equal(valueColumnLabel("battles", "battles"), "Order");
    });

    it("words a faction's role as the campaign view did", () => {
        const row = (value?: string) => ({ value });
        assert.equal(
            rowValueLabel("factions", row("player:SandboxHuman")),
            "Player, AI - SandboxHuman",
        );
        assert.equal(rowValueLabel("factions", row("player")), "Player");
        assert.equal(
            rowValueLabel("factions", row("ai:BasicRebel")),
            "AI - BasicRebel",
        );
        assert.equal(rowValueLabel("factions", row("human")), "Human");
        assert.equal(rowValueLabel("factions", row()), "");
        // A battle by its place among its story's, any other value as it is.
        assert.equal(rowValueLabel("battles", row("2/9")), "2 of 9");
        assert.equal(
            rowValueLabel("tradeRoutes", row("Hoth - Yavin")),
            "Hoth - Yavin",
        );
    });

    it("pictures a faction by who plays it", () => {
        assert.equal(roleIcon("player:SandboxHuman"), "rolePlayer");
        assert.equal(roleIcon("player"), "rolePlayer");
        assert.equal(roleIcon("human"), "roleHuman");
        assert.equal(roleIcon("ai:None"), "roleAi");
        assert.equal(roleIcon(undefined), undefined);
    });

    it("names a campaign under its set by the faction it is played as, its own name beside it", () => {
        const campaign = {
            name: "Sandbox_Gateways_Rebel",
            page: "xml:Campaign",
            value: "Rebel",
            group: "Sandbox_Gateways",
        };
        assert.deepEqual(railEntryName(campaign), {
            label: "Rebel",
            aside: "Sandbox_Gateways_Rebel",
        });
        // In no set, or played as no faction, it is its own name; so is every other entry.
        assert.deepEqual(railEntryName({ ...campaign, group: null }), {
            label: "Sandbox_Gateways_Rebel",
        });
        assert.deepEqual(railEntryName({ ...campaign, value: null }), {
            label: "Sandbox_Gateways_Rebel",
        });
        assert.deepEqual(
            railEntryName({
                name: "Hoth",
                page: "xml:GameObjectType",
                value: "2",
                group: "Rebel",
            }),
            { label: "Hoth" },
        );
    });
});

describe("what a story holds", () => {
    const STORY = "story:GC";

    it("names a story's pages and the references of what it holds", () => {
        assert.equal(relationLabel("plotFiles"), "Plot Files");
        assert.equal(relationLabel("events"), "Events");
        assert.equal(relationLabel("flags"), "Flags");
        assert.equal(relationLabel("notifications"), "Notifications");
        assert.equal(relationLabel("aiTriggers"), "AI Triggers");
        assert.equal(relationLabel("waitsFor"), "Waits for");
        assert.equal(relationLabel("waitedBy"), "Waited for by");
        assert.equal(relationLabel("setBy"), "Set by");
        assert.equal(relationLabel("readBy"), "Read by");
        assert.equal(relationLabel("raisedBy"), "Raised by");
        assert.equal(relationLabel("listenedBy"), "Listened for by");
    });

    it("pictures each by what it holds", () => {
        assert.equal(relationIcon("plotFiles"), "plotFile");
        for (const events of [
            "events",
            "waitsFor",
            "waitedBy",
            "setBy",
            "readBy",
            "listenedBy",
        ]) {
            assert.equal(relationIcon(events), "trigger");
        }
        // A story's flag is the flag the story simulation shows.
        assert.equal(relationIcon("flags"), "flag");
        assert.equal(relationIcon("notifications"), "notification");
        assert.equal(relationIcon("aiTriggers"), "aiTrigger");
        assert.equal(relationIcon("raisedBy"), "script");
    });

    it("pictures an entry of a story by the list it is a row of", () => {
        assert.equal(storyEntryIcon("factions"), "flow");
        assert.equal(storyEntryIcon("battles"), "tactical");
        assert.equal(storyEntryIcon("plotFiles"), "plotFile");
        assert.equal(storyEntryIcon("events"), "trigger");
        assert.equal(storyEntryIcon("waitedBy"), "trigger");
        assert.equal(storyEntryIcon("flags"), "flag");
        assert.equal(storyEntryIcon("notifications"), "notification");
        assert.equal(storyEntryIcon("aiTriggers"), "aiTrigger");
        // A list that holds stories and battles alike says nothing about one row.
        assert.equal(storyEntryIcon("loadedBy"), undefined);
        assert.equal(storyEntryIcon(undefined), undefined);
    });

    it("lists a plot file with its state", () => {
        assert.deepEqual(listColumns("plotFiles", "plotFiles"), [
            "name",
            "value",
            "origin",
        ]);
        assert.equal(valueColumnLabel("plotFiles", "plotFiles"), "State");
        assert.equal(rowValueLabel("plotFiles", { value: "active" }), "Active");
        assert.equal(
            rowValueLabel("plotFiles", { value: "suspended" }),
            "Suspended",
        );
    });

    it("lists an event with what it listens for and what it does, wherever events are listed", () => {
        for (const events of [
            "events",
            "waitsFor",
            "waitedBy",
            "setBy",
            "readBy",
            "listenedBy",
        ]) {
            assert.deepEqual(listColumns("events", events), [
                "name",
                "type",
                "value",
                "origin",
            ]);
            assert.equal(valueColumnLabel("events", events), "Reward");
        }
        assert.equal(
            rowValueLabel("events", { value: "LINK_TACTICAL" }),
            "LINK_TACTICAL",
        );
    });

    it("says how an event uses a flag and a trigger, and nothing of the kind in a story's own list", () => {
        for (const names of ["flags", "aiTriggers"]) {
            assert.deepEqual(listColumns(names, names, "reference"), [
                "name",
                "value",
                "origin",
            ]);
            assert.deepEqual(listColumns(names, names, "page"), [
                "name",
                "origin",
            ]);
            assert.equal(valueColumnLabel(names, names), "Use");
        }
        assert.equal(rowValueLabel("flags", { value: "sets" }), "Sets");
        assert.equal(rowValueLabel("flags", { value: "reads" }), "Reads");
        assert.equal(rowValueLabel("aiTriggers", { value: "sets" }), "Sets");
        // A notification is listened for and nothing else.
        assert.deepEqual(
            listColumns("notifications", "notifications", "reference"),
            ["name", "origin"],
        );
    });

    it("lists the objects an event names and the scripts that raise a notification as what they are", () => {
        for (const [kind, others] of [
            ["otherReferences", "otherReferences"],
            ["luaScripts", "raisedBy"],
        ]) {
            assert.deepEqual(listColumns(kind, others), [
                "name",
                "type",
                "kinds",
                "origin",
            ]);
        }
    });

    it("says beside a suspended plot file that it is", () => {
        const plot = {
            name: "Story_Act2.xml",
            page: STORY,
            value: "suspended",
        };
        assert.deepEqual(railEntryName(plot, "plotFiles"), {
            label: "Story_Act2.xml",
            aside: "Suspended",
        });
        assert.deepEqual(
            railEntryName({ ...plot, value: "active" }, "plotFiles"),
            {
                label: "Story_Act2.xml",
            },
        );
        // Its value means its state in that list alone.
        assert.deepEqual(railEntryName(plot, "loadedBy"), {
            label: "Story_Act2.xml",
        });
    });
});

describe("the campaign view's shape", () => {
    // A story's graph is no page of the browser (#385): the story opens as a preview page like
    // every entry, and its graph is one of the entry's actions.
    it("offers a story's graph as an action of its entry", () => {
        const groups = actionChoices(
            true,
            [
                { action: "definition", reason: null },
                { action: "storyGraph", reason: null },
            ],
            { action: "open", reason: null },
        );
        assert.deepEqual(
            groups[1].map((c) => [c.action, c.label, c.disabled]),
            [["storyGraph", "Open story graph", false]],
        );
    });

    it("lists a relation's rows in its place when it has any, those relations first", () => {
        const relations = [
            { relation: "map", part: true, count: 1 },
            { relation: "factions", inline: true, count: 2 },
            { relation: "otherReferences", count: 37 },
            { relation: "luaScript", inline: true, count: 0 },
        ];
        assert.deepEqual(
            inPlaceFirst(relations).map((r) => r.relation),
            ["factions", "map", "otherReferences", "luaScript"],
        );
        assert.equal(listedInPlace(relations[1]), true);
        // One that lists nothing keeps its node, which says why; a part is its one entry.
        assert.equal(listedInPlace(relations[3]), false);
        assert.equal(listedInPlace(relations[0]), false);
        assert.equal(listedInPlace({ inline: true, count: null }), false);
    });

    it("lists an entry's dossier first and folds what every entry has into its relations", () => {
        // A story: its plot files, battles and script in its place, then its names, then the generic part.
        const story = [
            { relation: "plotFiles", inline: true, count: 1 },
            { relation: "flags", count: 11 },
            { relation: "referencedBy", count: 3 },
            { relation: "battles", inline: true, count: 9 },
            { relation: "luaScript", inline: true, count: 1 },
            { relation: "overrides", count: 0 },
        ];
        const split = railRelations(story);
        assert.deepEqual(
            split.dossier.map((r) => r.relation),
            ["plotFiles", "battles", "luaScript", "flags"],
        );
        assert.deepEqual(
            split.relations.map((r) => r.relation),
            ["referencedBy", "overrides"],
        );
        // What an object names by kind stays its dossier; the objects it names besides, what refers to it,
        // loads it or is replaced by it does not.
        const object = [
            { relation: "models", count: 2 },
            { relation: "otherReferences", count: 37 },
            { relation: "usedBy", count: 4 },
            { relation: "hardpoints", count: 6 },
            { relation: "loadedBy", count: 1 },
        ];
        assert.deepEqual(
            railRelations(object).dossier.map((r) => r.relation),
            ["models", "hardpoints"],
        );
        assert.deepEqual(
            railRelations(object).relations.map((r) => r.relation),
            ["otherReferences", "usedBy", "loadedBy"],
        );
        // A story's own reverse relations are its dossier: an event's waits and a flag's setters.
        assert.deepEqual(
            railRelations([
                { relation: "waitedBy", count: 2 },
                { relation: "setBy", count: 1 },
            ]).relations,
            [],
        );
    });

    it("counts the entries the Relations fold holds, not its relations", () => {
        // A texture no model names: one relation, empty - the fold holds nothing.
        assert.equal(
            railRelations([{ relation: "referencedBy", count: 0 }]).count,
            0,
        );
        assert.equal(
            railRelations([
                { relation: "models", count: 2 },
                { relation: "referencedBy", count: 3 },
                { relation: "overrides", count: 1 },
            ]).count,
            4,
        );
        // A relation not counted yet leaves the fold uncounted rather than short.
        assert.equal(
            railRelations([
                { relation: "usedBy", count: null },
                { relation: "overrides", count: 1 },
            ]).count,
            null,
        );
    });

    it("sums a campaign set up as the campaign view did", () => {
        const played = (...factions: (string | null)[]) =>
            factions.map((value) => ({ value }));
        assert.equal(
            groupSummary(
                "xml:Campaign",
                undefined,
                played("Empire", "Rebel"),
                true,
            ),
            "2 factions",
        );
        assert.equal(
            groupSummary("xml:Campaign", undefined, played("Empire"), true),
            "1 faction",
        );
        // A set whose members do not each name who plays them groups campaigns, not sides of one.
        assert.equal(
            groupSummary(
                "xml:Campaign",
                undefined,
                played("Empire", null),
                true,
            ),
            "2 campaigns",
        );
        assert.equal(
            groupSummary("xml:Campaign", undefined, played(null), true),
            "1 campaign",
        );
        // A faction's campaigns are grouped by set too.
        assert.equal(
            groupSummary(
                "xml:Faction",
                "campaigns",
                played("Empire", "Rebel"),
                true,
            ),
            "2 factions",
        );
        // Any other group is counted, as every list is.
        assert.equal(
            groupSummary(
                "xml:GameObjectType",
                "startingForces",
                played("2", "1"),
                true,
            ),
            undefined,
        );
        // The campaigns of no set are unrelated, whoever plays them: they are no sides of one campaign.
        assert.equal(
            groupSummary(
                "xml:Campaign",
                undefined,
                played("Empire", "Rebel"),
                false,
            ),
            "2 campaigns",
        );
    });

    it("names a story beneath its campaign by its faction, who plays it beside it", () => {
        const story = {
            name: "Empire - GC",
            listedAs: "Empire",
            page: "story:GC",
            value: "player:SandboxHuman",
        };
        assert.deepEqual(railEntryName(story, "factions"), {
            label: "Empire",
            aside: "Player, AI - SandboxHuman",
        });
        assert.deepEqual(railEntryName({ ...story, value: null }, "factions"), {
            label: "Empire",
        });
        // Wherever else it is listed, it is listed by its own name.
        assert.deepEqual(
            railEntryName({ ...story, listedAs: null }, "loadedBy"),
            { label: "Empire - GC" },
        );
        assert.equal(storyEntryIcon("factions"), "flow");
    });

    it("orders a campaign list's sets by name, a set's members by the faction each is played as, and puts campaigns of no set last", () => {
        const campaign = (
            name: string,
            value: string | null,
            group: string | null,
        ) => ({ name, page: "xml:Campaign", value, group });
        const rows = [
            campaign("B_Rebel", "Rebel", "Zeta"),
            campaign("A_Loose", null, null),
            campaign("C_Empire", "Empire", "Zeta"),
            campaign("D_Empire", "Empire", "Alpha"),
        ];
        assert.deepEqual(
            arrangeGroups("xml:Campaign", undefined, rows).map((g) => [
                g.name,
                g.rows.map((r) => r.name),
            ]),
            [
                ["Alpha", ["D_Empire"]],
                ["Zeta", ["C_Empire", "B_Rebel"]],
                [null, ["A_Loose"]],
            ],
        );
        // Those of no set get a node of their own, as the campaign view gave them.
        assert.equal(ungroupedLabel("xml:Campaign", undefined), "Ungrouped");
        assert.equal(ungroupedLabel("xml:Faction", "campaigns"), "Ungrouped");

        // Any other grouped list keeps the order it is written in, loose rows first and bare.
        const forces = [
            { name: "Squad", group: "Rebel" },
            { name: "Loose", group: null },
            { name: "Tank", group: "Empire" },
        ];
        assert.deepEqual(
            arrangeGroups("xml:GameObjectType", "startingForces", forces),
            groupRows(forces),
        );
        assert.equal(
            ungroupedLabel("xml:GameObjectType", "startingForces"),
            undefined,
        );
        // A list none of whose rows has a set is listed flat.
        assert.deepEqual(
            arrangeGroups("xml:Campaign", undefined, [rows[1]]),
            [],
        );
    });

    it("pictures a campaign set as the folder the campaign view drew, and the campaigns of no set as a plain one", () => {
        assert.equal(groupIcon("xml:Campaign", undefined, true), "campaignSet");
        assert.equal(groupIcon("xml:Campaign", undefined, false), "folder");
        assert.equal(
            groupIcon("xml:Faction", "campaigns", true),
            "campaignSet",
        );
        // Any other group is a grouping of rows and no folder.
        assert.equal(
            groupIcon("xml:GameObjectType", "startingForces", true),
            "arrange",
        );
    });

    it("says which battle of how many a battle is, beside its name", () => {
        assert.deepEqual(
            railEntryName(
                { name: "Story_Plots_Empire_ActI_M02_LAND", value: "1/13" },
                "battles",
            ),
            {
                label: "Story_Plots_Empire_ActI_M02_LAND",
                aside: "Battle 1 of 13",
            },
        );
        assert.deepEqual(railEntryName({ name: "Battle" }, "battles"), {
            label: "Battle",
        });
    });

    it("names an attached script as its manifest writes it, marked as Lua", () => {
        assert.deepEqual(
            railEntryName(
                {
                    name: "story_campaign_empire_act_i.lua",
                    listedAs: "Story_Campaign_Empire_Act_I",
                },
                "luaScript",
            ),
            { label: "Story_Campaign_Empire_Act_I", aside: "Lua" },
        );
        // A game object's script is its file, under a node that says what it is.
        assert.deepEqual(
            railEntryName({ name: "TieScript.lua" }, "luaScript"),
            { label: "TieScript.lua" },
        );
    });

    it("pictures a suspended plot file as held, a running one as a file", () => {
        assert.equal(storyEntryIcon("plotFiles", "suspended"), "plotState");
        assert.equal(storyEntryIcon("plotFiles", "active"), "plotFile");
        assert.equal(storyEntryIcon("plotFiles"), "plotFile");
    });

    it("hints at who plays a story's faction and at the manifest it is written in", () => {
        const story = {
            name: "Empire - GC",
            listedAs: "Empire",
            value: "player:SandboxHuman",
            detail: "Story_Plots_Empire.xml",
        };
        assert.equal(
            railEntryTitle(story, "factions"),
            "Empire - Player, AI - SandboxHuman\nStory_Plots_Empire.xml",
        );
        assert.equal(
            railEntryTitle({ ...story, value: null }, "factions"),
            "Empire\nStory_Plots_Empire.xml",
        );
        // Any other row hints at what it says besides its name, if anything.
        assert.equal(
            railEntryTitle({ ...story, listedAs: null }, "loadedBy"),
            "Story_Plots_Empire.xml",
        );
        assert.equal(railEntryTitle({ name: "Hoth" }, "planets"), undefined);
    });

    it("keeps what the rail shows when the index changes, and lets go of the rest", () => {
        const known = { shown: 1, deeper: 2, folded: 3 };
        assert.deepEqual(keptOnRefresh(known, ["shown", "deeper", "new"]), {
            shown: 1,
            deeper: 2,
        });
        assert.deepEqual(keptOnRefresh(known, []), {});
    });
});

/** The rail's tree is recursive (#497), so it stops at a depth it holds in one constant. */
describe("walkRail", () => {
    // A tree without end: every node holds one more, all of them unfolded.
    const endless = {
        isOpen: () => true,
        isInert: () => false,
        children: (node: number) => [node + 1],
        more: () => 0,
    };

    it("stops at the depth limit, the node on the last level kept and not unfolded", () => {
        assert.deepEqual(
            walkRail([0], endless, 3).map((row) => [
                row.node,
                row.depth,
                row.open,
                row.atLimit,
            ]),
            [
                [0, 0, true, false],
                [1, 1, true, false],
                [2, 2, false, true],
            ],
        );
    });

    it("holds fifty levels unless told otherwise", () => {
        const rows = walkRail([0], endless);
        assert.equal(MAX_TREE_DEPTH, 50);
        assert.equal(rows.length, MAX_TREE_DEPTH);
        assert.equal(rows[rows.length - 1].atLimit, true);
    });

    it("leaves a folded node, an inert one and what is below them out", () => {
        const tree = {
            isOpen: (node: string) => node !== "folded",
            isInert: (node: string) => node === "inert",
            children: (node: string) =>
                node === "top" ? ["folded", "inert"] : ["below"],
            more: () => 0,
        };
        assert.deepEqual(
            walkRail(["top"], tree, 3).map((row) => [
                row.node,
                row.depth,
                row.open,
                row.inert,
            ]),
            [
                ["top", 0, true, false],
                ["folded", 1, false, false],
                ["inert", 1, true, true],
            ],
        );
    });

    it("ends an unfolded list with a row for its rows not loaded", () => {
        const tree = {
            isOpen: () => true,
            isInert: () => false,
            children: (node: string) => (node === "list" ? ["row"] : []),
            more: (node: string) => (node === "list" ? 7 : 0),
        };
        assert.deepEqual(
            walkRail(["list"], tree).map((row) => [
                row.node,
                row.depth,
                row.more,
            ]),
            [
                ["list", 0, undefined],
                ["row", 1, undefined],
                ["list", 1, 7],
            ],
        );
    });
});

/** What the rail keeps in view above its topmost row (#497): that row's path, as VS Code's tree pins it. */
describe("the rail's pinned path", () => {
    const rows = ["a", "a1", "a11", "a2", "b"].map((name) => ({
        name,
        depth: name.length - 1,
    }));
    /** A branch as its name, its place and what is beneath it; the room of rows not drawn as its height. */
    const shape = (parts: RailPart<{ name: string }>[]): unknown[] =>
        parts.map((p) =>
            "gap" in p ? p.gap : [p.row.name, p.index, shape(p.children)],
        );

    it("nests each row under the one it is beneath, its place in the rail kept", () => {
        assert.deepEqual(shape(branchesOf(rows)), [
            [
                "a",
                0,
                [
                    ["a1", 1, [["a11", 2, []]]],
                    ["a2", 3, []],
                ],
            ],
            ["b", 4, []],
        ]);
    });

    it("draws only the rows asked for, the room of every other row kept where that row would be", () => {
        const spans = rows.map((row) => ({
            gap: row.name === "b" ? 8 : 0,
            height: 24,
        }));
        assert.deepEqual(shape(branchesOf(rows, [0, 3, 4], spans)), [
            ["a", 0, [48, ["a2", 3, []]]],
            ["b", 4, []],
        ]);
        assert.deepEqual(shape(branchesOf(rows, [0, 1, 2], spans)), [
            ["a", 0, [["a1", 1, [["a11", 2, []]]], 24]],
            32,
        ]);
        assert.deepEqual(shape(branchesOf(rows, [4], spans)), [
            96,
            ["b", 4, []],
        ]);
    });

    it("draws the path above every row it draws, each row once and in the rail's order", () => {
        const deep = [0, 1, 2, 2, 1, 2, 0].map((depth) => ({ depth }));
        assert.deepEqual(withPaths(deep, [5]), [0, 4, 5]);
        assert.deepEqual(withPaths(deep, [6, 3, 3]), [0, 1, 3, 6]);
        assert.deepEqual(withPaths(deep, []), []);
    });

    it("numbers each row among the rows beside it, as many as are drawn or not", () => {
        assert.deepEqual(railPlaces(rows), [
            { position: 1, size: 2 },
            { position: 1, size: 2 },
            { position: 1, size: 1 },
            { position: 2, size: 2 },
            { position: 2, size: 2 },
        ]);
    });

    it("measures each row as its styles draw it: a list of an outline taller and set off from the one above", () => {
        assert.deepEqual(railSpan({ top: true, fold: false }, 0), {
            gap: 0,
            height: 32,
        });
        assert.deepEqual(railSpan({ top: true, fold: false }, 7), {
            gap: 8,
            height: 32,
        });
        assert.deepEqual(railSpan({ top: false, fold: true }, 3), {
            gap: 8,
            height: 24,
        });
        assert.deepEqual(railSpan({ top: false, fold: false }, 3), {
            gap: 0,
            height: 24,
        });
    });

    it("places each row below the rail's room at its top and every row above it", () => {
        assert.deepEqual(
            railStarts(
                [
                    { gap: 0, height: 32 },
                    { gap: 0, height: 24 },
                    { gap: 8, height: 24 },
                    { gap: 8, height: 32 },
                ],
                4,
            ),
            [4, 36, 68, 100],
        );
    });

    it("pins each level below the one above it, the top one taller", () => {
        assert.deepEqual([0, 1, 2, 3].map(pinnedTop), [0, 32, 56, 80]);
    });

    it("pins seven levels at most, on two fifths of the rail at most", () => {
        assert.equal(pinnedLevels(2000), 7);
        assert.equal(pinnedLevels(200), 3);
        assert.equal(pinnedLevels(199), 2);
        assert.equal(pinnedLevels(0), 0);
    });
});

describe("the Origin pill's pin (#381)", () => {
    const layers = [
        { rank: 1, name: "Base" },
        { rank: 2, name: "MyMod" },
    ];

    it("is kept under the UI path of its pill", () => {
        assert.equal(ORIGIN_PIN_PATH, "modBrowser/searchPlate/origin");
    });

    it("keeps a project by its name, the game as itself", () => {
        assert.deepEqual(pinnedOrigins(["layer:2", "game"], layers), [
            "layer:MyMod",
            "game",
        ]);
    });

    it("reads a pin back as the pill's origins, in the pill's order, whatever the ranks are now", () => {
        const moved = [
            { rank: 5, name: "MyMod" },
            { rank: 1, name: "Base" },
        ];
        assert.deepEqual(originsOfPin(["game", "layer:MyMod"], moved), [
            "layer:5",
            "game",
        ]);
    });

    it("drops a project the workspace no longer has, and is no pin once nothing is left", () => {
        assert.deepEqual(originsOfPin(["layer:Gone", "game"], layers), [
            "game",
        ]);
        assert.equal(originsOfPin(["layer:Gone"], layers), null);
        assert.equal(originsOfPin(null, layers), null);
    });

    it("compares picks without their order", () => {
        assert.ok(samePick(["game", "layer:2"], ["layer:2", "game"]));
        assert.ok(!samePick(["game"], ["game", "layer:2"]));
        assert.ok(samePick([], []));
    });

    it("is the search a list rests at: nothing narrowed but the pinned origins", () => {
        assert.deepEqual(restingFilter(null), NO_FILTER);
        // Beneath an entry every row is listed, whatever is pinned: the count beside it is of them all.
        const pinned = restingFilter(["layer:2"], ["Hero"], ["Rebel"]);
        assert.deepEqual(restsAt(pinned, false), pinned);
        assert.deepEqual(restsAt(pinned, true), NO_FILTER);
        assert.deepEqual(restingFilter(["layer:2"]), {
            ...NO_FILTER,
            origins: ["layer:2"],
        });
    });

    it("leaves the plate's reset nothing to do at the pin, and something anywhere else", () => {
        const rest = restingFilter(["layer:2"]);

        assert.ok(!awayFromRest(rest, rest));
        assert.ok(!awayFromRest({ ...rest, mode: "regex" }, rest));
        assert.ok(awayFromRest({ ...rest, origins: [] }, rest));
        assert.ok(awayFromRest({ ...rest, query: "x" }, rest));
        assert.ok(awayFromRest({ ...rest, kinds: ["Hero"] }, rest));
        assert.ok(!awayFromRest(NO_FILTER, restingFilter(null)));
    });

    it("keeps a Behaves like pick under its own path, and starts every list at it", () => {
        assert.equal(KINDS_PIN_PATH, "modBrowser/searchPlate/behavesLike");

        const rest = restingFilter(["layer:2"], ["HeroUnit"]);

        assert.deepEqual(rest, {
            ...NO_FILTER,
            origins: ["layer:2"],
            kinds: ["HeroUnit"],
        });
        assert.deepEqual(restingFilter(null, ["HeroUnit"]), {
            ...NO_FILTER,
            kinds: ["HeroUnit"],
        });
        assert.ok(!awayFromRest(rest, rest));
        assert.ok(awayFromRest({ ...rest, kinds: [] }, rest));
        assert.ok(awayFromRest({ ...rest, kinds: ["SpaceUnit"] }, rest));
    });

    it("keeps a Faction pick under its own path, and starts every list at it (#286)", () => {
        assert.equal(FACTIONS_PIN_PATH, "modBrowser/searchPlate/faction");

        const rest = restingFilter(null, null, ["Empire"]);

        assert.deepEqual(rest, { ...NO_FILTER, factions: ["Empire"] });
        assert.ok(!awayFromRest(rest, rest));
        assert.ok(awayFromRest({ ...rest, factions: [] }, rest));
        assert.ok(awayFromRest({ ...rest, factions: ["Rebel"] }, rest));
    });
});

describe("languageAbove", () => {
    const list = (page: string) => ({ kind: "list", page });
    const entry = (page: string, id: string) => ({
        kind: "entry",
        page,
        row: { id },
    });

    it("names the language a text file was opened beneath", () => {
        assert.equal(
            languageAbove([
                list("loc:text"),
                entry("loc:text", "ENGLISH"),
                list("loc:files"),
            ]),
            "ENGLISH",
        );
    });

    it("names none beneath the row of the files whose languages are not known", () => {
        assert.equal(
            languageAbove([
                list("loc:text"),
                entry("loc:text", "noLanguage"),
                list("loc:files"),
            ]),
            null,
        );
    });

    it("names none for a credits file, which is one language as it is", () => {
        assert.equal(
            languageAbove([
                list("loc:credits"),
                entry("loc:credits", "ENGLISH"),
                list("loc:files"),
            ]),
            null,
        );
    });

    it("names none where no language leads to the entry", () => {
        assert.equal(languageAbove([]), null);
        assert.equal(
            languageAbove([
                list("xml:Campaign"),
                entry("xml:Campaign", "Galactic"),
            ]),
            null,
        );
    });
});

describe("opening a location", () => {
    const uri = "file:///c%3A/mod/Data/XML/Units.xml";

    it("opens a problem at its line and its column", () => {
        assert.deepEqual(openLocationMessage({ uri, line: 3, column: 4 }), {
            type: "openLocation",
            uri,
            line: 3,
            column: 4,
        });
    });

    it("opens a definition at the start of its line", () => {
        assert.deepEqual(openLocationMessage({ uri, line: 3 }), {
            type: "openLocation",
            uri,
            line: 3,
            column: 0,
        });
    });
});

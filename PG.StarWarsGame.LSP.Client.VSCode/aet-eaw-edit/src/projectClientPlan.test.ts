// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as l10n from "@vscode/l10n";

import { discoverProjects } from "./projectDiscovery";
import {
    clientSpecs,
    diagnosticCollectionNameFor,
    documentSelectorFor,
    ownerKey,
    ownsPath,
    pickGag,
    planChanges,
    serverLogArgs,
    serverWorkDoneProgress,
    statusText,
    validationFrom,
    type ClientSpec,
} from "./projectClientPlan";

function pgproj(name: string, references: string[] = []): string {
    return JSON.stringify({
        name,
        directories: { xml: ["data/xml"] },
        projectReferences: references.map((path) => ({ path })),
    });
}

function discover(folders: string[], files: Record<string, string>) {
    const byKey = new Map(
        Object.entries(files).map(([p, t]) => [p.toLowerCase(), t]),
    );
    return discoverProjects({
        folders,
        projectFiles: Object.keys(files),
        read: (path) => byKey.get(path.toLowerCase()),
    });
}

const EAWX = {
    "c:/dev/EaWX/Rev/rev.pgproj": pgproj("Rev", ["../Data/core.pgproj"]),
    "c:/dev/EaWX/FotR/fotr.pgproj": pgproj("FotR", ["../Data/core.pgproj"]),
    "c:/dev/EaWX/Data/core.pgproj": pgproj("Core"),
};

/**
 * One language server per open project (#229): which clients to run, what each one covers, and
 * what changes when the workspace does.
 */
describe("clientSpecs", () => {
    /** One project keeps today's client exactly: every file, the first folder as its root. */
    it("runs one unrestricted client for a single project, rooted at the first folder", () => {
        const folders = ["c:/mods/MyMod"];
        const specs = clientSpecs(
            discover(folders, {
                "c:/mods/MyMod/mymod.pgproj": pgproj("My Mod"),
            }),
            folders,
        );

        assert.equal(specs.length, 1);
        assert.equal(specs[0].workspaceRoot, "c:/mods/MyMod");
        assert.equal(specs[0].projectPath, "c:/mods/MyMod/mymod.pgproj");
        assert.equal(specs[0].roots, undefined);
    });

    /**
     * A panel is bound to its project's key for its whole life (#276). The single project's client
     * was filed under a fixed key and, once a second project started, under its project file: the
     * panels opened before that talked to no server.
     */
    it("files a single project under the key it keeps when a second project starts", () => {
        const one = ["c:/dev/EaWX/FotR"];
        const two = ["c:/dev/EaWX/FotR", "c:/dev/EaWX/Rev"];
        const single = clientSpecs(
            discover(one, { "c:/dev/EaWX/FotR/fotr.pgproj": pgproj("FotR") }),
            one,
        );
        const several = clientSpecs(
            discover(two, {
                "c:/dev/EaWX/FotR/fotr.pgproj": pgproj("FotR"),
                "c:/dev/EaWX/Rev/rev.pgproj": pgproj("Rev"),
            }),
            two,
        );

        assert.ok(several.some((s) => s.key === single[0].key));
    });

    it("runs one client for a folder laid out like a mod with no project file", () => {
        const folders = ["c:/mods/Legacy"];
        const specs = clientSpecs(
            discover(folders, {}),
            folders,
            undefined,
            (directory) => directory === "c:/mods/Legacy",
        );

        assert.equal(specs.length, 1);
        assert.equal(specs[0].projectPath, undefined);
        assert.equal(specs[0].workspaceRoot, "c:/mods/Legacy");
    });

    /** Without lsp.enabled, any folder with an xml or lua file activates the extension. */
    it("runs no client for a folder that is neither a project nor a mod", () => {
        const folders = ["c:/notes"];

        assert.deepEqual(
            clientSpecs(discover(folders, {}), folders, undefined, () => false),
            [],
        );
        assert.deepEqual(clientSpecs(discover(folders, {}), folders), []);
    });

    it("runs no client for an empty window", () => {
        assert.deepEqual(clientSpecs(discover([], {}), []), []);
    });

    it("runs one client per project when there are several, each over its own directories", () => {
        const folders = ["c:/dev/EaWX/Rev", "c:/dev/EaWX/FotR"];
        const specs = clientSpecs(discover(folders, EAWX), folders);

        assert.deepEqual(
            specs.map((s) => [s.name, s.workspaceRoot, s.roots]),
            [
                [
                    "Rev",
                    "c:/dev/EaWX/Rev",
                    ["c:/dev/EaWX/Rev", "c:/dev/EaWX/Data"],
                ],
                ["FotR", "c:/dev/EaWX/FotR", ["c:/dev/EaWX/FotR"]],
            ],
        );
        assert.deepEqual(specs[1].watched, [
            "c:/dev/EaWX/FotR",
            "c:/dev/EaWX/Data",
        ]);
    });
});

describe("clientSpecs canonical spelling", () => {
    it("spells each root as the disk does", () => {
        const folders = ["c:/dev/EaWX/Rev", "c:/dev/EaWX/FotR"];
        const onDisk = (d: string) => d.replace("/Data", "/DATA");

        const [rev] = clientSpecs(discover(folders, EAWX), folders, onDisk);

        assert.deepEqual(rev.roots, ["c:/dev/EaWX/Rev", "c:/dev/EaWX/DATA"]);
    });
});

/**
 * Every server of a window logs into the workspace's one folder in the user's store, never into a
 * project (#461); the project's name keeps the files of two servers apart.
 */
describe("serverLogArgs", () => {
    const LOGS = "c:/Users/someone/.aetswg/logs/3f9c";

    it("sends every project's server to the workspace's log folder, under the project's name", () => {
        const folders = ["c:/dev/EaWX/Rev", "c:/dev/EaWX/FotR"];
        const specs = clientSpecs(discover(folders, EAWX), folders);

        assert.deepEqual(
            specs.map((s) => serverLogArgs(s, LOGS)),
            [
                [`--log-dir=${LOGS}`, "--log-stem=Rev"],
                [`--log-dir=${LOGS}`, "--log-stem=FotR"],
            ],
        );
    });

    it("names no project or workspace folder", () => {
        const folders = ["c:/dev/EaWX/Rev", "c:/dev/EaWX/FotR"];
        const specs = clientSpecs(discover(folders, EAWX), folders);

        for (const spec of specs) {
            const [directory] = serverLogArgs(spec, LOGS);
            for (const inProject of [spec.workspaceRoot, ...folders]) {
                assert.equal(directory.includes(inProject), false);
            }
        }
    });

    it("sends the one project's server there too", () => {
        const folders = ["c:/mods/MyMod"];
        const [spec] = clientSpecs(
            discover(folders, {
                "c:/mods/MyMod/mymod.pgproj": pgproj("My Mod"),
            }),
            folders,
        );

        assert.deepEqual(serverLogArgs(spec, LOGS), [
            `--log-dir=${LOGS}`,
            "--log-stem=My Mod",
        ]);
    });

    it("passes no name for a mod folder without a project file", () => {
        const folders = ["c:/mods/Loose"];
        const [spec] = clientSpecs(
            discover(folders, {}),
            folders,
            (d) => d,
            () => true,
        );

        assert.deepEqual(serverLogArgs(spec, LOGS), [`--log-dir=${LOGS}`]);
    });

    it("asks for the file at the level the advanced setting names", () => {
        const folders = ["c:/mods/MyMod"];
        const [spec] = clientSpecs(
            discover(folders, {
                "c:/mods/MyMod/mymod.pgproj": pgproj("My Mod"),
            }),
            folders,
        );

        assert.deepEqual(serverLogArgs(spec, LOGS, "Debug"), [
            `--log-dir=${LOGS}`,
            "--log-stem=My Mod",
            "--log-file-level=Debug",
        ]);
    });

    it("leaves the server's default alone when the setting is Off, unset or blank", () => {
        const folders = ["c:/mods/Loose"];
        const [spec] = clientSpecs(
            discover(folders, {}),
            folders,
            (d) => d,
            () => true,
        );

        assert.deepEqual(serverLogArgs(spec, LOGS, undefined), [
            `--log-dir=${LOGS}`,
        ]);
        assert.deepEqual(serverLogArgs(spec, LOGS, "Off"), [
            `--log-dir=${LOGS}`,
        ]);
        assert.deepEqual(serverLogArgs(spec, LOGS, "  "), [
            `--log-dir=${LOGS}`,
        ]);
    });
});

describe("planChanges", () => {
    const folders = ["c:/dev/EaWX/Rev", "c:/dev/EaWX/FotR"];
    const both = clientSpecs(discover(folders, EAWX), folders);
    const running = (specs: ClientSpec[]) =>
        new Map(specs.map((s) => [s.key, s.signature]));

    it("changes nothing when the projects are the same", () => {
        const plan = planChanges(running(both), both);

        assert.deepEqual(plan, { start: [], stop: [] });
    });

    it("starts only the project that appeared", () => {
        const three = ["c:/dev/EaWX/Rev", "c:/dev/EaWX/FotR", "c:/dev/EaWX/TR"];
        const next = clientSpecs(
            discover(three, {
                ...EAWX,
                "c:/dev/EaWX/TR/tr.pgproj": pgproj("TR", [
                    "../Data/core.pgproj",
                ]),
            }),
            three,
        );

        const plan = planChanges(running(both), next);

        assert.deepEqual(
            plan.start.map((s) => s.name),
            ["TR"],
        );
        assert.deepEqual(plan.stop, []);
    });

    it("stops only the project that went", () => {
        const fewer = ["c:/dev/EaWX/Rev", "c:/dev/EaWX/FotR", "c:/dev/EaWX/TR"];
        const three = clientSpecs(
            discover(fewer, {
                ...EAWX,
                "c:/dev/EaWX/TR/tr.pgproj": pgproj("TR", [
                    "../Data/core.pgproj",
                ]),
            }),
            fewer,
        );

        const plan = planChanges(running(three), both);

        assert.deepEqual(plan.start, []);
        assert.deepEqual(plan.stop, [three[2].key]);
    });

    it("restarts a project whose directories changed", () => {
        const fotrFirst = ["c:/dev/EaWX/FotR", "c:/dev/EaWX/Rev"];
        const next = clientSpecs(discover(fotrFirst, EAWX), fotrFirst);

        const plan = planChanges(running(both), next);

        // The shared dependency moved from Rev to FotR, so both servers' document selectors change.
        assert.deepEqual(plan.stop.sort(), both.map((s) => s.key).sort());
        assert.equal(plan.start.length, 2);
    });
});

describe("diagnosticCollectionNameFor", () => {
    it("gives every project's client a collection of its own", () => {
        const folders = ["c:/dev/EaWX/Rev", "c:/dev/EaWX/FotR"];
        const [rev, fotr] = clientSpecs(discover(folders, EAWX), folders);

        assert.notEqual(
            diagnosticCollectionNameFor("aet.pg.swg.lsp", rev),
            diagnosticCollectionNameFor("aet.pg.swg.lsp", fotr),
        );
    });

    it("never reuses the bare client id, which every client shares", () => {
        const [spec] = clientSpecs(
            discover(["c:/m"], { "c:/m/m.pgproj": pgproj("M") }),
            ["c:/m"],
        );

        assert.notEqual(
            diagnosticCollectionNameFor("aet.pg.swg.lsp", spec),
            "aet.pg.swg.lsp",
        );
    });
});

describe("documentSelectorFor", () => {
    it("selects every file of the three languages for an unrestricted client", () => {
        const [spec] = clientSpecs(
            discover(["c:/m"], { "c:/m/m.pgproj": pgproj("M") }),
            ["c:/m"],
        );

        assert.deepEqual(documentSelectorFor(spec), [
            { scheme: "file", language: "xml" },
            { scheme: "file", language: "lua" },
            { scheme: "file", language: "plaintext", pattern: "**/*.txt" },
        ]);
    });

    it("limits a project's client to its own roots", () => {
        const folders = ["c:/dev/EaWX/Rev", "c:/dev/EaWX/FotR"];
        const [, fotr] = clientSpecs(discover(folders, EAWX), folders);

        const root = "[cC]:/[dD][eE][vV]/[eE][aA][wW][xX]/[fF][oO][tT][rR]";
        assert.deepEqual(documentSelectorFor(fotr), [
            { scheme: "file", language: "xml", pattern: `${root}/**` },
            { scheme: "file", language: "lua", pattern: `${root}/**` },
            {
                scheme: "file",
                language: "plaintext",
                pattern: `${root}/**/*.txt`,
            },
        ]);
    });
});

/**
 * A monorepo (#364): the library's project file at the repository root and the mods in subfolders.
 * The root client's glob would cover the mods, so its selector names the root's own files and each
 * subdirectory that holds no project, one glob per directory, in listing order.
 */
describe("documentSelectorFor with projects inside a root", () => {
    const folders = ["c:/dev/EaWX"];
    const MONOREPO = {
        "c:/dev/EaWX/core.pgproj": pgproj("Core"),
        "c:/dev/EaWX/Rev/rev.pgproj": pgproj("Rev", ["../core.pgproj"]),
        "c:/dev/EaWX/TR/tr.pgproj": pgproj("TR", ["../core.pgproj"]),
    };
    const listing: Record<string, string[]> = {
        "c:/dev/eawx": ["Data", "Docs", "Rev", "TR"],
    };
    const subdirectories = (directory: string) =>
        listing[directory.replace(/\\/g, "/").toLowerCase()];
    const root = "[cC]:/[dD][eE][vV]/[eE][aA][wW][xX]";

    it("leaves the projects' directories out of the root client's selector", () => {
        const [core] = clientSpecs(
            discover(folders, MONOREPO),
            folders,
            undefined,
            undefined,
            subdirectories,
        );

        assert.deepEqual(core.excluded, ["c:/dev/EaWX/Rev", "c:/dev/EaWX/TR"]);
        assert.deepEqual(documentSelectorFor(core), [
            { scheme: "file", language: "xml", pattern: `${root}/*` },
            { scheme: "file", language: "lua", pattern: `${root}/*` },
            { scheme: "file", language: "plaintext", pattern: `${root}/*.txt` },
            {
                scheme: "file",
                language: "xml",
                pattern: `${root}/[dD][aA][tT][aA]/**`,
            },
            {
                scheme: "file",
                language: "lua",
                pattern: `${root}/[dD][aA][tT][aA]/**`,
            },
            {
                scheme: "file",
                language: "plaintext",
                pattern: `${root}/[dD][aA][tT][aA]/**/*.txt`,
            },
            {
                scheme: "file",
                language: "xml",
                pattern: `${root}/[dD][oO][cC][sS]/**`,
            },
            {
                scheme: "file",
                language: "lua",
                pattern: `${root}/[dD][oO][cC][sS]/**`,
            },
            {
                scheme: "file",
                language: "plaintext",
                pattern: `${root}/[dD][oO][cC][sS]/**/*.txt`,
            },
        ]);
    });

    it("keeps the mods' own selectors whole", () => {
        const [, rev] = clientSpecs(
            discover(folders, MONOREPO),
            folders,
            undefined,
            undefined,
            subdirectories,
        );

        assert.deepEqual(rev.excluded, []);
        assert.deepEqual(documentSelectorFor(rev), [
            {
                scheme: "file",
                language: "xml",
                pattern: `${root}/[rR][eE][vV]/**`,
            },
            {
                scheme: "file",
                language: "lua",
                pattern: `${root}/[rR][eE][vV]/**`,
            },
            {
                scheme: "file",
                language: "plaintext",
                pattern: `${root}/[rR][eE][vV]/**/*.txt`,
            },
        ]);
    });

    it("tells the root client about no change inside a project it holds", () => {
        const [core, rev] = clientSpecs(
            discover(folders, MONOREPO),
            folders,
            undefined,
            undefined,
            subdirectories,
        );

        assert.equal(ownsPath(core, "c:/dev/EaWX/Data/XML/units.xml"), true);
        assert.equal(
            ownsPath(core, "c:/dev/EaWX/Rev/Data/XML/units.xml"),
            false,
        );
        assert.equal(ownsPath(rev, "c:/dev/EaWX/Rev/Data/XML/units.xml"), true);
    });

    it("falls back to the whole root when its directory cannot be listed", () => {
        const [core] = clientSpecs(
            discover(folders, MONOREPO),
            folders,
            undefined,
            undefined,
            () => undefined,
        );

        assert.equal(documentSelectorFor(core)[0].pattern, `${root}/**`);
    });

    it("restarts the root client when a project appears inside its directory", () => {
        const before = clientSpecs(
            discover(folders, {
                "c:/dev/EaWX/core.pgproj": pgproj("Core"),
                "c:/dev/EaWX/Rev/rev.pgproj": pgproj("Rev", ["../core.pgproj"]),
            }),
            folders,
            undefined,
            undefined,
            subdirectories,
        );
        const after = clientSpecs(
            discover(folders, MONOREPO),
            folders,
            undefined,
            undefined,
            subdirectories,
        );

        const plan = planChanges(
            new Map(before.map((s) => [s.key, s.signature])),
            after,
        );

        assert.ok(plan.stop.includes(before[0].key));
    });
});

describe("documentSelectorFor case", () => {
    /**
     * Measured in a live window: VS Code matches a selector's pattern against its own spelling of
     * the path, case-sensitively. A root spelled from the disk ("C:/...") selected nothing against
     * VS Code's lower-case drive letter, and a file opened under another spelling of its path - a
     * definition the server handed out (#291) - reached no project's server and got no
     * diagnostics. A project owns a path the way the server compares one: ignoring case.
     */
    it("matches the root in any case", () => {
        const spec = {
            ...clientSpecs(
                discover(["c:/m", "c:/n"], {
                    "c:/m/m.pgproj": pgproj("M"),
                    "c:/n/n.pgproj": pgproj("N"),
                }),
                ["c:/m", "c:/n"],
            )[0],
            roots: ["C:\\Mods\\M"],
        };

        assert.equal(
            documentSelectorFor(spec)[0].pattern,
            "[cC]:/[mM][oO][dD][sS]/[mM]/**",
        );
    });
});

describe("ownsPath", () => {
    const folders = ["c:/dev/EaWX/Rev", "c:/dev/EaWX/FotR"];
    const [rev, fotr] = clientSpecs(discover(folders, EAWX), folders);

    it("gives a file change to the servers that watch its directory", () => {
        assert.equal(
            ownsPath(rev, "C:\\dev\\EaWX\\Data\\Data\\XML\\units.xml"),
            true,
        );
        assert.equal(
            ownsPath(fotr, "c:/dev/EaWX/Data/Data/XML/units.xml"),
            true,
        );
        assert.equal(
            ownsPath(fotr, "c:/dev/EaWX/Rev/Data/XML/units.xml"),
            false,
        );
    });

    it("gives every change to an unrestricted client", () => {
        const [single] = clientSpecs(
            discover(["c:/m"], { "c:/m/m.pgproj": pgproj("M") }),
            ["c:/m"],
        );

        assert.equal(ownsPath(single, "d:/elsewhere/a.xml"), true);
    });

    it("gives a change to a server whose watched directory ends in a separator", () => {
        const spec: ClientSpec = { ...rev, watched: ["c:/dev/EaWX/Data/"] };

        assert.equal(
            ownsPath(spec, "c:/dev/EaWX/Data/Data/XML/units.xml"),
            true,
        );
    });
});

describe("ownerKey", () => {
    const folders = ["c:/dev/EaWX/Rev", "c:/dev/EaWX/FotR"];
    const specs = clientSpecs(discover(folders, EAWX), folders);

    it("names the client whose roots hold the file", () => {
        assert.equal(
            ownerKey(specs, "C:\\dev\\EaWX\\FotR\\Data\\XML\\a.xml"),
            specs[1].key,
        );
        assert.equal(
            ownerKey(specs, "c:/dev/EaWX/Data/Data/XML/a.xml"),
            specs[0].key,
        );
    });

    it("names no client for a file outside every project", () => {
        assert.equal(ownerKey(specs, "c:/elsewhere/a.xml"), undefined);
    });

    it("names the client whose root ends in a separator", () => {
        const withSeparator: ClientSpec[] = [
            specs[0],
            { ...specs[1], roots: ["c:\\dev\\EaWX\\FotR\\"] },
        ];

        assert.equal(
            ownerKey(withSeparator, "c:/dev/EaWX/FotR/Data/XML/a.xml"),
            specs[1].key,
        );
    });

    it("names the single client for any file", () => {
        const [single] = clientSpecs(
            discover(["c:/m"], { "c:/m/m.pgproj": pgproj("M") }),
            ["c:/m"],
        );

        assert.equal(ownerKey([single], "d:/elsewhere/a.xml"), single.key);
    });
});

describe("statusText", () => {
    // A mod opened without a project file: the status bar says so for as long as it lasts, since the
    // offer's notification leaves the screen by itself.
    it("says a ready server's folder has no project file", () => {
        assert.equal(
            statusText([{ name: "M", state: "ready" }], true),
            "$(warning) EaWEdit LSP: No project file",
        );
        // What the server is doing comes first: the folder's state is read once it is ready.
        assert.equal(
            statusText([{ name: "M", state: "indexing" }], true),
            "$(loading~spin) EaWEdit LSP: Indexing symbols...",
        );
        assert.equal(
            statusText([{ name: "M", state: "failed" }], true),
            "$(error) EaWEdit LSP: Failed to start",
        );
    });

    // The status bar reads in the editor's language: its texts come from the catalogue.
    it("reads its texts from the catalogue", () => {
        l10n.config({
            contents: {
                "EaWEdit LSP: Stopped": "TRANSLATED STOPPED",
                "EaWEdit LSP: {0} projects ready": "TRANSLATED {0}",
            },
        });
        try {
            assert.equal(
                statusText([{ name: "A", state: "stopped" }]),
                "$(circle-slash) TRANSLATED STOPPED",
            );
            assert.equal(
                statusText([
                    { name: "A", state: "ready" },
                    { name: "B", state: "ready" },
                ]),
                "$(check) TRANSLATED 2",
            );
        } finally {
            l10n.config({ contents: {} });
        }
    });

    it("reads exactly as before for one server", () => {
        assert.equal(
            statusText([{ name: "M", state: "starting" }]),
            "$(loading~spin) EaWEdit LSP: Starting...",
        );
        assert.equal(
            statusText([{ name: "M", state: "indexing" }]),
            "$(loading~spin) EaWEdit LSP: Indexing symbols...",
        );
        assert.equal(
            statusText([{ name: "M", state: "ready" }]),
            "$(check) EaWEdit LSP",
        );
        assert.equal(
            statusText([{ name: "M", state: "failed" }]),
            "$(error) EaWEdit LSP: Failed to start",
        );
    });

    // A validation of the whole workspace runs in the background and its command answers at once:
    // the bar is where the reader sees that it runs, and how far it is.
    it("says how far a validation of the workspace is", () => {
        assert.equal(
            statusText([
                {
                    name: "M",
                    state: "ready",
                    validation: { done: 120, total: 566 },
                },
            ]),
            "$(loading~spin) EaWEdit LSP: Validating 120 of 566 files",
        );
        // In a folder without a project file too: the validation was asked for there as well.
        assert.equal(
            statusText(
                [
                    {
                        name: "M",
                        state: "ready",
                        validation: { done: 1, total: 2 },
                    },
                ],
                true,
            ),
            "$(loading~spin) EaWEdit LSP: Validating 1 of 2 files",
        );
        // A server that is not ready says what it is doing first.
        assert.equal(
            statusText([
                {
                    name: "M",
                    state: "indexing",
                    validation: { done: 1, total: 2 },
                },
            ]),
            "$(loading~spin) EaWEdit LSP: Indexing symbols...",
        );
    });

    // Every project's server validates its own files: the bar has one item, so it adds them up.
    it("adds up the validations of several projects", () => {
        assert.equal(
            statusText([
                {
                    name: "A",
                    state: "ready",
                    validation: { done: 10, total: 40 },
                },
                {
                    name: "B",
                    state: "ready",
                    validation: { done: 5, total: 60 },
                },
                { name: "C", state: "ready" },
            ]),
            "$(loading~spin) EaWEdit LSP: Validating 15 of 100 files",
        );
        // A project still starting is named first.
        assert.equal(
            statusText([
                {
                    name: "A",
                    state: "ready",
                    validation: { done: 10, total: 40 },
                },
                { name: "B", state: "indexing" },
            ]),
            "$(loading~spin) EaWEdit LSP: 1 of 2 projects ready - Indexing symbols...",
        );
        // One that failed stays named.
        assert.equal(
            statusText([
                {
                    name: "A",
                    state: "ready",
                    validation: { done: 10, total: 40 },
                },
                { name: "B", state: "failed" },
            ]),
            "$(error) EaWEdit LSP: Validating 10 of 40 files, 1 failed",
        );
    });

    // The bar showed its check mark the moment the index gate opened, while the campaigns,
    // the translations and the Mod Browser's lists were still being built -
    // two minutes apart on a large mod. A project is ready when those feeds have answered, and
    // until then the bar says which one it is waiting for.
    it("names the feed it is loading after the index, and is ready only after the last", () => {
        assert.equal(
            statusText([{ name: "M", state: "loading", phase: "campaigns" }]),
            "$(loading~spin) EaWEdit LSP: Parsing campaigns...",
        );
        assert.equal(
            statusText([
                { name: "M", state: "loading", phase: "translations" },
            ]),
            "$(loading~spin) EaWEdit LSP: Loading translations...",
        );
        assert.equal(
            statusText([{ name: "M", state: "loading", phase: "assets" }]),
            "$(loading~spin) EaWEdit LSP: Cataloguing assets...",
        );
    });

    it("names the phase of the first project still loading among several", () => {
        assert.equal(
            statusText([
                { name: "Rev", state: "ready" },
                { name: "FotR", state: "loading", phase: "translations" },
                { name: "TR", state: "indexing" },
            ]),
            "$(loading~spin) EaWEdit LSP: 1 of 3 projects ready - Loading translations...",
        );
        assert.equal(
            statusText([
                { name: "Rev", state: "ready" },
                { name: "TR", state: "indexing" },
            ]),
            "$(loading~spin) EaWEdit LSP: 1 of 2 projects ready - Indexing symbols...",
        );
    });

    // Once in a while a loading phase opens with a line from somewhere else in the galaxy, for a
    // moment, before the real phase text takes over. Rare on purpose: a joke on every start is a
    // nuisance, and the bar is a status readout first.
    describe("the gags", () => {
        it("are picked rarely, from the list, by the caller's random", () => {
            assert.equal(
                pickGag(() => 0.5),
                undefined,
            );
            assert.equal(
                pickGag(() => 0.15),
                undefined,
            );
            const first = pickGag(() => 0);
            assert.equal(first, "Charging hyperdrive...");
            const draws = [0.149, 0.999];
            const last = pickGag(() => draws.shift() ?? 0);
            assert.equal(
                last,
                "Without hope, without witness, without reward...",
            );
        });

        it("stand in for the phase text while one is shown", () => {
            assert.equal(
                statusText([
                    {
                        name: "M",
                        state: "loading",
                        phase: "campaigns",
                        gag: "Combing the desert...",
                    },
                ]),
                "$(loading~spin) EaWEdit LSP: Combing the desert...",
            );
            assert.equal(
                statusText([
                    { name: "Rev", state: "ready" },
                    {
                        name: "TR",
                        state: "loading",
                        phase: "assets",
                        gag: "Executing Order 66...",
                    },
                ]),
                "$(loading~spin) EaWEdit LSP: 1 of 2 projects ready - Executing Order 66...",
            );
        });
    });

    /** A declined project migration stops the server; the bar must not keep reading as running. */
    it("says a stopped server is stopped", () => {
        assert.equal(
            statusText([{ name: "M", state: "stopped" }]),
            "$(circle-slash) EaWEdit LSP: Stopped",
        );
    });

    it("counts the projects ready when there are several", () => {
        assert.equal(
            statusText([
                { name: "Rev", state: "ready" },
                { name: "FotR", state: "indexing" },
                { name: "TR", state: "starting" },
            ]),
            "$(loading~spin) EaWEdit LSP: 1 of 3 projects ready - Indexing symbols...",
        );
        assert.equal(
            statusText([
                { name: "Rev", state: "ready" },
                { name: "FotR", state: "ready" },
            ]),
            "$(check) EaWEdit LSP: 2 projects ready",
        );
    });

    it("names a failure among several", () => {
        assert.equal(
            statusText([
                { name: "Rev", state: "ready" },
                { name: "FotR", state: "failed" },
            ]),
            "$(error) EaWEdit LSP: 1 of 2 projects ready, 1 failed",
        );
    });
});

describe("serverWorkDoneProgress", () => {
    // The window shows ONE status item for every project. A server's own startup progress would
    // become a second, "Star Wars LSP - starting", next to it - so only its end reaches the client,
    // which lets the client drop what it holds for the token.
    for (const kind of ["begin", "report"] as const) {
        it(`keeps a ${kind} off the status bar`, () => {
            let shown = false;
            serverWorkDoneProgress({ kind }, () => (shown = true));
            assert.equal(shown, false);
        });
    }

    it("passes the end on", () => {
        let ended = false;
        serverWorkDoneProgress({ kind: "end" }, () => (ended = true));
        assert.equal(ended, true);
    });
});

describe("validationFrom", () => {
    // The server says how far its validation is with aet/workspaceValidation, and says when it has
    // ended: a project holds the count only between the two.
    it("holds the count while the validation runs and lets go when it has ended", () => {
        assert.deepEqual(
            validationFrom({ state: "running", done: 3, total: 9 }),
            { done: 3, total: 9 },
        );
        assert.equal(
            validationFrom({ state: "ended", done: 9, total: 9 }),
            undefined,
        );
    });
});

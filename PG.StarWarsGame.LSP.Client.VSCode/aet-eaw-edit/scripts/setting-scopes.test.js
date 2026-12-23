// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What a workspace may set.
//
// A mod is a folder people download from each other, and it can bring a .vscode/settings.json along.
// A setting whose value is started as a program, or is an address a download comes from, is therefore
// set for the machine: a value in a workspace's or a folder's settings is not read. The two local
// paths of the schema and the baseline stay settable per workspace; what is read from them is checked.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const fs = require("node:fs");
const path = require("node:path");

const client = path.join(__dirname, "..");
const manifest = JSON.parse(fs.readFileSync(path.join(client, "package.json"), "utf8"));
const texts = JSON.parse(fs.readFileSync(path.join(client, "package.nls.json"), "utf8"));
const settings = Object.assign({}, ...[].concat(manifest.contributes.configuration).map((c) => c.properties));

/** The settings whose value is run as a program. */
const PROGRAMS = [
    "aet-eaw-edit.lsp.executable",
    "aet-eaw-edit.lua.analyzerPath",
    "aet-eaw-edit.lsp.devMode.enabled",
    "aet-eaw-edit.lsp.devMode.projectPath",
    "aet-eaw-edit.tools.aloViewerExecutable",
    "aet-eaw-edit.tools.particleEditorExecutable",
];

/** The settings whose value is an address something is downloaded from. */
const ADDRESSES = ["aet-eaw-edit.lsp.schema.url", "aet-eaw-edit.lsp.source.baseline.url"];

/** A name that says its value is a program or an address, for a setting added later. */
const NAMED_LIKE_ONE = /(executable|analyzerPath|\.devMode\.|\.url)$|\.devMode\./i;

describe("what a workspace may set", () => {
    for (const key of [...PROGRAMS, ...ADDRESSES]) {
        it(`${key} is set for the machine`, () => {
            assert.ok(settings[key], `${key} is not declared`);
            assert.equal(settings[key].scope, "machine");
        });
    }

    it("holds every setting named like a program or an address to the same", () => {
        const open = Object.entries(settings)
            .filter(([key]) => NAMED_LIKE_ONE.test(key))
            .filter(([, setting]) => setting.scope !== "machine" && setting.scope !== "application")
            .map(([key, setting]) => `${key} (${setting.scope ?? "window"})`);
        assert.deepEqual(open, []);
    });

    it("leaves the local paths of the schema and the baseline to a workspace", () => {
        for (const key of ["aet-eaw-edit.lsp.schema.localPath", "aet-eaw-edit.lsp.source.baseline.localPath"]) {
            assert.equal(settings[key].scope, "machine-overridable", key);
        }
    });

    it("says that the extension does not run in a workspace that is not trusted, and why", () => {
        const trust = manifest.capabilities?.untrustedWorkspaces;
        assert.ok(trust, "the manifest declares no capabilities.untrustedWorkspaces");
        assert.equal(trust.supported, false);
        assert.match(trust.description ?? "", /^%[\w.]+%$/, "the reason is not a key of package.nls.json");
        const reason = texts[trust.description.slice(1, -1)];
        assert.ok(reason && reason.length > 0, "the reason has no text");
    });
});

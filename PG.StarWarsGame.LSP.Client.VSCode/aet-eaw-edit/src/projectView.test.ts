// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ClientSpec } from "./projectClientPlan";
import {
    PROJECT_VIEW_SCHEME,
    parseProjectViewQuery,
    projectViewAddress,
    projectViewSelector,
} from "./projectView";

function project(name: string, directory: string): ClientSpec {
    return {
        key: `${directory}/${name.toLowerCase()}.pgproj`,
        name,
        projectPath: `${directory}/${name.toLowerCase()}.pgproj`,
        workspaceRoot: directory,
        roots: [directory],
        signature: name,
    };
}

const library = project("Context Library", "c:/temp/ctx/lib");
const child = project("Context Child", "c:/temp/ctx/child");
const both = [library, child];
const libraryFile = "c:/temp/ctx/lib/Data/XML/CtxLibUnits.xml";

describe("project view", () => {
    it("shows a file in the project that owns it as the file itself", () => {
        assert.equal(
            projectViewAddress(both, library.key, libraryFile),
            undefined,
        );
    });

    it("shows another project's file in a view named for the project that opens it", () => {
        assert.equal(
            projectViewAddress(both, child.key, libraryFile)?.path,
            "/Context Child/Data/XML/Context Child - CtxLibUnits.xml",
        );
    });

    it("leaves every file of a single project as it is", () => {
        const single: ClientSpec = { ...library, roots: undefined };
        assert.equal(
            projectViewAddress([single], single.key, libraryFile),
            undefined,
        );
    });

    it("leaves a file no project owns as it is", () => {
        assert.equal(
            projectViewAddress(
                both,
                child.key,
                "c:/games/eaw/Data/XML/Units.xml",
            ),
            undefined,
        );
    });

    it("carries the project and the file through a round trip", () => {
        const address = projectViewAddress(both, child.key, libraryFile);
        assert.deepEqual(parseProjectViewQuery(address?.query ?? ""), {
            projectKey: child.key,
            filePath: libraryFile,
        });
    });

    it("reads no target from a query that is not a view's", () => {
        assert.equal(parseProjectViewQuery("object=Star_Destroyer"), undefined);
    });

    it("gives two projects of one name two places", () => {
        const first = project("Mod", "c:/temp/a");
        const second = project("Mod", "c:/temp/b");
        const shared = project("Core", "c:/temp/core");
        const specs = [first, second, shared];
        const file = "c:/temp/core/Data/XML/Core.xml";
        assert.equal(
            projectViewAddress(specs, first.key, file)?.path,
            "/Mod/Data/XML/Mod - Core.xml",
        );
        assert.equal(
            projectViewAddress(specs, second.key, file)?.path,
            "/Mod (2)/Data/XML/Mod - Core.xml",
        );
    });

    it("keeps a separator in a project's name out of the view's path", () => {
        const slashed = project("Thrawn/Revenge", "c:/temp/tr");
        assert.equal(
            projectViewAddress([library, slashed], slashed.key, libraryFile)
                ?.path,
            "/Thrawn-Revenge/Data/XML/Thrawn-Revenge - CtxLibUnits.xml",
        );
    });

    it("selects only the views of its own project", () => {
        const filters = projectViewSelector(both, child.key);
        assert.ok(filters.length > 0);
        assert.ok(filters.every((f) => f.scheme === PROJECT_VIEW_SCHEME));
        assert.ok(
            filters.every((f) => f.pattern?.startsWith("/Context Child/")),
        );
    });

    it("selects no views for a single project", () => {
        const single: ClientSpec = { ...library, roots: undefined };
        assert.deepEqual(projectViewSelector([single], single.key), []);
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A project's own view of a file another project of the window owns.
//
// Each panel evaluates what it shows in its own project: a library's squadron opened from a child
// project's Mod Browser is checked by the child's server, which resolves what the child defines,
// and the same squadron opened from the library is checked by the library's server, which reports
// every error of the library on its own. VS Code holds one document and one set of problems per
// address, so the child's view of the library's file is a document of its own: read-only, served
// from the file, and selected by the child's client alone. Its path names the project first, for
// the breadcrumb and the Problems view, and again in the tab's name; its query carries the project
// and the real file, which is all a tab restored after a reload is handed.
//
// Pure, so it is testable without a VS Code host.

import { isInside, pathKey } from "./pathKey";
import {
    type ClientSpec,
    type DocumentFilter,
    ownerKey,
} from "./projectClientPlan";

/** URI scheme of a project's read-only view of another project's file. */
export const PROJECT_VIEW_SCHEME = "aet-view";

/** The project a view belongs to and the file it shows. */
export interface ProjectViewTarget {
    readonly projectKey: string;
    readonly filePath: string;
}

/** A view's URI path and query; the scheme is {@link PROJECT_VIEW_SCHEME}. */
export interface ProjectViewAddress {
    readonly path: string;
    readonly query: string;
}

/**
 * The view the project `projectKey` shows `filePath` in. Undefined when the project shows the file
 * itself: it owns the file, no project of the window does, or the window runs a single project,
 * whose client takes every file.
 */
export function projectViewAddress(
    specs: readonly ClientSpec[],
    projectKey: string,
    filePath: string,
): ProjectViewAddress | undefined {
    const owner = ownerKey(specs, filePath);
    const viewer = specs.find((spec) => spec.key === projectKey);
    const owning = specs.find((spec) => spec.key === owner);
    if (viewer === undefined || owning === undefined || owning === viewer) {
        return undefined;
    }
    const slashed = filePath.replace(/\\/g, "/");
    const cut = slashed.lastIndexOf("/");
    const directory = slashed.slice(0, cut);
    const fileName = slashed.slice(cut + 1);
    // The file's place in its own project, so the breadcrumb reads as the file's folders.
    const relative = isInside(directory, owning.workspaceRoot)
        ? directory
              .slice(pathKey(owning.workspaceRoot).length)
              .replace(/^\//, "")
        : "";
    const path = [
        "",
        projectViewSegment(specs, viewer),
        ...(relative ? [relative] : []),
        `${displayName(viewer)} - ${fileName}`,
    ].join("/");
    const query = new URLSearchParams({
        project: projectKey,
        file: filePath,
    }).toString();
    return { path, query };
}

/** Reads a view's query back; undefined for a query that is not a view's. */
export function parseProjectViewQuery(
    query: string,
): ProjectViewTarget | undefined {
    const params = new URLSearchParams(query);
    const projectKey = params.get("project");
    const filePath = params.get("file");
    return projectKey === null || filePath === null
        ? undefined
        : { projectKey, filePath };
}

/**
 * The views a project's client takes: its own, by the first segment of their path. None when the
 * window runs a single project, which shows every file itself.
 */
export function projectViewSelector(
    specs: readonly ClientSpec[],
    projectKey: string,
): DocumentFilter[] {
    const viewer = specs.find((spec) => spec.key === projectKey);
    if (viewer === undefined || viewer.roots === undefined) {
        return [];
    }
    const root = `/${projectViewSegment(specs, viewer)}`;
    return [
        { scheme: PROJECT_VIEW_SCHEME, language: "xml", pattern: `${root}/**` },
        { scheme: PROJECT_VIEW_SCHEME, language: "lua", pattern: `${root}/**` },
        {
            scheme: PROJECT_VIEW_SCHEME,
            language: "plaintext",
            pattern: `${root}/**/*.txt`,
        },
    ];
}

/**
 * The first segment of a project's views: its name, numbered from the second project of one name
 * on, so two clients never select one view. A separator or a glob character becomes "-", since the
 * segment is both a path segment and part of the selector's pattern.
 */
function projectViewSegment(
    specs: readonly ClientSpec[],
    viewer: ClientSpec,
): string {
    const segment = (spec: ClientSpec): string =>
        displayName(spec).replace(/[*?[\]{}!]/g, "-");
    const own = segment(viewer);
    const namesakes = specs.filter((spec) => segment(spec) === own);
    const index = namesakes.indexOf(viewer);
    return index <= 0 ? own : `${own} (${index + 1})`;
}

/** A project's name as a view shows it: no separator, and the project file's name when it has none. */
function displayName(spec: ClientSpec): string {
    const name = spec.name.trim() || spec.key.replace(/^.*[\\/]/, "");
    return name.replace(/[\\/]/g, "-");
}

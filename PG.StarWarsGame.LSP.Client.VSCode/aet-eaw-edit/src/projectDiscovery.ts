// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

/**
 * Which projects a workspace holds, and which of them owns a given file (#228).
 *
 * One language server runs per open project, so the extension has to know the projects before it
 * starts anything. This module is the whole of that decision and has no `vscode` import: the
 * extension globs the folders for project files and hands the paths in, and gets back the set of
 * projects to start, each with the directories its server owns.
 *
 * The rules:
 * - An open project is a `.pgproj` under any workspace folder. Its identity is its path compared
 *   without regard to separator or case, so one file reached through two folders is one project.
 * - Projects come in the window's folder order, each counted under the deepest folder that holds it
 *   (#486): a first folder holding the others does not pull their projects into its own order.
 *   Within one folder they come as the folder tree lists them, a project before the projects in its
 *   subfolders.
 * - A project file inside another open project's directory is that project's dependency, not a
 *   project of its own, when the outer project references it or it lies inside one of the outer
 *   project's declared directories: the outer project's server indexes those files already, and two
 *   servers publishing for one file would show every finding twice. Otherwise it is a project of
 *   its own - a monorepo keeps its library's project file at the root and its mods in subfolders
 *   (#364) - and the outer project's server serves nothing inside its directory.
 * - A dependency under no folder - reached only through `projectReferences` - is assigned to the
 *   first open project that references it, in folder order, and to no other.
 * - A file under no project's directories belongs to no server.
 *
 * Paths come out forward-slashed. Comparisons fold case, as the server's own project resolution
 * does.
 */

// The ES module build: the package's default entry is a UMD wrapper whose dynamic requires esbuild
// cannot follow, so a bundle built from it fails at load with "Cannot find module './impl/format'".
import { parse, type ParseError } from "jsonc-parser/lib/esm/main";

import { isInside, pathKey } from "./pathKey";

/** What the extension found, and how to read a project file it names. */
export interface DiscoveryInput {
    /** The workspace folders, in the order the window lists them. */
    folders: readonly string[];
    /** Every `.pgproj` found under the folders, in any order and possibly more than once. */
    projectFiles: readonly string[];
    /** A project file's text, or undefined when it cannot be read. */
    read: (path: string) => string | undefined;
}

/** One project that gets a server of its own. */
export interface DiscoveredProject {
    /** The project file, forward-slashed. */
    path: string;
    /** The project's name, or the file's stem when the file names none or cannot be read. */
    name: string;
    /** The directory holding the project file. */
    directory: string;
    /** The directories the project file declares, resolved against {@link directory}. */
    directories: string[];
    /** The project files it references, transitively, dependencies first; itself excluded. */
    closure: string[];
    /** The dependencies under no folder that this project's server owns. */
    libraries: string[];
    /** The directories whose files this project's server owns. */
    roots: string[];
    /** The directories of other open projects inside {@link roots}; the server serves nothing in them. */
    excluded: string[];
}

/** The workspace's projects, and who owns what. */
export interface Discovery {
    /** The projects to start, in folder order, then in folder-tree order within a folder. */
    projects: DiscoveredProject[];
    /** Project files served as a dependency of the open project whose directory holds them. */
    nested: string[];
    /** Folders that hold no project file and lie inside no project. */
    foldersWithoutProject: string[];
    /** Project files that could not be read or parsed; their projects start, the server says why. */
    unreadable: string[];
    /** The project whose server owns a file, or undefined when none does. */
    ownerOf: (path: string) => DiscoveredProject | undefined;
}

interface ProjectFile {
    name?: string;
    directories: string[];
    references: string[];
    readable: boolean;
}

export function discoverProjects(input: DiscoveryInput): Discovery {
    const folders = input.folders.map(normalize);
    const files = new Map<string, ProjectFile | undefined>();
    const load = (path: string): ProjectFile | undefined => {
        const key = pathKey(path);
        if (!files.has(key)) {
            files.set(key, readProjectFile(input.read(path)));
        }
        return files.get(key);
    };

    // The deepest folder holding a project file decides its place, then the folder tree within that
    // folder: discovery order decides who owns a shared dependency, so it has to be the same on
    // every start.
    const folderOf = (path: string): number => {
        let index = -1;
        folders.forEach((folder, i) => {
            if (
                isInside(path, folder) &&
                (index < 0 ||
                    pathKey(folder).length > pathKey(folders[index]).length)
            ) {
                index = i;
            }
        });
        return index;
    };
    const candidates: string[] = [];
    const seen = new Set<string>();
    const ordered = input.projectFiles
        .map(normalize)
        .map((path) => ({ path, folder: folderOf(path) }))
        .filter((p) => p.folder >= 0)
        .sort(
            (a, b) =>
                a.folder - b.folder ||
                treeOrder(a.path, b.path) ||
                a.path.localeCompare(b.path),
        );
    for (const { path } of ordered) {
        if (!seen.has(pathKey(path))) {
            seen.add(pathKey(path));
            candidates.push(path);
        }
    }

    const closures = new Map<string, string[]>();
    const closure = (path: string): string[] => {
        const key = pathKey(path);
        if (!closures.has(key)) {
            closures.set(key, closureOf(path, load));
        }
        return closures.get(key)!;
    };
    const declared = (path: string): string[] =>
        load(path)?.directories.map((d) => resolve(dirname(path), d)) ?? [];
    // The outer project already indexes the inner one's files: as a referenced dependency, or
    // because they lie in a directory it declares. Anything else inside it is a project of its own.
    const swallows = (outer: string, inner: string): boolean =>
        outer !== inner &&
        isInside(dirname(inner), dirname(outer)) &&
        pathKey(dirname(inner)) !== pathKey(dirname(outer)) &&
        (closure(outer).some((d) => pathKey(d) === pathKey(inner)) ||
            declared(outer).some((d) => isInside(dirname(inner), d)));
    const nested = candidates.filter((p) =>
        candidates.some((outer) => swallows(outer, p)),
    );
    const open = candidates.filter((p) => !nested.includes(p));

    const unreadable: string[] = [];
    const projects = open.map((path): DiscoveredProject => {
        const file = load(path);
        if (!file?.readable) {
            unreadable.push(path);
        }
        const directory = dirname(path);
        return {
            path,
            name: file?.name ?? stem(path),
            directory,
            directories:
                file?.directories.map((d) => resolve(directory, d)) ?? [],
            closure: closure(path),
            libraries: [],
            roots: [],
            excluded: [],
        };
    });

    const openKeys = new Set(open.map(pathKey));
    const underFolder = (path: string) =>
        folders.some((f) => isInside(path, f));
    const assigned = new Set<string>();
    // A declared directory inside another open project's directory stays that project's: two
    // servers must never own one file.
    const openDirectories = projects.map((p) => p.directory);
    for (const project of projects) {
        const others = openDirectories.filter((d) => d !== project.directory);
        project.roots = rootsOf(project.directory, project.directories, others);
        for (const dependency of project.closure) {
            const key = pathKey(dependency);
            if (
                openKeys.has(key) ||
                assigned.has(key) ||
                underFolder(dependency)
            ) {
                continue;
            }
            assigned.add(key);
            const file = load(dependency);
            const directory = dirname(dependency);
            project.libraries.push(dependency);
            project.roots.push(
                ...rootsOf(
                    directory,
                    file?.directories.map((d) => resolve(directory, d)) ?? [],
                    openDirectories,
                ),
            );
        }
    }
    // Another open project's directory inside a root is that project's: the server owning the root
    // serves and watches nothing in it, so one file never has two servers.
    for (const project of projects) {
        project.excluded = openDirectories.filter(
            (d) =>
                pathKey(d) !== pathKey(project.directory) &&
                project.roots.some((root) => isInside(d, root)),
        );
    }

    const foldersWithoutProject = folders.filter(
        (folder) =>
            !candidates.some((p) => isInside(p, folder)) &&
            !projects.some((project) =>
                project.roots.some((root) => isInside(folder, root)),
            ),
    );

    const ownerOf = (path: string): DiscoveredProject | undefined => {
        const target = normalize(path);
        let owner: DiscoveredProject | undefined;
        let longest = -1;
        for (const project of projects) {
            for (const root of project.roots) {
                if (isInside(target, root) && root.length > longest) {
                    owner = project;
                    longest = root.length;
                }
            }
        }
        return owner;
    };

    return { projects, nested, foldersWithoutProject, unreadable, ownerOf };
}

/** The project files a project references, transitively, dependencies first; cycles broken. */
function closureOf(
    root: string,
    load: (path: string) => ProjectFile | undefined,
): string[] {
    const ordered: string[] = [];
    const emitted = new Set<string>();
    const onStack = new Set<string>();

    const visit = (path: string) => {
        const key = pathKey(path);
        if (emitted.has(key) || onStack.has(key)) {
            return;
        }
        const file = load(path);
        if (path !== root && !file?.readable) {
            return;
        }
        onStack.add(key);
        for (const reference of file?.references ?? []) {
            visit(resolve(dirname(path), reference));
        }
        onStack.delete(key);
        emitted.add(key);
        ordered.push(path);
    };

    visit(root);
    return ordered.filter((p) => pathKey(p) !== pathKey(root));
}

/**
 * Two project files in the order a folder tree lists them: directory by directory, a directory's own
 * file before anything in its subdirectories. Case folds, as everywhere a path is compared.
 */
function treeOrder(a: string, b: string): number {
    const left = pathKey(dirname(a)).split("/");
    const right = pathKey(dirname(b)).split("/");
    for (let i = 0; i < Math.min(left.length, right.length); i++) {
        if (left[i] !== right[i]) {
            return left[i].localeCompare(right[i]);
        }
    }
    return left.length - right.length || pathKey(a).localeCompare(pathKey(b));
}

/** A project's directory, plus each declared directory that lies outside it. */
function rootsOf(
    directory: string,
    directories: string[],
    taken: readonly string[],
): string[] {
    const roots = [directory];
    for (const declared of directories) {
        if (
            !roots.some((r) => isInside(declared, r)) &&
            !taken.some((t) => isInside(declared, t))
        ) {
            roots.push(declared);
        }
    }
    return roots;
}

/** The parts of a project file discovery needs; `readable` false when it does not parse. */
function readProjectFile(text: string | undefined): ProjectFile {
    const unreadable: ProjectFile = {
        directories: [],
        references: [],
        readable: false,
    };
    if (text === undefined) {
        return unreadable;
    }

    const errors: ParseError[] = [];
    const json: unknown = parse(text, errors, {
        allowTrailingComma: true,
        disallowComments: false,
    });
    if (errors.length > 0 || typeof json !== "object" || json === null) {
        return unreadable;
    }

    const doc = json as {
        name?: unknown;
        directories?: Record<string, unknown>;
        localisation?: { directory?: unknown };
        projectReferences?: unknown;
    };
    const directories: string[] = [];
    for (const value of Object.values(doc.directories ?? {})) {
        if (Array.isArray(value)) {
            for (const entry of value) {
                if (typeof entry === "string" && !directories.includes(entry)) {
                    directories.push(entry);
                }
            }
        }
    }
    if (typeof doc.localisation?.directory === "string") {
        directories.push(doc.localisation.directory);
    }

    const references = Array.isArray(doc.projectReferences)
        ? doc.projectReferences
              .map((r: unknown) => (r as { path?: unknown })?.path)
              .filter((p): p is string => typeof p === "string")
        : [];

    return {
        name:
            typeof doc.name === "string" && doc.name.trim() !== ""
                ? doc.name
                : undefined,
        directories,
        references,
        readable: true,
    };
}

function normalize(path: string): string {
    const slashed = path.replace(/\\/g, "/");
    return slashed.length > 1 &&
        slashed.endsWith("/") &&
        !/^[A-Za-z]:\/$/.test(slashed)
        ? slashed.slice(0, -1)
        : slashed;
}

function dirname(path: string): string {
    const index = path.lastIndexOf("/");
    return index < 0 ? "" : path.slice(0, index);
}

function stem(path: string): string {
    const file = path.slice(path.lastIndexOf("/") + 1);
    const dot = file.lastIndexOf(".");
    return dot > 0 ? file.slice(0, dot) : file;
}

/**
 * A reference or a declared directory resolved against a project's directory. An absolute path is
 * kept; `.` and `..` fold, and a `..` at the top - the drive or the root - is dropped.
 */
function resolve(directory: string, candidate: string): string {
    const path = normalize(candidate);
    if (path.startsWith("/") || /^[A-Za-z]:/.test(path)) {
        return path;
    }

    const segments = directory.split("/").filter((s) => s !== "");
    const prefix = directory.startsWith("/") ? "/" : "";
    for (const segment of path.split("/")) {
        if (segment === "" || segment === ".") {
            continue;
        } else if (segment === "..") {
            if (segments.length > 1) {
                segments.pop();
            }
        } else {
            segments.push(segment);
        }
    }
    return prefix + segments.join("/");
}

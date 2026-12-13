// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Which localisation files are one logical file in several languages. Pure: no `vscode` import, so the unit
// harness covers it.

import { pathKey, samePath } from "../pathKey";
import { LOC_CATEGORY, type LocProjectInfo } from "../protocol";

/** One file as the Localisation outline lists it: a file, or the language siblings of one logical file. */
export interface LogicalFile {
    /** What it is listed as: the file's name, a set's without its language. */
    label: string;
    /** The file it is opened by: of a set, the first one listed. */
    filePath: string;
    projectName: string;
}

/**
 * A project's text files, or its credits files, as the Localisation outline lists them (#386): the
 * language siblings of a text file once, the highest project's first. A credits file is always itself -
 * two of them have no table in common - and so is a set of one.
 */
export function logicalFiles(
    projects: readonly LocProjectInfo[],
    category: string,
): LogicalFile[] {
    const credits = category === LOC_CATEGORY.credits;
    const sets = new Map<
        string,
        { first: LocProjectInfo; setLabel: string | null; members: number }
    >();
    for (const project of projects) {
        if ((project.category === LOC_CATEGORY.credits) !== credits) {
            continue;
        }
        const name = credits ? null : siblingName(project);
        const key =
            name === null
                ? pathKey(project.filePath)
                : [
                      project.rank,
                      project.projectName,
                      name.directory,
                      name.setLabel,
                  ].join("\n");
        const known = sets.get(key);
        if (known) {
            known.members++;
        } else {
            sets.set(key, {
                first: project,
                setLabel: name?.setLabel ?? null,
                members: 1,
            });
        }
    }
    return [...sets.values()]
        .sort((a, b) => b.first.rank - a.first.rank)
        .map((set) => ({
            label:
                set.members > 1 && set.setLabel !== null
                    ? set.setLabel
                    : set.first.label,
            filePath: set.first.filePath,
            projectName: set.first.projectName,
        }));
}

/**
 * A file's name with its language taken out of it, split from the folder it sits in.
 *
 * Two things are wanted here - whether two files belong together, and what to call the set - and
 * they used to be packed into one string with a separator. The separator had to be a character no
 * path could contain, which meant a literal NUL byte in the source, and that makes the file binary
 * to git, grep and every editor. Returning the parts is simpler and cannot be mis-split by a folder
 * whose name happens to contain the separator.
 */
interface SiblingName {
    directory: string;
    /** The file name without its language suffix, e.g. `mastertextfile.properties`. */
    setLabel: string;
}

/**
 * The other files of the same logical project: the server's rule for the files it lists as one set, which
 * a credits file follows too - each opens alone, and an empty one can be started from a sibling.
 *
 * Empty for a file that names no language (CSV, XML), which carries every language itself and has
 * no siblings by construction.
 */
export function siblingsOf(
    project: LocProjectInfo,
    projects: readonly LocProjectInfo[],
): LocProjectInfo[] {
    const name = siblingName(project);
    if (name === null) {
        return [];
    }

    return projects.filter((other) => {
        if (samePath(other.filePath, project.filePath)) {
            return false;
        }

        const otherName = siblingName(other);
        return (
            otherName !== null &&
            otherName.directory === name.directory &&
            otherName.setLabel === name.setLabel
        );
    });
}

/** Null for a file that names no language, which therefore has no siblings. */
function siblingName(project: LocProjectInfo): SiblingName | null {
    const language = project.language;
    if (!language) {
        return null;
    }

    const separator = Math.max(
        project.filePath.lastIndexOf("/"),
        project.filePath.lastIndexOf("\\"),
    );
    const directory = separator < 0 ? "" : project.filePath.slice(0, separator);

    const suffix = `_${language}`;
    const dot = project.label.lastIndexOf(".");
    const stem = dot < 0 ? project.label : project.label.slice(0, dot);
    const extension = dot < 0 ? "" : project.label.slice(dot);

    // Case-insensitively, since the engine reads names either way and older files are PascalCase.
    const withoutLanguage = stem.toLowerCase().endsWith(suffix.toLowerCase())
        ? stem.slice(0, stem.length - suffix.length)
        : stem;

    return {
        directory: pathKey(directory),
        setLabel: `${withoutLanguage.toLowerCase()}${extension.toLowerCase()}`,
    };
}

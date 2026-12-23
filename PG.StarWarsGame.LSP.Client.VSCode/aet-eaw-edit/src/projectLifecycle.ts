// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What a project's start leaves behind, and how its stop takes it away: the parts of the language
// client's life that do not need the editor, so they can be held to by a test.

/** Anything a project holds that has to be let go of when it stops. */
export interface Releasable {
    dispose(): void;
}

/** What a project owns: what its stop disposes. */
export interface Owning {
    owned: Releasable[];
    dependencyWatchers: Releasable[];
}

/**
 * Watchers for the files the server reacts to on disk, owned by the project. Handed to the
 * extension's lifetime instead, every restart left the last start's watchers running.
 */
export function ownFileWatchers<W extends Releasable>(
    project: Owning,
    globs: readonly string[],
    create: (glob: string) => W,
): W[] {
    const watchers = globs.map(create);
    project.owned.push(...watchers);
    return watchers;
}

/**
 * Stops a project and lets go of everything it owns, the latter whether or not the stop succeeded:
 * a stop that times out still has to free the watchers and channels.
 */
export async function releaseProject(
    project: Owning,
    stop: () => Promise<unknown>,
): Promise<void> {
    for (const watcher of project.dependencyWatchers) {
        watcher.dispose();
    }
    project.dependencyWatchers = [];
    try {
        await stop();
    } finally {
        for (const owned of project.owned) {
            owned.dispose();
        }
        project.owned = [];
    }
}

/** What the loading phases tell the project as they run. */
export interface PhaseRun<P> {
    /** Whether the project still runs the client the phases were started for. */
    stillCurrent(): boolean;
    begin(phase: P): void;
    failed(phase: P, error: unknown): void;
}

/**
 * Runs the loading phases in order, asking before each whether the project still runs: a stop or a
 * restart during a phase stays what it is. Each phase used to set the state back to loading, so a
 * stop was overwritten before the check after the last phase could see it.
 *
 * @returns Whether every phase ran and the project still runs.
 */
export async function runPhases<P>(
    phases: readonly (readonly [P, () => Promise<void> | undefined])[],
    run: PhaseRun<P>,
): Promise<boolean> {
    for (const [phase, load] of phases) {
        if (!run.stillCurrent()) {
            return false;
        }
        run.begin(phase);
        try {
            await load();
        } catch (error) {
            run.failed(phase, error);
        }
    }
    return run.stillCurrent();
}

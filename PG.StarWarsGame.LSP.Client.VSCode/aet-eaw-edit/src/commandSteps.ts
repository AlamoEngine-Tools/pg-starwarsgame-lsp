// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The steps most commands open with: the project and its running server, the name of the object to
// show, and a list to choose from that also takes what was typed. Free of the VS Code API at run time,
// so the tests drive them with stand-ins.

import * as l10n from "@vscode/l10n";
import type * as vscode from "vscode";

import { sentence } from "./shared/messageText";

/**
 * The project a command acts on with its gateway. Null when no project was picked, and when its
 * server is not running - which the gateway has said.
 */
export function runningProject<G extends { requireRunning(): boolean }>(
    projectKey: string | null,
    gatewayFor: (key: string) => G,
): { projectKey: string; lsp: G } | null {
    if (projectKey === null) {
        return null;
    }
    const lsp = gatewayFor(projectKey);
    return lsp.requireRunning() ? { projectKey, lsp } : null;
}

/** The object a command shows: the name given, else the one typed. Null when neither names one. */
export async function askObjectName(
    given: string | undefined,
    ask: (options: vscode.InputBoxOptions) => Thenable<string | undefined>,
    title: string,
    prompt: string,
): Promise<string | null> {
    const name =
        given?.trim() ||
        (
            await ask({
                title,
                prompt,
                validateInput: (v) =>
                    v?.trim()
                        ? null
                        : sentence(l10n.t("Object name is required.")),
            })
        )?.trim();
    return name || null;
}

/** A quick pick as far as {@link pickOrTyped} drives it. */
export interface PickBox<T> {
    title: string | undefined;
    placeholder: string | undefined;
    matchOnDescription: boolean;
    items: readonly T[];
    readonly activeItems: readonly T[];
    readonly value: string;
    onDidAccept(listener: () => void): unknown;
    onDidHide(listener: () => void): unknown;
    show(): void;
    hide(): void;
    dispose(): void;
}

/**
 * Asks with a list that also takes what was typed: the list is the server's catalogue, and a file
 * saved a moment ago may not be in it yet. `answer` makes the result of the row in front, or of the
 * text when no row is. Null when the list is dismissed.
 */
export async function pickOrTyped<T, R>(
    pick: PickBox<T>,
    shown: { title: string; placeholder: string; items: readonly T[] },
    answer: (active: T | undefined, typed: string) => R | null,
): Promise<R | null> {
    pick.title = shown.title;
    pick.placeholder = shown.placeholder;
    pick.matchOnDescription = true;
    pick.items = shown.items;
    try {
        return await new Promise<R | null>((resolve) => {
            pick.onDidAccept(() => {
                resolve(answer(pick.activeItems[0], pick.value));
                pick.hide();
            });
            pick.onDidHide(() => resolve(null));
            pick.show();
        });
    } finally {
        pick.dispose();
    }
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The VS Code side of a project's view of another project's file (projectView.ts): the view as a
// Uri, the converters that hand the project's server the real file, and the read-only text.

import * as vscode from "vscode";
import { samePath } from "./pathKey";
import type { ClientSpec } from "./projectClientPlan";
import {
    PROJECT_VIEW_SCHEME,
    parseProjectViewQuery,
    projectViewAddress,
} from "./projectView";

/**
 * Where the project `projectKey` shows `uri`: its view of the file, or `uri` itself. A view of that
 * file already open is the one, whatever spelling of the path reached it - problems published under
 * another spelling would otherwise go to a document nobody sees, and the open view would read clean.
 */
export function inProject(
    specs: readonly ClientSpec[],
    projectKey: string,
    uri: vscode.Uri,
): vscode.Uri {
    if (uri.scheme !== "file") {
        return uri;
    }
    const address = projectViewAddress(specs, projectKey, uri.fsPath);
    if (address === undefined) {
        return uri;
    }
    return (
        openView(projectKey, uri.fsPath) ??
        vscode.Uri.from({
            scheme: PROJECT_VIEW_SCHEME,
            path: address.path,
            query: address.query,
        })
    );
}

/** The open view of `filePath` that belongs to the project `projectKey`, if one is open. */
function openView(
    projectKey: string,
    filePath: string,
): vscode.Uri | undefined {
    for (const document of vscode.workspace.textDocuments) {
        if (document.uri.scheme !== PROJECT_VIEW_SCHEME) {
            continue;
        }
        const target = parseProjectViewQuery(document.uri.query);
        if (
            target?.projectKey === projectKey &&
            samePath(target.filePath, filePath)
        ) {
            return document.uri;
        }
    }
    return undefined;
}

/** The real file behind a view; undefined for any other address. */
export function viewedFile(uri: vscode.Uri): vscode.Uri | undefined {
    if (uri.scheme !== PROJECT_VIEW_SCHEME) {
        return undefined;
    }
    const target = parseProjectViewQuery(uri.query);
    return target === undefined ? undefined : vscode.Uri.file(target.filePath);
}

/** The key of the project a view belongs to; undefined for any other address. */
export function viewProject(uri: vscode.Uri): string | undefined {
    return uri.scheme === PROJECT_VIEW_SCHEME
        ? parseProjectViewQuery(uri.query)?.projectKey
        : undefined;
}

/**
 * A project client's URI converters. A view goes to the server as its real file, so the server
 * checks it as it checks any file of a dependency; a file another project owns comes back as this
 * project's view, so its problems, hovers and definitions stay in this project.
 */
export function projectViewConverters(
    projectKey: string,
    specs: () => readonly ClientSpec[],
): {
    code2Protocol: (uri: vscode.Uri) => string;
    protocol2Code: (value: string) => vscode.Uri;
} {
    return {
        code2Protocol: (uri) => (viewedFile(uri) ?? uri).toString(),
        protocol2Code: (value) =>
            inProject(specs(), projectKey, vscode.Uri.parse(value)),
    };
}

/** Serves a view: the file's text on disk, read-only, served again when the file changes. */
export class ProjectViewContentProvider
    implements vscode.TextDocumentContentProvider, vscode.Disposable
{
    private readonly _onDidChange = new vscode.EventEmitter<vscode.Uri>();
    readonly onDidChange = this._onDidChange.event;
    private readonly _watchers = new Map<string, vscode.Disposable>();
    private readonly _closing = vscode.workspace.onDidCloseTextDocument(
        (document) => {
            const key = document.uri.toString();
            this._watchers.get(key)?.dispose();
            this._watchers.delete(key);
        },
    );

    async provideTextDocumentContent(uri: vscode.Uri): Promise<string> {
        const file = viewedFile(uri);
        if (file === undefined) {
            return "";
        }
        this.watch(uri, file);
        try {
            const bytes = await vscode.workspace.fs.readFile(file);
            return await vscode.workspace.decode(bytes, { uri: file });
        } catch (e) {
            // The document is the only place the reader looks, so the failure is written into it.
            return `<!-- ${vscode.l10n.t(
                "EaWEdit: Failed to read '{0}' - {1}",
                file.fsPath,
                e instanceof Error ? e.message : String(e),
            )} -->`;
        }
    }

    dispose(): void {
        for (const watcher of this._watchers.values()) {
            watcher.dispose();
        }
        this._watchers.clear();
        this._closing.dispose();
        this._onDidChange.dispose();
    }

    /** Serves the view again whenever its file is saved or written, once per open view. */
    private watch(uri: vscode.Uri, file: vscode.Uri): void {
        const key = uri.toString();
        if (this._watchers.has(key)) {
            return;
        }
        const name = file.path.slice(file.path.lastIndexOf("/") + 1);
        const watcher = vscode.workspace.createFileSystemWatcher(
            new vscode.RelativePattern(vscode.Uri.joinPath(file, ".."), name),
        );
        const refresh = (): void => this._onDidChange.fire(uri);
        this._watchers.set(
            key,
            vscode.Disposable.from(
                watcher,
                watcher.onDidChange(refresh),
                watcher.onDidCreate(refresh),
            ),
        );
    }
}

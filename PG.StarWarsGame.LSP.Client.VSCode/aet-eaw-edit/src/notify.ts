// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The one way to a notification. It takes a `MessageText` and nothing else, so a text that was not
// written as a message does not compile here, however many variables it went through. The lint fails
// a call of VS Code's own functions anywhere else.

import * as vscode from "vscode";

import type { MessageText } from "./shared/messageText";

/** How a notification is shown: as a dialog, with the sentences beneath its question. */
export interface NotifyOptions {
    modal?: boolean;
    detail?: MessageText;
}

/** Shows a message with its buttons, and answers with the one pressed. */
export interface Notify {
    (message: MessageText, ...buttons: string[]): Thenable<string | undefined>;
    (
        message: MessageText,
        options: NotifyOptions,
        ...buttons: string[]
    ): Thenable<string | undefined>;
}

type Show = (
    message: string,
    ...rest: (NotifyOptions | string)[]
) => Thenable<string | undefined>;

export const notifyInfo: Notify = (message, ...rest) =>
    (vscode.window.showInformationMessage as Show)(message, ...rest);

export const notifyWarning: Notify = (message, ...rest) =>
    (vscode.window.showWarningMessage as Show)(message, ...rest);

export const notifyError: Notify = (message, ...rest) =>
    (vscode.window.showErrorMessage as Show)(message, ...rest);

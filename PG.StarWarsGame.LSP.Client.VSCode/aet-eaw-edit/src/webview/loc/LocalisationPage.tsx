// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The localisation grid as a page of the Mod Browser (#384): a Localisation list's files, opened as
// the table the standalone editor shows them as. The page asks the host to open its files, learns
// which of the two editors they get, and gives that editor a channel of its own, so the grid and
// the browser around it share one webview without hearing each other.

import * as l10n from "@vscode/l10n";
import { useEffect, useMemo, useState } from "react";

import { LOC_CATEGORY } from "../../protocol";
import type {
    ModBrowserToHost,
    ModBrowserToWebview,
} from "../../protocol/panels/modBrowser";
import { CreditsEditor } from "../creditsEditorView";
import { poster, transport, useHostMessages } from "../shared/vscodeApi";
import { TranslationEditor } from "../translationEditorView";
import { pageChannel } from "./pageChannel";
import { LocChannelContext } from "./useLocPanel";

const post = poster<ModBrowserToHost>();

/** What the host said about a page it was asked to open. */
interface Opened {
    page: string;
    category: string | null;
    error: string | null;
}

export function LocalisationPage({
    page,
    files,
    label,
}: {
    /** The page's key, which names it to the host. */
    page: string;
    /** The page's files, in the order their languages take as columns. */
    files: readonly string[];
    label: string;
}): React.JSX.Element {
    const [opened, setOpened] = useState<Opened | null>(null);
    const channel = useMemo(() => pageChannel(transport, page), [page]);

    useHostMessages<ModBrowserToWebview>((message) => {
        if (message.type === "localisationOpened" && message.page === page) {
            setOpened({
                page,
                category: message.category,
                error: message.error ?? null,
            });
        }
    });

    // The list is re-read whenever the index changes and hands over a new array each time; the
    // page is opened again only when the files themselves differ.
    const fileKey = files.join("\n");
    useEffect(() => {
        setOpened(null);
        post({
            type: "openLocalisation",
            page,
            files: fileKey === "" ? [] : fileKey.split("\n"),
            label,
        });
        // Leaving the page is closing its editor: the host offers to save what is still staged.
        return () => post({ type: "closeLocalisation", page });
    }, [page, fileKey, label]);

    if (opened === null || opened.page !== page) {
        return <div className="empty">{l10n.t("Loading...")}</div>;
    }
    if (opened.category === null) {
        return (
            <div className="empty">
                {opened.error ?? l10n.t("The file could not be opened")}
            </div>
        );
    }
    return (
        <LocChannelContext.Provider value={channel}>
            {opened.category === LOC_CATEGORY.credits ? (
                <CreditsEditor key={page} />
            ) : (
                <TranslationEditor key={page} />
            )}
        </LocChannelContext.Provider>
    );
}

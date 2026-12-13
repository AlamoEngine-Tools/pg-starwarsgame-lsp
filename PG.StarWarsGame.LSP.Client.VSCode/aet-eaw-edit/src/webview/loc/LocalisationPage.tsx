// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The localisation grid as a page of the Mod Browser (#384): a Localisation list's files, opened as
// the table the standalone editor shows them as. The page asks the host to open its files, learns
// which of the two editors they get, and gives that editor a channel of its own, so the grid and
// the browser around it share one webview without hearing each other.

import * as l10n from "@vscode/l10n";
import { useEffect, useMemo, useRef, useState } from "react";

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
    language,
}: {
    /** The page's key, which names it to the host. */
    page: string;
    /** The page's files, in the order their languages take as columns. */
    files: readonly string[];
    label: string;
    /** The language to show alone: the one the file was opened beneath. None shows them all. */
    language: string | null;
}): React.JSX.Element {
    const [opened, setOpened] = useState<Opened | null>(null);
    const channel = useMemo(() => pageChannel(transport, page), [page]);
    // The language is no reason to open the page again: a change of it re-aims the grid that is
    // open, which keeps what is staged in it. So the opening reads it from here.
    const wanted = useRef(language);
    wanted.current = language;
    const aimed = useRef(language);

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
        aimed.current = wanted.current;
        post({
            type: "openLocalisation",
            page,
            files: fileKey === "" ? [] : fileKey.split("\n"),
            label,
            language: wanted.current,
        });
        // Leaving the page is closing its editor: the host offers to save what is still staged.
        return () => post({ type: "closeLocalisation", page });
    }, [page, fileKey, label]);
    useEffect(() => {
        if (aimed.current !== language) {
            aimed.current = language;
            post({ type: "focusLocalisation", page, language });
        }
    }, [page, language]);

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

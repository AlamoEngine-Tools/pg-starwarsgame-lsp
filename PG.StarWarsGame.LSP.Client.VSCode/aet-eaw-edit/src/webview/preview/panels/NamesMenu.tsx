// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The menu of a tree row whose name can be copied: a row of the model tree, and an effect's row of the
// Effect groups tree.
//
// A value is copied by an entry of the row's menu, never by selecting the text the row shows: its
// name, and for a row that is one of several selected the names of them all - see `namesToCopy`.

import * as l10n from "@vscode/l10n";

import { menuAction, RowMenuFrame } from "../../shared/RowMenu";

/** Where a row's menu was opened, and what it copies. */
export interface NamesMenuState {
    x: number;
    y: number;
    name: string;
    selection: string | null;
}

export function NamesMenu({
    menu,
    onClose,
}: {
    menu: NamesMenuState | null;
    onClose: () => void;
}): React.JSX.Element | null {
    if (menu === null) {
        return null;
    }

    const copy = (text: string): void => {
        void navigator.clipboard.writeText(text);
    };

    return (
        <RowMenuFrame
            x={menu.x}
            y={menu.y}
            anchorKey=""
            onClose={onClose}
            focusFirst
        >
            <button
                type="button"
                role="menuitem"
                onClick={menuAction(() => copy(menu.name), onClose)}
            >
                {l10n.t("Copy name")}
            </button>
            {menu.selection !== null && (
                <button
                    type="button"
                    role="menuitem"
                    onClick={menuAction(
                        () => copy(menu.selection ?? ""),
                        onClose,
                    )}
                >
                    {l10n.t("Copy names of the selection")}
                </button>
            )}
        </RowMenuFrame>
    );
}

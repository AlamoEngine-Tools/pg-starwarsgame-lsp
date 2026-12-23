// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { LocFileActions, type LocFileActionsProps } from "./LocFileActions";
import { ReadOnlyContext } from "./readOnly";

const noop = (): void => undefined;

/** A two-language file that can take a third, with the game's text to fill from. */
const file: LocFileActionsProps = {
    languages: ["ENGLISH", "GERMAN"],
    canAddLanguage: true,
    addLanguageCreatesFile: false,
    supportedLanguages: ["ENGLISH", "GERMAN", "FRENCH"],
    rowCount: 3,
    onAddLanguage: noop,
    onCopyLanguage: noop,
    copyLanguageCount: () => 1,
    onFillFromBaseline: noop,
    baselineFillCount: () => 1,
    emptyCellCount: () => 1,
    onConvertFormat: noop,
    onExportDat: noop,
};

/** Every button drawn: what it says, and whether it can be pressed. */
function buttons(html: string): { title: string; disabled: boolean }[] {
    return [...html.matchAll(/<button\b[^>]*>/g)].map(([tag]) => ({
        title: /\btitle="([^"]*)"/.exec(tag)?.[1] ?? "",
        disabled: /\sdisabled(=""|\s|>)/.test(tag),
    }));
}

function render(
    props: LocFileActionsProps,
    readOnly: string | null = null,
): { title: string; disabled: boolean }[] {
    return buttons(
        renderToStaticMarkup(
            <ReadOnlyContext.Provider value={readOnly}>
                <LocFileActions {...props} />
            </ReadOnlyContext.Provider>,
        ),
    );
}

/**
 * What a localisation page does to its file as a whole - another language, text filled in, another
 * format, the files the game loads - is the page's, so it stands in the page toolbar as glyph
 * buttons (#384). It used to be four tiles in the dock, which is for inventories.
 */
describe("a localisation file's actions", () => {
    it("are four buttons of the page toolbar, in one order", () => {
        const drawn = render(file);

        assert.deepEqual(
            drawn.map((b) => b.title.split(" - ")[0]),
            ["Add language", "Fill language", "Convert", "Export DAT"],
        );
        assert.ok(drawn.every((b) => !b.disabled));
    });

    it("draw no dock section and no tile", () => {
        const html = renderToStaticMarkup(<LocFileActions {...file} />);

        assert.doesNotMatch(html, /dock-section|dock-tile|tile-grid/);
    });

    // A control with nothing to act on stays in its spot, disabled, and says why: left out, the
    // buttons after it would move, and the reader would not learn the action exists.
    it("keep an action the file cannot take, disabled and saying why", () => {
        const drawn = render({
            ...file,
            canAddLanguage: false,
            addLanguageCreatesFile: false,
            onCopyLanguage: undefined,
            onFillFromBaseline: undefined,
        });

        assert.deepEqual(
            drawn.map((b) => [b.title.split(" - ")[0], b.disabled]),
            [
                ["Add language", true],
                ["Fill language", true],
                ["Convert", false],
                ["Export DAT", false],
            ],
        );
        assert.match(drawn[0].title, /^Add language - .+/);
        assert.match(drawn[1].title, /^Fill language - .+/);
    });

    // Convert and Export leave the file as it is: they are how a file that is not edited becomes
    // one that is, and how its build output is written.
    it("disable what would change a file that is not edited, with the reason", () => {
        const drawn = render(file, "Convert to CSV or XML to edit");

        assert.deepEqual(drawn, [
            {
                title: "Add language - Convert to CSV or XML to edit",
                disabled: true,
            },
            {
                title: "Fill language - Convert to CSV or XML to edit",
                disabled: true,
            },
            { title: drawn[2].title, disabled: false },
            { title: drawn[3].title, disabled: false },
        ]);
    });
});

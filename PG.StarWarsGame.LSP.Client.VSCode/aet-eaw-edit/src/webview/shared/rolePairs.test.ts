// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { parseColour } from "./contrast";
import {
    type CapturedTheme,
    capturedColours,
    capturedThemes,
} from "./capturedThemes";
import {
    type HostColours,
    MIN_RATIO,
    pairRatio,
    roleColour,
    type RolePair,
    rolePairs,
    type StateGround,
    stateGrounds,
    stateRatio,
} from "./rolePairs";
import { type ColourToken, colourTokens } from "./tokens";

/** A layer of four roles, small enough to read every case off. */
const TOKENS: readonly ColourToken[] = [
    { name: "--colour-ink", from: "--host-ink", fallback: "#000000" },
    { name: "--colour-ground", from: "--host-ground", fallback: "#ffffff" },
    { name: "--colour-row", from: "--host-row", fallback: "#00000080" },
    {
        name: "--colour-row-ink",
        from: "--host-row-ink",
        fallback: "var(--colour-ink)",
    },
    {
        name: "--colour-soft",
        from: "--host-soft",
        fallback: "#ffffff",
        inkShare: 50,
    },
];

/** A theme that sets the given host variables and leaves every other one unset. */
const theme =
    (values: Record<string, string>): HostColours =>
    (hostVariable) =>
        values[hostVariable] ?? null;

describe("roleColour", () => {
    it("takes the host variable where the theme sets it", () => {
        assert.equal(
            roleColour(
                "--colour-ink",
                theme({ "--host-ink": "#123456" }),
                TOKENS,
            ),
            "#123456",
        );
    });

    it("takes the role's fallback where the theme sets nothing", () => {
        assert.equal(roleColour("--colour-ink", theme({}), TOKENS), "#000000");
    });

    it("follows a fallback that is another role, as the stylesheet does", () => {
        assert.equal(
            roleColour(
                "--colour-row-ink",
                theme({ "--host-ink": "#123456" }),
                TOKENS,
            ),
            "#123456",
        );
        assert.equal(
            roleColour("--colour-row-ink", theme({}), TOKENS),
            "#000000",
        );
    });

    it("answers null for a name that is no role", () => {
        assert.equal(roleColour("--colour-nothing", theme({}), TOKENS), null);
    });

    it("mixes the reading colour into a role that names a share of it", () => {
        // Half the black reading colour in a white host colour.
        assert.deepEqual(
            parseColour(roleColour("--colour-soft", theme({}), TOKENS) ?? ""),
            { r: 127.5, g: 127.5, b: 127.5, alpha: 1 },
        );
        assert.deepEqual(
            parseColour(
                roleColour(
                    "--colour-soft",
                    theme({
                        "--host-soft": "#ff0000",
                        "--host-ink": "#0000ff",
                    }),
                    TOKENS,
                ) ?? "",
            ),
            { r: 127.5, g: 0, b: 127.5, alpha: 1 },
        );
    });
});

describe("pairRatio", () => {
    const onGround = {
        ink: "--colour-ink",
        on: ["--colour-ground"],
        kind: "text",
    } as const;

    it("measures an opaque role on an opaque ground", () => {
        const ratio = pairRatio(onGround, theme({}), TOKENS);

        assert.ok(ratio !== null && Math.abs(ratio - 21) < 0.01, String(ratio));
    });

    it("lays a translucent ink over the ground before measuring it", () => {
        // Half black on white is the grey #808080 on white, 3.95:1 - not black's 21:1.
        const ratio = pairRatio(
            onGround,
            theme({ "--host-ink": "rgba(0, 0, 0, 0.5)" }),
            TOKENS,
        );

        assert.ok(ratio !== null && ratio > 3.9 && ratio < 4.05, String(ratio));
    });

    it("lays a translucent surface over the ground under it", () => {
        // White on a half-black row over white: the row is #808080 where the ink meets it.
        const ratio = pairRatio(
            {
                ink: "--colour-ink",
                on: ["--colour-row", "--colour-ground"],
                kind: "text",
            },
            theme({ "--host-ink": "#ffffff" }),
            TOKENS,
        );

        assert.ok(ratio !== null && ratio > 3.9 && ratio < 4.05, String(ratio));
    });

    it("answers null where a role is unknown or resolves to no colour", () => {
        assert.equal(
            pairRatio(
                {
                    ink: "--colour-nothing",
                    on: ["--colour-ground"],
                    kind: "text",
                },
                theme({}),
                TOKENS,
            ),
            null,
        );
        assert.equal(
            pairRatio(onGround, theme({ "--host-ink": "inherit" }), TOKENS),
            null,
        );
    });

    it("answers null where the ground itself lets something through", () => {
        assert.equal(
            pairRatio(
                { ink: "--colour-ink", on: ["--colour-row"], kind: "text" },
                theme({}),
                TOKENS,
            ),
            null,
        );
    });
});

describe("stateRatio", () => {
    const near = (ratio: number | null, expected: number) =>
        assert.ok(
            ratio !== null && Math.abs(ratio - expected) < 0.1,
            String(ratio),
        );

    it("measures the fill against the ground beside it", () => {
        near(
            stateRatio(
                { fill: "--colour-ink", beside: ["--colour-ground"] },
                theme({}),
                TOKENS,
            ),
            21,
        );
    });

    it("lays what is beside it over the ground before measuring", () => {
        // Black beside a half-black neighbour over white, the grey #808080: 5.32:1.
        near(
            stateRatio(
                {
                    fill: "--colour-ink",
                    beside: ["--colour-row", "--colour-ground"],
                },
                theme({}),
                TOKENS,
            ),
            5.32,
        );
    });

    it("takes the edge where it tells the state better than the fill", () => {
        // A white fill on the white ground says nothing; the black edge round it does.
        const whiteFill = theme({
            "--host-ink": "#ffffff",
            "--host-row-ink": "#000000",
        });

        near(
            stateRatio(
                { fill: "--colour-ink", beside: ["--colour-ground"] },
                whiteFill,
                TOKENS,
            ),
            1,
        );
        near(
            stateRatio(
                {
                    fill: "--colour-ink",
                    edge: "--colour-row-ink",
                    beside: ["--colour-ground"],
                },
                whiteFill,
                TOKENS,
            ),
            21,
        );
    });

    it("keeps the fill's ratio where the edge tells the state no better", () => {
        near(
            stateRatio(
                {
                    fill: "--colour-ink",
                    edge: "--colour-ground",
                    beside: ["--colour-ground"],
                },
                theme({}),
                TOKENS,
            ),
            21,
        );
    });

    it("answers null where a role resolves to no colour", () => {
        assert.equal(
            stateRatio(
                {
                    fill: "--colour-ink",
                    edge: "--colour-nothing",
                    beside: ["--colour-ground"],
                },
                theme({}),
                TOKENS,
            ),
            null,
        );
        assert.equal(
            stateRatio(
                { fill: "--colour-nothing", beside: ["--colour-ground"] },
                theme({}),
                TOKENS,
            ),
            null,
        );
    });
});

describe("the role pairs", () => {
    const roles = new Set(colourTokens.map((token) => token.name));

    it("names roles of the colour layer only", () => {
        assert.ok(rolePairs.length > 0, "the table is empty");

        for (const pair of rolePairs) {
            for (const role of [pair.ink, ...pair.on]) {
                assert.ok(roles.has(role), `${role} is no colour role`);
            }
            assert.ok(pair.on.length > 0, `${pair.ink} is drawn on nothing`);
        }
    });

    it("names each pair once", () => {
        const keys = rolePairs.map(
            (pair) => `${pair.ink} on ${pair.on.join(" over ")}`,
        );

        assert.equal(new Set(keys).size, keys.length);
    });

    it("holds text to 4.5:1 and a mark to 3:1", () => {
        assert.equal(MIN_RATIO.text, 4.5);
        assert.equal(MIN_RATIO.mark, 3);
    });

    it("names roles of the colour layer for every state's ground", () => {
        assert.ok(stateGrounds.length > 0, "the table is empty");

        for (const state of stateGrounds) {
            const named = [state.fill, ...state.beside];
            for (const role of state.edge ? [...named, state.edge] : named) {
                assert.ok(roles.has(role), `${role} is no colour role`);
            }
        }
    });
});

describe("the captured themes", () => {
    it("hold a cell per theme for every host variable a role defers to", () => {
        for (const token of colourTokens) {
            const row = capturedColours[token.from];

            assert.ok(
                row !== undefined,
                `${token.from} is not captured; run npm run themes:capture`,
            );
            assert.equal(row.length, capturedThemes.length, token.from);
        }
    });

    it("hold a dark, a light and both high-contrast themes of the default set", () => {
        const kinds = new Set(
            capturedThemes
                .filter((theme) => !theme.bundledExtra)
                .map((theme) => theme.kind),
        );

        assert.deepEqual([...kinds].sort(), [
            "dark",
            "hc-dark",
            "hc-light",
            "light",
        ]);
        assert.ok(capturedThemes.some((theme) => theme.bundledExtra));
    });

    /**
     * A literal fallback is one colour for every theme, and the ones here were all read off a dark
     * theme. Where a shipped theme leaves the host variable unset, that literal is what the reader
     * gets: white text on a near-white selection in the light high-contrast theme, a dark tab strip
     * in a light one. A role standing in follows the theme instead.
     */
    it("falls back to a role, never a literal, where a shipped theme leaves the host variable unset", () => {
        const literal = colourTokens
            .filter(
                (token) =>
                    capturedColours[token.from]?.some(
                        (cell) => cell === null,
                    ) && !token.fallback.startsWith("var("),
            )
            .map((token) => `${token.name} (${token.fallback})`);

        assert.deepEqual(literal, []);
    });
});

const named = (pair: RolePair) => `${pair.ink} on ${pair.on.join(" over ")}`;

/**
 * Pairs a bundled extra theme falls short in through its own colours, each with the themes it
 * does so in. Two kinds, and nothing else belongs here. A role on the ground the theme gives it -
 * a button's label on the button, the selection's text on the selection, the focus colour on the
 * page - is drawn that way by the editor itself under that theme. And a role that mixes the
 * reading colour into the theme's hue (critical, error, passed, the data hues, the progress mark,
 * the placeholder) carries the share the ten default themes need; under these themes the hue
 * would need more. The default set has no exception.
 */
// prettier-ignore
const EXTRA_THEME_EXCEPTIONS: Readonly<Record<string, readonly string[]>> = {
    "--colour-action-ink on --colour-action over --colour-editor-ground": ["Solarized Light"],
    "--colour-action-ink on --colour-action over --colour-panel": ["Solarized Light"],
    "--colour-action-ink on --colour-action over --colour-sidebar": ["Solarized Light"],
    "--colour-action-ink on --colour-action-hover over --colour-editor-ground": ["Monokai", "Solarized Dark", "Solarized Light"],
    "--colour-action-ink on --colour-action-hover over --colour-panel": ["Monokai", "Solarized Light"],
    "--colour-action-ink on --colour-action-hover over --colour-sidebar": ["Monokai", "Solarized Light"],
    "--colour-badge-ink on --colour-badge over --colour-editor-ground": ["Quiet Light"],
    "--colour-badge-ink on --colour-badge over --colour-panel": ["Quiet Light"],
    "--colour-badge-ink on --colour-badge over --colour-sidebar": ["Quiet Light"],
    "--colour-critical on --colour-editor-ground": ["Quiet Light", "Tomorrow Night Blue"],
    "--colour-critical on --colour-panel": ["Quiet Light", "Tomorrow Night Blue"],
    "--colour-critical on --colour-sidebar": ["Quiet Light", "Tomorrow Night Blue"],
    "--colour-data-orange on --colour-panel": ["Solarized Light"],
    "--colour-data-orange on --colour-sidebar": ["Solarized Light"],
    "--colour-data-yellow on --colour-panel": ["Solarized Light"],
    "--colour-data-yellow on --colour-sidebar": ["Quiet Light", "Solarized Light"],
    "--colour-editor-ink on --colour-code-block over --colour-editor-ground": ["Solarized Light"],
    "--colour-editor-ink on --colour-code-block over --colour-panel": ["Solarized Light"],
    "--colour-editor-ink on --colour-code-block over --colour-sidebar": ["Solarized Light"],
    "--colour-editor-ink on --colour-editor-ground": ["Solarized Light"],
    "--colour-editor-ink on --colour-panel": ["Abyss", "Solarized Light"],
    "--colour-editor-ink on --colour-sidebar": ["Solarized Light"],
    "--colour-error on --colour-editor-ground": ["Monokai", "Solarized Dark"],
    "--colour-error on --colour-panel": ["Abyss", "Solarized Light"],
    "--colour-error on --colour-sidebar": ["Kimbie Dark", "Monokai Dimmed", "Solarized Light"],
    "--colour-focus on --colour-editor-ground": ["Monokai Dimmed", "Solarized Dark", "Solarized Light"],
    "--colour-focus on --colour-panel": ["Abyss", "Monokai Dimmed", "Solarized Dark", "Solarized Light"],
    "--colour-focus on --colour-sidebar": ["Monokai Dimmed", "Solarized Dark", "Solarized Light"],
    "--colour-focus-outline on --colour-editor-ground": ["Monokai Dimmed", "Solarized Dark", "Solarized Light"],
    "--colour-focus-outline on --colour-panel": ["Abyss", "Monokai Dimmed", "Solarized Dark", "Solarized Light"],
    "--colour-focus-outline on --colour-sidebar": ["Monokai Dimmed", "Solarized Dark", "Solarized Light"],
    "--colour-hover-widget-ink on --colour-hover-widget": ["Solarized Light"],
    "--colour-ink on --colour-selected-inactive over --colour-editor-ground": ["Quiet Light", "Solarized Light", "Tomorrow Night Blue"],
    "--colour-ink on --colour-selected-inactive over --colour-panel": ["Quiet Light", "Solarized Light"],
    "--colour-ink on --colour-selected-inactive over --colour-sidebar": ["Quiet Light", "Solarized Light"],
    "--colour-input-ink on --colour-input": ["Solarized Light"],
    "--colour-invalid-ink on --colour-invalid": ["Abyss", "Solarized Light"],
    "--colour-menu-selected-ink on --colour-menu-selected over --colour-menu": ["Quiet Light", "Solarized Light"],
    "--colour-passed on --colour-editor-ground": ["Solarized Light"],
    "--colour-passed on --colour-panel": ["Solarized Light"],
    "--colour-passed on --colour-sidebar": ["Solarized Light"],
    "--colour-placeholder on --colour-input": ["Kimbie Dark", "Monokai", "Monokai Dimmed", "Quiet Light", "Solarized Light"],
    "--colour-progress on --colour-panel": ["Abyss", "Solarized Light"],
    "--colour-progress on --colour-sidebar": ["Kimbie Dark", "Solarized Light"],
    "--colour-sash on --colour-editor-ground": ["Monokai Dimmed", "Solarized Dark", "Solarized Light"],
    "--colour-sash on --colour-panel": ["Abyss", "Monokai Dimmed", "Solarized Dark", "Solarized Light"],
    "--colour-sash on --colour-sidebar": ["Monokai Dimmed", "Solarized Dark", "Solarized Light"],
    "--colour-selected-ink on --colour-selected over --colour-editor-ground": ["Quiet Light", "Solarized Light"],
    "--colour-selected-ink on --colour-selected over --colour-panel": ["Quiet Light", "Solarized Light"],
    "--colour-selected-ink on --colour-selected over --colour-sidebar": ["Quiet Light", "Solarized Light"],
    "--colour-tab-active-edge on --colour-tab-active": ["Monokai Dimmed", "Solarized Dark", "Solarized Light"],
    "--colour-tab-ink on --colour-tab": ["Solarized Dark", "Solarized Light"],
};

/** Every pair below its ratio under the themes asked for, as `<theme>: <pair>` to what it reaches. */
function shortfalls(
    include: (theme: CapturedTheme) => boolean,
): Map<string, string> {
    const found = new Map<string, string>();

    capturedThemes.forEach((theme, column) => {
        if (!include(theme)) {
            return;
        }
        const host: HostColours = (hostVariable) =>
            capturedColours[hostVariable]?.[column] ?? null;

        for (const pair of rolePairs) {
            const ratio = pairRatio(pair, host);
            const least = MIN_RATIO[pair.kind];

            if (ratio === null) {
                found.set(`${theme.id}: ${named(pair)}`, "cannot be measured");
            } else if (ratio < least) {
                found.set(
                    `${theme.id}: ${named(pair)}`,
                    `${ratio.toFixed(2)}:1, needs ${least}:1`,
                );
            }
        }
    });

    return found;
}

const listed = (found: Map<string, string>) =>
    [...found].map(([pair, reached]) => `${pair} - ${reached}`).join("\n");

describe("every role pair, in the themes VS Code ships", () => {
    it("reaches its ratio in each theme of the default set", () => {
        const found = shortfalls((theme) => !theme.bundledExtra);

        assert.equal(
            found.size,
            0,
            `${found.size} pairs fall short:\n${listed(found)}`,
        );
    });

    it("reaches its ratio in each bundled extra theme, but for the named exceptions", () => {
        const found = shortfalls((theme) => theme.bundledExtra);
        for (const [pair, themes] of Object.entries(EXTRA_THEME_EXCEPTIONS)) {
            for (const theme of themes) {
                assert.ok(
                    found.delete(`${theme}: ${pair}`),
                    `${theme}: ${pair} is named an exception and does not fall short`,
                );
            }
        }

        assert.equal(
            found.size,
            0,
            `${found.size} pairs fall short:\n${listed(found)}`,
        );
    });
});

const stated = (state: StateGround) =>
    `${state.fill} beside ${state.beside.join(" over ")}`;

/**
 * States a bundled extra theme does not tell from what lies beside them: neither its button
 * colour nor its focus colour, which is the edge there, stands far enough from that ground. The
 * editor draws its own buttons and its own focus mark so under that theme.
 */
// prettier-ignore
const EXTRA_THEME_STATE_EXCEPTIONS: Readonly<Record<string, readonly string[]>> = {
    "--colour-action beside --colour-editor-ground": ["Monokai Dimmed", "Solarized Light"],
    "--colour-action beside --colour-panel": ["Abyss", "Monokai Dimmed", "Solarized Light"],
    "--colour-action beside --colour-sidebar": ["Monokai Dimmed", "Solarized Light"],
    "--colour-action beside --colour-action-2 over --colour-editor-ground": ["Monokai Dimmed", "Red", "Solarized Light"],
    "--colour-action beside --colour-action-2 over --colour-panel": ["Monokai Dimmed", "Red", "Solarized Light"],
    "--colour-action beside --colour-action-2 over --colour-sidebar": ["Kimbie Dark", "Monokai Dimmed", "Red", "Solarized Light"],
};

/** Every state below a mark's ratio under the themes asked for, as `<theme>: <state>` to what it reaches. */
function untoldStates(
    include: (theme: CapturedTheme) => boolean,
): Map<string, string> {
    const found = new Map<string, string>();

    capturedThemes.forEach((theme, column) => {
        if (!include(theme)) {
            return;
        }
        const host: HostColours = (hostVariable) =>
            capturedColours[hostVariable]?.[column] ?? null;

        for (const state of stateGrounds) {
            const ratio = stateRatio(state, host);

            if (ratio === null) {
                found.set(
                    `${theme.id}: ${stated(state)}`,
                    "cannot be measured",
                );
            } else if (ratio < MIN_RATIO.mark) {
                found.set(
                    `${theme.id}: ${stated(state)}`,
                    `${ratio.toFixed(2)}:1, needs ${MIN_RATIO.mark}:1`,
                );
            }
        }
    });

    return found;
}

describe("what is switched on, in the themes VS Code ships", () => {
    it("is told from what lies beside it in each theme of the default set", () => {
        const found = untoldStates((theme) => !theme.bundledExtra);

        assert.equal(
            found.size,
            0,
            `${found.size} states are not told:\n${listed(found)}`,
        );
    });

    it("is told in each bundled extra theme, but for the named exceptions", () => {
        const found = untoldStates((theme) => theme.bundledExtra);
        for (const [state, themes] of Object.entries(
            EXTRA_THEME_STATE_EXCEPTIONS,
        )) {
            for (const theme of themes) {
                assert.ok(
                    found.delete(`${theme}: ${state}`),
                    `${theme}: ${state} is named an exception and is told`,
                );
            }
        }

        assert.equal(
            found.size,
            0,
            `${found.size} states are not told:\n${listed(found)}`,
        );
    });
});

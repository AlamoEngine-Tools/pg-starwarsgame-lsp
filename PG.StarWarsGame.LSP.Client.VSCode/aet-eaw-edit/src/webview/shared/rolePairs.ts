// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Which colour role the chrome draws on which, and the contrast each such pair is held to (#488).
//
// A role is only a name for a host colour, so nothing in the stylesheets says whether the muted
// text still reads on the dock's ground once the reader picks a light theme. This table says which
// pairs the chrome relies on, and rolePairs.test.ts measures every one of them against the colours
// of every theme VS Code ships - so a role moved to another host colour, or a new pair, fails
// there and not in front of a reader.
//
// What is deliberately not here:
//   - A disabled control. WCAG exempts an inactive control, so a disabled state is measured in the
//     audit (ui-test/contrast-audit) and held to no ratio. --colour-faint, the editor's disabled
//     foreground, is therefore no ink here, and scripts/role-use.test.js keeps it to disabled
//     controls; the same test keeps a button's fill, --colour-action, from being a glyph's colour.
//   - The line roles. A separator between two regions is decoration; which borders carry meaning
//     is decided panel by panel in the audit, and those that do are added as marks.
//   - The three areas that keep fixed colours by design: the encyclopedia's card preview, health
//     and damage displays, and anything drawn beside icons loaded from the game.
//
// The audit walks the panels and names every pair they draw; a pair it finds that is missing here
// is added here.

import {
    contrastRatio,
    mixedTowards,
    over,
    parseColour,
    type Rgb,
} from "./contrast";
import { type ColourToken, colourTokens, INK_ROLE } from "./tokens";

/** Text reads at 4.5:1; an icon, a focus mark or a border that carries meaning at 3:1. */
export type PairKind = "text" | "mark";

/** The ratio each kind is held to. */
export const MIN_RATIO: Readonly<Record<PairKind, number>> = {
    text: 4.5,
    mark: 3,
};

/** One role drawn on others. */
export interface RolePair {
    /** The role that is drawn. */
    readonly ink: string;
    /**
     * The roles under it, the nearest first. The last one is the ground and has to be opaque; a
     * role before it is a surface that may let the ground through, as a hovered row does.
     */
    readonly on: readonly string[];
    readonly kind: PairKind;
}

/** A host variable's value under one theme, or null where the theme leaves it unset. */
export type HostColours = (hostVariable: string) => string | null;

/** The three grounds everything else lies on: the page, a card or flyout, and the dock. */
const GROUNDS = [
    "--colour-editor-ground",
    "--colour-panel",
    "--colour-sidebar",
] as const;

/** Each of `inks` on each ground, through `surface` where one lies between them. */
function onEveryGround(
    kind: PairKind,
    inks: readonly string[],
    surface?: string,
): RolePair[] {
    return GROUNDS.flatMap((ground) =>
        inks.map((ink) => ({
            ink,
            on: surface === undefined ? [ground] : [surface, ground],
            kind,
        })),
    );
}

/** A role on the ground that belongs to it, as a button's label on the button. */
function onItsOwn(kind: PairKind, ink: string, ground: string): RolePair {
    return { ink, on: [ground], kind };
}

/** The pairs the chrome relies on. */
export const rolePairs: readonly RolePair[] = [
    // What is read: labels, values, headings and the names that go somewhere.
    ...onEveryGround("text", [
        "--colour-ink",
        "--colour-muted",
        "--colour-editor-ink",
        "--colour-heading",
        "--colour-heading-hover",
        "--colour-link",
        "--colour-link-hover",
    ]),
    // A finding's own words, in its severity's colour.
    ...onEveryGround("text", [
        "--colour-critical",
        "--colour-warning",
        "--colour-error",
        "--colour-passed",
    ]),
    // A row under the pointer, the selected row of a list without focus, and the selected row. What
    // is inside one is the reading colour on a wash and the selection's own text colour on the
    // selection, whatever role it is elsewhere: the row's ground says so (shared/grounds.ts).
    ...onEveryGround("text", ["--colour-ink"], "--colour-hover"),
    ...onEveryGround("text", ["--colour-ink"], "--colour-selected-inactive"),
    ...onEveryGround("text", ["--colour-selected-ink"], "--colour-selected"),
    // A block of code in rendered text.
    ...onEveryGround("text", ["--colour-editor-ink"], "--colour-code-block"),
    // An icon button under the pointer.
    ...onEveryGround("mark", ["--colour-ink"], "--colour-toolbar-hover"),
    // A button's label and a tag's text. Several themes draw a button or a tag translucent, so
    // each is measured over every ground it can lie on.
    ...onEveryGround("text", ["--colour-action-ink"], "--colour-action"),
    ...onEveryGround("text", ["--colour-action-ink"], "--colour-action-hover"),
    ...onEveryGround("text", ["--colour-action-2-ink"], "--colour-action-2"),
    // The choices of a mode selector are drawn in the reading colour on the second action's ground.
    ...onEveryGround("text", ["--colour-ink"], "--colour-action-2"),
    ...onEveryGround(
        "text",
        ["--colour-action-2-ink"],
        "--colour-action-2-hover",
    ),
    ...onEveryGround("text", ["--colour-badge-ink"], "--colour-badge"),

    // A role that brings its own ground.
    onItsOwn("text", "--colour-input-ink", "--colour-input"),
    onItsOwn("text", "--colour-placeholder", "--colour-input"),
    onItsOwn("text", "--colour-invalid-ink", "--colour-invalid"),
    onItsOwn("text", "--colour-dropdown-ink", "--colour-dropdown"),
    onItsOwn("text", "--colour-menu-ink", "--colour-menu"),
    {
        ink: "--colour-menu-selected-ink",
        on: ["--colour-menu-selected", "--colour-menu"],
        kind: "text",
    },
    onItsOwn("text", "--colour-hover-widget-ink", "--colour-hover-widget"),
    onItsOwn("text", "--colour-title-ink", "--colour-title"),
    onItsOwn("text", "--colour-tab-ink", "--colour-tab"),
    onItsOwn("text", "--colour-tab-active-ink", "--colour-tab-active"),
    onItsOwn("mark", "--colour-tab-active-edge", "--colour-tab-active"),
    onItsOwn("mark", "--colour-ink", "--colour-tab-active"),

    // What is seen, not read: the focus mark, a state drawn as a coloured glyph, the data hues.
    ...onEveryGround("mark", [
        "--colour-focus",
        "--colour-focus-outline",
        "--colour-sash",
        "--colour-progress",
        "--colour-breakpoint",
        "--colour-data-blue",
        "--colour-data-green",
        "--colour-data-orange",
        "--colour-data-purple",
        "--colour-data-red",
        "--colour-data-yellow",
        "--colour-data-neutral",
    ]),
];

/**
 * A ground that says a state by being there. What is switched on - the chosen segment of a mode
 * selector, a latched icon button, a filter that is set - is filled in the action's colour, and
 * has to be told from what lies beside it as a mark is: by its fill, or by the edge round it.
 * scripts/role-use.test.js keeps every rule that draws such a state to laying the edge.
 */
export interface StateGround {
    /** The role that fills what is in the state. */
    readonly fill: string;
    /** The role of the edge drawn round the fill, where the chrome draws one. */
    readonly edge?: string;
    /** What lies beside it, the nearest first and the ground last, as `RolePair.on`. */
    readonly beside: readonly string[];
}

/** What is switched on, beside each ground and beside a choice that is off. */
export const stateGrounds: readonly StateGround[] = [
    ...GROUNDS.map((ground) => ({
        fill: "--colour-action",
        edge: "--colour-action-edge",
        beside: [ground],
    })),
    ...GROUNDS.map((ground) => ({
        fill: "--colour-action",
        edge: "--colour-action-edge",
        beside: ["--colour-action-2", ground],
    })),
];

/**
 * What a role resolves to under a theme, the way `var(host, fallback)` resolves in the stylesheet:
 * the host variable where the theme sets it, else the role's fallback, which may be another role.
 * A role that names a share of the reading colour has it mixed in. Null for a name that is no role.
 */
export function roleColour(
    role: string,
    host: HostColours,
    tokens: readonly ColourToken[] = colourTokens,
): string | null {
    const token = tokens.find((candidate) => candidate.name === role);
    if (!token) {
        return null;
    }

    const set = host(token.from);
    const otherRole = /^var\((--colour-[a-z0-9-]+)\)$/.exec(token.fallback);
    const own =
        set ??
        (otherRole ? roleColour(otherRole[1], host, tokens) : token.fallback);
    if (own === null || token.inkShare === undefined) {
        return own;
    }

    const ink = roleColour(INK_ROLE, host, tokens);
    return ink === null ? own : mixedTowards(own, ink, token.inkShare);
}

/**
 * What is seen where `roles` lie on each other under a theme, the nearest first and the ground
 * last. Null where a role does not resolve to a colour or the ground lets something through.
 */
function laid(
    roles: readonly string[],
    host: HostColours,
    tokens: readonly ColourToken[],
): Rgb | null {
    let ground: Rgb | null = null;
    for (const role of [...roles].reverse()) {
        const colour = parseColour(roleColour(role, host, tokens) ?? "");
        if (colour === null || (ground === null && colour.alpha < 1)) {
            return null;
        }
        ground = ground === null ? colour : over(colour, ground);
    }

    return ground;
}

/**
 * The contrast a pair reaches under a theme, each translucent colour laid over what is under it.
 * Null where a role does not resolve to a colour or the ground lets something through: a pair
 * that cannot be measured is a failure to report, never a pass.
 */
export function pairRatio(
    pair: RolePair,
    host: HostColours,
    tokens: readonly ColourToken[] = colourTokens,
): number | null {
    const ground = laid(pair.on, host, tokens);
    const ink = parseColour(roleColour(pair.ink, host, tokens) ?? "");
    if (ink === null || ground === null) {
        return null;
    }

    return contrastRatio(over(ink, ground), ground);
}

/**
 * How well a state's ground is told from what lies beside it under a theme: the better of its
 * fill and of the edge round that fill, each as it is seen on the ground. Null where a role does
 * not resolve to a colour: a state that cannot be measured is a failure to report, never a pass.
 */
export function stateRatio(
    state: StateGround,
    host: HostColours,
    tokens: readonly ColourToken[] = colourTokens,
): number | null {
    const colourOf = (role: string) =>
        parseColour(roleColour(role, host, tokens) ?? "");

    const ground = laid(state.beside.slice(-1), host, tokens);
    const beside = laid(state.beside, host, tokens);
    const fill = colourOf(state.fill);
    if (ground === null || beside === null || fill === null) {
        return null;
    }

    const filled = over(fill, ground);
    const told = contrastRatio(filled, beside);
    if (state.edge === undefined) {
        return told;
    }

    const edge = colourOf(state.edge);
    return edge === null
        ? null
        : Math.max(told, contrastRatio(over(edge, filled), beside));
}

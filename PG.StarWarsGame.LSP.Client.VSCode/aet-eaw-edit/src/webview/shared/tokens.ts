// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The scale every panel in this extension measures itself against.
//
// Why this file exists. Before it, src/webview held 903 hardcoded px literals against three defined
// custom properties, and all three of those were tile dimensions - so every spacing decision was
// re-made at its call site from whatever happened to sit next to it. The measured result is what
// you would expect: nine different paddings for what is semantically one compact control, radius
// split 3px fourteen times against 4px thirteen times for the same intent, and five relative font
// sizes inside 0.12em of each other. None of that was carelessness about a design system. There was
// no design system to be careless about.
//
// The naming rule is that the name carries the value. --space-6 rather than --space-3 or
// --space-snug: a reader never has to know which step is third, or guess how snug snug is, and the
// names still sort. Colours are the exception and stay role-named, because a colour's value is the
// one thing that must be free to change per theme - those arrive with the colour block.
//
// How it reaches a panel. These are bare declarations, so interpolating this block at the top of a
// styled.div lands them on that Shell element and they cascade to everything under it. That is the
// same mechanism the tile properties already used, which is why moving them here changed nothing.
// It is also why this is CSS custom properties rather than a styled-components theme object: the
// shared chrome is consumed by class name from plain template strings, and a theme object would
// only ever reach the handful of real styled components.

/**
 * The scales. Every value here is free to move as a set - that is what makes it a scale.
 *
 * Steps were chosen from the measured distribution rather than invented: 4, 6 and 8 already carried
 * most of the spacing, so they are steps, and the strays either side snap to the nearest one.
 */
export const scaleCss = `
    /* Space. The dock is dense, so the scale is finer at the bottom than a 4-based scale would be:
       2 and 6 both carry real weight (74 and 103 sites) and dropping either would round a third of
       the dock's spacing to something visibly wrong. */
    /* The hairline: borders, outlines, and the one gap that is deliberately as tight as a gap can
       be - the mode toggles packed against each other inside the search box. */
    --space-1: 1px;
    --space-2: 2px;
    --space-4: 4px;
    --space-6: 6px;
    --space-8: 8px;
    --space-12: 12px;
    --space-16: 16px;
    --space-24: 24px;

    /* Radius. Three steps, down from eight distinct values. 2/3/4 were one intent expressed three
       ways and 5/6/8/9/10 another; only the circle is genuinely its own thing.

       The pill is not a step and is not a length: it is "as round as this box can be", which is what
       both a severity tag and the rounded end of a 2px tick mark are asking for. Written as a step,
       each of those breaks in its own direction - 6px squares off the tag, and 3px on a 2px-wide bar
       exceeds half its width and turns it into a lozenge. */
    --radius-3: 3px;
    --radius-6: 6px;
    --radius-pill: 999px;
    --radius-round: 50%;

    /* Icon sizes. A glyph box, NOT typography: a codicon takes it as its font-size and an SVG glyph
       as its width and height.
       These were on the type scale until it became clear that running them through it shrank every
       inline severity icon by 2px, and that a future change to the reading size would drag every
       icon along with it. 13px and 14px were the same intent one pixel apart.

       Six steps for eight measured values is a thin consolidation, and deliberately so: an icon
       size tracks the size of the control holding it, and this extension genuinely has that many
       control sizes. Only the two clear drifts are folded - 13 into 14 and 15 into 16. The win here
       is not fewer numbers, it is that a change to the reading size no longer drags icons with it. */
    --icon-size-11: 11px;
    --icon-size-12: 12px;
    --icon-size-14: 14px;
    --icon-size-16: 16px;
    --icon-size-18: 18px;
    --icon-size-22: 22px;

    /* Type. 11px is the dock heading and 12px everything smaller than body - the five relative
       sizes between 0.8em and 0.92em were all reaching for the second of those.

       Body defers to the host rather than naming a number, because the reader may have set it. */
    --font-size-10: 10px;
    --font-size-11: 11px;
    --font-size-12: 12px;
    --font-size-body: var(--vscode-font-size, 13px);
    --font-size-16: 16px;

    /* The two faces, both the reader's: the workbench's for the interface, the editor's for code,
       ids and anything read column by column. */
    --font-family-ui: var(--vscode-font-family, sans-serif);
    --font-family-code: var(--vscode-editor-font-family, monospace);

    /* The two steps that are not lengths, and the only place a name cannot carry its value.
       Across the panels these were written eight different ways - 0.75, 0.8, 0.82, 0.85, 0.88, 0.9
       and 0.92em - which is two intentions ("a little smaller" and "distinctly smaller") expressed
       once per call site. They stay relative rather than collapsing onto --font-size-11 and -12,
       because being relative is the point: a reader who raises the editor font size gets these with
       it, and a px step would pin them. 0.85 goes up to -smaller; 0.82 and below go to -smallest. */
    --font-size-smaller: 0.9em;
    --font-size-smallest: 0.8em;
    /* One step above the body, for a heading that sits in a list's own rows: a list of an outline in
       the Mod Browser's rail (#497). Relative for the same reason as the two above. */
    --font-size-larger: 1.08em;
`;

/**
 * Measurements that happen to be lengths, and are not on any scale.
 *
 * The distinction matters more than it looks. A scale step is chosen and can be re-chosen; each
 * value below was FITTED against a specific failure and rounding it to the nearest step re-opens
 * that failure. They are kept apart so that neither a reader nor the lint rule that will ban raw px
 * mistakes them for values that are free to move.
 */
export const fittedCss = `
    /* One tile size for every dock in the extension.
       The width has to leave room for the dock's own padding AND its vertical scrollbar, which is
       always there once the content is taller than the panel - 136px fitted the padding but not the
       scrollbar, so two tiles overflowed by a few pixels and the dock grew a horizontal one. */
    --dock-tile-w: 128px;
    /* Tall enough for the worst case a tile actually holds: a glyph, a label and the raw token
       badge under it. At 64px that combination overflowed and was clipped mid-word. */
    --dock-tile-h: 78px;
    /* On the scale, unlike its two neighbours: nothing was ever fitted about the gap, 6px is just
       the dock's ordinary rhythm. It sits here because this is where a consumer looks for it. */
    --dock-tile-gap: var(--space-6);

    /* The story graph's type tiles, fitted to a type's display name: two lines of two to four
       short words under a glyph. Measured in the running dock at its 11px label: every one of the
       205 display names fits two lines once the label has 96px, which is this tile less its
       padding and border; at 86px six were cut. Two stand side by side at the width the dock opens
       at (251px of grid), three from 330px. The taller row is for technical names, which run to
       three lines; the two longest of those are still cut at this width, and read in full from
       the tooltip. */
    --palette-tile-w: 106px;
    --palette-tile-h: 58px;
    --palette-tile-h-technical: 72px;

    /* Room at the trailing edge of a search box for the three mode toggles that overlay it: three
       buttons of 22px plus their padding, measured, not chosen. The scale's nearest step is 24px,
       which would run the search text under the buttons. */
    --search-modes-inset: 78px;

    /* The bar down a row's leading edge that says it carries a finding, in the finding's severity
       colour. 3px is the width the loc grids drew it at; every table of rows shares it. */
    --severity-stripe: 3px;

    /* The 3D viewport's own ground, and the one colour in the layer that deliberately does NOT
       follow the theme. The canvas has to paint something: left transparent it borrows the panel
       background, an unlit hull on a dark theme goes invisible, and a blend punches black through
       the page. Themed, it would do the first of those every time the reader picked a light skin.
       A colour token would be the wrong home for it - what it is, is a fitted measurement that
       happens to be a colour. */
    --colour-scene-ground: #1b1d21;
`;

/**
 * One colour role: the name panels use, the host variable behind it, and the literal to fall back
 * on when the host has not defined that variable.
 *
 * Kept as data rather than as a block of CSS text because two consumers need it in two shapes. The
 * panels want the declarations; a canvas wants a concrete colour, since a 2D context cannot take a
 * var(). Generating both from one list is what stops the second from drifting out of step with the
 * first - which is precisely what had happened four times over in the story graph.
 */
export interface ColourToken {
    /** The role name panels write, e.g. --colour-muted. */
    readonly name: string;
    /** The host variable it defers to. In an IntelliJ port this is the column that changes. */
    readonly from: string;
    /**
     * Used when the host defines nothing: the role it stands nearest for a host variable a theme
     * leaves unset, so the stand-in follows the theme, or - for one every theme sets - the value
     * VS Code's own dark theme ships. A dark literal behind a variable a light or a high-contrast
     * theme leaves unset is what that theme's reader gets; rolePairs.test.ts fails one.
     */
    readonly fallback: string;
    /**
     * How much of the reading colour, --colour-ink, is mixed into the role, in percent. For a role
     * the editor has no colour for that holds its contrast in every theme it ships: the host colour
     * stays the role's hue, and the reading colour of the same theme carries it over the ratio.
     * The share is the smallest that does, measured by rolePairs.test.ts.
     */
    readonly inkShare?: number;
}

/** The reading colour: what a role with an `inkShare` is mixed towards. */
export const INK_ROLE = "--colour-ink";

/**
 * Every colour the layer publishes, and with it every host variable the webviews depend on.
 *
 * Roles, not values: a colour is the one thing on a themed surface that must be free to change, so
 * naming it for its value the way --space-6 is named would be actively wrong.
 */
export const colourTokens: readonly ColourToken[] = [
    // Text.
    { name: "--colour-ink", from: "--vscode-foreground", fallback: "#cccccc" },
    /*
     * Support text. Not descriptionForeground, which is what the name suggests: on the dock and on
     * a card it reaches 4.40:1 in Light+ and Visual Studio Light, short of what text needs. This is
     * the editor's description colour that holds 4.5:1 on every ground in every theme of its default
     * set. In those two themes it is the reading colour itself: they have no grey between the two
     * that reads on their dock.
     */
    {
        name: "--colour-muted",
        from: "--vscode-peekViewTitleDescription-foreground",
        fallback: "#999999",
    },
    {
        name: "--colour-faint",
        from: "--vscode-disabledForeground",
        fallback: "#888888",
    },
    {
        name: "--colour-editor-ink",
        from: "--vscode-editor-foreground",
        fallback: "#cccccc",
    },
    // The strongest text a theme has: black in a light theme, white in a dark one. For what is
    // written on a tint, where neither the reading colour nor the editor's is safe in every theme
    // (shared/grounds.ts). An editor that does not know the variable yet gives the editor's text.
    {
        name: "--colour-strong",
        from: "--vscode-strongForeground",
        fallback: "var(--colour-editor-ink)",
    },

    /*
     * A dock section heading. Deliberately its own role rather than the panels naming textLink
     * directly, because the value here was measured and the obvious alternatives lose.
     *
     * Read out of the shipped themes: panelTitle.activeForeground and sideBarSectionHeader.foreground
     * are IDENTICAL to `foreground` in every default theme that defines them at all, and most do
     * not define them - so either would make a heading exactly the colour of the body text under
     * it. textLink.foreground is distinct from the body in every theme and lands between 5.2:1 and
     * 7.2:1 against the dock's ground, which is legible in all of them.
     *
     * That it is semantically the LINK role is the one real objection, and this token is the answer
     * to it: the stylesheet now says what the colour is for, and swapping it later is one line here
     * rather than a hunt through six files.
     */
    {
        name: "--colour-heading",
        from: "--vscode-textLink-foreground",
        fallback: "#4daafc",
    },
    {
        name: "--colour-heading-hover",
        from: "--vscode-textLink-activeForeground",
        fallback: "#6fb3ff",
    },

    // Grounds.
    {
        name: "--colour-editor-ground",
        from: "--vscode-editor-background",
        fallback: "#1e1e1e",
    },
    {
        name: "--colour-panel",
        from: "--vscode-editorWidget-background",
        fallback: "#252526",
    },
    {
        name: "--colour-sidebar",
        from: "--vscode-sideBar-background",
        fallback: "#252526",
    },
    {
        name: "--colour-input",
        from: "--vscode-input-background",
        fallback: "#3c3c3c",
    },
    {
        name: "--colour-input-ink",
        from: "--vscode-input-foreground",
        fallback: "#cccccc",
    },

    // Edges.
    {
        name: "--colour-line",
        from: "--vscode-panel-border",
        fallback: "#454545",
    },
    {
        name: "--colour-line-strong",
        from: "--vscode-widget-border",
        fallback: "var(--colour-line)",
    },
    {
        name: "--colour-input-line",
        from: "--vscode-input-border",
        fallback: "var(--colour-line-strong)",
    },
    {
        name: "--colour-focus",
        from: "--vscode-focusBorder",
        fallback: "#007fd4",
    },

    // Actions.
    {
        name: "--colour-action",
        from: "--vscode-button-background",
        fallback: "#0e639c",
    },
    {
        name: "--colour-action-ink",
        from: "--vscode-button-foreground",
        fallback: "#ffffff",
    },
    {
        name: "--colour-action-2",
        from: "--vscode-button-secondaryBackground",
        fallback: "var(--colour-panel)",
    },
    {
        name: "--colour-action-2-ink",
        from: "--vscode-button-secondaryForeground",
        fallback: "#cccccc",
    },
    {
        name: "--colour-hover",
        from: "--vscode-list-hoverBackground",
        fallback: "#2a2d2e",
    },
    {
        name: "--colour-selected",
        from: "--vscode-list-activeSelectionBackground",
        fallback: "var(--colour-hover)",
    },
    {
        name: "--colour-selected-ink",
        from: "--vscode-list-activeSelectionForeground",
        fallback: "var(--colour-ink)",
    },
    {
        name: "--colour-toolbar-hover",
        from: "--vscode-toolbar-hoverBackground",
        fallback: "var(--colour-hover)",
    },

    // Severity. Separate from the data hues on purpose: these carry a meaning, and a chart series
    // that happens to be red does not. The editor's own error colour reads at 3.16:1 as text in
    // Light Modern, so the reading colour is mixed in; its warning colour, 2.81:1 on a light dock,
    // gives way to the amber it marks a modified file with, which holds 4.5:1 everywhere.
    {
        name: "--colour-critical",
        from: "--vscode-errorForeground",
        fallback: "#f14c4c",
        inkShare: 30,
    },
    {
        name: "--colour-warning",
        from: "--vscode-gitDecoration-modifiedResourceForeground",
        fallback: "#e2c08d",
    },

    // Data. The theme's own chart hues, which is what a lane or a branch is choosing between. Its
    // orange and yellow fall short of what a mark needs on a light ground (2.65:1 and 2.81:1), so
    // those two carry a share of the reading colour.
    {
        name: "--colour-data-blue",
        from: "--vscode-charts-blue",
        fallback: "#3794ff",
    },
    {
        name: "--colour-data-green",
        from: "--vscode-charts-green",
        fallback: "#89d185",
    },
    {
        name: "--colour-data-orange",
        from: "--vscode-charts-orange",
        fallback: "#d18616",
        inkShare: 20,
    },
    {
        name: "--colour-data-purple",
        from: "--vscode-charts-purple",
        fallback: "#b180d7",
    },
    {
        name: "--colour-data-red",
        from: "--vscode-charts-red",
        fallback: "#f14c4c",
    },
    {
        name: "--colour-data-yellow",
        from: "--vscode-charts-yellow",
        fallback: "#cca700",
        inkShare: 10,
    },
    {
        name: "--colour-data-neutral",
        from: "--vscode-charts-foreground",
        fallback: "#e7e7e7",
    },

    // A link: a name that goes somewhere - a file, a base object, an entry. The same host colour
    // as --colour-heading, under the role it actually has.
    {
        name: "--colour-link",
        from: "--vscode-textLink-foreground",
        fallback: "#4daafc",
    },
    {
        name: "--colour-link-hover",
        from: "--vscode-textLink-activeForeground",
        fallback: "#6fb3ff",
    },

    // A tag: what classifies a thing, as the editor's own count badges.
    {
        name: "--colour-badge",
        from: "--vscode-badge-background",
        fallback: "#616161",
    },
    {
        name: "--colour-badge-ink",
        from: "--vscode-badge-foreground",
        fallback: "#f8f8f8",
    },

    // Tabs inside a panel, read as the editor's own tab strip.
    {
        name: "--colour-tabs",
        from: "--vscode-editorGroupHeader-tabsBackground",
        fallback: "var(--colour-editor-ground)",
    },
    {
        name: "--colour-tabs-line",
        from: "--vscode-editorGroupHeader-tabsBorder",
        fallback: "var(--colour-line)",
    },
    {
        name: "--colour-tab",
        from: "--vscode-tab-inactiveBackground",
        fallback: "var(--colour-tabs)",
    },
    {
        name: "--colour-tab-ink",
        from: "--vscode-tab-inactiveForeground",
        fallback: "#969696",
    },
    {
        name: "--colour-tab-line",
        from: "--vscode-tab-border",
        fallback: "#252526",
    },
    {
        name: "--colour-tab-active",
        from: "--vscode-tab-activeBackground",
        fallback: "#1e1e1e",
    },
    {
        name: "--colour-tab-active-ink",
        from: "--vscode-tab-activeForeground",
        fallback: "#ffffff",
    },
    {
        name: "--colour-tab-active-edge",
        from: "--vscode-tab-activeBorderTop",
        fallback: "var(--colour-focus)",
    },
    // Hover states the actions take on, beside the two they belong to. A role whose host variable a
    // theme may leave unset falls back to the role it stands nearest, as its call sites always did:
    // VS Code leaves a colour unset when its default is the high-contrast border.
    {
        name: "--colour-action-hover",
        from: "--vscode-button-hoverBackground",
        fallback: "var(--colour-action)",
    },
    {
        name: "--colour-action-2-hover",
        from: "--vscode-button-secondaryHoverBackground",
        fallback: "var(--colour-hover)",
    },
    {
        name: "--colour-action-line",
        from: "--vscode-button-border",
        fallback: "var(--colour-line-strong)",
    },
    // The edge round what is switched on: a chosen segment, a latched button, a set filter. A
    // fill alone does not say what is on in every theme: the dark high-contrast theme's button
    // colour is the page's own black (1.14:1 against the segment beside it), and the blue of
    // Dark+ and Visual Studio Dark stands 2.17:1 there. The edge is the editor's own mark for the
    // active item, which only its high-contrast themes set, and the focus colour in every other
    // theme - their button colour itself in Dark Modern, Light Modern and Light 2026, where the
    // edge is therefore not seen.
    {
        name: "--colour-action-edge",
        from: "--vscode-contrastActiveBorder",
        fallback: "var(--colour-focus)",
    },
    // A list's other selections: the one in a list without focus, and the focused row's outline.
    {
        name: "--colour-selected-inactive",
        from: "--vscode-list-inactiveSelectionBackground",
        fallback: "var(--colour-hover)",
    },
    {
        name: "--colour-focus-outline",
        from: "--vscode-list-focusOutline",
        fallback: "var(--colour-focus)",
    },
    {
        name: "--colour-indent-guide",
        from: "--vscode-tree-indentGuidesStroke",
        fallback: "var(--colour-line-strong)",
    },
    // A resize handle under the pointer.
    {
        name: "--colour-sash",
        from: "--vscode-sash-hoverBorder",
        fallback: "var(--colour-focus)",
    },
    // Severity marks as the editor draws them in the text, beside the plain error ink above.
    {
        name: "--colour-error",
        from: "--vscode-editorError-foreground",
        fallback: "#f14c4c",
        inkShare: 10,
    },
    {
        name: "--colour-breakpoint",
        from: "--vscode-debugIcon-breakpointForeground",
        fallback: "#e51400",
    },
    {
        name: "--colour-passed",
        from: "--vscode-terminal-ansiGreen",
        fallback: "#0dbc79",
    },
    // A value the reader typed that cannot be taken.
    {
        name: "--colour-invalid",
        from: "--vscode-inputValidation-errorBackground",
        fallback: "#5a1d1d",
    },
    {
        name: "--colour-invalid-line",
        from: "--vscode-inputValidation-errorBorder",
        fallback: "#be1100",
    },
    {
        name: "--colour-invalid-ink",
        from: "--vscode-inputValidation-errorForeground",
        fallback: "var(--colour-input-ink)",
    },
    // The hint an empty input shows.
    {
        name: "--colour-placeholder",
        from: "--vscode-input-placeholderForeground",
        fallback: "var(--colour-muted)",
        inkShare: 45,
    },
    // A tooltip or popover, read as the editor's own hover.
    {
        name: "--colour-hover-widget",
        from: "--vscode-editorHoverWidget-background",
        fallback: "#252526",
    },
    {
        name: "--colour-hover-widget-ink",
        from: "--vscode-editorHoverWidget-foreground",
        fallback: "#cccccc",
    },
    {
        name: "--colour-hover-widget-line",
        from: "--vscode-editorHoverWidget-border",
        fallback: "#454545",
    },
    // A menu, read as the editor's own context menu.
    {
        name: "--colour-menu",
        from: "--vscode-menu-background",
        fallback: "var(--colour-panel)",
    },
    {
        name: "--colour-menu-ink",
        from: "--vscode-menu-foreground",
        fallback: "#cccccc",
    },
    {
        name: "--colour-menu-line",
        from: "--vscode-menu-border",
        fallback: "var(--colour-line)",
    },
    {
        name: "--colour-menu-selected",
        from: "--vscode-menu-selectionBackground",
        fallback: "var(--colour-selected)",
    },
    {
        name: "--colour-menu-selected-ink",
        from: "--vscode-menu-selectionForeground",
        fallback: "var(--colour-selected-ink)",
    },
    {
        name: "--colour-menu-separator",
        from: "--vscode-menu-separatorBackground",
        fallback: "#454545",
    },
    // A drop-down list, read as the editor's own select.
    {
        name: "--colour-dropdown",
        from: "--vscode-dropdown-background",
        fallback: "#3c3c3c",
    },
    {
        name: "--colour-dropdown-ink",
        from: "--vscode-dropdown-foreground",
        fallback: "#cccccc",
    },
    {
        name: "--colour-dropdown-line",
        from: "--vscode-dropdown-border",
        fallback: "#3c3c3c",
    },
    // A bar standing for the window's own title, and a running task's progress.
    {
        name: "--colour-title",
        from: "--vscode-titleBar-activeBackground",
        fallback: "var(--colour-panel)",
    },
    {
        name: "--colour-title-ink",
        from: "--vscode-titleBar-activeForeground",
        fallback: "var(--colour-ink)",
    },
    {
        name: "--colour-title-line",
        from: "--vscode-titleBar-border",
        fallback: "var(--colour-line-strong)",
    },
    {
        name: "--colour-progress",
        from: "--vscode-progressBar-background",
        fallback: "#0078d4",
        inkShare: 5,
    },
    // A block of code in rendered text.
    {
        name: "--colour-code-block",
        from: "--vscode-textCodeBlock-background",
        fallback: "#0a0a0a66",
    },
];

/**
 * The colour block, generated from the list above so the two can never disagree. A role with an
 * `inkShare` is that share of the reading colour mixed into its host colour.
 */
export const colourCss = `\n${colourTokens
    .map((token) => {
        const host = `var(${token.from}, ${token.fallback})`;
        const value =
            token.inkShare === undefined
                ? host
                : `color-mix(in srgb, var(${INK_ROLE}) ${token.inkShare}%, ${host})`;

        return `    ${token.name}: ${value};`;
    })
    .join("\n")}\n`;

/** The whole layer, for a panel that wants one interpolation rather than three. */
export const tokensCss = `${scaleCss}${colourCss}${fittedCss}`;

/**
 * The same layer at the document root, for the two places a Shell cannot reach.
 *
 * Custom properties are inherited down the DOM, not applied by whichever stylesheet declared the
 * rule - so interpolating the layer into a Shell covers everything inside that Shell and nothing
 * else. Two things sit outside it: a global stylesheet's rules for `html, body, #root`, which are
 * the Shell's ANCESTORS, and anything portalled to the body, which is InfoBadge's tooltip. Both
 * would resolve every var() to nothing, and a padding that resolves to nothing is not a fallback -
 * it is zero.
 *
 * Same string, two mount points. Declaring it twice on one page is harmless; declaring it in two
 * PLACES in the source would be the duplication this whole layer exists to remove.
 */
export const tokensRootCss = `:root {${tokensCss}}`;

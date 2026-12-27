// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
    dockChromeCss,
    dockHeaderCss,
    inspectorCss,
    rotarySwitchCss,
    stageChromeCss,
    stageFlyoutCss,
} from "./dockChrome";
import { scaleCss } from "./tokens";

/** Every class this stylesheet defines a rule for. */
function selectorsIn(css: string): Set<string> {
    return new Set(
        [...css.matchAll(/\.([a-zA-Z][\w-]*)\s*(?=[,{:.\s])/g)].map(
            (m) => m[1],
        ),
    );
}

describe("dockChromeCss", () => {
    /**
     * Regression guard for a collision that cost a full round of debugging.
     *
     * The dock's width sash owns a bare `.resize-handle` in locGridStyles, which is interpolated
     * after this stylesheet at equal specificity - so when the modal's grips shared that name, the
     * sash's rule won and flattened all eight of them into its own 6px full-height strip on the
     * left edge. Every handle then sat on top of the others in one place, and the dialog behaved as
     * though only its left border could be resized.
     */
    it("does not use the bare resize-handle class the dock sash already owns", () => {
        assert.ok(!selectorsIn(dockChromeCss).has("resize-handle"));
    });

    it("namespaces every modal grip so the sash rule cannot reach them", () => {
        const selectors = selectorsIn(dockChromeCss);

        for (const direction of ["n", "s", "e", "w", "ne", "nw", "se", "sw"]) {
            assert.ok(
                selectors.has(`modal-resize-${direction}`),
                `missing modal-resize-${direction}`,
            );
            assert.ok(
                !selectors.has(`resize-${direction}`),
                `unnamespaced resize-${direction}`,
            );
        }
    });

    // The box must not scroll: the grips are positioned against it, so a scrolling box would carry
    // them out of view and clip anything overhanging its edges.
    it("keeps the dialog box from scrolling, so the body scrolls instead", () => {
        assert.match(dockChromeCss, /\.modal\s*\{[^}]*overflow:\s*hidden/);
        assert.match(dockChromeCss, /\.modal-body\s*\{[^}]*overflow-y:\s*auto/);
    });

    /**
     * A row of a tree and a cell of a table are things to select, not text to paint over. Left to
     * the page's default a drag selected the characters from the press to the pointer, across
     * every row and cell between, and a shift-click the run of text between two rows.
     */
    it("lets no drag select the characters of a tree row or of a table", () => {
        assert.match(dockChromeCss, /\.tree-row\s*\{[^}]*user-select:\s*none/);
        assert.match(
            dockChromeCss,
            /\.data-table\s*\{[^}]*user-select:\s*none/,
        );
        assert.match(
            inspectorCss,
            /\.geometry-table\s*\{[^}]*user-select:\s*none/,
        );
    });

    // Without border-box the hook writes back a border-box measurement as a content-box width, and
    // the dialog grows by its own padding and border the first time it is touched.
    it("sizes the dialog as a border box, since this webview has no global reset", () => {
        assert.match(
            dockChromeCss,
            /\.modal\s*\{[^}]*box-sizing:\s*border-box/,
        );
    });

    /**
     * The readout beside a field label has to reach the far edge.
     *
     * With the label as a plain span the count simply followed the text with nothing between them,
     * and the preview's whole settings pane read as a set of typos: "Wind speed1.0", "Light
     * around45 deg", "Speed1.00x". A section title already solves this the same way.
     */
    it("pushes a field label`s count to the far edge", () => {
        assert.match(dockChromeCss, /\.field-label\s*\{[^}]*display:\s*flex/);
        assert.match(
            dockChromeCss,
            /\.field-label \.section-count\s*\{[^}]*margin-left:\s*auto/,
        );
    });

    /**
     * The heading and its count were 0.65 and 0.75 opacity, MULTIPLIED - and over
     * `descriptionForeground`, which carries alpha of its own in the shipped themes. Measured in
     * the harness the count landed at 2.53:1 against the dock, which is what the reader saw as
     * "nigh invisible with a default visual studio dark skin".
     *
     * The muted COLOUR is what makes a heading a heading here; it is uppercase, 11px and 600 as
     * well. The opacity on top of that only made it unreadable.
     */
    it("does not stack opacity on a section heading", () => {
        const title =
            dockChromeCss.match(/\.dock-section-title\s*\{[^}]*\}/)?.[0] ?? "";

        // `assert.notMatch` does not survive the test bundle's interop shim, though `match` does.
        assert.equal(/opacity/.test(title), false, title);
        // The colour comes from a role now. It used to be descriptionForeground here and the link
        // colour in .panel-section - two chromes for one thing - and the role is what settles it.
        assert.match(title, /color:\s*var\(--colour-heading\)/);
    });

    /**
     * A count is a VALUE - the one thing in the heading someone reads a number off - so it gets the
     * ordinary foreground rather than the heading's muted one.
     */
    it("gives a section count a readable colour of its own", () => {
        assert.match(
            dockChromeCss,
            /\.dock-section-title \.section-count\s*\{[^}]*color:\s*var\(--colour-ink\)/,
        );
        const count =
            dockChromeCss.match(
                /\.dock-section-title \.section-count\s*\{[^}]*\}/,
            )?.[0] ?? "";

        assert.equal(/opacity/.test(count), false, count);
    });

    /**
     * TWO elements each carrying `margin-left: auto` split the free space between them, so the
     * count shifted 88 pixels left the moment a selection chip appeared beside it. One auto margin,
     * on a wrapper, and everything inside packs against the edge in a fixed order.
     */
    it("gives the end of a section heading ONE auto margin", () => {
        assert.match(
            dockChromeCss,
            /\.dock-section-title \.title-end\s*\{[^}]*margin-left:\s*auto/,
        );
        assert.match(
            dockChromeCss,
            /\.dock-section-title \.title-end \.section-count\s*\{[^}]*margin-left:\s*0/,
        );
    });

    /**
     * `.field-note` was in the markup of six settings with no rule anywhere for it, so every
     * explanatory sentence rendered at full body weight and drowned the control it described.
     */
    it("styles the note under a field as support text, not as content", () => {
        assert.match(
            dockChromeCss,
            /\.field-note\s*\{[^}]*color:\s*var\(--colour-muted\)/,
        );
    });

    /**
     * The warning variant of the same sentence. It shares every other property with `.field-note`
     * so that it stays the same kind of text in the same place - a note that changed size or weight
     * when it had something to warn about would make the panel jump.
     */
    it("gives a field note a warning colour without changing anything else about it", () => {
        assert.match(
            dockChromeCss,
            /\.field-warn\s*\{[^}]*color:\s*var\(--colour-warning\)/,
        );
        // The size comes off the type scale now. Still asserted, because the point of the rule is
        // that a warning note is a note that changed COLOUR and nothing else.
        assert.match(
            dockChromeCss,
            /\.field-warn\s*\{[^}]*font-size:\s*var\(--font-size-smaller\)/,
        );
    });

    /** An action in a settings pane needs a surface. A borderless glyph reads as an ornament. */
    it("lays a button out as a row, so it can carry a glyph beside its label", () => {
        assert.match(dockChromeCss, /\.btn\s*\{[^}]*display:\s*inline-flex/);
    });

    /**
     * Only the search plate gave its placeholder a colour. Every other field wore the browser's own
     * grey, chosen for a light page: the contrast audit measured the problem filter's at 2.13:1 on
     * the input of 12 themes.
     */
    it("writes every placeholder in the theme's placeholder colour", () => {
        assert.match(
            dockChromeCss,
            /(^|[\s,}])::placeholder\s*\{\s*color:\s*var\(--colour-placeholder\);/m,
        );
    });
});

describe("stageChromeCss", () => {
    /**
     * The plate was the panel colour at 82%, so the 3D scene showed through it. The scene is dark
     * whatever the theme, which greyed a light theme's plate: with the icon on it drawn at 72%, an
     * icon reached 2.50:1 in Light+ over the flat backdrop, where it needs 3:1 (#488). Solid, the
     * plate reads the same over the flat backdrop, the stars and the sky.
     */
    it("draws the stage plate in the panel's own colour, with nothing of the scene through it", () => {
        const plate =
            stageChromeCss.match(/\.stage-chrome\s*\{[^}]*\}/)?.[0] ?? "";

        assert.match(plate, /background:\s*var\(--colour-panel\);/);
        assert.equal(/color-mix|transparent/.test(plate), false, plate);
    });

    it("draws the glyph of a pill at full strength", () => {
        const glyph =
            stageChromeCss.match(/\.pill-select > svg\s*\{[^}]*\}/)?.[0] ?? "";

        assert.notEqual(glyph, "");
        assert.equal(/opacity/.test(glyph), false, glyph);
    });
});

describe("dockHeaderCss", () => {
    /**
     * An icon button at rest was the reading colour at 72%, which no colour role answers for: the
     * ratio it reached depended on whatever lay under it. At rest it is the reading colour itself;
     * under the pointer it gains a ground, pressed it is filled, and only a disabled one is dimmed.
     */
    it("draws an icon button at rest at full strength", () => {
        const rest = dockHeaderCss.match(/\.icon-btn\s*\{[^}]*\}/)?.[0] ?? "";

        assert.match(rest, /color:\s*var\(--colour-ink\)/);
        assert.equal(/opacity/.test(rest), false, rest);
        assert.match(dockHeaderCss, /\.icon-btn:disabled\s*\{[^}]*opacity:/);
    });

    /**
     * The validate pill is tinted in its severity's colour. Its count and glyph were that colour
     * too, a colour on a tint of itself: 2.82:1 for a warning in Light+. The tint says the
     * severity and the glyph says it again by its shape; what is read is the reading colour.
     */
    it("writes the validate pill's count and glyph in the reading colour", () => {
        assert.match(
            dockHeaderCss,
            /\.validate-btn\.sev-ok,\s*\.validate-btn\.sev-info,\s*\.validate-btn\.sev-warning,\s*\.validate-btn\.sev-error\s*\{[^}]*color:\s*var\(--colour-ink\)/,
        );
    });
});

describe("stageFlyoutCss", () => {
    /**
     * Shared since the story graph's colour key (#128) took the preview's flyout. Where a flyout
     * sits is measured against the pill that opens it (placeStageFlyout), so the stylesheet must
     * not pin it to a corner or an edge: a rule here would fight the measured place.
     */
    it("leaves the place to the pill, pinning no corner and no edge", () => {
        assert.doesNotMatch(stageFlyoutCss, /\.stage-flyout\.(on-|from-)/);
        assert.doesNotMatch(
            stageFlyoutCss,
            /\.stage-flyout\s*\{[^}]*\b(top|bottom|left|right):/,
        );
    });

    /** The tail points at the pill, so it is on the edge that faces the pill and nowhere else. */
    it("draws the tail on the top edge or the foot, and never as a target", () => {
        assert.match(
            stageFlyoutCss,
            /\.stage-flyout-tail\.at-top\s*\{[^}]*\btop:/,
        );
        assert.match(
            stageFlyoutCss,
            /\.stage-flyout-tail\.at-bottom\s*\{[^}]*\bbottom:/,
        );
        assert.match(
            stageFlyoutCss,
            /\.stage-flyout-tail\s*\{[^}]*pointer-events:\s*none/,
        );
    });

    it("scrolls the body, never the box, so the head stays put", () => {
        assert.match(stageFlyoutCss, /\.stage-flyout\s*\{[^}]*max-height:/);
        assert.match(
            stageFlyoutCss,
            /\.stage-flyout-body\s*\{[^}]*overflow-y:\s*auto/,
        );
    });

    it("sits above the corner plate that opens it", () => {
        const layer = (css: string, selector: string): number => {
            const rule = new RegExp(
                `\\.${selector}\\s*\\{[^}]*z-index:\\s*(\\d+)`,
            ).exec(css);
            assert.ok(rule !== null, `no z-index for .${selector}`);
            return Number(rule[1]);
        };

        assert.ok(
            layer(stageFlyoutCss, "stage-flyout") >
                layer(stageChromeCss, "stage-chrome"),
        );
    });
});

describe("rotarySwitchCss", () => {
    /**
     * A position that cannot be entered must look it.
     *
     * Without its own rule a disabled position kept the enabled look - the same strength, the
     * pointer and the change under the pointer - so Edit on a read-only story graph looked
     * pressable and only its tooltip said otherwise. An enabled position is drawn at full strength
     * and gains a ground under the pointer; only the disabled one is dimmed (#488).
     */
    it("shows a disabled position as disabled", () => {
        const rest =
            rotarySwitchCss.match(/\.rotary-pos\s*\{[^}]*\}/)?.[0] ?? "";
        const disabled =
            /\.rotary-pos:disabled\s*\{[^}]*opacity:\s*([\d.]+)/.exec(
                rotarySwitchCss,
            );

        assert.notEqual(rest, "");
        assert.equal(/opacity/.test(rest), false, rest);
        assert.ok(
            disabled !== null && Number(disabled[1]) < 1,
            "a disabled position is as bright as an enabled one",
        );
        assert.match(
            rotarySwitchCss,
            /\.rotary-pos:disabled\s*\{[^}]*cursor:\s*default/,
        );
        assert.match(
            rotarySwitchCss,
            /\.rotary-pos:hover:not\(:disabled\):not\(\.active\)\s*\{[^}]*background:\s*var\(--colour-action-2-hover\)/,
        );
        assert.doesNotMatch(rotarySwitchCss, /\.rotary-pos:hover\s*\{/);
    });

    /**
     * A panel may give every button a ground under the pointer, as the story graph does. That rule
     * reaches a disabled position too, so the dial says itself that such a position keeps its
     * resting ground: PRV-30 found the disabled Edit position lighting up under the pointer.
     */
    it("keeps a disabled position's ground under the pointer", () => {
        assert.match(
            rotarySwitchCss,
            /\.rotary-pos:disabled:hover\s*\{[^}]*background:\s*var\(--colour-action-2\)/,
        );
    });

    /**
     * A position must not touch the readout.
     *
     * `RADIUS` in `RotaryModeSwitch` is the distance between their centres, so the clearance is
     * that minus both radii. At 34 against a 40px readout with a 2px border and a 24px position
     * the two overlapped, and the arc read as one lumpy shape rather than as three choices.
     */
    it("keeps the positions clear of the readout", () => {
        const size = (selector: string): number => {
            const rule = new RegExp(
                `\\.${selector}\\s*\\{[^}]*width:\\s*(\\d+)px`,
            ).exec(rotarySwitchCss);
            assert.ok(rule !== null, `no width for .${selector}`);
            return Number(rule[1]);
        };

        // Kept in step with RADIUS by hand; the constant is private to the component.
        const radius = 40;
        const border = 2;
        const clearance =
            radius -
            (size("rotary-center") / 2 + border) -
            size("rotary-pos") / 2;

        assert.ok(
            clearance > 0,
            `positions overlap the readout by ${-clearance}px`,
        );
    });

    /** A glyph that fills its circle stops the circle reading as a switch position. */
    it("leaves a ring of ground around every glyph", () => {
        // The glyph size is a token now and the face is still a fitted dimension, so the ratio is
        // measured across the two: resolve the token out of the scale rather than weakening the
        // assertion to "it names a token", which would stop checking the thing that matters.
        const named =
            /\.rotary-pos svg\s*\{[^}]*width:\s*var\((--[a-z0-9-]+)\)/.exec(
                rotarySwitchCss,
            );
        assert.ok(named !== null, "the glyph size is not taken from a token");

        const step = new RegExp(`${named[1]}\\s*:\\s*(\\d+)px`).exec(scaleCss);
        const face = /\.rotary-pos\s*\{[^}]*width:\s*(\d+)px/.exec(
            rotarySwitchCss,
        );

        assert.ok(step !== null, `${named[1]} is not defined in the scale`);
        assert.ok(face !== null);
        assert.ok(
            Number(step[1]) / Number(face[1]) < 0.5,
            "the glyph covers half its button or more",
        );
    });
});

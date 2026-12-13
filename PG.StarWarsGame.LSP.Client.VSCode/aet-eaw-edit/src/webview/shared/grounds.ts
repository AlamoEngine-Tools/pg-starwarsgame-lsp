// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The grounds a row takes on, and what each does to the colours of what is inside it (#488).
//
// A row draws its support text in --colour-muted, its icons in --colour-ink and its link marks in
// --colour-heading or --colour-link. Those roles are chosen against the page, a card and the dock.
// Lay a selection under the row and they are on another ground: measured in Light+, an icon in the
// reading colour sat on the blue selection at 1.01:1 and a link mark at 1.08:1.
//
// A custom property is inherited. So the rule that lays the ground down also says what the roles
// are on it, once, and every text and glyph inside follows without a rule of its own.
//
// Interpolated into a rule in place of its background: `.row.selected { ${selectedGround} }`. A
// rule that fills the ground another way, through a property of its own or a gradient, takes
// `onSelected` or `onWash` beside it. scripts/role-use.test.js fails a rule that lays one of
// these grounds down without its colours.

/** On the active selection, everything is the selection's own text colour. */
export const onSelected =
    "color: var(--colour-selected-ink); --colour-ink: var(--colour-selected-ink); --colour-muted: var(--colour-selected-ink); --colour-heading: var(--colour-selected-ink); --colour-link: var(--colour-selected-ink);";

/**
 * On a wash - a row under the pointer, a selection without focus - support text takes the reading
 * colour. The muted one reaches 3.78:1 on a hovered card in Dark 2026 and 4.10:1 on an inactive
 * selection in the dark default themes.
 */
export const onWash = "--colour-muted: var(--colour-ink);";

/**
 * On a tint - a colour washed into the ground, as an event card's band is its trigger's colour -
 * the reading and the support colour both become the strong text colour. The reading colour
 * itself reaches 3.99:1 on a tile of 20% purple in Light+; the editor's own text colour, which
 * holds in the default themes, is the weaker of the two in Abyss and the Solarized themes and
 * reaches 2.30:1 there. --colour-strong holds on every such tint in every theme the editor ships.
 */
export const onTint =
    "--colour-ink: var(--colour-strong); --colour-muted: var(--colour-strong);";

/** The active selection under a row. */
export const selectedGround = `background: var(--colour-selected); ${onSelected}`;

/** The selection of a list without focus. */
export const inactiveSelectedGround = `background: var(--colour-selected-inactive); ${onWash}`;

/** A row under the pointer. */
export const hoverGround = `background: var(--colour-hover); ${onWash}`;

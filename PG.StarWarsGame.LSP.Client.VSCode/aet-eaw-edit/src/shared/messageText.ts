// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A message, told from any other text by its type.
//
// A message is a sentence and ends with a full stop; a label, a fragment and a status line do not.
// The lint can check that only where it knows a text is a message, and a text written in one place
// and shown in another was out of its sight. So a message is marked where it is WRITTEN: everything
// that shows one takes a `MessageText`, and the two functions here are the only way to one. The type
// check then finds a text that reaches a reader unmarked, and the lint (`host-strings.js`,
// `catalogue-texts.js`) holds every marked text to its stop.

declare const message: unique symbol;

/** A text that is a message: a notification, an input box's reason, a panel's error or notice. */
export type MessageText = string & { readonly [message]: true };

/** Marks a catalogue text as a message: `sentence(l10n.t("..."))`, each branch of a choice its own text. */
export function sentence(text: string): MessageText {
    return text as MessageText;
}

/**
 * Marks a message that was written elsewhere: an answer of the server, whose own catalogue is held
 * to the same rule, or an exception's text. Never for a text of this catalogue.
 */
export function writtenElsewhere(text: string): MessageText {
    return text as MessageText;
}

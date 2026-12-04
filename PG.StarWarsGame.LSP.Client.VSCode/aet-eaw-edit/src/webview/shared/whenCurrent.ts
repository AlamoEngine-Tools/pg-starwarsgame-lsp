// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// An answer that is only wanted while the question still stands.

/**
 * Hands a promise's value to `apply`, unless the returned function was called first. The return
 * value is an effect's cleanup: the answer to a question an effect asked is dropped once the effect
 * has been run again or its component is gone.
 */
export function whenCurrent<T>(
    promise: Promise<T>,
    apply: (value: T) => void,
): () => void {
    let current = true;
    void promise.then((value) => {
        if (current) {
            apply(value);
        }
    });
    return () => {
        current = false;
    };
}

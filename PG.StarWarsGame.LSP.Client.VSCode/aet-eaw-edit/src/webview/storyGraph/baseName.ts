// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A file's name without its folders, for a label.

export function baseName(uri: string | null | undefined): string {
    if (!uri) {
        return "";
    }
    const idx = uri.lastIndexOf("/");
    return idx < 0 ? uri : uri.slice(idx + 1);
}

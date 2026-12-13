// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Every animation set a scene can be given (#164), asked for while the list of sets is open.

import { useEffect, useState } from "react";

import type { PreviewAnimationSet } from "../../protocol/modelPreview";
import type { ModelPreviewToWebview } from "../../protocol/panels/modelPreview";
import { useHostMessages } from "../shared/vscodeApi";
import { post } from "./previewPost";

/**
 * The sets the server lists, or null until it has answered. Asked for each time the list opens:
 * a clip saved since the last look is in it.
 */
export function useAnimationSetList(
    open: boolean,
): readonly PreviewAnimationSet[] | null {
    const [sets, setSets] = useState<PreviewAnimationSet[] | null>(null);

    useHostMessages<ModelPreviewToWebview>((message) => {
        if (message.type === "animationSets") {
            setSets(message.sets);
        }
    });
    useEffect(() => {
        if (open) {
            post({ type: "requestAnimationSets" });
        }
    }, [open]);

    return sets;
}

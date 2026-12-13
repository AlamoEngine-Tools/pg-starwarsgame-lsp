// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The story editor, put together from its parts: the core, the modules that work on it in the
// order each needs the ones before it, the gestures, and the handle the page holds.

import { createBranches } from "./branches";
import { createBuild } from "./build";
import { StoryEditorBus } from "./bus";
import { type EditorViews, createCore } from "./core";
import { installEdgeEditing } from "./edgeEditing";
import { type EditorHandle, type Session } from "./handle";
import { graphHandle } from "./handleGraph";
import { simHandle } from "./handleSim";
import { viewHandle } from "./handleView";
import { createLodWindow } from "./lodWindow";
import { createModel } from "./model";
import { createNodeOps } from "./nodeOps";
import { installPipes } from "./pipes";
import { installRewardWiring } from "./rewardWiring";

/** Builds the editor in `container` and answers with the page's handle on it. */
export async function createEditor(
    container: HTMLElement,
    bus: StoryEditorBus,
    session: Session,
    views: EditorViews,
): Promise<EditorHandle> {
    const core = createCore(container, bus, session, views);
    const branches = createBranches(core);
    const nodeOps = createNodeOps(core);
    const model = createModel(core, branches, nodeOps);
    const lodWindow = createLodWindow(core, branches, nodeOps);
    const build = createBuild(core, branches, nodeOps, model, lodWindow);
    installPipes(core, nodeOps, model, lodWindow);
    installEdgeEditing(core);
    const wiring = installRewardWiring(core);
    return {
        ...graphHandle(core, branches, nodeOps, model, lodWindow, build),
        ...simHandle(core, branches, nodeOps),
        ...viewHandle(core, branches, nodeOps, model, lodWindow),
        ...wiring,
    };
}

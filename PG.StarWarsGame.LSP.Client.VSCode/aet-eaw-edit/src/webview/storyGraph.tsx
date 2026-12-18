// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The standalone story graph's page: a webview that is the graph's alone.
//
// The graph itself is a component (storyGraphView.tsx, #385) that takes its channel and styles
// nothing above its own root. This page is what that leaves: it hands the graph the webview's
// transport as it is, seeds the panel layout, styles the page the graph fills, and mounts it.

import "./shared/l10nSetup";
import { createRoot } from "react-dom/client";
import { createGlobalStyle } from "styled-components";

import { initPanelLayout } from "./shared/panelLayoutBridge";
import { tokensRootCss } from "./shared/tokens";
import { transport, vscodeApi } from "./shared/vscodeApi";
import { PartBoundary } from "./shared/PartBoundary";
import { directChannel } from "./storyGraph/channel";
import { StoryGraph } from "./storyGraphView";

// Reads the dock and drawer sizes the host seeded into the page, and reports
// every drag back to it. Must run before anything measures itself.
initPanelLayout(vscodeApi);

const PageStyle = createGlobalStyle`
    /* The rules below style html, body and #root - the graph's ANCESTORS - so they cannot inherit
       the layer the graph's root carries. Declared at the root, it reaches both them and it. */
    ${tokensRootCss}
    * {
        box-sizing: border-box;
        margin: 0;
        padding: 0;
    }

    html, body, #root {
        height: 100%;
        overflow: hidden;
        font-family: var(--font-family-ui);
        font-size: var(--font-size-body);
        color: var(--colour-editor-ink);
        background: var(--colour-editor-ground);
        /* The whole page is the graph's canvas, so no drag leaves a text selection anywhere on
           it; the graph says why on its own root. */
        user-select: none;
        -webkit-user-select: none;
    }

    /* Text entry needs a caret and selection to be usable at all. */
    input, textarea {
        user-select: text;
        -webkit-user-select: text;
    }
`;

// One channel for the life of the page: the graph keeps the one it is first handed.
const channel = directChannel(transport);

const rootElement = document.getElementById("root");
if (rootElement) {
    createRoot(rootElement).render(
        <PartBoundary part="page">
            <PageStyle />
            <StoryGraph channel={channel} />
        </PartBoundary>,
    );
}

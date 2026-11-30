// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The standalone translation editor's bundle: the grid alone in its own tab. The grid itself is a
// component (#384), which the Mod Browser shows as a page; this is only where the tab mounts it.

import { createRoot } from "react-dom/client";

import { TranslationEditor } from "./translationEditorView";

createRoot(document.getElementById("root")!).render(<TranslationEditor />);

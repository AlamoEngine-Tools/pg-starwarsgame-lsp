// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The editor's line to the extension host: the page's own typed poster.

import { type StoryGraphToHost } from "../../../protocol/panels/storyGraph";
import { poster } from "../../shared/vscodeApi";

export const post = poster<StoryGraphToHost>();

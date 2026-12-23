// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The story graph page's root, with its stylesheet: the page's areas in the order they decide in,
// since of two rules of one weight the later wins.

import styled from "styled-components";

import { shellCanvasCss, shellKeyCss } from "./shellCanvas";
import { shellContentCss } from "./shellContent";
import { shellPaletteCss } from "./shellPalette";

export const Shell = styled.div`
    ${shellCanvasCss}
    ${shellPaletteCss}
    ${shellContentCss}
    ${shellKeyCss}
`;

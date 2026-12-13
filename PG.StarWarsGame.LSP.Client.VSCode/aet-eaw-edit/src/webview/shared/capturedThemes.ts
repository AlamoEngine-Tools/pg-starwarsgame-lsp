// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What every colour theme VS Code ships gives a webview for each host variable a colour role
// defers to. Read from the running editor by `npm run themes:capture` (ui-test/theme-colours),
// never written by hand: the role-pair contrast test measures the roles against it.

/** The editor the colours were read from. */
export const capturedFrom = "VS Code 1.149.0";

/** One shipped theme. `bundledExtra` is false for the themes of the editor's default set. */
export interface CapturedTheme {
    readonly id: string;
    readonly kind: "dark" | "light" | "hc-dark" | "hc-light";
    readonly bundledExtra: boolean;
}

/** The themes, in the column order of `capturedColours`. */
// prettier-ignore
export const capturedThemes: readonly CapturedTheme[] = [
    { id: "Light 2026", kind: "light", bundledExtra: false },
    { id: "Dark 2026", kind: "dark", bundledExtra: false },
    { id: "Dark+", kind: "dark", bundledExtra: false },
    { id: "Dark Modern", kind: "dark", bundledExtra: false },
    { id: "Light+", kind: "light", bundledExtra: false },
    { id: "Light Modern", kind: "light", bundledExtra: false },
    { id: "Visual Studio Dark", kind: "dark", bundledExtra: false },
    { id: "Visual Studio Light", kind: "light", bundledExtra: false },
    { id: "Default High Contrast", kind: "hc-dark", bundledExtra: false },
    { id: "Default High Contrast Light", kind: "hc-light", bundledExtra: false },
    { id: "Abyss", kind: "dark", bundledExtra: true },
    { id: "Kimbie Dark", kind: "dark", bundledExtra: true },
    { id: "Monokai", kind: "dark", bundledExtra: true },
    { id: "Monokai Dimmed", kind: "dark", bundledExtra: true },
    { id: "Quiet Light", kind: "light", bundledExtra: true },
    { id: "Red", kind: "dark", bundledExtra: true },
    { id: "Solarized Dark", kind: "dark", bundledExtra: true },
    { id: "Solarized Light", kind: "light", bundledExtra: true },
    { id: "Tomorrow Night Blue", kind: "dark", bundledExtra: true },
];

/**
 * Each host variable's value per theme. A null is a variable the theme leaves unset, where the
 * role's own fallback applies.
 */
// prettier-ignore
export const capturedColours: Readonly<Record<string, readonly (string | null)[]>> = {
    "--vscode-foreground": ["#202020", "#bfbfbf", "#cccccc", "#cccccc", "#616161", "#3b3b3b", "#cccccc", "#616161", "#ffffff", "#292929", "#cccccc", "#cccccc", "#cccccc", "#cccccc", "#616161", "#cccccc", "#cccccc", "#616161", "#cccccc"],
    "--vscode-peekViewTitleDescription-foreground": ["#606060", "#8c8c8c", "rgba(204, 204, 204, 0.7)", "rgba(204, 204, 204, 0.7)", "#616161", "#616161", "rgba(204, 204, 204, 0.7)", "#616161", "rgba(255, 255, 255, 0.6)", "#292929", "rgba(204, 204, 204, 0.7)", "rgba(204, 204, 204, 0.7)", "rgba(204, 204, 204, 0.7)", "rgba(204, 204, 204, 0.7)", "#616161", "rgba(204, 204, 204, 0.7)", "rgba(204, 204, 204, 0.7)", "#616161", "rgba(204, 204, 204, 0.7)"],
    "--vscode-disabledForeground": ["#bbbbbb", "#555555", "rgba(204, 204, 204, 0.5)", "rgba(204, 204, 204, 0.5)", "rgba(97, 97, 97, 0.5)", "rgba(97, 97, 97, 0.5)", "rgba(204, 204, 204, 0.5)", "rgba(97, 97, 97, 0.5)", "#a5a5a5", "#7f7f7f", "rgba(204, 204, 204, 0.5)", "rgba(204, 204, 204, 0.5)", "rgba(204, 204, 204, 0.5)", "rgba(204, 204, 204, 0.5)", "rgba(97, 97, 97, 0.5)", "rgba(204, 204, 204, 0.5)", "rgba(204, 204, 204, 0.5)", "rgba(97, 97, 97, 0.5)", "rgba(204, 204, 204, 0.5)"],
    "--vscode-editor-foreground": ["#202020", "#bbbebf", "#d4d4d4", "#cccccc", "#000000", "#3b3b3b", "#d4d4d4", "#000000", "#ffffff", "#292929", "#6688cc", "#d3af86", "#f8f8f2", "#c5c8c6", "#333333", "#f8f8f8", "#839496", "#657b83", "#ffffff"],
    "--vscode-strongForeground": ["#000000", "#ffffff", "#ffffff", "#ffffff", "#000000", "#000000", "#ffffff", "#000000", "#ffffff", "#000000", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#000000", "#ffffff", "#ffffff", "#000000", "#ffffff"],
    "--vscode-textLink-foreground": ["#0069cc", "#48a0c7", "#3794ff", "#4daafc", "#006ab1", "#005fb8", "#3794ff", "#006ab1", "#21a6ff", "#0f4a85", "#3794ff", "#3794ff", "#3794ff", "#3794ff", "#006ab1", "#3794ff", "#3794ff", "#006ab1", "#3794ff"],
    "--vscode-textLink-activeForeground": ["#0069cc", "#53a5ca", "#3794ff", "#4daafc", "#006ab1", "#005fb8", "#3794ff", "#006ab1", "#21a6ff", "#0f4a85", "#3794ff", "#3794ff", "#3794ff", "#3794ff", "#006ab1", "#3794ff", "#3794ff", "#006ab1", "#3794ff"],
    "--vscode-editor-background": ["#ffffff", "#121314", "#1e1e1e", "#1f1f1f", "#ffffff", "#ffffff", "#1e1e1e", "#ffffff", "#000000", "#ffffff", "#000c18", "#221a0f", "#272822", "#1e1e1e", "#f5f5f5", "#390000", "#002b36", "#fdf6e3", "#002451"],
    "--vscode-editorWidget-background": ["#fafafd", "#202122", "#252526", "#202020", "#f3f3f3", "#f8f8f8", "#252526", "#f3f3f3", "#0c141f", "#ffffff", "#262641", "#131510", "#1e1f1c", "#252526", "#f3f3f3", "#300000", "#00212b", "#eee8d5", "#001c40"],
    "--vscode-sideBar-background": ["#fafafd", "#191a1b", "#252526", "#181818", "#f3f3f3", "#f8f8f8", "#252526", "#f3f3f3", "#000000", "#ffffff", "#060621", "#362712", "#1e1f1c", "#272727", "#f2f2f2", "#330000", "#00212b", "#eee8d5", "#001c40"],
    "--vscode-input-background": ["#ffffff", "#191a1b", "#3c3c3c", "#313131", "#ffffff", "#ffffff", "#3c3c3c", "#ffffff", "#000000", "#ffffff", "#181f2f", "#51412c", "#414339", "#3c3c3c", "#ffffff", "#580000", "#003847", "#ddd6c1", "#001733"],
    "--vscode-input-foreground": ["#202020", "#bfbfbf", "#cccccc", "#cccccc", "#616161", "#3b3b3b", "#cccccc", "#616161", "#ffffff", "#292929", "#cccccc", "#cccccc", "#cccccc", "#cccccc", "#616161", "#cccccc", "#93a1a1", "#586e75", "#cccccc"],
    "--vscode-panel-border": ["#f0f1f2", "#2a2b2c", "rgba(128, 128, 128, 0.35)", "#2b2b2b", "rgba(128, 128, 128, 0.35)", "#e5e5e5", "rgba(128, 128, 128, 0.35)", "rgba(128, 128, 128, 0.35)", "#6fc3df", "#0f4a85", "#2b2b4a", "rgba(128, 128, 128, 0.35)", "#414339", "rgba(128, 128, 128, 0.35)", "rgba(128, 128, 128, 0.35)", "rgba(128, 128, 128, 0.35)", "#2b2b4a", "#ddd6c1", "rgba(128, 128, 128, 0.35)"],
    "--vscode-widget-border": ["#e2e2e5", "#2a2b2c", "#303031", "#313131", "#d4d4d4", "#e5e5e5", "#303031", "#d4d4d4", "#6fc3df", "#0f4a85", null, null, null, null, null, null, null, null, null],
    "--vscode-input-border": ["rgba(216, 216, 216, 0.4)", "#333536", null, "#3c3c3c", null, "#cecece", null, null, "#6fc3df", "#0f4a85", null, null, null, null, null, null, null, null, null],
    "--vscode-focusBorder": ["#0069cc", "rgba(57, 148, 188, 0.7)", "#007fd4", "#0078d4", "#0090f1", "#005fb8", "#007fd4", "#0090f1", "#f38518", "#006bbd", "#596f99", "#a57a4c", "#99947c", "#3655b5", "#9769dc", "rgba(255, 102, 102, 0.67)", "rgba(42, 161, 152, 0.6)", "#b49471", "#bbdaff"],
    "--vscode-button-background": ["#0069cc", "#297aa0", "#0e639c", "#0078d4", "#007acc", "#005fb8", "#0e639c", "#007acc", "#000000", "#0f4a85", "#2b3c5d", "#6e583b", "#75715e", "#565656", "#705697", "#883333", "rgba(42, 161, 152, 0.6)", "#ac9d57", "#0e639c"],
    "--vscode-button-foreground": ["#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff"],
    "--vscode-button-secondaryBackground": ["#eaeaea", "rgba(0, 0, 0, 0)", "#2a2d2e", "rgba(0, 0, 0, 0)", "#e8e8e8", "#e5e5e5", "#2a2d2e", "#e8e8e8", null, "#ffffff", "#061940", "rgba(124, 80, 33, 0.4)", "#3e3d32", "#444444", "#e0e0e0", "#800000", "rgba(0, 68, 84, 0.67)", "rgba(223, 202, 136, 0.27)", "rgba(255, 255, 255, 0.19)"],
    "--vscode-button-secondaryForeground": ["#202020", "#cccccc", "#cccccc", "#cccccc", "#616161", "#3b3b3b", "#cccccc", "#616161", "#ffffff", "#292929", "#cccccc", "#cccccc", "#cccccc", "#cccccc", "#616161", "#cccccc", "#cccccc", "#616161", "#cccccc"],
    "--vscode-list-hoverBackground": ["rgba(0, 0, 0, 0.08)", "rgba(255, 255, 255, 0.08)", "#2a2d2e", "#2a2d2e", "#e8e8e8", "#f2f2f2", "#2a2d2e", "#e8e8e8", "rgba(255, 255, 255, 0.1)", "rgba(15, 74, 133, 0.1)", "#061940", "rgba(124, 80, 33, 0.4)", "#3e3d32", "#444444", "#e0e0e0", "#800000", "rgba(0, 68, 84, 0.67)", "rgba(223, 202, 136, 0.27)", "rgba(255, 255, 255, 0.19)"],
    "--vscode-list-activeSelectionBackground": ["rgba(0, 0, 0, 0.14)", "rgba(255, 255, 255, 0.13)", "#04395e", "#04395e", "#0060c0", "#e8e8e8", "#04395e", "#0060c0", null, "rgba(15, 74, 133, 0.1)", "#08286b", "#7c5021", "#75715e", "#707070", "#c4d9b1", "#880000", "#005a6f", "#dfca88", "rgba(255, 255, 255, 0.38)"],
    "--vscode-list-activeSelectionForeground": ["#202020", "#ededed", "#ffffff", "#ffffff", "#ffffff", "#000000", "#ffffff", "#ffffff", null, null, "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#6c6c6c", "#ffffff", "#ffffff", "#6c6c6c", "#ffffff"],
    "--vscode-toolbar-hoverBackground": ["rgba(0, 0, 0, 0.12)", "rgba(90, 93, 94, 0.31)", "rgba(90, 93, 94, 0.31)", "rgba(90, 93, 94, 0.31)", "rgba(184, 184, 184, 0.31)", "rgba(184, 184, 184, 0.31)", "rgba(90, 93, 94, 0.31)", "rgba(184, 184, 184, 0.31)", null, null, "rgba(90, 93, 94, 0.31)", "rgba(90, 93, 94, 0.31)", "rgba(90, 93, 94, 0.31)", "rgba(90, 93, 94, 0.31)", "rgba(184, 184, 184, 0.31)", "rgba(90, 93, 94, 0.31)", "rgba(90, 93, 94, 0.31)", "rgba(184, 184, 184, 0.31)", "rgba(90, 93, 94, 0.31)"],
    "--vscode-errorForeground": ["#ad0707", "#f48771", "#f48771", "#f85149", "#a1260d", "#f85149", "#f48771", "#a1260d", "#f48771", "#b5200d", "#f48771", "#f48771", "#f48771", "#f48771", "#f1897f", "#ffeaea", "#ffeaea", "#a1260d", "#a92049"],
    "--vscode-gitDecoration-modifiedResourceForeground": ["#667309", "#e5ba7d", "#e2c08d", "#e2c08d", "#895503", "#895503", "#e2c08d", "#895503", "#e2c08d", "#895503", "#e2c08d", "#e2c08d", "#e2c08d", "#e2c08d", "#895503", "#e2c08d", "#e2c08d", "#895503", "#e2c08d"],
    "--vscode-charts-blue": ["#1a5cff", "#57a3f8", "#59a4f9", "#59a4f9", "#0063d3", "#0063d3", "#59a4f9", "#0063d3", "#59a4f9", "#0063d3", "#59a4f9", "#59a4f9", "#59a4f9", "#59a4f9", "#0063d3", "#59a4f9", "#59a4f9", "#0063d3", "#59a4f9"],
    "--vscode-charts-green": ["#388a34", "#86cf86", "#89d185", "#89d185", "#388a34", "#388a34", "#89d185", "#388a34", "#89d185", "#374e06", "#89d185", "#89d185", "#89d185", "#89d185", "#388a34", "#89d185", "#89d185", "#388a34", "#89d185"],
    "--vscode-charts-orange": ["#d18616", "#cd861a", "#d18616", "#d18616", "#d18616", "#d18616", "#d18616", "#d18616", "#ab5a00", "#0f4a85", "#d18616", "#d18616", "#d18616", "#d18616", "#d18616", "#d18616", "#d18616", "#d18616", "#d18616"],
    "--vscode-charts-purple": ["#652d90", "#ad80d7", "#b180d7", "#b180d7", "#652d90", "#652d90", "#b180d7", "#652d90", "#b180d7", "#652d90", "#b180d7", "#b180d7", "#b180d7", "#b180d7", "#652d90", "#b180d7", "#b180d7", "#652d90", "#b180d7"],
    "--vscode-charts-red": ["#ad0707", "#ef8773", "#f14c4c", "#f14c4c", "#e51400", "#e51400", "#f14c4c", "#e51400", "#f48771", "#b5200d", "#f14c4c", "#f14c4c", "#f14c4c", "#f14c4c", "#e51400", "#f14c4c", "#f14c4c", "#e51400", "#f14c4c"],
    "--vscode-charts-yellow": ["#667309", "#e0b97f", "#cca700", "#cca700", "#bf8803", "#bf8803", "#cca700", "#bf8803", "#ffd370", "#895503", "#cca700", "#cca700", "#cca700", "#cca700", "#bf8803", "#cca700", "#cca700", "#bf8803", "#cca700"],
    "--vscode-charts-foreground": ["#202020", "#cccccc", "#cccccc", "#cccccc", "#616161", "#3b3b3b", "#cccccc", "#616161", "#ffffff", "#292929", "#cccccc", "#cccccc", "#cccccc", "#cccccc", "#616161", "#cccccc", "#cccccc", "#616161", "#cccccc"],
    "--vscode-badge-background": ["#0069cc", "#307e9f", "#4d4d4d", "#616161", "#c4c4c4", "#cccccc", "#4d4d4d", "#c4c4c4", "#000000", "#0f4a85", "#0063a5", "#7f5d38", "#75715e", "#4d4d4d", "rgba(112, 86, 151, 0.67)", "#cc3333", "#047aa6", "rgba(181, 137, 0, 0.67)", "rgba(187, 218, 255, 0.8)"],
    "--vscode-badge-foreground": ["#ffffff", "#ffffff", "#ffffff", "#f8f8f8", "#333333", "#3b3b3b", "#ffffff", "#333333", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#f8f8f2", "#ffffff", "#333333", "#ffffff", "#ffffff", "#333333", "#001733"],
    "--vscode-editorGroupHeader-tabsBackground": ["#fafafd", "#191a1b", "#252526", "#181818", "#f3f3f3", "#f8f8f8", "#252526", "#f3f3f3", null, null, "#1c1c2a", "#131510", "#1e1f1c", "#282828", "#f3f3f3", "#330000", "#004052", "#d9d2c2", "#001733"],
    "--vscode-editorGroupHeader-tabsBorder": ["#f0f1f2", "#2a2b2c", "#303031", "#2b2b2b", "#d8d8d8", "#e5e5e5", "#303031", "#d8d8d8", null, null, null, null, "#414339", null, null, null, null, null, null],
    "--vscode-tab-inactiveBackground": ["#fafafd", "#191a1b", "#2d2d2d", "#181818", "#ececec", "#f8f8f8", "#2d2d2d", "#ececec", null, null, "#10192c", "#131510", "#34352f", "#404040", "#ececec", "#300a0a", "#004052", "#d3cbb7", "#001c40"],
    "--vscode-tab-inactiveForeground": ["#606060", "#8c8c8c", "#a6a6a6", "#9d9d9d", "#616161", "#616161", "#a6a6a6", "#616161", "#ffffff", "#292929", "rgba(255, 255, 255, 0.5)", "rgba(255, 255, 255, 0.5)", "#ccccc7", "#d8d8d8", "#54494b", "rgba(255, 255, 255, 0.5)", "#93a1a1", "#586e75", "rgba(255, 255, 255, 0.5)"],
    "--vscode-tab-border": ["#f0f1f2", "#2a2b2c", "#252526", "#2b2b2b", "#f3f3f3", "#e5e5e5", "#252526", "#f3f3f3", "#6fc3df", "#0f4a85", "#2b2b4a", "#252526", "#1e1f1c", "#303030", "#f3f3f3", "#252526", "#003847", "#ddd6c1", "#252526"],
    "--vscode-tab-activeBackground": ["#ffffff", "#121314", "#1e1e1e", "#1f1f1f", "#ffffff", "#ffffff", "#1e1e1e", "#ffffff", "#000000", "#ffffff", "#000c18", "#221a0f", "#272822", "#1e1e1e", "#f5f5f5", "#490000", "#002b37", "#fdf6e3", "#002451"],
    "--vscode-tab-activeForeground": ["#202020", "#bfbfbf", "#ffffff", "#ffffff", "#333333", "#3b3b3b", "#ffffff", "#333333", "#ffffff", "#292929", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#333333", "#ffffff", "#d6dbdb", "#333333", "#ffffff"],
    "--vscode-tab-activeBorderTop": ["#000000", "#3994bc", null, "#0078d4", null, "#005fb8", null, null, null, "#b5200d", null, null, null, null, null, null, null, null, null],
    "--vscode-button-hoverBackground": ["#0063c1", "#2b7da3", "#1177bb", "#026ec1", "#0062a3", "#0258a8", "#1177bb", "#0062a3", "#000000", "#0f4a85", "#344870", "#846947", "#8d8871", "#676767", "#5a4579", "#a33d3d", "rgba(50, 193, 181, 0.6)", "#8b7e44", "#1177bb"],
    "--vscode-button-secondaryHoverBackground": ["#f2f3f4", "rgba(255, 255, 255, 0.06)", "#333637", "#2b2b2b", "#ffffff", "#cccccc", "#333637", "#ffffff", null, null, "#071e4c", "rgba(149, 96, 40, 0.4)", "#4b493c", "#525252", "#ffffff", "#9a0000", "rgba(0, 82, 101, 0.67)", "rgba(238, 228, 193, 0.27)", "rgba(255, 255, 255, 0.19)"],
    "--vscode-button-border": ["#0069cc", "#297aa0", null, "rgba(255, 255, 255, 0.1)", null, "rgba(0, 0, 0, 0.1)", null, null, "#6fc3df", "#0f4a85", null, null, null, null, null, null, null, null, null],
    "--vscode-contrastActiveBorder": [null, null, null, null, null, null, null, null, "#f38518", "#006bbd", null, null, null, null, null, null, null, null, null],
    "--vscode-list-inactiveSelectionBackground": ["rgba(218, 218, 218, 0.6)", "#2c2d2e", "#37373d", "#37373d", "#e4e6f1", "#e4e6f1", "#37373d", "#e4e6f1", null, "rgba(15, 74, 133, 0.1)", "#152037", "#645342", "#414339", "#4e4e4e", "#d3dbcd", "#770000", "rgba(0, 68, 84, 0.53)", "#d1cbb8", "rgba(255, 255, 255, 0.25)"],
    "--vscode-list-focusOutline": ["#0069cc", "rgba(57, 148, 188, 0.7)", "#007fd4", "#0078d4", "#0090f1", "#005fb8", "#007fd4", "#0090f1", "#f38518", "#006bbd", "#596f99", "#a57a4c", "#99947c", "#3655b5", "#9769dc", "rgba(255, 102, 102, 0.67)", "rgba(42, 161, 152, 0.6)", "#b49471", "#bbdaff"],
    "--vscode-tree-indentGuidesStroke": ["#a9a9a9", "#585858", "#585858", "#585858", "#a9a9a9", "#a9a9a9", "#585858", "#a9a9a9", "#a9a9a9", "#a5a5a5", "#585858", "#585858", "#585858", "#585858", "#a9a9a9", "#585858", "#585858", "#a9a9a9", "#585858"],
    "--vscode-sash-hoverBorder": ["#0069cc", "rgba(57, 148, 188, 0.7)", "#007fd4", "#0078d4", "#0090f1", "#005fb8", "#007fd4", "#0090f1", "#f38518", "#006bbd", "#596f99", "#a57a4c", "#99947c", "#3655b5", "#9769dc", "rgba(255, 102, 102, 0.67)", "rgba(42, 161, 152, 0.6)", "#b49471", "#bbdaff"],
    "--vscode-editorError-foreground": ["#e51400", "#f14c4c", "#f14c4c", "#f14c4c", "#e51400", "#e51400", "#f14c4c", "#e51400", "#f48771", "#b5200d", "#f14c4c", "#f14c4c", "#f14c4c", "#f14c4c", "#e51400", "#f14c4c", "#f14c4c", "#e51400", "#f14c4c"],
    "--vscode-debugIcon-breakpointForeground": ["#e51400", "#e51400", "#e51400", "#e51400", "#e51400", "#e51400", "#e51400", "#e51400", "#e51400", "#e51400", "#e51400", "#e51400", "#e51400", "#e51400", "#e51400", "#e51400", "#e51400", "#e51400", "#e51400"],
    "--vscode-terminal-ansiGreen": ["#107c10", "#0dbc79", "#0dbc79", "#0dbc79", "#107c10", "#107c10", "#0dbc79", "#107c10", "#00cd00", "#136c13", "#d1f1a9", "#0dbc79", "#86b42b", "#86b42b", "#107c10", "#0dbc79", "#859900", "#859900", "#d1f1a9"],
    "--vscode-inputValidation-errorBackground": ["#fdeded", "#3a1d1d", "#5a1d1d", "#5a1d1d", "#f2dede", "#f2dede", "#5a1d1d", "#f2dede", "#000000", "#ffffff", "#a22d44", "#5f0d0d", "#90274a", "#5a1d1d", "#ffeaea", "#5a1d1d", "#571b26", "#f2dede", "#5a1d1d"],
    "--vscode-inputValidation-errorBorder": ["#ad0707", "#be1100", "#be1100", "#be1100", "#be1100", "#be1100", "#be1100", "#be1100", "#6fc3df", "#0f4a85", "#ab395b", "#9d2f23", "#f92672", "#be1100", "#f1897f", "#be1100", "#a92049", "#be1100", "#be1100"],
    "--vscode-inputValidation-errorForeground": ["#202020", "#bfbfbf", null, null, null, null, null, null, null, "#292929", null, null, null, null, null, null, null, null, null],
    "--vscode-input-placeholderForeground": ["#999999", "#555555", "#a6a6a6", "#989898", "#767676", "#767676", "#a6a6a6", "#767676", "rgba(255, 255, 255, 0.7)", "rgba(41, 41, 41, 0.7)", "rgba(204, 204, 204, 0.5)", "rgba(204, 204, 204, 0.5)", "rgba(204, 204, 204, 0.5)", "rgba(204, 204, 204, 0.5)", "rgba(97, 97, 97, 0.5)", "rgba(204, 204, 204, 0.5)", "rgba(147, 161, 161, 0.67)", "rgba(88, 110, 117, 0.67)", "rgba(204, 204, 204, 0.5)"],
    "--vscode-editorHoverWidget-background": ["#fafafd", "#202122", "#252526", "#202020", "#f3f3f3", "#f8f8f8", "#252526", "#f3f3f3", "#0c141f", "#ffffff", "#000c38", "#221a14", "#414339", "#252526", "#f3f3f3", "#300000", "#004052", "#ccc4b0", "#001c40"],
    "--vscode-editorHoverWidget-foreground": ["#202020", "#bfbfbf", "#cccccc", "#cccccc", "#616161", "#3b3b3b", "#cccccc", "#616161", "#ffffff", "#292929", "#cccccc", "#cccccc", "#cccccc", "#cccccc", "#616161", "#cccccc", "#cccccc", "#616161", "#cccccc"],
    "--vscode-editorHoverWidget-border": ["#e4e5e6", "#2a2b2c", "rgba(204, 204, 204, 0.2)", "rgba(204, 204, 204, 0.2)", "rgba(97, 97, 97, 0.2)", "rgba(59, 59, 59, 0.2)", "rgba(204, 204, 204, 0.2)", "rgba(97, 97, 97, 0.2)", "#6fc3df", "#0f4a85", "#004c18", "rgba(204, 204, 204, 0.2)", "#75715e", "rgba(204, 204, 204, 0.2)", "rgba(97, 97, 97, 0.2)", "rgba(204, 204, 204, 0.2)", "rgba(204, 204, 204, 0.2)", "rgba(97, 97, 97, 0.2)", "rgba(255, 255, 255, 0.27)"],
    "--vscode-menu-background": ["#fafafd", "#202122", "#252526", "#1f1f1f", "#ffffff", "#ffffff", "#252526", "#ffffff", "#000000", "#ffffff", "#181f2f", "#362712", "#1e1f1c", "#272727", "#f5f5f5", "#580000", "#00212b", "#eee8d5", "#001733"],
    "--vscode-menu-foreground": ["#202020", "#bfbfbf", "#cccccc", "#cccccc", "#616161", "#3b3b3b", "#cccccc", "#616161", "#ffffff", "#292929", "#f0f0f0", "#cccccc", "#cccccc", "#cccccc", "#616161", "#f0f0f0", "#f0f0f0", "#616161", "#f0f0f0"],
    "--vscode-menu-border": ["#e4e5e6", "#2a2b2c", "#454545", "#454545", "#d4d4d4", "#cecece", "#454545", "#d4d4d4", "#6fc3df", "#0f4a85", null, null, null, null, null, null, null, null, null],
    "--vscode-menu-selectionBackground": ["rgba(0, 105, 204, 0.1)", "rgba(57, 148, 188, 0.15)", "#0078d4", "#0078d4", "#0060c0", "#005fb8", "#0078d4", "#0060c0", null, "rgba(15, 74, 133, 0.1)", "#08286b", "#7c5021", "#75715e", "#707070", "#c4d9b1", "#880000", "#005a6f", "#dfca88", "rgba(255, 255, 255, 0.38)"],
    "--vscode-menu-selectionForeground": ["#202020", "#bfbfbf", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#ffffff", null, null, "#ffffff", "#ffffff", "#ffffff", "#ffffff", "#6c6c6c", "#ffffff", "#ffffff", "#6c6c6c", "#ffffff"],
    "--vscode-menu-separatorBackground": ["#eeeef1", "#2a2b2c", "#454545", "#454545", "rgba(97, 97, 97, 0.2)", "rgba(59, 59, 59, 0.2)", "#454545", "rgba(97, 97, 97, 0.2)", "#6fc3df", "#0f4a85", "rgba(204, 204, 204, 0.2)", "rgba(204, 204, 204, 0.2)", "rgba(204, 204, 204, 0.2)", "rgba(204, 204, 204, 0.2)", "rgba(97, 97, 97, 0.2)", "rgba(204, 204, 204, 0.2)", "rgba(204, 204, 204, 0.2)", "rgba(97, 97, 97, 0.2)", "rgba(204, 204, 204, 0.2)"],
    "--vscode-dropdown-background": ["#ffffff", "#191a1b", "#3c3c3c", "#313131", "#ffffff", "#ffffff", "#3c3c3c", "#ffffff", "#000000", "#ffffff", "#181f2f", "#51412c", "#414339", "#525252", "#f5f5f5", "#580000", "#00212b", "#eee8d5", "#001733"],
    "--vscode-dropdown-foreground": ["#202020", "#bfbfbf", "#f0f0f0", "#cccccc", "#616161", "#3b3b3b", "#f0f0f0", "#616161", "#ffffff", "#292929", "#f0f0f0", "#f0f0f0", "#f0f0f0", "#f0f0f0", "#616161", "#f0f0f0", "#f0f0f0", "#616161", "#f0f0f0"],
    "--vscode-dropdown-border": ["#d8d8d8", "#333536", "#3c3c3c", "#3c3c3c", "#cecece", "#cecece", "#3c3c3c", "#cecece", "#6fc3df", "#0f4a85", "#181f2f", "#51412c", "#414339", "#525252", "#cecece", "#580000", "rgba(42, 161, 152, 0.6)", "#d3af86", "#001733"],
    "--vscode-titleBar-activeBackground": ["#fafafd", "#191a1b", "#3c3c3c", "#181818", "#dddddd", "#f8f8f8", "#3c3c3c", "#dddddd", "#000000", "#ffffff", "#10192c", "#423523", "#1e1f1c", "#505050", "#c4b7d7", "#700000", "#002c39", "#eee8d5", "#001126"],
    "--vscode-titleBar-activeForeground": ["#606060", "#8c8c8c", "#cccccc", "#cccccc", "#333333", "#1e1e1e", "#cccccc", "#333333", "#ffffff", "#292929", "#cccccc", "#cccccc", "#cccccc", "#cccccc", "#333333", "#cccccc", "#cccccc", "#333333", "#cccccc"],
    "--vscode-titleBar-border": ["#f0f1f2", "#2a2b2c", null, "#2b2b2b", null, "#e5e5e5", null, null, "#6fc3df", "#0f4a85", null, null, null, null, null, null, null, null, null],
    "--vscode-progressBar-background": ["#0069cc", "#878889", "#0e70c0", "#0078d4", "#0e70c0", "#005fb8", "#0e70c0", "#0e70c0", "#6fc3df", "#0f4a85", "#0063a5", "#7f5d38", "#75715e", "#0e70c0", "#705697", "#cc3333", "#047aa6", "#b58900", "rgba(187, 218, 255, 0.8)"],
    "--vscode-textCodeBlock-background": ["#ececec", "#242526", "rgba(10, 10, 10, 0.4)", "#2b2b2b", "rgba(220, 220, 220, 0.4)", "#f8f8f8", "rgba(10, 10, 10, 0.4)", "rgba(220, 220, 220, 0.4)", "#000000", "#f2f2f2", "rgba(10, 10, 10, 0.4)", "rgba(10, 10, 10, 0.4)", "rgba(10, 10, 10, 0.4)", "rgba(10, 10, 10, 0.4)", "rgba(220, 220, 220, 0.4)", "rgba(10, 10, 10, 0.4)", "rgba(10, 10, 10, 0.4)", "rgba(220, 220, 220, 0.4)", "rgba(10, 10, 10, 0.4)"],
};

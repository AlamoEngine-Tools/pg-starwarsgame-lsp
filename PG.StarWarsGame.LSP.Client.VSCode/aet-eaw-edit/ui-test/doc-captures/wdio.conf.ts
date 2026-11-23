// One session of the documentation captures: one VS Code on the showcase mod in one theme, the extension
// under development, the profile of the capture briefs. run.mjs exports the workspace and starts this
// once per theme and workspace state; local only, like every UI test here.
import fs from "node:fs";
import path from "node:path";
import { client, readJson, repo } from "../paths.js";
import {
    COLOR_THEMES,
    profile,
    theme,
    WINDOW_TAG,
    workspace,
} from "./places.js";

fs.rmSync(profile, { recursive: true, force: true });
fs.mkdirSync(profile, { recursive: true });

// The server keeps the user state (dock widths, the preview's room) in a home directory: one of the
// session's own, so no capture starts from the state of the last or writes into the developer's home.
process.env.AETSWG_USER_HOME = path.join(profile, "home");

// The VS Code versions.txt records, by its binary: the service misses its own download in the cache and
// asks for the version's manifest again at every start - see ui-test/wdio.conf.ts.
const cache = path.join(repo, ".wdio-vscode-service");
const cachedBinary = ((): string | undefined => {
    const versionsFile = path.join(cache, "versions.txt");
    if (!fs.existsSync(versionsFile)) return undefined;
    const stable: { vscode?: string; chromedriver?: string } | undefined =
        readJson(versionsFile).stable;
    if (!stable?.vscode || !stable.chromedriver) return undefined;
    const binary = path.join(
        cache,
        `vscode-${process.platform}-${process.arch}-archive-${stable.vscode}`,
        "Code.exe",
    );
    return fs.existsSync(binary) ? binary : undefined;
})();

export const config: WebdriverIO.Config = {
    runner: "local",
    specs: ["./captures.spec.ts"],
    maxInstances: 1,
    capabilities: [
        {
            browserName: "vscode",
            browserVersion: "stable",
            "wdio:vscodeOptions": {
                extensionPath: client,
                ...(cachedBinary === undefined ? {} : { binary: cachedBinary }),
                workspacePath: workspace,
                storagePath: profile,
                verboseLogging: false,
                // A window on a desktop not shown: Chromium would stop drawing it, and with it the page
                // screenshots and the film.
                vscodeArgs: {
                    "disable-features": "CalculateNativeWinOcclusion",
                    "disable-backgrounding-occluded-windows": true,
                    "disable-renderer-backgrounding": true,
                },
                userSettings: {
                    "security.workspace.trust.enabled": false,
                    "workbench.startupEditor": "none",
                    "workbench.tips.enabled": false,
                    "workbench.welcomePage.walkthroughs.openOnInstall": false,
                    "update.mode": "none",
                    "extensions.autoCheckUpdates": false,
                    "extensions.autoUpdate": false,
                    "extensions.ignoreRecommendations": true,
                    "telemetry.telemetryLevel": "off",
                    // The frame is the workbench alone: the OS draws the title bar, outside the page, and
                    // nothing of the editor's own AI chrome is in it.
                    "window.titleBarStyle": "native",
                    "window.customTitleBarVisibility": "never",
                    "window.commandCenter": false,
                    "window.menuBarVisibility": "hidden",
                    "window.title": `\${rootName}\${separator}${WINDOW_TAG}`,
                    "window.zoomLevel": 0,
                    "chat.disableAIFeatures": true,
                    "workbench.colorTheme": COLOR_THEMES[theme],
                    "workbench.secondarySideBar.defaultVisibility": "hidden",
                    "workbench.layoutControl.enabled": false,
                    // The story captures run the simulator and the editor; no other capture shows either.
                    "aet-eaw-edit.experimental.storySimulator": true,
                    "aet-eaw-edit.experimental.storyEditing": true,
                    "editor.fontSize": 14,
                    "editor.minimap.enabled": false,
                    "breadcrumbs.enabled": true,
                    // Every session under the driver is a first start, so What's New would open in each.
                    "aet-eaw-edit.whatsNew.openAfterUpdate": false,
                    "aet-eaw-edit.lsp.schema.source": "local",
                    "aet-eaw-edit.lsp.schema.localPath": path.join(
                        repo,
                        "schema",
                        "eaw",
                    ),
                    "aet-eaw-edit.lsp.source.baseline.type": "local",
                    "aet-eaw-edit.lsp.source.baseline.localPath": path.join(
                        repo,
                        "baseline",
                    ),
                    // Empty, the game is found in the Steam library or the registry; set it for an install
                    // elsewhere.
                    ...(process.env.AET_GAME_DIR
                        ? {
                              "aet-eaw-edit.lsp.source.baseGameDirectory":
                                  process.env.AET_GAME_DIR,
                          }
                        : {}),
                },
            },
        },
    ],
    services: [["vscode", { cachePath: cache }]],
    framework: "mocha",
    reporters: ["spec"],
    // One capture's cap; a capture that waits longer has hung.
    mochaOpts: {
        ui: "bdd",
        timeout: Number(process.env.AET_CAPTURE_TEST_MS ?? 600_000),
    },
    logLevel: "warn",
    waitforTimeout: 60_000,
};

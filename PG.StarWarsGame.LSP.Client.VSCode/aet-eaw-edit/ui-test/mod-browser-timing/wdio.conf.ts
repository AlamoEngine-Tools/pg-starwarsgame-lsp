// Where the Mod Browser spends its time on a large project: each step a reader takes - the list, the
// tree, a unit's page - timed in the webview from the press to the last change it caused, with the long
// tasks, the answers that arrived and the size of the page beside it. The server's own share of each
// request is in its log, which this run writes at Debug level. Local only, like the protocol tests.
//
//   AET_TIMING_OPEN=<project folder> AET_TIMING_UNITS=<unit>,<unit>,... npm run timing:mod-browser
//   AET_TIMING_LABEL=dev                 the folder under out/, to keep two runs apart
//
// Nothing about a project is written here: the folder and the units come from the environment.
import fs from "node:fs";
import path from "node:path";
import { client, readJson, repo } from "../paths.js";

const open = process.env.AET_TIMING_OPEN;
if (!open || !fs.existsSync(open)) {
    throw new Error("AET_TIMING_OPEN names no folder: set it to the project folder to time.");
}
if (!process.env.AET_TIMING_UNITS) {
    throw new Error("AET_TIMING_UNITS names no unit: set it to two or more game object names, comma-separated.");
}

const storagePath = path.join("C:\\temp\\aet-vscode", "mod-browser-timing");
fs.rmSync(storagePath, { recursive: true, force: true });
fs.mkdirSync(storagePath, { recursive: true });
// The user state is read from a home directory of the run's own, so the run neither starts from the
// developer's saved state nor writes into it.
process.env.AETSWG_USER_HOME = path.join(storagePath, "home");

// The cached VS Code, started with no request: see the same lookup in ../wdio.conf.ts.
const cache = path.join(repo, ".wdio-vscode-service");
const cachedBinary = ((): string | undefined => {
    const versionsFile = path.join(cache, "versions.txt");
    if (process.platform !== "win32" || !fs.existsSync(versionsFile)) {
        return undefined;
    }
    const stable: { vscode?: string; chromedriver?: string } | undefined = readJson(versionsFile).stable;
    if (!stable?.vscode || !stable.chromedriver) {
        return undefined;
    }
    const binary = path.join(cache, `vscode-${process.platform}-${process.arch}-archive-${stable.vscode}`, "Code.exe");
    return fs.existsSync(binary) ? binary : undefined;
})();

export const config: WebdriverIO.Config = {
    runner: "local",
    specs: ["./timing.spec.ts"],
    maxInstances: 1,
    capabilities: [
        {
            browserName: "vscode",
            browserVersion: "stable",
            "wdio:vscodeOptions": {
                extensionPath: client,
                ...(cachedBinary === undefined ? {} : { binary: cachedBinary }),
                workspacePath: open,
                storagePath,
                verboseLogging: false,
                userSettings: {
                    "security.workspace.trust.enabled": false,
                    "workbench.startupEditor": "none",
                    "workbench.tips.enabled": false,
                    "update.mode": "none",
                    "extensions.autoCheckUpdates": false,
                    "telemetry.telemetryLevel": "off",
                    "chat.disableAIFeatures": true,
                    "aet-eaw-edit.whatsNew.openAfterUpdate": false,
                    "aet-eaw-edit.lsp.schema.source": "local",
                    "aet-eaw-edit.lsp.schema.localPath": path.join(repo, "schema", "eaw"),
                    "aet-eaw-edit.lsp.source.baseline.type": "local",
                    "aet-eaw-edit.lsp.source.baseline.localPath": path.join(repo, "baseline"),
                    // Each request's time on the server, in the server's file log under the run's home.
                    "aet-eaw-edit.lsp.debug.fileLogLevel": "Debug",
                },
            },
        },
    ],
    services: [["vscode", { cachePath: cache }]],
    framework: "mocha",
    reporters: ["spec"],
    mochaOpts: { ui: "bdd", timeout: 1_800_000 },
    logLevel: "warn",
    waitforTimeout: 60_000,
    // A step waits in the page for up to a minute; a call repeated after a timeout would press again.
    connectionRetryTimeout: 300_000,
    connectionRetryCount: 0,
};

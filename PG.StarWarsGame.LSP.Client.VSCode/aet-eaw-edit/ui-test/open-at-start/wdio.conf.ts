// Whether a file that is already open reaches the server when the editor starts. VS Code is started on a
// project folder with one of its files open, and the server's file log, written at Debug level, says
// whether the open arrived. One start per run: run.mjs starts it as often as asked and counts. Local only,
// like the protocol tests.
//
//   npm run rig:open-at-start                        20 starts on the repository's eaw folder
//   AET_OPEN_STARTS=40 npm run rig:open-at-start     another number of starts
//   AET_OPEN_FOLDER=<project folder> AET_OPEN_FILE=<a file in it>   another project
//
// Nothing about a project is written here: the folder and the file come from the environment.
import fs from "node:fs";
import path from "node:path";
import { client, readJson, repo } from "../paths.js";

const folder = process.env.AET_OPEN_FOLDER ?? path.join(repo, "eaw");
const file = process.env.AET_OPEN_FILE ?? path.join(folder, "Data", "XML", "Ambientmapsounds.xml");
if (!fs.existsSync(folder) || !fs.existsSync(file)) {
    throw new Error(`AET_OPEN_FOLDER and AET_OPEN_FILE name no folder and file: ${folder}, ${file}`);
}

// A profile of the start's own, which run.mjs empties before it.
const storagePath = process.env.AET_OPEN_STORAGE ?? path.join("C:\\temp\\aet-vscode", "open-at-start", "single");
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
    specs: ["./open.spec.ts"],
    maxInstances: 1,
    capabilities: [
        {
            browserName: "vscode",
            browserVersion: "stable",
            "wdio:vscodeOptions": {
                extensionPath: client,
                ...(cachedBinary === undefined ? {} : { binary: cachedBinary }),
                // Both: the folder is the project, and the file is open before the extension starts.
                workspacePath: folder,
                filePath: file,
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
                    // The line that says an open arrived is written at Debug level.
                    "aet-eaw-edit.lsp.debug.fileLogLevel": "Debug",
                },
            },
        },
    ],
    services: [["vscode", { cachePath: cache }]],
    framework: "mocha",
    reporters: ["spec"],
    mochaOpts: { ui: "bdd", timeout: 300_000 },
    logLevel: "warn",
    waitforTimeout: 60_000,
    connectionRetryTimeout: 120_000,
    connectionRetryCount: 0,
};

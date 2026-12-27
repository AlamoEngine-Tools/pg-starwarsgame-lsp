// One unit's preview in any project folder, with a probe run inside it: what the viewport holds, what a
// press changes, a picture of the window. For a report about one unit of one mod, where a protocol
// test's small fixture does not show the fault. Local only, like the protocol tests.
//
//   AET_PROBE_OPEN=<project folder> AET_PROBE_UNIT=<game object> AET_PROBE_SCRIPT=<probe.mjs>
//       npm run probe:preview
//   AET_PROBE_FILE=<model or particle file>
//                                        in place of AET_PROBE_UNIT: the file's own preview
//   AET_PROBE_LABEL=fixed                the folder under out/, to keep two runs apart
//   AET_PROBE_SHADERS=<folder>           the shader sources, for a run that draws with the Game renderer
//
// The probe is a module whose default export takes the tools of probe.spec.ts: it runs functions in
// the preview's page, takes pictures and writes lines to out/<label>/probe.log. Without one the run
// opens the unit and takes one picture. The npm script starts the run through ui-test/offDesktop.ps1,
// so the window opens on the UI tests' own desktop.
//
// Nothing about a project is written here: the folder, the unit and the probe come from the environment.
import fs from "node:fs";
import path from "node:path";
import { client, readJson, repo } from "../paths.js";

const open = process.env.AET_PROBE_OPEN;
if (!open || !fs.existsSync(open)) {
    throw new Error("AET_PROBE_OPEN names no folder: set it to the project folder to open.");
}
if (!process.env.AET_PROBE_UNIT && !process.env.AET_PROBE_FILE) {
    throw new Error("Neither AET_PROBE_UNIT nor AET_PROBE_FILE is set: name a game object, or a file to preview.");
}

const storagePath = path.join("C:\\temp\\aet-vscode", "preview-probe");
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
    specs: ["./probe.spec.ts"],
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
                    ...(process.env.AET_PROBE_SHADERS === undefined
                        ? {}
                        : { "aet-eaw-edit.shaders.directory": process.env.AET_PROBE_SHADERS }),
                },
            },
        },
    ],
    services: [["vscode", { cachePath: cache }]],
    framework: "mocha",
    reporters: ["spec"],
    mochaOpts: { ui: "bdd", timeout: 1_500_000 },
    logLevel: "warn",
    waitforTimeout: 60_000,
    // A probe's step may wait in the page; a call repeated after a timeout would press again.
    connectionRetryTimeout: 300_000,
    connectionRetryCount: 0,
};

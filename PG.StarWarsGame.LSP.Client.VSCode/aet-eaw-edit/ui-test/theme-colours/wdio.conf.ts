// Reads the colours of every colour theme VS Code ships, as a webview of the extension gets them: the
// data the role-pair contrast test (src/webview/shared/rolePairs.test.ts) holds the colour roles to
// (#488). Local only, like the protocol tests. Run it again when the harness's VS Code moves to a new
// version or a colour role defers to a host variable the capture does not hold yet.
//
//   npm run themes:capture     into ui-test/theme-colours/out/
//
// out/capturedThemes.ts is the text of src/webview/shared/capturedThemes.ts; out/all.json holds every
// colour variable of every theme, to pick another host variable for a role from. Neither is tracked.
import fs from "node:fs";
import path from "node:path";
import { client, readJson, repo } from "../paths.js";

const storagePath = path.join("C:\\temp\\aet-vscode", "theme-colours-ui");
fs.rmSync(storagePath, { recursive: true, force: true });
fs.mkdirSync(storagePath, { recursive: true });

// The stable VS Code the service ran last is started from its cached bundle, with no request: see the
// same lookup in ../wdio.conf.ts for why the service's own never hits. Deleting versions.txt moves the
// capture to the newest VS Code.
const cache = path.join(repo, ".wdio-vscode-service");
const versionsFile = path.join(cache, "versions.txt");
const stable: { vscode?: string; chromedriver?: string } | undefined = fs.existsSync(versionsFile)
    ? readJson(versionsFile).stable
    : undefined;
const binary = path.join(cache, `vscode-${process.platform}-${process.arch}-archive-${stable?.vscode}`, "Code.exe");
const cachedBinary = stable?.vscode && stable.chromedriver && fs.existsSync(binary) ? binary : undefined;

export const config: WebdriverIO.Config = {
    runner: "local",
    specs: ["./capture.spec.ts"],
    maxInstances: 1,
    capabilities: [
        {
            browserName: "vscode",
            browserVersion: "stable",
            "wdio:vscodeOptions": {
                // No folder: the colours need a webview, not a project or a server.
                extensionPath: client,
                ...(cachedBinary === undefined ? {} : { binary: cachedBinary }),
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
                    // The spec opens the page itself, so the one webview is the one it asked for.
                    "aet-eaw-edit.whatsNew.openAfterUpdate": false,
                },
            },
        },
    ],
    services: [["vscode", { cachePath: cache }]],
    framework: "mocha",
    reporters: ["spec"],
    mochaOpts: { ui: "bdd", timeout: 900_000 },
    logLevel: "warn",
    waitforTimeout: 60_000,
};

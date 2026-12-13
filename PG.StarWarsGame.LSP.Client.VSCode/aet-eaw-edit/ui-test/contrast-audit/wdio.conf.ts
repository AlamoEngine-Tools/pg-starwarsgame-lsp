// The contrast audit (#488): every panel of the extension is opened on the vanilla project and, under
// every colour theme VS Code ships, each text and icon it draws is measured against what lies under it.
// Local only, like the protocol tests.
//
//   npm run audit:contrast                           every panel, into ui-test/contrast-audit/out/current
//   AET_AUDIT_LABEL=before npm run audit:contrast    the folder under out/, to keep two states apart
//   AET_AUDIT=story npm run audit:contrast           one panel; audit.spec.ts lists them
//   AET_AUDIT_THEMES="Dark Modern,Light Modern" npm run audit:contrast
//                                                    those themes only, for a quick look
//   AET_AUDIT_SHOTS=1 npm run audit:contrast         a picture of the window per state and theme as well
//   AET_AUDIT_PROJECT=foc npm run audit:contrast     the credits grid, which only the foc project has:
//                                                    eaw keeps its texts as CSV and lists no credits file
//   node ui-test/contrast-audit/summarise.mjs before what falls short, per panel and theme
//
// It runs on the VS Code the role-pair test's colours were captured from (shared/capturedThemes.ts), so
// the two measurements are of the same editor. Nothing it writes is tracked.
import fs from "node:fs";
import path from "node:path";
import { client, readJson, repo } from "../paths.js";

const storagePath = path.join("C:\\temp\\aet-vscode", "contrast-audit-ui");
fs.rmSync(storagePath, { recursive: true, force: true });
fs.mkdirSync(storagePath, { recursive: true });

// The user state (dock widths, the preview's room) is read from a home directory: the audit gets one of
// its own, so it neither starts from the developer's saved state nor writes into it.
process.env.AETSWG_USER_HOME = path.join(storagePath, "home");

const captured = fs.readFileSync(path.join(client, "src", "webview", "shared", "capturedThemes.ts"), "utf8");
const version = /capturedFrom = "VS Code ([\d.]+)"/.exec(captured)?.[1];
if (!version) {
    throw new Error("shared/capturedThemes.ts names no VS Code version - run npm run themes:capture.");
}

// A version the service has run before is started from its cached bundle, with no request: see the
// same lookup in ../wdio.conf.ts for why the service's own never hits. versions.txt records a version
// under the name it was asked for by, "stable" or the number, and the service looks it up by that name.
const cache = path.join(repo, ".wdio-vscode-service");
const versionsFile = path.join(cache, "versions.txt");
const versions: Record<string, { vscode?: string; chromedriver?: string }> = fs.existsSync(versionsFile)
    ? readJson(versionsFile)
    : {};
const knownAs = Object.keys(versions).find((name) => versions[name].vscode === version && versions[name].chromedriver);
const binary = path.join(cache, `vscode-${process.platform}-${process.arch}-archive-${version}`, "Code.exe");
const cachedBinary = knownAs !== undefined && fs.existsSync(binary) ? binary : undefined;

// A workspace file for its window title, as the chrome pictures have one.
const workspace = path.join(storagePath, "Contrast Audit.code-workspace");
const project = process.env.AET_AUDIT_PROJECT ?? "eaw";
fs.writeFileSync(workspace, JSON.stringify({ folders: [{ path: path.join(repo, project) }] }, null, 2));

export const config: WebdriverIO.Config = {
    runner: "local",
    specs: ["./audit.spec.ts"],
    maxInstances: 1,
    capabilities: [
        {
            browserName: "vscode",
            browserVersion: cachedBinary === undefined ? version : knownAs,
            "wdio:vscodeOptions": {
                extensionPath: client,
                ...(cachedBinary === undefined ? {} : { binary: cachedBinary }),
                filePath: workspace,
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
                    // Every mode of the story graph's dial, so each state of its dock can be reached.
                    "aet-eaw-edit.experimental.storyEditing": true,
                    "aet-eaw-edit.experimental.storySimulator": true,
                    "aet-eaw-edit.lsp.schema.source": "local",
                    "aet-eaw-edit.lsp.schema.localPath": path.join(repo, "schema", "eaw"),
                    "aet-eaw-edit.lsp.source.baseline.type": "local",
                    "aet-eaw-edit.lsp.source.baseline.localPath": path.join(repo, "baseline"),
                },
            },
        },
    ],
    services: [["vscode", { cachePath: cache }]],
    framework: "mocha",
    reporters: ["spec"],
    mochaOpts: { ui: "bdd", timeout: 1_200_000 },
    logLevel: "warn",
    waitforTimeout: 60_000,
};

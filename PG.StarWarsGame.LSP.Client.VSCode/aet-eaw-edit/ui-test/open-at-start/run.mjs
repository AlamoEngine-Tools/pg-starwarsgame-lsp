// Starts the editor as often as asked on a project with one file open (see wdio.conf.ts), each start on
// the hidden desktop, and counts the starts in which the server's log holds the open of that file.
//
//   node ui-test/open-at-start/run.mjs        AET_OPEN_STARTS starts, 20 unless set
//
// Prints one line per start and the count, and writes them to out/result.json beside this file.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const client = path.resolve(here, "..", "..");
const repo = path.resolve(client, "..", "..");
const starts = Number(process.env.AET_OPEN_STARTS ?? 20);
const folder = process.env.AET_OPEN_FOLDER ?? path.join(repo, "eaw");
const file = process.env.AET_OPEN_FILE ?? path.join(folder, "Data", "XML", "Ambientmapsounds.xml");
const root = path.join("C:\\temp\\aet-vscode", "open-at-start");
const wdio = path.join(client, "node_modules", "@wdio", "cli", "bin", "wdio.js");
const offDesktop = path.join(here, "..", "offDesktop.ps1");
// The servers of a workspace log into the user's own store, one folder per workspace and one file per
// project and day: a start appends to a file the starts before it wrote.
const store = path.join(os.homedir(), ".aetswg", "logs");

/** The size of every server log in the store. */
function logSizes() {
    const sizes = new Map();
    if (!fs.existsSync(store)) {
        return sizes;
    }
    for (const dir of fs.readdirSync(store, { withFileTypes: true })) {
        if (!dir.isDirectory()) {
            continue;
        }
        for (const name of fs.readdirSync(path.join(store, dir.name))) {
            if (/^aetswg-.*\.log$/.test(name)) {
                const full = path.join(store, dir.name, name);
                sizes.set(full, fs.statSync(full).size);
            }
        }
    }
    return sizes;
}

/** What the servers wrote to their logs since the sizes were taken. */
function writtenSince(before) {
    let text = "";
    for (const [file, size] of logSizes()) {
        const from = before.get(file) ?? 0;
        if (size <= from) {
            continue;
        }
        const buffer = Buffer.alloc(size - from);
        const handle = fs.openSync(file, "r");
        fs.readSync(handle, buffer, 0, buffer.length, from);
        fs.closeSync(handle);
        text += buffer.toString("utf8");
    }
    return text;
}

// The line the server writes at Debug level when an open reaches it: the file's address, its version,
// and whether the load was still running. The pattern is fixed and the name is compared afterwards, so a
// file's name is never read as a pattern.
const openLine = /didOpen \S*\/(\S+) v\d+: gate (\w+)/g;
const openedName = path.basename(file).toLowerCase();
const results = [];
for (let start = 1; start <= starts; start++) {
    const storage = path.join(root, String(start));
    fs.rmSync(storage, { recursive: true, force: true });
    fs.mkdirSync(storage, { recursive: true });
    const before = logSizes();
    const commandLine = [process.execPath, wdio, "run", path.join(here, "wdio.conf.ts")].map((a) => `"${a}"`).join(" ");
    const run = spawnSync(
        "pwsh",
        ["-NoProfile", "-File", offDesktop, "-TimeoutSeconds", "300", "-WorkingDirectory", client, "-CommandLine", commandLine],
        // A minute past the script's own limit, which ends the tree it started.
        { stdio: ["ignore", "ignore", "inherit"], env: { ...process.env, AET_OPEN_STORAGE: storage }, timeout: 360_000 },
    );
    const log = writtenSince(before);
    const open = [...log.matchAll(openLine)].find((line) => line[1].toLowerCase() === openedName) ?? null;
    const result = {
        start,
        ready: run.status === 0,
        logFound: log.length > 0,
        opened: open !== null,
        gate: open?.[2] ?? null,
    };
    results.push(result);
    console.log(
        `start ${start}: ${result.ready ? "ready" : "NOT READY"}, ` +
            `${result.logFound ? "" : "NO SERVER LOG, "}` +
            `open ${result.opened ? `arrived (gate ${result.gate})` : "DID NOT ARRIVE"}`,
    );
}

const arrived = results.filter((r) => r.opened).length;
const summary = { folder, file, starts, arrived, ready: results.filter((r) => r.ready).length, results };
fs.mkdirSync(path.join(here, "out"), { recursive: true });
fs.writeFileSync(path.join(here, "out", "result.json"), JSON.stringify(summary, null, 2));
console.log(`the open arrived in ${arrived} of ${starts} starts`);
process.exit(arrived === starts ? 0 : 1);

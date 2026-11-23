// Takes the documentation handbook's captures of Empire at War Edit on Steve's Ewok Mod through the VS Code
// UI, in both themes, into the documentation repository's src/assets/editor/. The briefs are
// scripts/capture-briefs.md there and the list is scripts/captures.json; plan.json beside this file says
// which workspace state each capture opens and why a few are not taken.
//
//   npm run captures:docs                         every capture, both themes
//   npm run captures:docs -- xml/hover story/     those ids, or every id under a prefix ending in /
//   npm run captures:docs -- --theme light        one theme
//   npm run captures:docs -- --kind png           only the screenshots (webm: only the recordings)
//   npm run captures:docs -- --list               the plan, nothing run
//
// One VS Code per theme and workspace state, each on a fresh export of the showcase mod under
// C:\temp\aet-vscode\doc-captures. A capture whose checks fail saves nothing (its frame goes to
// doc-captures\rejected for a look) and the summary says what differed. The windows open on a desktop of
// their own (see ui-test/offDesktop.ps1) and never take the foreground; recordings are put together from
// the frames the window's page draws (film.ts), with ffmpeg. Local only, never CI.
//
// AET_DOCS_REPO  the documentation repository; ../eaw-doc-pages beside this repository by default
// AET_GAME_DIR   the game's install, when Steam and the registry do not know it
// FFMPEG         ffmpeg's path when it is not on PATH
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const client = path.resolve(here, "..", "..");
const repo = path.resolve(client, "..", "..");
const docs =
    process.env.AET_DOCS_REPO ?? path.resolve(repo, "..", "eaw-doc-pages");
const root = path.join("C:\\temp\\aet-vscode", "doc-captures");
const workspace = path.join(root, "StevesEwokMod");
const pristine = path.join(root, "pristine");
const wdio = path.join(
    client,
    "node_modules",
    "@wdio",
    "cli",
    "bin",
    "wdio.js",
);
const offDesktop = path.join(here, "..", "offDesktop.ps1");
const THEMES = ["light", "dark"];

const plan = JSON.parse(fs.readFileSync(path.join(here, "plan.json"), "utf8"));
const listed = JSON.parse(
    fs.readFileSync(path.join(docs, "scripts", "captures.json"), "utf8"),
).captures;

// The plan and the documentation's list name the same captures, or nothing runs.
const planned = Object.keys(plan.captures);
const missing = listed.filter((c) => !planned.includes(c.id)).map((c) => c.id);
const extra = planned.filter((id) => !listed.some((c) => c.id === id));
if (missing.length + extra.length > 0) {
    console.error(
        `plan.json and scripts/captures.json differ: not planned ${missing.join(", ") || "-"}; not listed ${extra.join(", ") || "-"}`,
    );
    process.exit(2);
}

const args = process.argv.slice(2);
const option = (name) => {
    const i = args.indexOf(`--${name}`);
    return i >= 0 ? args[i + 1] : undefined;
};
const flags = new Set(["--theme", "--kind"]);
const asked = args.filter(
    (a, i) => !a.startsWith("--") && !flags.has(args[i - 1]),
);
const themes = option("theme") ? [option("theme")] : THEMES;
if (themes.some((t) => !THEMES.includes(t))) {
    console.error("--theme takes light or dark");
    process.exit(2);
}
const kind = option("kind");
const unknown = asked.filter(
    (a) =>
        !listed.some(
            (c) => c.id === a || (a.endsWith("/") && c.id.startsWith(a)),
        ),
);
if (unknown.length > 0) {
    console.error(
        `No capture ${unknown.join(", ")}. Captures: ${listed.map((c) => c.id).join(", ")}`,
    );
    process.exit(2);
}
const chosen = listed.filter(
    (c) =>
        (asked.length === 0 ||
            asked.some(
                (a) => c.id === a || (a.endsWith("/") && c.id.startsWith(a)),
            )) &&
        (kind === undefined || c.kind === kind),
);

// A plan entry is a session's name, or { skip } for a capture the suite does not take.
const entry = (id) => plan.captures[id];
const skipOf = (id) => entry(id).skip;
const sessionOf = (id) => (skipOf(id) ? undefined : entry(id));

if (args.includes("--list")) {
    for (const c of chosen) {
        console.log(
            `${c.id.padEnd(30)} ${c.kind.padEnd(5)} ${skipOf(c.id) ? `skipped: ${skipOf(c.id)}` : sessionOf(c.id)}`,
        );
    }
    process.exit(0);
}

// Another UI run on this machine shares the staged server and the desktop; this one waits for it. A run
// is a wdio CLI, or a VS Code on a test profile under C:\temp\aet-vscode.
const busy = execFileSync(
    "pwsh",
    [
        "-NoProfile",
        "-Command",
        "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'wdio.cli|user-data-dir.{0,3}C:.temp.aet-vscode' -and $_.ProcessId -ne $PID } | ForEach-Object { $_.ProcessId }",
    ],
    { encoding: "utf8" },
).trim();
if (busy !== "") {
    console.error(
        `Another UI run is in flight (processes ${busy.split(/\s+/).join(", ")}); start this one when it is done.`,
    );
    process.exit(3);
}

/** Splits a CSV line on commas outside quotes. */
function cells(line) {
    const out = [];
    let cell = "";
    let quoted = false;
    for (const ch of line) {
        if (ch === '"') quoted = !quoted;
        if (ch === "," && !quoted) {
            out.push(cell);
            cell = "";
        } else cell += ch;
    }
    out.push(cell);
    return out;
}

/** A fresh export of the showcase mod at the session's ref, twice: the workspace and its pristine copy. */
function exportWorkspace(name) {
    const session = plan.sessions[name];
    fs.rmSync(workspace, { recursive: true, force: true });
    fs.rmSync(pristine, { recursive: true, force: true });
    fs.mkdirSync(root, { recursive: true });
    const zip = path.join(root, "export.zip");
    execFileSync(
        "git",
        [
            "archive",
            "--format=zip",
            "-o",
            zip,
            `${session.ref}:showcase/StevesEwokMod`,
        ],
        { cwd: docs },
    );
    for (const folder of [workspace, pristine]) {
        fs.mkdirSync(folder, { recursive: true });
        // Windows' own tar reads a zip; a Git Bash tar earlier on PATH does not.
        execFileSync(
            path.join(
                process.env.SystemRoot ?? "C:\\Windows",
                "System32",
                "tar.exe",
            ),
            ["-xf", zip, "-C", folder],
        );
    }
    fs.rmSync(zip);
    for (const rel of session.remove ?? [])
        fs.rmSync(path.join(workspace, rel), { force: true });
    if (session.dropColumn) {
        const target = path.join(workspace, session.dropColumn.file);
        const eol = /\r\n/.test(fs.readFileSync(target, "utf8"))
            ? "\r\n"
            : "\n";
        const lines = fs.readFileSync(target, "utf8").split(/\r?\n/);
        const at = cells(lines[0]).indexOf(session.dropColumn.column);
        if (at < 0)
            throw new Error(
                `${session.dropColumn.file} has no ${session.dropColumn.column} column`,
            );
        fs.writeFileSync(
            target,
            lines
                .map((l) =>
                    l === ""
                        ? l
                        : cells(l)
                              .filter((_, i) => i !== at)
                              .join(","),
                )
                .join(eol),
        );
    }
}

const results = new Map(
    chosen
        .filter((c) => skipOf(c.id))
        .map((c) => [
            c.id,
            Object.fromEntries(
                THEMES.map((t) => [t, `skipped: ${skipOf(c.id)}`]),
            ),
        ]),
);
const sessions = [
    ...new Set(chosen.map((c) => sessionOf(c.id)).filter(Boolean)),
];
/** One wdio session on a desktop of its own. */
function runSession(env, minutes) {
    const args = [wdio, "run", path.join(here, "wdio.conf.ts")];
    return spawnSync(
        "pwsh",
        [
            "-NoProfile",
            "-File",
            offDesktop,
            "-TimeoutSeconds",
            String(minutes * 60),
            "-WorkingDirectory",
            client,
            "-CommandLine",
            [process.execPath, ...args].map((a) => `"${a}"`).join(" "),
        ],
        // A minute past the script's own limit, which ends the tree it started.
        { cwd: client, stdio: "inherit", env, timeout: (minutes + 1) * 60_000 },
    );
}

for (const t of themes) {
    for (const name of sessions) {
        const ids = chosen
            .filter((c) => sessionOf(c.id) === name)
            .map((c) => c.id);
        const resultsFile = path.join(root, `results.${t}.${name}.json`);
        fs.rmSync(resultsFile, { force: true });
        console.log(`\n${t}, ${name}: ${ids.join(", ")}`);
        exportWorkspace(name);
        const run = runSession(
            {
                ...process.env,
                AET_CAPTURE_THEME: t,
                AET_CAPTURE_SESSION: name,
                AET_CAPTURE_IDS: ids.join(","),
                AET_CAPTURE_RESULTS: resultsFile,
                AET_DOCS_REPO: docs,
            },
            Number(process.env.AET_CAPTURE_MINUTES ?? 10 + 4 * ids.length),
        );
        const outcomes = fs.existsSync(resultsFile)
            ? JSON.parse(fs.readFileSync(resultsFile, "utf8"))
            : {};
        // offDesktop.ps1 ends a session past its limit itself and says so with 124.
        const killed = run.signal ?? (run.status === 124 ? "timed out" : null);
        for (const id of ids) {
            const o = outcomes[id] ?? {
                outcome: killed
                    ? `not run (session killed, ${killed})`
                    : "not run (session failed)",
            };
            const row = results.get(id) ?? {};
            row[t] = o.detail
                ? `${o.outcome}: ${o.detail.replace(/\s+/g, " ")}`
                : o.outcome;
            results.set(id, row);
        }
    }
}

console.log("");
for (const c of chosen) {
    const row = results.get(c.id) ?? {};
    for (const t of themes)
        console.log(`${c.id.padEnd(30)} ${t.padEnd(6)} ${row[t] ?? "not run"}`);
}
process.exit(
    [...results.values()].every((row) =>
        themes.every((t) => /^(pass|skipped)/.test(row[t] ?? "")),
    )
        ? 0
        : 1,
);

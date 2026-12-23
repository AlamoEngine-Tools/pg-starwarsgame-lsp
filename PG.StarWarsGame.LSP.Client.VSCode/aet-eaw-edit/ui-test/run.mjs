// Runs protocol tests through the VS Code UI, one fresh VS Code per test, one after another.
//
//   npm run test:ui                   every test with a spec in ui-test/specs
//   npm run test:ui -- PRJ-01 SET-21  those tests
//   npm run test:ui -- --keep-files SET-22
//                                     the test's files as the test before it left them
//   npm run test:ui -- --visible PRV-01
//                                     on the desktop in use, to watch the window
//   npm run test:ui -- --seed 1234    the order a run printed, again
//
// The tests that read the clipboard run first, and the run says when they are done: a locked desktop
// has no clipboard, so from then on the machine can be locked. Within each group the order is
// shuffled by a seed the run prints, so a test that leans on what another left behind fails instead
// of passing by alphabetical luck (see specOrder.mjs).
//
// The VS Code windows open on a desktop of their own (see offDesktop.ps1), so a run never takes the
// foreground from whoever is at the machine. --visible puts them on the desktop in use, where every new
// window takes the keyboard and the mouse.
//
// Each test's files and profile settings come from Start-ProtocolTest.ps1 -DryRun, the same setup
// the protocol's hand runs start from. A test the protocol reloads the window in is written in
// parts - <ID>.spec.ts, then <ID>.2.spec.ts and on - each a new VS Code on the same profile, which
// is what a reload is: a session does not survive one. Local only, never CI: the tests start real
// servers on the maintainer's game folders and take minutes each.
//
// What a part does NOT inherit: an extension's globalState. Under the driver VS Code writes no state
// database at all (measured: none in the profile, quit gracefully or not), so a test of something
// kept across a reload checks the same rule inside one window instead.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { newSeed, readsClipboard, runOrder, takeSeed } from "./specOrder.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const launcher = path.resolve(here, "..", "..", "..", "test-protocol", "0.6.0", "Start-ProtocolTest.ps1");
const wdio = path.resolve(here, "..", "node_modules", "@wdio", "cli", "bin", "wdio.js");
const specs = fs.readdirSync(path.join(here, "specs")).filter((f) => f.endsWith(".spec.ts"));
const partsOf = (id) =>
    specs
        .filter((f) => f === `${id}.spec.ts` || (f.startsWith(`${id}.`) && /^\d+$/.test(f.slice(id.length + 1, -8))))
        .sort((a, b) => a.length - b.length || a.localeCompare(b));
const available = [...new Set(specs.map((f) => f.split(".")[0]))].sort();

let taken;
try {
    taken = takeSeed(process.argv.slice(2));
} catch (error) {
    console.error(error.message);
    process.exit(2);
}
const { seed: askedSeed, rest: args } = taken;
const seed = askedSeed ?? newSeed();
const keepFiles = args.includes("--keep-files");
const visible = args.includes("--visible") || process.platform !== "win32";
const offDesktop = path.join(here, "offDesktop.ps1");
const asked = args.filter((a) => !a.startsWith("--")).map((a) => a.toUpperCase());
const unknown = asked.filter((a) => !available.includes(a));
if (unknown.length > 0) {
    console.error(`No UI spec for ${unknown.join(", ")}. Available: ${available.join(", ")}`);
    process.exit(2);
}

const read = (name) => {
    try {
        return fs.readFileSync(path.join(here, "specs", name), "utf8");
    } catch {
        return undefined;
    }
};
const chosen = asked.length > 0 ? asked : available;
const clipboard = new Set(chosen.filter((id) => readsClipboard(partsOf(id), read)));
const queue = runOrder(chosen, (id) => clipboard.has(id), seed);
console.log(`Seed ${seed} - npm run test:ui -- --seed ${seed} runs this order again.`);

const results = [];
for (const [n, id] of queue.entries()) {
    if (n > 0 && n === clipboard.size) {
        console.log(`\nThe tests that read the clipboard are done (${clipboard.size}); the machine can be locked now.\n`);
    }
    const prepared = spawnSync(
        "pwsh",
        ["-NoProfile", "-File", launcher, id, "-DryRun", ...(keepFiles ? ["-KeepFiles"] : [])],
        { stdio: "inherit" },
    );
    if (prepared.status !== 0) {
        results.push([id, "setup failed"]);
        continue;
    }
    let outcome = "pass";
    for (const [i, part] of partsOf(id).entries()) {
        const args = [wdio, "run", path.join(here, "wdio.conf.ts")];
        const env = { ...process.env, AET_UI_TEST: id, AET_UI_SPEC: part, AET_UI_FIRST: i === 0 ? "1" : "" };
        const run = visible
            ? spawnSync(process.execPath, args, { stdio: "inherit", env, timeout: 15 * 60_000 })
            : spawnSync(
                  "pwsh",
                  [
                      "-NoProfile",
                      "-File",
                      offDesktop,
                      "-TimeoutSeconds",
                      String(15 * 60),
                      "-WorkingDirectory",
                      process.cwd(),
                      "-CommandLine",
                      [process.execPath, ...args].map((a) => `"${a}"`).join(" "),
                  ],
                  // A minute past the script's own limit, which ends the tree it started.
                  { stdio: "inherit", env, timeout: 16 * 60_000 },
              );
        if (run.status !== 0) {
            outcome = (run.signal ? `killed (${run.signal})` : "fail") + (i > 0 ? ` in ${part}` : "");
            break;
        }
    }
    results.push([id, outcome]);
}

console.log("");
console.log(`Seed ${seed}`);
for (const [id, outcome] of results) {
    console.log(`${id}  ${outcome}`);
}
process.exit(results.every(([, outcome]) => outcome === "pass") ? 0 : 1);

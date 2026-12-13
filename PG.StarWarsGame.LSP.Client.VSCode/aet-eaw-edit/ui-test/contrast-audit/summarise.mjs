// What an audit run found, read from ui-test/contrast-audit/out/<label>/*.json:
//
//   node ui-test/contrast-audit/summarise.mjs before
//
// Prints, and writes beside the run as summary.txt: how many places fall short per panel state and
// theme, each such place with the lowest ratio it reaches and the themes it fails in, what makes the
// places fall short, and how the role pairs the panels draw compare with the table the unit test
// holds (shared/rolePairs.ts). issue-comment.md beside it is the record for the issue: the counts,
// without the places.
//
// A place is a text or an icon by where it sits (see walk.js). It counts as falling short when it is
// below 4.5:1 for text or 3:1 for an icon, and is none of: disabled or dimmed by a lens (both held to
// no ratio), in an area that keeps fixed colours by design, over a picture or the 3D scene, or over a
// background image - those are listed apart, as what the walk cannot judge.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildSync } from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const label = process.argv[2] ?? "current";
const dir = path.join(here, "out", label);
if (!fs.existsSync(dir)) {
    console.error(`No audit run at ${dir}`);
    process.exit(2);
}

const LEAST = { text: 4.5, mark: 3 };
const APART = ["disabled", "lens-dim", "fixed-colour", "over-picture", "background-image"];
// The areas that keep fixed colours by design (#488 C-2), by a class of the place: the encyclopedia's
// card preview, on its own panel and as a tile of a Mod Browser entry, and a hardpoint's health display.
const FIXED = [/\.preview-stage\b/, /\.panel-body > div\.card > div$/, /\.card-health/];

// The table of the unit test, built from its source so the two cannot disagree.
const built = path.join(dir, "rolePairs.mjs");
buildSync({
    entryPoints: [path.join(here, "..", "..", "src", "webview", "shared", "rolePairs.ts")],
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: built,
    logLevel: "error",
});
const { rolePairs } = await import(pathToFileURL(built).href);
fs.rmSync(built);
// A pair is drawn on the nearest thing under it; the table names what is under that as well. A pair
// held as text is held as a mark too, since text is held to more.
const tabled = new Set(rolePairs.map((pair) => `${pair.kind} ${pair.ink} on ${pair.on[0]}`));
const held = (kind, ink, ground) => tabled.has(`text ${ink} on ${ground}`) || tabled.has(`${kind} ${ink} on ${ground}`);

const states = fs
    .readdirSync(dir)
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")));
const themes = [...new Set(states.flatMap((state) => Object.keys(state.themes)))];
const captured = fs.readFileSync(path.join(here, "..", "..", "src", "webview", "shared", "capturedThemes.ts"), "utf8");
const editor = /capturedFrom = "([^"]+)"/.exec(captured)?.[1] ?? "VS Code";
const defaults = new Set([...captured.matchAll(/\{ id: "([^"]+)", kind: "[a-z-]+", bundledExtra: false \}/g)].map((m) => m[1]));

const lines = [];
const say = (line = "") => lines.push(line);

const short = (group) => group.ratio < LEAST[group.kind];
const apart = (group) =>
    FIXED.some((area) => area.test(group.where)) ? "fixed-colour" : group.flags.find((flag) => APART.includes(flag));
const reasons = (group) => [...new Set([...(FIXED.some((area) => area.test(group.where)) ? ["fixed-colour"] : []), ...group.flags])];
const bare = (role) => (role ?? "(no role)").replace("--colour-", "");

// 1. How many places fall short, per state and theme.
say(`Audit run "${label}": ${states.length} panel states, ${themes.length} themes`);
say();
say("Places that fall short, per panel state and theme");
const width = Math.max(...states.map((state) => state.state.length)) + 2;
say("".padEnd(width) + themes.map((_, i) => String(i + 1).padStart(4)).join("") + "  total");
const perTheme = themes.map(() => 0);
for (const state of states) {
    const counts = themes.map((theme) => (state.themes[theme]?.groups ?? []).filter((g) => short(g) && !apart(g)).length);
    counts.forEach((count, i) => (perTheme[i] += count));
    say(state.state.padEnd(width) + counts.map((c) => String(c).padStart(4)).join("") + String(counts.reduce((a, b) => a + b, 0)).padStart(7));
}
say("all".padEnd(width) + perTheme.map((c) => String(c).padStart(4)).join("") + String(perTheme.reduce((a, b) => a + b, 0)).padStart(7));
say();
themes.forEach((theme, i) => say(`${String(i + 1).padStart(4)} = ${theme}`));

// 2. Each place that falls short, by state, with the roles it is drawn in.
const CAUSES = [
    "Opacity on the text or icon",
    "A role on a role",
    "A role on a ground no role gave",
    "A colour no role gave, or a mix",
    "An event card the simulation dims",
];
const causes = { inDefault: Object.fromEntries(CAUSES.map((c) => [c, 0])), extrasOnly: Object.fromEntries(CAUSES.map((c) => [c, 0])) };
const listedApart = Object.fromEntries(APART.map((reason) => [reason, 0]));
for (const state of states) {
    const named = new Map();
    for (const entry of state.roles ?? []) {
        const id = `${entry.kind}|${entry.where}`;
        named.set(id, (named.get(id) ?? new Set()).add(`${bare(entry.ink)} on ${bare(entry.ground)}`));
    }
    const places = new Map();
    for (const theme of themes) {
        for (const group of state.themes[theme]?.groups ?? []) {
            if (!short(group)) continue;
            const id = `${group.kind}|${group.where}|${apart(group) ?? ""}`;
            const place = places.get(id) ?? { ...group, themes: new Set(), lowest: Infinity, opacities: new Set() };
            place.themes.add(theme);
            place.lowest = Math.min(place.lowest, group.ratio);
            place.opacities.add(group.opacity);
            places.set(id, place);
        }
    }
    for (const place of places.values()) {
        if (apart(place)) {
            listedApart[apart(place)]++;
            continue;
        }
        const lowest = Math.min(...place.opacities);
        const roles = [...(named.get(`${place.kind}|${place.where}`) ?? [])];
        const cause =
            state.state === "story-simulation" && lowest <= 0.25
                ? CAUSES[4]
                : lowest < 1
                  ? CAUSES[0]
                  : roles.length === 0 || roles[0].startsWith("(no role) on")
                    ? CAUSES[3]
                    : roles[0].endsWith("on (no role)")
                      ? CAUSES[2]
                      : CAUSES[1];
        causes[[...place.themes].some((theme) => defaults.has(theme)) ? "inDefault" : "extrasOnly"][cause]++;
    }
    for (const [title, wanted] of [
        ["falls short", (place) => !apart(place)],
        ["listed apart", (place) => apart(place)],
    ]) {
        const rows = [...places.values()].filter(wanted).sort((a, b) => b.themes.size - a.themes.size || a.lowest - b.lowest);
        if (rows.length === 0) continue;
        say();
        say(`${state.state} - ${title} (${rows.length})`);
        for (const place of rows) {
            const opacity = [...place.opacities].filter((o) => o < 1).sort();
            const roles = [...(named.get(`${place.kind}|${place.where}`) ?? [])];
            say(
                `  ${place.kind.padEnd(4)} ${place.lowest.toFixed(2).padStart(5)}:1  ${String(place.themes.size).padStart(2)} themes  ${place.where}` +
                    (reasons(place).length > 0 ? `  [${reasons(place).join(", ")}]` : "") +
                    (opacity.length > 0 ? `  opacity ${opacity.join(", ")}` : "") +
                    (roles.length > 0 ? `  {${roles.slice(0, 3).join("; ")}}` : ""),
            );
        }
    }
}

// 3. The pairs the panels draw against the table of the unit test.
const drawn = new Map();
const unnamed = { ink: 0, ground: 0, places: 0 };
for (const state of states) {
    for (const entry of state.roles ?? []) {
        if (apart(entry)) continue;
        unnamed.places++;
        if (entry.ink === null) unnamed.ink++;
        else if (entry.ground === null) unnamed.ground++;
        if (entry.ink === null || entry.ground === null) continue;
        const pair = `${entry.kind} ${entry.ink} on ${entry.ground}`;
        const seen = drawn.get(pair) ?? { states: new Set(), where: entry.where, kind: entry.kind, ink: entry.ink, ground: entry.ground };
        seen.states.add(state.state);
        drawn.set(pair, seen);
    }
}
say();
say("Role pairs the panels draw that the table does not hold");
for (const [pair, seen] of [...drawn].sort()) {
    if (held(seen.kind, seen.ink, seen.ground)) continue;
    say(`  ${pair}  in ${seen.states.size} states, as at ${seen.where}`);
}
say();
say("Role pairs of the table no panel state drew");
const drawnAs = new Set([...drawn.values()].flatMap((seen) => [`text ${seen.ink} on ${seen.ground}`, `mark ${seen.ink} on ${seen.ground}`]));
for (const pair of [...tabled].sort()) {
    if (!drawnAs.has(pair) && !(pair.startsWith("mark ") && drawnAs.has(pair.replace("mark ", "text ")))) say(`  ${pair}`);
}
say();
say(
    `Of ${unnamed.places} places, ${unnamed.ink} draw in a colour no role gave or one mixed from a role, ` +
        `and ${unnamed.ground} more lie on such a ground.`,
);

// 4. What makes the places fall short.
const sum = (counts) => Object.values(counts).reduce((a, b) => a + b, 0);
say();
say(`What makes a place fall short: ${sum(causes.inDefault)} places in a theme of the default set, ${sum(causes.extrasOnly)} more in bundled extras only`);
for (const cause of CAUSES) say(`  ${String(causes.inDefault[cause]).padStart(4)} ${String(causes.extrasOnly[cause]).padStart(4)}  ${cause}`);
say(`Listed apart: ${APART.map((reason) => `${listedApart[reason]} ${reason}`).join(", ")}`);

// 5. The canvases that kept an earlier theme's picture. A canvas is drawn by script, so a theme
// switch reaches it only if something draws it again: one that shows the same pixels under themes of
// two kinds (a dark and a light one, say) did not follow the switch.
const stale = [];
for (const state of states) {
    const byCanvas = new Map();
    for (const theme of themes) {
        const walked = state.themes[theme];
        for (const canvas of walked?.canvases ?? []) {
            if (!canvas.drawn) continue;
            const byDigest = byCanvas.get(canvas.where) ?? new Map();
            byDigest.set(canvas.digest, (byDigest.get(canvas.digest) ?? []).concat([[theme, walked.theme.kind]]));
            byCanvas.set(canvas.where, byDigest);
        }
    }
    for (const [where, byDigest] of byCanvas) {
        const same = [...byDigest.values()].find((shown) => new Set(shown.map(([, kind]) => kind)).size > 1);
        if (same) stale.push({ state: state.state, where, themes: same.map(([theme]) => theme) });
    }
}
const measuredCanvases = states.some((state) => Object.values(state.themes).some((walked) => walked.canvases));
if (measuredCanvases) {
    say();
    say(`Canvases that kept an earlier theme's picture after a switch: ${stale.length}`);
    for (const canvas of stale) say(`  ${canvas.state}  ${canvas.where}  (the same under ${canvas.themes.join(", ")})`);
}

const text = lines.join("\n") + "\n";
fs.writeFileSync(path.join(dir, "summary.txt"), text);
process.stdout.write(text);

// The record for the issue.
const defaultThemes = themes.filter((theme) => defaults.has(theme));
const extraThemes = themes.filter((theme) => !defaults.has(theme));
const failing = (state, list) =>
    list.reduce((total, theme) => total + (state.themes[theme]?.groups ?? []).filter((g) => short(g) && !apart(g)).length, 0);
const worst = (state, list) =>
    list
        .map((theme) => [theme, (state.themes[theme]?.groups ?? []).filter((g) => short(g) && !apart(g)).length])
        .sort((a, b) => b[1] - a[1])[0];
const comment = [
    `### Contrast audit: ${label}`,
    "",
    `Measured on ${editor}: ${states.length} panel states under the ${themes.length} colour themes it ships ` +
        `(${defaultThemes.length} of the default set, ${extraThemes.length} bundled extras). A place is a text or an icon ` +
        "by where it sits in a panel. It falls short below 4.5:1 for text and below 3:1 for an icon.",
    "",
    "| Panel state | Default set | Worst default theme | Bundled extras | Worst extra theme |",
    "|---|---:|---|---:|---|",
    ...states.map((state) => {
        const [d, e] = [worst(state, defaultThemes), worst(state, extraThemes)];
        // A run of default themes only has no worst extra theme to name.
        const named = (found) => (!found || found[1] === 0 ? "-" : `${found[0]} - ${found[1]}`);
        return `| ${state.state} | ${failing(state, defaultThemes)} | ${named(d)} | ${failing(state, extraThemes)} | ${named(e)} |`;
    }),
    `| **All** | **${states.reduce((t, s) => t + failing(s, defaultThemes), 0)}** | | **${states.reduce((t, s) => t + failing(s, extraThemes), 0)}** | |`,
    "",
    "The numbers are places that fall short, summed over the themes of the column.",
    "",
    `Distinct places that fall short: ${sum(causes.inDefault)} in a theme of the default set, ${sum(causes.extrasOnly)} more in bundled extras only.`,
    "",
    "| What makes the place fall short | Default set | Extras only |",
    "|---|---:|---:|",
    ...CAUSES.map((cause) => `| ${cause} | ${causes.inDefault[cause]} | ${causes.extrasOnly[cause]} |`),
    "",
    `Measured and not counted: ${listedApart.disabled} disabled places, ${listedApart["lens-dim"]} dimmed by a lens, ` +
        `${listedApart["over-picture"]} over the 3D scene or a picture, ` +
        `${listedApart["background-image"]} over a background image, ${listedApart["fixed-colour"]} in an area that keeps fixed colours by design.`,
    "",
    "Not reached by the walk: a hovered or focused control, an open menu or dropdown, an invalid input.",
    "",
    ...(measuredCanvases
        ? [`Canvases that kept an earlier theme's picture after a theme switch with the panel open: ${stale.length}.`, ""]
        : []),
].join("\n");
fs.writeFileSync(path.join(dir, "issue-comment.md"), comment);

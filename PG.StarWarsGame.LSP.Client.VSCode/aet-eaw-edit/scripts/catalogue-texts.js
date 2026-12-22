// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Holds every catalogue to the text rules in `textRules.js`: the manifest's `package.nls.json`, the
// l10n bundle the host and webviews draw from, and the server's `ServerMessages.resx`. A label is
// told from a message by where it is used - the manifest field, the place in the code a bundle text
// is passed, the key's family in the resx - because only a label loses its full stop. Run directly,
// it fails `npm run lint` on any text that breaks a rule.
//
// The tool's own words (`toolWords` in `textRules.js`) are held by a ratchet: `tool-words.recorded.json`
// lists the texts that carry one today. A text with a word it is not recorded with fails, and so does
// a record whose text lost the word - `--prune` drops those, and nothing ever adds one. A bundle
// text's key is the text itself, so an edited text is a new one: it leaves its record behind and has
// to pass without the word.

const fs = require("node:fs");
const path = require("node:path");

const {textProblems, toolWords} = require("./textRules");
const {userFacingStrings} = require("./manifest-strings");

/** Manifest fields that name a thing rather than describe it. */
const MANIFEST_LABELS = new Set([
    "title",
    "shortTitle",
    "category",
    "displayName",
    "name",
    "label",
    "contextualTitle",
    "enumItemLabels",
]);

/** Server keys whose text is a label: quick-fix titles, code lenses, inlay hints, nouns, rows of the Mod Browser. */
const SERVER_LABEL =
    /^(FixTitle|AssetKind|DiagnosticGroup|ModBrowser|StartupPipeline|StartupProgress)_|^Suppression_(AcrossProject|DiagnosticAcrossProject|ForThis|InThisFile|OpenReport|ReportOn)|Action_|CodeLens_|InlayHint_|_(Noun|RepairTitle|ChapterTarget|FunctionTarget)$/;

/**
 * Server keys whose text is a fragment, which owes no full stop (#530). Every other server text is a
 * message, a sentence, and does. A new key is a message until its family is listed here.
 */
const SERVER_FRAGMENT = new RegExp(
    [
        // A part another message is composed from; the composing message carries the stop.
        "_(Expectation|Consequence|Repair|Requirement|Problem|Separator)$",
        "(Consequence|AndMore)$",
        "^AnimationOverride_ClipMoves",
        "^RunnableModLayout_",
        "^TypeMigrator_",
        "^SoundEntry_Shape",
        "^Suppressions_(Cause|DeadEntry)",
        "^DamageStageNotOnModel_(Stage|Stages|TagsNone|TagsOnly)$",
        "^(ApplicableUnitRule|AssetTiers|BooleanGatedRequirement|CaseSensitiveTags|DamageAbsorbsNothing)_",
        "^(DeathAnimationClip|LuaTypeNames|StoryDialogReference|HullFiringArc|PreviewSubMesh|CloakKeepsParts)_",
        "^EitherOrRequirement_(DoesNothing|Off|SetOneToYes)$",
        "^HardpointBoneNotOnModel_(OwnModel|OwnerModel)$",
        "^HardpointModeRowWithoutAbility_(NoAbility|Abilities)$",
        "^(EditBatch|LocLayer|StoryCommand)_A(LowerLayer|Dependency)$",
        "^EngineTextLimit_(ObjectName|Tag)$",
        "^MissingRequiredTag_(ReportsItAsUnset|AndTheEngine)$",
        "^ReferenceResolution_BehaviourSeparator$",
        "^ModProject_AtLine",
        "^CampaignStoryAttachment_InCampaign$",
        "^LuaPooledState_RunsAtDefinitionTime$",
        "^LuaStateMachine_AnonymousHandler$",
        "^LuaUpvalue_(Function|Local)Declaration$",
        "^ParticleNotice_Emitters?$",
        "^VariantAdditiveMerge_ItsValue$",
        "^LuaDebugAdapter_Script$",
        "^DuplicateDefinition_(Kept|Other)Definition$",
        "^NameCrcCollision_SameNameHash$",
        "^PreviewScene_(Muzzle|PlacedAt)",
        "^IncomeSplitHandlers_TheEngine$",
        "^TagComparison_ButIsAgainst$",
        // A line of a hover card, a hint or a completion list.
        "^(HoverUtility|LuaCompletion|LuaHover|ValueTypeHint|TupleSlotHover|EffectiveObject|TupleItems)_",
        // The title of an action: a quick fix, a command, an undo name.
        "^StoryCommand_(Add|Attach|Create|Delete|Detach|Remove|Rename|Retarget|Set)",
        "^XmlGameReader_(Insert|Move|Remove|Rename|Separate|Use|Close)",
        "_ApplyTheEngineS",
        "^XmlStructuralValidator_EndDeclaration$",
        "^XmlStructureRepair_",
        "^LocGetRows_DatIsBuilt$",
        // A status line or an entry of the story simulator's log: a readout.
        "^ServerStatus_",
        "^StorySim(World|Lua|Service)?_",
        "^StoryGraph_(ControlTarget|Prerequisite)$",
        // A group's description: a noun phrase beside its name.
        "^DiagnosticGroupDescription_",
    ].join("|"),
);

const KEY = /^%([\w.-]+)%$/;

function unescapeXml(text) {
    return text
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, "&");
}

/** The entries of a `.resx` document. */
function resxEntries(xml) {
    const entries = [];
    const data = /<data name="([^"]+)"[^>]*>\s*<value>([\s\S]*?)<\/value>/g;
    for (let m = data.exec(xml); m !== null; m = data.exec(xml)) {
        const label = SERVER_LABEL.test(m[1]);
        entries.push({
            source: "ServerMessages.resx",
            key: m[1],
            text: unescapeXml(m[2]),
            label,
            sentence: !label && !SERVER_FRAGMENT.test(m[1]),
        });
    }
    return entries;
}

/** The manifest's catalogue texts, each marked by the field that shows it. */
function manifestEntries(manifest, nls) {
    const seen = new Map();
    for (const s of userFacingStrings(manifest)) {
        const match = KEY.exec(s.value);
        if (match === null || !(match[1] in nls)) continue;
        const field = s.path
            .split("/")
            .filter((part) => !/^\d+$/.test(part))
            .pop();
        const entry = seen.get(match[1]) ?? {
            source: "package.nls.json",
            key: match[1],
            text: nls[match[1]],
            label: false,
            // A description is a tooltip: one clause takes no stop, several sentences keep theirs.
            sentence: false,
        };
        entry.label = entry.label || MANIFEST_LABELS.has(field);
        seen.set(match[1], entry);
    }
    return [...seen.values()];
}

/**
 * The bundle's texts, a label wherever any use of it is, and a message wherever one is marked as
 * such by `sentence(...)`. The bundle has no key families, so the place a text is written is all
 * that tells the two apart; a text of neither kind owes only the stop of a last sentence.
 */
function bundleEntries(bundle, calls) {
    const labels = new Set(calls.filter((c) => c.label).map((c) => c.text));
    const messages = new Set(calls.filter((c) => c.message).map((c) => c.text));
    const afterColon = new Set(calls.filter((c) => c.afterColon).map((c) => c.text));
    return Object.keys(bundle).map((text) => ({
        source: "bundle.l10n.json",
        key: text,
        text: typeof bundle[text] === "string" ? bundle[text] : bundle[text].message,
        label: labels.has(text),
        sentence: messages.has(text),
        afterColon: afterColon.has(text),
    }));
}

/** One line per broken rule. */
function problemsIn(entries) {
    return entries.flatMap((e) =>
        textProblems(e.text, {label: e.label, sentence: e.sentence, afterColon: e.afterColon}).map(
            (p) => `${e.source} ${e.key}: ${p.rule} - ${p.detail}`,
        ),
    );
}

/**
 * One line per text that holds a tool word it is not recorded with, and per record that no longer
 * holds: its text lost the word, or is gone.
 *
 * @param {{source: string, key: string, text: string}[]} entries The catalogues' texts.
 * @param {Record<string, Record<string, string[]>>} recorded The words each text is known to hold, by source and key.
 */
function ratchetProblems(entries, recorded) {
    const problems = [];
    const met = new Set();
    for (const e of entries) {
        const words = toolWords(e.text);
        const known = recorded[e.source]?.[e.key] ?? [];
        met.add(`${e.source}\n${e.key}`);
        for (const word of words.filter((w) => !known.includes(w))) {
            problems.push(`${e.source} ${e.key}: tool-word - '${word}' is a word of the tool's inside`);
        }
        for (const word of known.filter((w) => !words.includes(w))) {
            problems.push(`${e.source} ${e.key}: stale-record - '${word}' is recorded and no longer in the text`);
        }
    }
    for (const [source, keys] of Object.entries(recorded)) {
        for (const key of Object.keys(keys)) {
            if (!met.has(`${source}\n${key}`)) problems.push(`${source} ${key}: stale-record - the text is gone`);
        }
    }
    return problems;
}

/** The records that still hold: a word leaves with its text, and none is ever added. */
function pruned(entries, recorded) {
    const kept = {};
    for (const e of entries) {
        const known = recorded[e.source]?.[e.key];
        if (known === undefined) continue;
        const words = toolWords(e.text);
        const still = known.filter((w) => words.includes(w));
        if (still.length > 0) (kept[e.source] ??= {})[e.key] = still;
    }
    return kept;
}

module.exports = {resxEntries, manifestEntries, bundleEntries, problemsIn, ratchetProblems, pruned};

if (require.main === module) {
    const client = path.join(__dirname, "..");
    const repo = path.join(client, "..", "..");
    const read = (file) => fs.readFileSync(file, "utf8");
    const {catalogueCalls, hostFiles, webviewFiles} = require("./host-strings");

    const src = path.join(client, "src");
    const calls = [...hostFiles(src), ...webviewFiles(path.join(src, "webview"))].flatMap((f) =>
        catalogueCalls(f),
    );
    const entries = [
        ...manifestEntries(
            JSON.parse(read(path.join(client, "package.json"))),
            JSON.parse(read(path.join(client, "package.nls.json"))),
        ),
        ...bundleEntries(JSON.parse(read(path.join(client, "l10n", "bundle.l10n.json"))), calls),
        ...resxEntries(
            read(path.join(repo, "PG.StarWarsGame.LSP.Core", "Resources", "ServerMessages.resx")),
        ),
    ];
    const recordedFile = path.join(__dirname, "tool-words.recorded.json");
    const recorded = JSON.parse(read(recordedFile));
    if (process.argv.includes("--prune")) {
        const kept = pruned(entries, recorded);
        fs.writeFileSync(recordedFile, `${JSON.stringify(kept, null, 2)}\n`);
        const count = (list) => Object.values(list).reduce((sum, keys) => sum + Object.keys(keys).length, 0);
        console.log(`tool words: ${count(recorded)} recorded text(s) pruned to ${count(kept)}`);
        process.exit(0);
    }
    const found = [...problemsIn(entries), ...ratchetProblems(entries, recorded)];
    for (const line of found) console.error(line);
    if (found.length > 0) {
        console.error(`${found.length} catalogue text(s) break the text rules (CLAUDE.md, User-facing text)`);
        if (found.some((line) => line.includes(": stale-record - "))) {
            console.error("node scripts/catalogue-texts.js --prune drops the stale records");
        }
        process.exit(1);
    }
    console.log(`catalogue texts: ${entries.length} checked against the text rules`);
}

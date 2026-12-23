// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Every text the extension host shows a reader goes through `vscode.l10n.t` (or `l10n.t` from
// `@vscode/l10n` in a module that cannot import `vscode`), so it lands in the l10n bundle. This
// walks the syntax trees and finds literals that reach a user-facing API directly: in the host,
// notifications and their buttons, quick picks, input boxes, progress, status bar, tree items and
// panel titles; in the webviews, text between tags and text attributes as well. Run directly, it
// checks all of `src/`, then that the committed bundle matches the code, and fails `npm run lint`.

const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

/**
 * The one way to a notification, `src/notify.ts`: a message, then its buttons. It takes a
 * `MessageText`, which only `sentence` and `writtenElsewhere` make (`src/shared/messageText.ts`).
 */
const NOTIFY = new Set(["notifyInfo", "notifyWarning", "notifyError"]);

/**
 * Calls whose every string argument is shown: a notification's message and its buttons, and the
 * status setters that feed the slot a webview's reader watches - the story graph's `setStatus`
 * (the React state setter) and `reportStatus` (the module-level alias that reaches it from outside
 * the component).
 */
const SHOWN_ARGUMENTS = new Set([
    ...NOTIFY,
    "sentence",
    "writtenElsewhere",
    "showInformationMessage",
    "showWarningMessage",
    "showErrorMessage",
    "setStatus",
    "reportStatus",
    // The Lua Scripts view's placeholder row: 'No Lua debug session...' was written in place.
    "_info",
]);

/**
 * Properties that are shown wherever they are written: options, items, progress reports. A quick pick
 * built with `createQuickPick` spells its hint `placeholder`; the options object `placeHolder`.
 */
const SHOWN_PROPERTIES = new Set([
    "title",
    "placeHolder",
    "placeholder",
    "prompt",
    "label",
    "description",
    "detail",
    "tooltip",
    "message",
    "text",
    // A disabled option's reason, a file dialog's button: both written in place before this rule.
    "disabledReason",
    "openLabel",
]);

/**
 * Calls with one shown argument, by its index: the gateway prefixes a failed request's or command's
 * message with the context it was given, so that context is read.
 */
const SHOWN_ARGUMENT_AT = new Map([
    ["requestOrReport", 2],
    ["executeCommand", 2],
]);

/** The values a function hands back: a concise body, or each `return` of a block. */
function returnedValues(fn) {
    if (!ts.isBlock(fn.body)) {
        return [fn.body];
    }
    const values = [];
    const visit = (node) => {
        // A nested function's returns are its own.
        if (ts.isFunctionLike(node)) {
            return;
        }
        if (ts.isReturnStatement(node) && node.expression !== undefined) {
            values.push(node.expression);
        }
        ts.forEachChild(node, visit);
    };
    ts.forEachChild(fn.body, visit);
    return values;
}

/** The written-in-place texts of a value, each branch of a conditional on its own. */
function shownParts(node) {
    if (ts.isParenthesizedExpression(node)) {
        return shownParts(node.expression);
    }
    if (ts.isConditionalExpression(node)) {
        return [...shownParts(node.whenTrue), ...shownParts(node.whenFalse)];
    }
    return isRaw(node) ? [node] : [];
}

/** Whether written text carries words - a format such as `${a} - ${b}` gives a translator nothing. */
const hasWords = (text) => /[A-Za-z]/.test(text);

/**
 * Whether a returned text reads as words for a reader: it opens on a capital word (an acronym too), or a
 * template carries two lower-case words in a row. A function's return reaches a sink the walk cannot
 * follow, so this is the test instead - ids, keys and values (`aet/getStoryPlots`, `game`) are lower
 * case single words or have no words, and are left alone.
 */
function readsAsWords(node) {
    if (ts.isParenthesizedExpression(node)) {
        return readsAsWords(node.expression);
    }
    const opensOnWord = (text) => /^[A-Z][A-Za-z0-9]*(?:[ -]|$)/.test(text.trim()) && /[a-z]/.test(text);
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        return opensOnWord(node.text);
    }
    if (ts.isTemplateExpression(node)) {
        const parts = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)];
        return opensOnWord(node.head.text) || parts.some((part) => /\b[a-z]{2,} [a-z]{2,}\b/.test(part));
    }
    return false;
}

/** The texts a returned value shows, each branch of a conditional on its own. */
function returnedTexts(node) {
    if (ts.isParenthesizedExpression(node)) {
        return returnedTexts(node.expression);
    }
    if (ts.isConditionalExpression(node)) {
        return [...returnedTexts(node.whenTrue), ...returnedTexts(node.whenFalse)];
    }
    return readsAsWords(node) ? [node] : [];
}

/**
 * The mark that a text reaches no reader - a CSS value, the markup of a page around its texts, a word
 * the server sends. Written as a comment directly above the `return` or the property, with the reason:
 * `// l10n-exempt: a CSS value`.
 */
const EXEMPT = /\/\/\s*l10n-exempt:\s*\S/;

function isExempt(node, source) {
    return (ts.getLeadingCommentRanges(source, node.getFullStart()) ?? []).some((range) =>
        EXEMPT.test(source.slice(range.pos, range.end)),
    );
}

/**
 * Whether an expression is text written in place: a literal, a template, or one joined in - by
 * `+`, by a conditional, or as the fallback of `??` / `||`.
 */
function isRaw(node) {
    if (ts.isParenthesizedExpression(node)) {
        return isRaw(node.expression);
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        return hasWords(node.text);
    }
    if (ts.isTemplateExpression(node)) {
        // Words joined in through an expression are as written in place as the template's own.
        return (
            hasWords(node.head.text) ||
            node.templateSpans.some(
                (span) => hasWords(span.literal.text) || isRaw(span.expression),
            )
        );
    }
    if (
        ts.isBinaryExpression(node) &&
        (node.operatorToken.kind === ts.SyntaxKind.PlusToken ||
            node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
            node.operatorToken.kind === ts.SyntaxKind.BarBarToken)
    ) {
        return isRaw(node.left) || isRaw(node.right);
    }
    if (ts.isConditionalExpression(node)) {
        return isRaw(node.whenTrue) || isRaw(node.whenFalse);
    }
    return false;
}

function calleeName(call) {
    const callee = call.expression;
    if (ts.isPropertyAccessExpression(callee)) {
        return callee.name.text;
    }
    return ts.isIdentifier(callee) ? callee.text : "";
}

/** JSX attributes that are shown. `className`, `value`, ids and the like are not text. */
const SHOWN_ATTRIBUTES = new Set([
    "title",
    "label",
    "placeholder",
    "aria-label",
    "alt",
    "info",
    "hint",
    "detail",
    "description",
    // A disabled control's tooltip: the story graph's Save said "nothing is staged" outside every catalogue.
    "disabledReason",
    "caption",
    // A dialog's buttons: the localisation editor's Export said "Export" outside every catalogue.
    "confirmLabel",
    "cancelLabel",
    // The localisation grids' key-scope toggle said "Key only" outside every catalogue.
    "keyScopeLabel",
    // A dialog's footnote and a field's accessible name: both were written in place.
    "footnote",
    "ariaLabel",
    "valueTitle",
]);

/** The raw texts in one file, each with its line and source text. */
function rawStrings(file, source = fs.readFileSync(file, "utf8")) {
    const tree = ts.createSourceFile(
        file,
        source,
        ts.ScriptTarget.Latest,
        true,
        file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const found = [];
    // A text two rules catch - a validator's return is a return as well - is reported once.
    const seen = new Set();
    const report = (node) => {
        if (seen.has(node.getStart(tree))) {
            return;
        }
        seen.add(node.getStart(tree));
        const {line} = tree.getLineAndCharacterOfPosition(
            node.getStart(tree),
        );
        found.push({line: line + 1, text: node.getText(tree)});
    };

    const visit = (node) => {
        // Text between tags is shown by definition; a whitespace-only run is layout.
        if (ts.isJsxText(node) && hasWords(node.text)) {
            report(node);
        }
        if (
            ts.isJsxAttribute(node) &&
            SHOWN_ATTRIBUTES.has(node.name.getText(tree)) &&
            node.initializer !== undefined
        ) {
            const value = ts.isJsxExpression(node.initializer)
                ? node.initializer.expression
                : node.initializer;
            if (value !== undefined && isRaw(value)) {
                report(value);
            }
        }
        // `{cond ? "A" : "B"}` or a template as a child of an element is shown text too.
        if (
            ts.isJsxExpression(node) &&
            node.expression !== undefined &&
            (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent)) &&
            isRaw(node.expression)
        ) {
            report(node.expression);
        }
        if (ts.isCallExpression(node)) {
            const name = calleeName(node);
            if (SHOWN_ARGUMENTS.has(name)) {
                node.arguments.filter(isRaw).forEach(report);
            }
            const at = SHOWN_ARGUMENT_AT.get(name);
            if (at !== undefined && node.arguments[at] && isRaw(node.arguments[at])) {
                report(node.arguments[at]);
            }
            if (
                name === "createWebviewPanel" &&
                node.arguments[1] &&
                isRaw(node.arguments[1])
            ) {
                report(node.arguments[1]);
            }
            if (
                name === "showQuickPick" &&
                node.arguments[0] &&
                ts.isArrayLiteralExpression(node.arguments[0])
            ) {
                node.arguments[0].elements.filter(isRaw).forEach(report);
            }
        }
        if (
            ts.isNewExpression(node) &&
            /TreeItem$/.test(node.expression.getText(tree))
        ) {
            const label = node.arguments?.[0];
            if (label && isRaw(label)) {
                report(label);
            }
        }
        if (
            ts.isPropertyAssignment(node) &&
            SHOWN_PROPERTIES.has(node.name.getText(tree)) &&
            isRaw(node.initializer) &&
            !isExempt(node, source)
        ) {
            report(node.initializer);
        }
        // An input box shows what its validator returns, under the field.
        if (
            ts.isPropertyAssignment(node) &&
            node.name.getText(tree) === "validateInput" &&
            (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
        ) {
            for (const value of returnedValues(node.initializer)) {
                shownParts(value).forEach(report);
            }
        }
        // A label or a reason built by a function: the walk loses it at the return, so it is caught there.
        if (ts.isReturnStatement(node) && node.expression !== undefined && !isExempt(node, source)) {
            returnedTexts(node.expression).forEach(report);
        }
        if (
            ts.isBinaryExpression(node) &&
            node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
            ts.isPropertyAccessExpression(node.left) &&
            SHOWN_PROPERTIES.has(node.left.name.text) &&
            isRaw(node.right)
        ) {
            report(node.right);
        }
        ts.forEachChild(node, visit);
    };

    visit(tree);
    return found;
}

/**
 * Where a catalogue text is a LABEL rather than a message: an option's or an item's name, a
 * tooltip, a button. The text rules treat a full stop there as decoration, so this is what lets
 * them tell `Clear all filters.` from `Saved to {0}.`.
 */
const LABEL_PROPERTIES = new Set([
    "title",
    "label",
    "tooltip",
    "placeHolder",
    "description",
    "detail",
    "text",
]);

/** Climbs past what passes a value through unchanged: brackets, `a ? b : c`, `a ?? b`. */
function valueSite(node) {
    let site = node;
    for (; ;) {
        const parent = site.parent;
        if (
            ts.isParenthesizedExpression(parent) ||
            (ts.isConditionalExpression(parent) && parent.condition !== site) ||
            (ts.isBinaryExpression(parent) &&
                (parent.operatorToken.kind ===
                    ts.SyntaxKind.QuestionQuestionToken ||
                    parent.operatorToken.kind === ts.SyntaxKind.BarBarToken))
        ) {
            site = parent;
            continue;
        }
        return site;
    }
}

function isLabelSite(site, tree) {
    const parent = site.parent;
    if (ts.isPropertyAssignment(parent) && parent.initializer === site) {
        return LABEL_PROPERTIES.has(parent.name.getText(tree));
    }
    if (ts.isJsxExpression(parent) && ts.isJsxAttribute(parent.parent)) {
        // A dialog's footnote is prose under the dialog, not a label: its sentences keep their stops.
        const name = parent.parent.name.getText(tree);
        return SHOWN_ATTRIBUTES.has(name) && name !== "footnote";
    }
    if (ts.isCallExpression(parent)) {
        const index = parent.arguments.indexOf(site);
        const name = calleeName(parent);
        return (
            (SHOWN_ARGUMENTS.has(name) && index >= 1) ||
            (name === "createWebviewPanel" && index === 1)
        );
    }
    if (ts.isNewExpression(parent)) {
        return (
            /TreeItem$/.test(parent.expression.getText(tree)) &&
            parent.arguments?.[0] === site
        );
    }
    return false;
}

/** Where a catalogue text is a MESSAGE: marked as one, where it is written. */
function isMessageSite(site) {
    const parent = site.parent;
    return ts.isCallExpression(parent) && calleeName(parent) === "sentence";
}

/** Calls whose third argument is a context the gateway shows after "EaWEdit: ". */
const CONTEXT_CALLS = new Set(["executeCommand", "requestOrReport"]);

/** A request's or a command's context: shown after "EaWEdit: ", where the rules want a capital. */
function isAfterColonSite(site) {
    const parent = site.parent;
    return (
        ts.isCallExpression(parent) &&
        CONTEXT_CALLS.has(calleeName(parent)) &&
        parent.arguments.indexOf(site) === 2
    );
}

const isCatalogueCall = (node, tree) =>
    ts.isCallExpression(node) && /(^|\.)l10n\.t$/.test(node.expression.getText(tree));

/** The values an expression can come to: each branch of a conditional, of `??` and of `||`. */
function outcomes(node) {
    if (ts.isParenthesizedExpression(node)) {
        return outcomes(node.expression);
    }
    if (ts.isConditionalExpression(node)) {
        return [...outcomes(node.whenTrue), ...outcomes(node.whenFalse)];
    }
    if (
        ts.isBinaryExpression(node) &&
        (node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
            node.operatorToken.kind === ts.SyntaxKind.BarBarToken)
    ) {
        return [...outcomes(node.left), ...outcomes(node.right)];
    }
    return [node];
}

/**
 * Where a message escapes its mark (#530). The type check finds an unmarked text that reaches a
 * notification or a panel, through any variable; what it cannot see is a mark put on something the
 * lint does not read, and the two places that take a plain string from VS Code's own side.
 */
function unmarkedMessages(file, source = fs.readFileSync(file, "utf8")) {
    const tree = ts.createSourceFile(
        file,
        source,
        ts.ScriptTarget.Latest,
        true,
        file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const name = path.basename(file);
    const found = [];
    const report = (node, why) =>
        found.push({
            line: tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1,
            why,
        });
    const visit = (node) => {
        if (
            ts.isPropertyAccessExpression(node) &&
            /^show(Information|Warning|Error)Message$/.test(node.name.text) &&
            name !== "notify.ts"
        ) {
            report(node, "a notification that does not go through notify.ts");
        }
        if (ts.isCallExpression(node) && node.arguments[0]) {
            const callee = calleeName(node);
            if (callee === "sentence" && !outcomes(node.arguments[0]).every((n) => isCatalogueCall(n, tree))) {
                report(node, "sentence() takes the catalogue text itself: sentence(l10n.t(...))");
            }
            if (callee === "writtenElsewhere" && outcomes(node.arguments[0]).some((n) => isCatalogueCall(n, tree))) {
                report(node, "writtenElsewhere() is not for a catalogue text: sentence(l10n.t(...))");
            }
        }
        if (
            ts.isAsExpression(node) &&
            node.type.getText(tree) === "MessageText" &&
            name !== "messageText.ts"
        ) {
            report(node, "a cast to MessageText: use sentence() or writtenElsewhere()");
        }
        // An input box shows its validator's answer as a message, and takes any string for one.
        if (
            ts.isPropertyAssignment(node) &&
            node.name.getText(tree) === "validateInput" &&
            (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))
        ) {
            for (const value of returnedValues(node.initializer).flatMap(outcomes)) {
                if (isCatalogueCall(value, tree)) {
                    report(value, "an input box's reason is a message: sentence(l10n.t(...))");
                }
            }
        }
        ts.forEachChild(node, visit);
    };
    visit(tree);
    return found;
}

/** Every `l10n.t("...")` in one file, with whether that use is a label or a message. */
function catalogueCalls(file, source = fs.readFileSync(file, "utf8")) {
    const tree = ts.createSourceFile(
        file,
        source,
        ts.ScriptTarget.Latest,
        true,
        file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const found = [];
    const visit = (node) => {
        if (
            ts.isCallExpression(node) &&
            /(^|\.)l10n\.t$/.test(node.expression.getText(tree)) &&
            node.arguments[0] &&
            (ts.isStringLiteral(node.arguments[0]) ||
                ts.isNoSubstitutionTemplateLiteral(node.arguments[0]))
        ) {
            const site = valueSite(node);
            found.push({
                text: node.arguments[0].text,
                label: isLabelSite(site, tree),
                message: isMessageSite(site),
                afterColon: isAfterColonSite(site),
            });
        }
        ts.forEachChild(node, visit);
    };
    visit(tree);
    return found;
}

/** The extension host's own sources: `src/` outside the webviews, tests excluded. */
function hostFiles(src) {
    const files = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                if (entry.name !== "webview") {
                    walk(full);
                }
            } else if (
                /\.ts$/.test(entry.name) &&
                !/\.test\.ts$/.test(entry.name)
            ) {
                files.push(full);
            }
        }
    };
    walk(src);
    return files.sort();
}

/** The webviews' own sources, tests excluded. */
function webviewFiles(src) {
    const files = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(full);
            } else if (
                /\.tsx?$/.test(entry.name) &&
                !/\.test\.tsx?$/.test(entry.name)
            ) {
                files.push(full);
            }
        }
    };
    walk(src);
    return files.sort();
}

module.exports = {rawStrings, catalogueCalls, unmarkedMessages, hostFiles, webviewFiles};

if (require.main === module) {
    const src = path.join(__dirname, "..", "src");
    let count = 0;
    const files = [
        ...hostFiles(src),
        ...webviewFiles(path.join(src, "webview")),
    ];
    for (const file of files) {
        for (const s of rawStrings(file)) {
            console.error(
                `${path.relative(src, file)}:${s.line} text written in place: ${s.text}`,
            );
            count++;
        }
        for (const m of unmarkedMessages(file)) {
            console.error(`${path.relative(src, file)}:${m.line} ${m.why}`);
            count++;
        }
    }
    if (count > 0) {
        process.exit(1);
    }

    // The committed bundle is what translators work from, so it has to match the code.
    const {execFileSync} = require("node:child_process");
    const os = require("node:os");
    const fresh = fs.mkdtempSync(path.join(os.tmpdir(), "aet-l10n-"));
    execFileSync(
        process.execPath,
        [
            require.resolve("@vscode/l10n-dev/dist/cli.js"),
            "export",
            "--outDir",
            fresh,
            src,
        ],
        {stdio: "ignore"},
    );
    const bundle = (dir) =>
        fs
            .readFileSync(path.join(dir, "bundle.l10n.json"), "utf8")
            .replace(/\r/g, "");
    const stale = bundle(path.join(__dirname, "..", "l10n")) !== bundle(fresh);
    fs.rmSync(fresh, {recursive: true, force: true});
    if (stale) {
        console.error(
            "l10n/bundle.l10n.json is stale: run npm run l10n:export",
        );
        process.exit(1);
    }
    console.log("host and webview strings: every one through l10n");
}

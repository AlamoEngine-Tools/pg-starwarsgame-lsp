// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const path = require("node:path");

const {rawStrings, catalogueCalls, unmarkedMessages, hostFiles, webviewFiles} = require("./host-strings");

const texts = (source) => rawStrings("fixture.ts", source).map((s) => s.text);
const jsx = (source) => rawStrings("fixture.tsx", source).map((s) => s.text);

describe("host strings", () => {
    it("finds a notification written in place, and its buttons", () => {
        assert.deepEqual(
            texts(
                `notifyWarning("No project found", "Open folder");`,
            ),
            ['"No project found"', '"Open folder"'],
        );
    });

    it("finds a template and a concatenation", () => {
        assert.deepEqual(
            texts(
                "notifyError(sentence(`Could not read ${name}`));\n" +
                'notifyError(writtenElsewhere("Could not read " + name));',
            ),
            ["`Could not read ${name}`", '"Could not read " + name'],
        );
    });

    it("finds the texts of quick picks, input boxes, progress and tree items", () => {
        assert.equal(
            texts(
                'vscode.window.showQuickPick(items, { placeHolder: "Pick one", title: "Model" });\n' +
                'vscode.window.showInputBox({ prompt: "Name" });\n' +
                'vscode.window.withProgress({ title: "Indexing" }, run);\n' +
                'progress.report({ message: "Parsing" });\n' +
                'const item = new vscode.TreeItem("Scripts");\n' +
                'item.tooltip = "All scripts";\n' +
                'vscode.window.createWebviewPanel("x.view", "Preview", column);',
            ).length,
            8,
        );
    });

    it("accepts a wrapped text and leaves ids and values alone", () => {
        assert.deepEqual(
            texts(
                'notifyWarning(sentence(vscode.l10n.t("No project found")));\n' +
                'l10n.t("Could not read {0}", name);\n' +
                'vscode.commands.executeCommand("aet-eaw-edit.refresh");\n' +
                'item.tooltip = "";\n' +
                "item.description = `${file} - ${state}`;\n" +
                'vscode.window.createWebviewPanel("x.view", vscode.l10n.t("Preview"), column);',
            ),
            [],
        );
    });

    it("finds a quick pick's placeholder, an input box's verdict and a request's failure context", () => {
        assert.deepEqual(
            texts(
                'pick.placeholder = "Model file name";\n' +
                'vscode.window.showInputBox({ validateInput: (v) => (v?.trim() ? null : "Object name is required") });\n' +
                'vscode.window.showInputBox({ validateInput: (v) => { if (!v) { return "A name is required"; } return undefined; } });\n' +
                'await gateway.requestOrReport("aet/listModels", {}, "Could not list models");',
            ),
            ['"Model file name"', '"Object name is required"', '"A name is required"', '"Could not list models"'],
        );
    });

    it("accepts them wrapped", () => {
        assert.deepEqual(
            texts(
                'pick.placeholder = vscode.l10n.t("Model file name");\n' +
                'vscode.window.showInputBox({ validateInput: (v) => (v ? null : vscode.l10n.t("A name is required")) });\n' +
                'await gateway.requestOrReport("aet/listModels", {}, vscode.l10n.t("Could not list models"));',
            ),
            [],
        );
    });

    it("finds words inside a template's expressions", () => {
        assert.equal(
            jsx('const t = <b title={`${open ? "Hide" : "Read"} ${count}`} />;').length,
            1,
        );
    });

    it("finds a dialog's button labels", () => {
        assert.deepEqual(
            jsx('const t = <Modal confirmLabel="Export" cancelLabel="Keep" title={l10n.t("Export to DAT")} />;'),
            ['"Export"', '"Keep"'],
        );
    });

    it("finds a tree view's placeholder row", () => {
        assert.deepEqual(texts('return [this._info("No Lua debug session")];'), ['"No Lua debug session"']);
    });

    // A label or a reason a function builds reaches its sink through the return, where the walk loses it.
    it("finds a text a function returns, and leaves returned ids, values and marked texts alone", () => {
        assert.deepEqual(
            texts(
                'function a(s) { if (s) { return "Not started"; } return `Running - t${s}`; }\n' +
                    'const b = (x) => { return x ? "Won" : "Lost"; };\n' +
                    'function c() { return "aet/getStoryPlots"; }\n' +
                    'function d() { return "game"; }\n' +
                    'function e(n) { return `${n} - ${n}`; }\n' +
                    'function f() { return l10n.t("Not started"); }\n' +
                    "function g(c) {\n    // l10n-exempt: a CSS value\n    return `color-mix(in srgb, ${c} 20%)`;\n}\n" +
                    'function h(o) { return o ? "LSP server is not running." : `${o} names no ability block`; }',
            ),
            ['"Not started"', "`Running - t${s}`", '"Won"', '"Lost"', '"LSP server is not running."', "`${o} names no ability block`"],
        );
    });

    // A word the server sends, under a property a text usually goes by: translated, it matches nothing.
    it("passes a property marked as no text, and only that one", () => {
        assert.deepEqual(
            texts(
                'const KIND = {\n    // l10n-exempt: the word the server sends\n    text: "text",\n    label: "Text",\n};',
            ),
            ['"Text"'],
        );
    });

    /** Every text the extension host shows a reader comes from the l10n bundle. */
    it("finds no text written in place in the extension host", () => {
        const found = hostFiles(path.join(__dirname, "..", "src")).flatMap(
            (file) =>
                rawStrings(file).map(
                    (s) => `${path.basename(file)}:${s.line} ${s.text}`,
                ),
        );

        assert.deepEqual(found, []);
    });

    it("finds text between tags and in text attributes", () => {
        assert.deepEqual(
            jsx(
                'const a = <Field label="Wind speed" info={<>Bends foliage</>}>\n' +
                '    <span title="Heading">{count} hidden</span>\n' +
                "</Field>;",
            ),
            ['"Wind speed"', "Bends foliage", '"Heading"', "hidden"],
        );
    });

    it("finds text built in a JSX expression, and leaves wrapped text, classes and values alone", () => {
        assert.deepEqual(
            jsx(
                'const a = <div className="dock" title={`Open ${name}`}>\n' +
                '    {ready ? "Ready" : l10n.t("Waiting")}\n' +
                '    <option value="none">{l10n.t("None")}</option>\n' +
                "    {`${a} - ${b}`}\n" +
                "</div>;",
            ),
            ["`Open ${name}`", 'ready ? "Ready" : l10n.t("Waiting")'],
        );
    });

    /** A status setter feeds the slot a reader watches, so its text is shown like a notification's. */
    it("finds text fed to a status setter, and looks through a fallback", () => {
        assert.deepEqual(
            jsx(
                'setStatus("No events match the current filters.");\n' +
                'reportStatus("Warning: " + String(msg.message));\n' +
                "setStatus(null);\n" +
                'const a = <span>{status ?? "Arranging layout..."}</span>;\n' +
                'const b = <span>{status || "Idle"}</span>;',
            ),
            [
                '"No events match the current filters."',
                '"Warning: " + String(msg.message)',
                'status ?? "Arranging layout..."',
                'status || "Idle"',
            ],
        );
    });

    it("accepts a catalogued status text", () => {
        assert.deepEqual(
            jsx(
                'setStatus(l10n.t("No events match the current filters."));\n' +
                'reportStatus(l10n.t("Warning: {0}", String(msg.message)));\n' +
                'const a = <span>{status ?? l10n.t("Arranging layout...")}</span>;',
            ),
            [],
        );
    });

    it("tells label uses of a catalogue text from message uses", () => {
        const calls = (source) =>
            catalogueCalls("fixture.tsx", source).map((c) => `${c.text}|${c.label}`);
        assert.deepEqual(
            calls(
                'notifyWarning(sentence(vscode.l10n.t("No project.")), vscode.l10n.t("Open folder"));\n' +
                'const item = { label: l10n.t("Rebuild"), detail: l10n.t("Rebuilds it") };\n' +
                'const b = <button title={l10n.t("Clear all filters")}>{l10n.t("Clear")}</button>;\n' +
                'const m = l10n.t("Saved to {0}.", path);',
            ),
            [
                "No project.|false",
                "Open folder|true",
                "Rebuild|true",
                "Rebuilds it|true",
                "Clear all filters|true",
                "Clear|false",
                "Saved to {0}.|false",
            ],
        );
    });

    // #530: a text marked as a message owes a full stop, wherever it goes from there; a button is a label.
    it("takes a marked text for a message, each branch of a choice", () => {
        const calls = (source) =>
            catalogueCalls("fixture.ts", source).map((c) => `${c.text}|${c.message}`);
        assert.deepEqual(
            calls(
                'notifyWarning(sentence(vscode.l10n.t("No project.")), vscode.l10n.t("Open folder"));\n' +
                'const reason = sentence(broken ? l10n.t("Save failed") : l10n.t("Not saved"));\n' +
                'const m = l10n.t("Saved to {0}.", path);',
            ),
            ["No project.|true", "Open folder|false", "Save failed|true", "Not saved|true", "Saved to {0}.|false"],
        );
    });

    // A request's or a command's context is shown after "EaWEdit: ", where the rules want a capital.
    it("takes the context of a request or a command for a text after a colon", () => {
        const calls = (source) =>
            catalogueCalls("fixture.ts", source).map((c) => `${c.text}|${c.afterColon}`);
        assert.deepEqual(
            calls(
                'await lsp.executeCommand("aet.reload", [], l10n.t("could not reload the project"));\n' +
                'await lsp.requestOrReport("aet/x", {}, vscode.l10n.t("Could not load the entry"));\n' +
                'await lsp.executeCommand("aet.y", [l10n.t("An argument")]);',
            ),
            ["could not reload the project|true", "Could not load the entry|true", "An argument|false"],
        );
    });

    // The type check keeps an unmarked text out of a notification; these are the ways round the mark.
    it("finds a message that escapes its mark", () => {
        const whys = (source, file = "fixture.ts") => unmarkedMessages(file, source).map((m) => m.why.split(":")[0]);
        assert.deepEqual(whys('vscode.window.showErrorMessage(text);'), [
            "a notification that does not go through notify.ts",
        ]);
        assert.deepEqual(whys('vscode.window.showErrorMessage(text);', "notify.ts"), []);
        assert.deepEqual(whys('const a = sentence(text);\nconst b = sentence(ok ? l10n.t("A.") : text);'), [
            "sentence() takes the catalogue text itself",
            "sentence() takes the catalogue text itself",
        ]);
        assert.deepEqual(whys('const a = writtenElsewhere(error ?? l10n.t("Failed"));'), [
            "writtenElsewhere() is not for a catalogue text",
        ]);
        assert.deepEqual(whys('const a = l10n.t("Failed") as MessageText;'), ["a cast to MessageText"]);
        assert.deepEqual(
            whys(
                'showInputBox({ validateInput: (v) => (v ? null : l10n.t("Name is required")) });\n' +
                'showInputBox({ validateInput: (v) => (v ? null : sentence(l10n.t("Name is required."))) });',
            ),
            ["an input box's reason is a message"],
        );
        assert.deepEqual(whys('const a = sentence(ok ? l10n.t("A.") : l10n.t("B."));'), []);
    });

    it("finds no message that escapes its mark in the client", () => {
        const src = path.join(__dirname, "..", "src");
        const found = [...hostFiles(src), ...webviewFiles(path.join(src, "webview"))].flatMap((file) =>
            unmarkedMessages(file).map((m) => `${path.basename(file)}:${m.line} ${m.why}`),
        );
        assert.deepEqual(found, []);
    });

    /** Every text the webviews show a reader comes from the same bundle. */
    it("finds no text written in place in the webviews", () => {
        const found = webviewFiles(
            path.join(__dirname, "..", "src", "webview"),
        ).flatMap((file) =>
            rawStrings(file).map(
                (s) => `${path.basename(file)}:${s.line} ${s.text}`,
            ),
        );

        assert.deepEqual(found, []);
    });
});

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What the client's code imports is what ships: esbuild bundles it into the extension and its
// webviews, whichever list of package.json names it. The list still decides how a package is
// watched. An advisory against a development package can be closed unseen, `npm audit --omit=dev`
// skips it, and its updates are filed with the tooling. dompurify and markdown-it, both bundled
// into the What's New page, stood under devDependencies.

const assert = require("node:assert/strict");
const {describe, it} = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const {builtinModules} = require("node:module");
const ts = require("typescript");

const {sourceText} = require("./sourceText");

const CLIENT = path.join(__dirname, "..");
const SRC = path.join(CLIENT, "src");

/** Whether a file is a test or one of the tests' helpers, which no shipped bundle holds. */
function isTestCode(file) {
    return /\.test\.tsx?$/.test(file) || file.startsWith(path.join(SRC, "testing") + path.sep);
}

/** Every .ts and .tsx file under a folder that a shipped bundle can hold. */
function shippedSources(dir) {
    return fs.readdirSync(dir, {withFileTypes: true}).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            return shippedSources(full);
        }
        return /\.tsx?$/.test(entry.name) && !isTestCode(full) ? [full] : [];
    });
}

/**
 * The module names a source imports for their code, in the order written. A type-only import or
 * export leaves nothing in the bundle and is left out.
 *
 * @param {string} text the file's contents
 * @param {string} file the file's path, which decides whether JSX is read
 * @returns {string[]} the names as written, relative ones included
 */
function importedModules(text, file) {
    const names = [];
    const visit = (node) => {
        if (ts.isImportDeclaration(node) && !node.importClause?.isTypeOnly) {
            names.push(node.moduleSpecifier.text);
        } else if (ts.isExportDeclaration(node) && node.moduleSpecifier && !node.isTypeOnly) {
            names.push(node.moduleSpecifier.text);
        } else if (
            ts.isImportEqualsDeclaration(node) &&
            !node.isTypeOnly &&
            ts.isExternalModuleReference(node.moduleReference)
        ) {
            names.push(node.moduleReference.expression.text);
        } else if (
            ts.isCallExpression(node) &&
            (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
                (ts.isIdentifier(node.expression) && node.expression.text === "require")) &&
            node.arguments.length === 1 &&
            ts.isStringLiteralLike(node.arguments[0])
        ) {
            names.push(node.arguments[0].text);
        }
        ts.forEachChild(node, visit);
    };
    visit(ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, false));
    return names;
}

/**
 * The package a module name belongs to.
 *
 * @param {string} name the module name as an import writes it
 * @returns {string | undefined} the package, or undefined for a file of the client, a module of Node
 *     and the editor's API, none of which package.json lists
 */
function packageOf(name) {
    if (name.startsWith(".") || name.startsWith("node:") || builtinModules.includes(name) || name === "vscode") {
        return undefined;
    }
    const parts = name.split("/");
    return name.startsWith("@") ? parts.slice(0, 2).join("/") : parts[0];
}

describe("the packages the client's code imports", () => {
    it("are read from an import, a re-export, a dynamic import and a require, not from a type-only import", () => {
        const text =
            'import a from "alpha";\n' +
            'import type {B} from "beta";\n' +
            'export {c} from "@scope/gamma/deep";\n' +
            'export type {D} from "delta";\n' +
            'const e = import("epsilon");\n' +
            'const f = require("zeta/sub");\n' +
            'import g = require("eta");\n' +
            'const said = "import h from \\"theta\\"";\n';
        assert.deepEqual(importedModules(text, "planted.ts").map(packageOf), [
            "alpha",
            "@scope/gamma",
            "epsilon",
            "zeta",
            "eta",
        ]);
    });

    it("leave out the client's own files, the modules of Node and the editor's API", () => {
        assert.deepEqual(
            ["./a", "../b/c", "node:fs", "path", "vscode"].map(packageOf),
            [undefined, undefined, undefined, undefined, undefined],
        );
    });

    it("are all listed under dependencies", () => {
        const listed = new Set(Object.keys(JSON.parse(sourceText(path.join(CLIENT, "package.json"))).dependencies));
        const misfiled = new Map();
        for (const file of shippedSources(SRC)) {
            for (const name of importedModules(sourceText(file), file)) {
                const pkg = packageOf(name);
                if (pkg !== undefined && !listed.has(pkg) && !misfiled.has(pkg)) {
                    misfiled.set(pkg, path.relative(CLIENT, file).replace(/\\/g, "/"));
                }
            }
        }
        assert.deepEqual(
            [...misfiled].map(([pkg, file]) => `${pkg}, imported by ${file}`),
            [],
        );
    });
});

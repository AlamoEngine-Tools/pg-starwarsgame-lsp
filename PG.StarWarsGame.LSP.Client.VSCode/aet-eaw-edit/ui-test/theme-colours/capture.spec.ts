// The capture: every colour theme the running VS Code ships is made the colour theme in turn, and a
// webview of the extension is asked what each host variable of a colour role resolves to. The themes
// are read from the editor's own theme extensions, so a theme a later version adds is captured too.
// See wdio.conf.ts for how to run it and what it writes.
import fs from "node:fs";
import path from "node:path";
import { browser } from "@wdio/globals";
import { client } from "../paths.js";
import { command, setSettings } from "../protocol.js";
import { inNewestWebview } from "../specs/storyGraph.js";

const out = path.join(client, "ui-test", "theme-colours", "out");

/** A colour theme as its extension declares it. */
interface ShippedTheme {
    extension: string;
    id: string;
    label: string;
}

/** What a webview says of the theme it is drawn in. */
interface WebviewTheme {
    themeId: string;
    themeName: string;
    kind: string;
    values: string[];
    all: Record<string, string>;
}

const KINDS: Record<string, string> = {
    "vscode-dark": "dark",
    "vscode-light": "light",
    "vscode-high-contrast": "hc-dark",
    "vscode-high-contrast-light": "hc-light",
};

/** Every host variable a colour role defers to, in the order shared/tokens.ts names them. */
function hostVariables(): string[] {
    const tokens = fs.readFileSync(path.join(client, "src", "webview", "shared", "tokens.ts"), "utf8");
    const names = [...tokens.matchAll(/from:\s*"(--vscode-[A-Za-z0-9.-]+)"/g)].map((m) => m[1]);
    return [...new Set(names)];
}

/** The webview's own account of its theme and the value of each of `names`. */
async function readWebview(names: string[]): Promise<WebviewTheme> {
    return inNewestWebview(() =>
        browser.execute((names: string[]) => {
            const computed = getComputedStyle(document.documentElement);
            const inline = document.documentElement.style;
            const all: Record<string, string> = {};
            for (let i = 0; i < inline.length; i++) {
                const name = inline[i];
                const value = inline.getPropertyValue(name).trim();
                if (name.startsWith("--vscode-") && /^(#|rgb)/.test(value)) all[name] = value;
            }
            return {
                themeId: document.body.dataset.vscodeThemeId ?? "",
                themeName: document.body.dataset.vscodeThemeName ?? "",
                kind: document.body.dataset.vscodeThemeKind ?? "",
                values: names.map((name) => computed.getPropertyValue(name).trim()),
                all,
            };
        }, names),
    );
}

describe("Theme colours", () => {
    it("reads every shipped theme's colours from a webview", async () => {
        const names = hostVariables();
        if (names.length === 0) throw new Error("shared/tokens.ts names no host variable");

        const version = await browser.executeWorkbench((vscode) => vscode.version as string);
        const shipped: ShippedTheme[] = await browser.executeWorkbench((vscode) =>
            vscode.extensions.all
                .filter((extension: any) => extension.id.startsWith("vscode.theme-"))
                .flatMap((extension: any) =>
                    (extension.packageJSON.contributes?.themes ?? []).map((theme: any) => ({
                        extension: extension.id,
                        id: theme.id ?? theme.label,
                        label: theme.label,
                    })),
                ),
        );
        // The defaults first, as their extension lists them, then the bundled extras by name.
        const isDefault = (theme: ShippedTheme) => theme.extension === "vscode.theme-defaults";
        const themes = [
            ...shipped.filter(isDefault),
            ...shipped.filter((theme) => !isDefault(theme)).sort((a, b) => a.id.localeCompare(b.id)),
        ];
        if (themes.length === 0) throw new Error("The editor lists no theme extension");

        await command("aet-eaw-edit.whatsNew.open");
        await readWebview(names);

        const captured: { theme: ShippedTheme; read: WebviewTheme }[] = [];
        for (const theme of themes) {
            await setSettings({ "workbench.colorTheme": theme.id });
            // The webview takes the theme's colours a moment after the workbench does.
            let read = await readWebview(names);
            for (let i = 0; i < 20 && read.themeId !== theme.id && read.themeName !== theme.label; i++) {
                await browser.pause(500);
                read = await readWebview(names);
            }
            if (read.themeId !== theme.id && read.themeName !== theme.label)
                throw new Error(
                    `Asked for the theme ${theme.id} (${theme.label}); the webview is drawn in ${read.themeId} (${read.themeName})`,
                );
            if (!(read.kind in KINDS)) throw new Error(`${theme.id}: unknown theme kind "${read.kind}"`);
            console.log(`${theme.id}: ${read.kind}, ${read.values.filter((v) => v !== "").length} of ${names.length}`);
            captured.push({ theme, read });
        }

        const themeRows = captured.map(
            ({ theme, read }) =>
                `    { id: ${JSON.stringify(theme.id)}, kind: ${JSON.stringify(KINDS[read.kind])}, bundledExtra: ${!isDefault(theme)} },`,
        );
        const colourRows = names.map((name, n) => {
            const cells = captured.map(({ read }) => (read.values[n] === "" ? "null" : JSON.stringify(read.values[n])));
            return `    ${JSON.stringify(name)}: [${cells.join(", ")}],`;
        });
        const text = [
            "// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.",
            "// Licensed under the MIT license. See LICENSE file in the project root for details.",
            "",
            "// What every colour theme VS Code ships gives a webview for each host variable a colour role",
            "// defers to. Read from the running editor by `npm run themes:capture` (ui-test/theme-colours),",
            "// never written by hand: the role-pair contrast test measures the roles against it.",
            "",
            "/** The editor the colours were read from. */",
            `export const capturedFrom = ${JSON.stringify(`VS Code ${version}`)};`,
            "",
            "/** One shipped theme. `bundledExtra` is false for the themes of the editor's default set. */",
            "export interface CapturedTheme {",
            "    readonly id: string;",
            '    readonly kind: "dark" | "light" | "hc-dark" | "hc-light";',
            "    readonly bundledExtra: boolean;",
            "}",
            "",
            "/** The themes, in the column order of `capturedColours`. */",
            "// prettier-ignore",
            "export const capturedThemes: readonly CapturedTheme[] = [",
            ...themeRows,
            "];",
            "",
            "/**",
            " * Each host variable's value per theme. A null is a variable the theme leaves unset, where the",
            " * role's own fallback applies.",
            " */",
            "// prettier-ignore",
            "export const capturedColours: Readonly<Record<string, readonly (string | null)[]>> = {",
            ...colourRows,
            "};",
            "",
        ].join("\n");

        fs.mkdirSync(out, { recursive: true });
        fs.writeFileSync(path.join(out, "capturedThemes.ts"), text);
        fs.writeFileSync(
            path.join(out, "all.json"),
            JSON.stringify(
                { capturedFrom: `VS Code ${version}`, themes: captured.map(({ theme, read }) => ({ ...theme, kind: read.kind, colours: read.all })) },
                null,
                2,
            ),
        );
        console.log(path.join(out, "capturedThemes.ts"));
    });
});

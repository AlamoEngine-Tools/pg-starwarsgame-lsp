import typescriptEslint from "@typescript-eslint/eslint-plugin";
import tsParser from "@typescript-eslint/parser";
import reactHooks from "eslint-plugin-react-hooks";

// Code rules only. Formatting is Prettier's, with its defaults (npm run format, checked by
// npm run lint), so no rule here may judge layout.
export default [{
    files: ["**/*.ts", "**/*.tsx"],

    // An exemption that no longer exempts anything goes with what it exempted.
    linterOptions: {
        reportUnusedDisableDirectives: "error",
    },
}, {
    plugins: {
        "@typescript-eslint": typescriptEslint,
    },

    languageOptions: {
        parser: tsParser,
        ecmaVersion: 2022,
        sourceType: "module",
    },

    rules: {
        "@typescript-eslint/naming-convention": ["warn", {
            selector: "import",
            format: ["camelCase", "PascalCase"],
        }],

        curly: "warn",
        eqeqeq: "warn",
        "no-throw-literal": "warn",
        semi: "warn",
    },
}, {
    // The two hook rules alone: the plugin's other rules are for the React compiler, which is not used.
    // An exemption says why in its own comment, after "--".
    files: ["src/webview/**/*.ts", "src/webview/**/*.tsx"],

    plugins: {
        "react-hooks": reactHooks,
    },

    rules: {
        "react-hooks/rules-of-hooks": "error",
        "react-hooks/exhaustive-deps": "error",
    },
}, {
    // A promise nobody waits for loses its failure: it is awaited, caught, or marked with void. Not
    // in the tests, whose runner takes the promise of every test it is given.
    files: ["src/**/*.ts", "src/**/*.tsx"],
    ignores: ["**/*.test.ts", "**/*.test.tsx"],

    languageOptions: {
        parserOptions: {
            project: ["./tsconfig.json", "./src/webview/tsconfig.json"],
            tsconfigRootDir: import.meta.dirname,
        },
    },

    rules: {
        "@typescript-eslint/no-floating-promises": "error",
        "@typescript-eslint/no-misused-promises": "error",
    },
}];

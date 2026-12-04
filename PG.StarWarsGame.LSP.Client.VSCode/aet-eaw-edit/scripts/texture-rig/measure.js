// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Reads every texture under the given folders with the reader the Mod Browser's Picture tile uses
// (#498), and tallies what it makes of them: how many decode, in which formats, and which do not and
// why.
//
// Usage: `node measure.js <folder> [<folder> ...]` - for instance the repository's `eaw` and `foc`
// game folders. Prints one block per folder: the count of each format, then every file that did not
// decode with its reason.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const esbuild = require("esbuild");

const folders = process.argv.slice(2);
if (folders.length === 0) {
    console.error("usage: node measure.js <folder> [<folder> ...]");
    process.exit(2);
}

// The reader is TypeScript; bundled once for Node, three.js and all, as the unit tests are.
const bundle = path.join(os.tmpdir(), `aet-texture-rig-${process.pid}.cjs`);
esbuild.buildSync({
    entryPoints: [path.join(__dirname, "..", "..", "src", "webview", "texture", "textureReading.ts")],
    bundle: true,
    platform: "node",
    format: "cjs",
    outfile: bundle,
    logLevel: "error",
});
const { readTexture } = require(bundle);

const TEXTURE = /\.(dds|tga|png)$/i;

function* texturesUnder(folder) {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
        const full = path.join(folder, entry.name);
        if (entry.isDirectory()) {
            yield* texturesUnder(full);
        } else if (TEXTURE.test(entry.name)) {
            yield full;
        }
    }
}

try {
    for (const folder of folders) {
        const formats = new Map();
        const failed = [];
        let count = 0;
        for (const file of texturesUnder(folder)) {
            count++;
            const reading = readTexture(new Uint8Array(fs.readFileSync(file)));
            if (reading.facts === null) {
                failed.push(`${path.relative(folder, file)} - ${reading.reason}`);
                continue;
            }
            formats.set(reading.facts.format, (formats.get(reading.facts.format) ?? 0) + 1);
        }

        console.log(`${folder}: ${count} textures, ${count - failed.length} decode, ${failed.length} do not`);
        for (const [format, n] of [...formats].sort((a, b) => b[1] - a[1])) {
            console.log(`  ${format}: ${n}`);
        }
        for (const line of failed) {
            console.log(`  not decoded: ${line}`);
        }
    }
} finally {
    fs.rmSync(bundle, { force: true });
}

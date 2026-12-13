// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { readTexture } from "./textureReading";

/** A DDS header: 124 bytes after the magic, with the pixel format's flags, four-CC and bit count. */
function ddsHeader(
    size: number,
    levels: number,
    pixelFlags: number,
    fourCc: string,
    bits: number,
): Int32Array {
    const header = new Int32Array(32);
    header[0] = 0x20534444; // "DDS "
    header[1] = 124;
    header[2] = 0x1 | 0x2 | 0x4 | 0x1000 | (levels > 1 ? 0x20000 : 0);
    header[3] = size;
    header[4] = size;
    header[7] = levels;
    header[19] = 32;
    header[20] = pixelFlags;
    header[21] =
        fourCc === ""
            ? 0
            : fourCc.charCodeAt(0) |
              (fourCc.charCodeAt(1) << 8) |
              (fourCc.charCodeAt(2) << 16) |
              (fourCc.charCodeAt(3) << 24);
    header[22] = bits;
    if (fourCc === "") {
        header[23] = 0x00ff0000;
        header[24] = 0x0000ff00;
        header[25] = 0x000000ff;
        header[26] = pixelFlags & 0x1 ? 0xff000000 | 0 : 0;
    }
    header[27] = 0x1000;
    return header;
}

function file(header: Int32Array, body: number): Uint8Array {
    const bytes = new Uint8Array(128 + body);
    bytes.set(new Uint8Array(header.buffer), 0);
    return bytes;
}

/** An uncompressed 32-bit DDS with alpha, `levels` levels from `size` down. */
function uncompressedDds(size: number, levels: number): Uint8Array {
    let texels = 0;
    for (let level = 0, edge = size; level < levels; level++) {
        texels += edge * edge * 4;
        edge = Math.max(1, edge >> 1);
    }
    return file(ddsHeader(size, levels, 0x41, "", 32), texels);
}

/** A block-compressed 4x4 DDS of one level: one 8-byte block for DXT1, one 16-byte block otherwise. */
function compressedDds(fourCc: "DXT1" | "DXT5"): Uint8Array {
    return file(ddsHeader(4, 1, 0x4, fourCc, 0), fourCc === "DXT1" ? 8 : 16);
}

/** A 2x2 uncompressed TGA of 24 or 32 bits a pixel. */
function tga(bits: 24 | 32): Uint8Array {
    const header = [
        0,
        0,
        2,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        0,
        2,
        0,
        2,
        0,
        bits,
        bits === 32 ? 8 : 0,
    ];
    return new Uint8Array([
        ...header,
        ...new Array<number>(4 * (bits / 8)).fill(128),
    ]);
}

/** A 2x2 8-bit RGBA PNG, written by Python's zlib. */
const TWO_BY_TWO_PNG = new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 2, 0,
    0, 0, 2, 8, 6, 0, 0, 0, 114, 182, 13, 36, 0, 0, 0, 26, 73, 68, 65, 84, 120,
    218, 99, 224, 18, 145, 251, 175, 97, 100, 243, 159, 193, 45, 32, 234, 127,
    74, 94, 69, 3, 0, 50, 91, 6, 138, 121, 232, 132, 18, 0, 0, 0, 0, 73, 69, 78,
    68, 174, 66, 96, 130,
]);

describe("readTexture", () => {
    it("reads an uncompressed DDS's size, its mip levels and its alpha channel", () => {
        const reading = readTexture(uncompressedDds(8, 4));

        assert.notEqual(reading.texture, null);
        assert.deepEqual(reading.facts, {
            width: 8,
            height: 8,
            format: "DDS - uncompressed",
            mips: 4,
            alpha: true,
        });
    });

    it("names a block-compressed DDS by its compression, DXT1 without alpha", () => {
        assert.deepEqual(readTexture(compressedDds("DXT5")).facts, {
            width: 4,
            height: 4,
            format: "DDS - DXT5",
            mips: 1,
            alpha: true,
        });
        assert.equal(readTexture(compressedDds("DXT1")).facts?.alpha, false);
        assert.equal(
            readTexture(compressedDds("DXT1")).facts?.format,
            "DDS - DXT1",
        );
    });

    it("reads a TGA's alpha channel from its bits a pixel, one level being all it ships", () => {
        assert.deepEqual(readTexture(tga(32)).facts, {
            width: 2,
            height: 2,
            format: "TGA",
            mips: 1,
            alpha: true,
        });
        assert.equal(readTexture(tga(24)).facts?.alpha, false);
    });

    it("reads a PNG's alpha channel from its colour type", () => {
        assert.deepEqual(readTexture(TWO_BY_TWO_PNG).facts, {
            width: 2,
            height: 2,
            format: "PNG",
            mips: 1,
            alpha: true,
        });
    });

    it("says why a file no decoder reads has no picture", () => {
        const cut = uncompressedDds(8, 1).slice(0, 24);
        assert.deepEqual(readTexture(cut), {
            texture: null,
            facts: null,
            reason: "Damaged or unsupported DDS file",
        });
        assert.deepEqual(readTexture(TWO_BY_TWO_PNG.slice(0, 20)), {
            texture: null,
            facts: null,
            reason: "Damaged or unsupported PNG file",
        });
        assert.equal(
            readTexture(new Uint8Array([1, 2, 3])).reason,
            "Not a DDS, PNG or TGA file",
        );
    });

    it("keeps what the header says of a DDS no decoder reads (#498)", () => {
        // Cut off in its texels: the header is whole.
        const cut = file(ddsHeader(64, 7, 0x4, "DXT5", 0), 100);
        assert.deepEqual(readTexture(cut), {
            texture: null,
            facts: {
                width: 64,
                height: 64,
                format: "DDS - DXT5",
                mips: 7,
                alpha: true,
            },
            reason: "Damaged or unsupported DDS file",
        });

        // A compression the decoder does not take: the header names it, and says nothing of alpha.
        assert.deepEqual(
            readTexture(file(ddsHeader(64, 1, 0x4, "DX10", 0), 4096)).facts,
            {
                width: 64,
                height: 64,
                format: "DDS - DX10",
                mips: 1,
                alpha: null,
            },
        );

        // A mip count no chain of the size has is the whole chain at most.
        assert.equal(
            readTexture(file(ddsHeader(64, 1 << 30, 0x4, "DXT5", 0), 0)).facts
                ?.mips,
            7,
        );
        assert.equal(
            readTexture(file(ddsHeader(0, 1, 0x4, "DX10", 0), 0)).facts,
            null,
        );
    });

    it("keeps what the header says of a PNG and a TGA no decoder reads (#498)", () => {
        assert.deepEqual(readTexture(TWO_BY_TWO_PNG.slice(0, 40)), {
            texture: null,
            facts: {
                width: 2,
                height: 2,
                format: "PNG",
                mips: 1,
                alpha: true,
            },
            reason: "Damaged or unsupported PNG file",
        });

        // Indexed, with the 32-bit palette the decoder does not take.
        const indexed = new Uint8Array(18 + 4 + 4);
        indexed.set([0, 1, 1, 0, 0, 1, 0, 32, 0, 0, 0, 0, 2, 0, 2, 0, 8, 0]);
        assert.deepEqual(readTexture(indexed), {
            texture: null,
            facts: {
                width: 2,
                height: 2,
                format: "TGA",
                mips: 1,
                alpha: true,
            },
            reason: "Damaged or unsupported TGA file",
        });
    });
});

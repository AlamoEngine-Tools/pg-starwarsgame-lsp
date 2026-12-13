// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A texture file read once for everything that shows it (#498): the texture the GPU draws, and what the
// file says about itself - or why no decoder reads it. The Mod Browser's Picture and Texture tiles and the
// texture viewer all start from one reading, so a texture's facts are the decoder's. Only a file no decoder
// reads has its header read here, for the size and the format it gives.

import * as l10n from "@vscode/l10n";
import * as THREE from "three";

import { contentOfTexture, decodeTexture } from "../preview/previewAssetLoader";
import { textureContentOf } from "../preview/pngDecode";

export interface TextureFacts {
    width: number;
    height: number;
    /** The container, and for a block-compressed DDS its compression: `DDS - DXT5`, `TGA`, `PNG`. */
    format: string;
    /** The levels the file ships; a TGA or a PNG ships one, whatever the GPU generates from it. */
    mips: number;
    /** Whether the file has an alpha channel - not whether any texel is transparent. Null where it does not say. */
    alpha: boolean | null;
}

/** A texture and its facts; or the reason there is none, with the facts a whole header still gives. */
export interface TextureReading {
    texture: THREE.Texture | null;
    facts: TextureFacts | null;
    reason: string | null;
}

/** The block compressions the decoder keeps on the GPU. DXT3 and DXT5 carry alpha in every block. */
const COMPRESSIONS = new Map<number, { name: string; alpha: boolean }>([
    [THREE.RGB_S3TC_DXT1_Format, { name: "DXT1", alpha: false }],
    [THREE.RGBA_S3TC_DXT1_Format, { name: "DXT1", alpha: true }],
    [THREE.RGBA_S3TC_DXT3_Format, { name: "DXT3", alpha: true }],
    [THREE.RGBA_S3TC_DXT5_Format, { name: "DXT5", alpha: true }],
]);

/** The same, by the four characters a DDS header names them with, DXT2 and DXT4 being premultiplied. */
const FOUR_CC_ALPHA = new Map<string, boolean>([
    ["DXT1", false],
    ["DXT2", true],
    ["DXT3", true],
    ["DXT4", true],
    ["DXT5", true],
]);

/** DDS: the magic and the header, and the header's flags, height, width and mip count. */
const DDS_HEADER = 128;
const DDS_FLAGS = 8;
const DDS_HEIGHT = 12;
const DDS_WIDTH = 16;
const DDS_MIPS = 28;
const DDSD_MIPMAPCOUNT = 0x20000;
/** DDS: the pixel format's flags, `DDPF_ALPHAPIXELS` among them, then its four-character code. */
const DDS_PIXEL_FLAGS = 80;
const DDS_FOUR_CC = 84;
const DDPF_FOURCC = 0x4;
/** TGA: the header, and its image type, the palette's bits an entry, the width and the height. */
const TGA_HEADER = 18;
const TGA_PALETTE = 1;
const TGA_TYPE = 2;
const TGA_PALETTE_DEPTH = 7;
const TGA_WIDTH = 12;
const TGA_HEIGHT = 14;
/** TGA: bits a pixel, then the descriptor whose low four bits count the alpha bits. */
const TGA_DEPTH = 16;
const TGA_DESCRIPTOR = 17;
/** TGA: the image types - indexed, true colour and grey, each plain or run-length encoded. */
const TGA_TYPES = new Set([1, 2, 3, 9, 10, 11]);
const TGA_INDEXED = new Set([1, 9]);
const TGA_DEPTHS = new Set([8, 15, 16, 24, 32]);
/** PNG: the signature and IHDR, and IHDR's width, height and colour type. */
const PNG_HEADER = 33;
const PNG_WIDTH = 16;
const PNG_HEIGHT = 20;
const PNG_COLOUR_TYPE = 25;

export function readTexture(bytes: Uint8Array): TextureReading {
    const content = textureContentOf(bytes);
    const texture = decodeTexture(bytes, content);
    if (texture === null) {
        const facts = headerFacts(bytes, content);
        return { texture: null, facts, reason: reasonFor(content, facts) };
    }

    const image = texture.image as { width: number; height: number };
    const levels = texture.mipmaps?.length ?? 0;
    const compression =
        texture instanceof THREE.CompressedTexture
            ? COMPRESSIONS.get(texture.format as number)
            : undefined;
    return {
        texture,
        facts: {
            width: image.width,
            height: image.height,
            format: formatOf(contentOfTexture(texture) ?? content, compression),
            mips: Math.max(1, levels),
            alpha: compression?.alpha ?? alphaOf(bytes, content),
        },
        reason: null,
    };
}

/**
 * What the header of a file no decoder reads says of it, or null when it is no whole header: cut off, or
 * for a TGA, which has no signature, one no TGA has.
 */
function headerFacts(
    bytes: Uint8Array,
    content: "dds" | "png" | "tga",
): TextureFacts | null {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let facts: TextureFacts;
    if (content === "dds") {
        if (bytes.length < DDS_HEADER) {
            return null;
        }
        const width = view.getUint32(DDS_WIDTH, true);
        const height = view.getUint32(DDS_HEIGHT, true);
        const fourCc =
            (view.getUint32(DDS_PIXEL_FLAGS, true) & DDPF_FOURCC) !== 0
                ? String.fromCharCode(
                      ...bytes.subarray(DDS_FOUR_CC, DDS_FOUR_CC + 4),
                  )
                : null;
        const chain = Math.floor(Math.log2(Math.max(1, width, height))) + 1;
        facts = {
            width,
            height,
            // A code that is a number rather than a name has nothing to print.
            format:
                fourCc === null || /^[\x21-\x7e]{4}$/.test(fourCc)
                    ? formatOf(
                          content,
                          fourCc === null ? undefined : { name: fourCc },
                      )
                    : "DDS",
            mips:
                (view.getUint32(DDS_FLAGS, true) & DDSD_MIPMAPCOUNT) === 0
                    ? 1
                    : Math.min(
                          chain,
                          Math.max(1, view.getUint32(DDS_MIPS, true)),
                      ),
            alpha:
                fourCc === null
                    ? alphaOf(bytes, content)
                    : (FOUR_CC_ALPHA.get(fourCc) ?? null),
        };
    } else if (content === "png") {
        if (bytes.length < PNG_HEADER) {
            return null;
        }
        facts = {
            width: view.getUint32(PNG_WIDTH),
            height: view.getUint32(PNG_HEIGHT),
            format: formatOf(content, undefined),
            mips: 1,
            alpha: alphaOf(bytes, content),
        };
    } else {
        if (
            bytes.length < TGA_HEADER ||
            bytes[TGA_PALETTE] > 1 ||
            !TGA_TYPES.has(bytes[TGA_TYPE]) ||
            !TGA_DEPTHS.has(bytes[TGA_DEPTH])
        ) {
            return null;
        }
        facts = {
            width: view.getUint16(TGA_WIDTH, true),
            height: view.getUint16(TGA_HEIGHT, true),
            format: formatOf(content, undefined),
            mips: 1,
            alpha: alphaOf(bytes, content),
        };
    }
    return facts.width > 0 && facts.height > 0 ? facts : null;
}

function formatOf(
    content: "dds" | "png" | "tga",
    compression: { name: string } | undefined,
): string {
    if (content === "dds") {
        return compression === undefined
            ? l10n.t("DDS - uncompressed")
            : `DDS - ${compression.name}`;
    }
    return content === "png" ? "PNG" : "TGA";
}

/** An unpacked file's alpha channel, as its header declares it. */
function alphaOf(bytes: Uint8Array, content: "dds" | "png" | "tga"): boolean {
    if (content === "dds") {
        return (bytes[DDS_PIXEL_FLAGS] & 0x1) !== 0;
    }
    if (content === "png") {
        const colourType = bytes[PNG_COLOUR_TYPE];
        return colourType === 4 || colourType === 6 || hasChunk(bytes, "tRNS");
    }
    if (TGA_INDEXED.has(bytes[TGA_TYPE])) {
        return bytes[TGA_PALETTE_DEPTH] === 32;
    }
    return bytes[TGA_DEPTH] === 32 || (bytes[TGA_DESCRIPTOR] & 0x0f) > 0;
}

/** Whether a PNG carries a chunk of the type, walking the chunks from the signature on. */
function hasChunk(bytes: Uint8Array, type: string): boolean {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let at = 8; at + 8 <= bytes.length;) {
        const length = view.getUint32(at);
        const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
        if (name === type) {
            return true;
        }
        if (name === "IEND") {
            return false;
        }
        at += 12 + length;
    }
    return false;
}

/**
 * Why the bytes are no texture. A TGA has no signature, so bytes whose header is no TGA's either are said
 * as none of the three.
 */
function reasonFor(
    content: "dds" | "png" | "tga",
    facts: TextureFacts | null,
): string {
    switch (content) {
        case "dds":
            return l10n.t("Damaged or unsupported DDS file");
        case "png":
            return l10n.t("Damaged or unsupported PNG file");
        default:
            return facts === null
                ? l10n.t("Not a DDS, PNG or TGA file")
                : l10n.t("Damaged or unsupported TGA file");
    }
}

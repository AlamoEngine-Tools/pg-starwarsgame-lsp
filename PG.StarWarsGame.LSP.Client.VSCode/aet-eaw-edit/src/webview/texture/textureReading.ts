// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A texture file read once for everything that shows it (#498): the texture the GPU draws, and what the
// file says about itself - or why no decoder reads it. The Mod Browser's Picture and Texture tiles and the
// texture viewer all start from one reading, so the facts are always the decoder's, never a second parse.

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
    /** Whether the file has an alpha channel - not whether any texel is transparent. */
    alpha: boolean;
}

/** A texture and its facts, or the reason there are neither. */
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

/** DDS: the pixel format's flags, `DDPF_ALPHAPIXELS` among them, after the magic and 76 header bytes. */
const DDS_PIXEL_FLAGS = 80;
/** TGA: bits a pixel, then the descriptor whose low four bits count the alpha bits. */
const TGA_DEPTH = 16;
const TGA_DESCRIPTOR = 17;
/** PNG: IHDR's colour type. */
const PNG_COLOUR_TYPE = 25;

export function readTexture(bytes: Uint8Array): TextureReading {
    const content = textureContentOf(bytes);
    const texture = decodeTexture(bytes, content);
    if (texture === null) {
        return { texture: null, facts: null, reason: reasonFor(content) };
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

/** Why the bytes are no texture. A TGA has no signature, so bytes that are nothing else are said as none of the three. */
function reasonFor(content: "dds" | "png" | "tga"): string {
    switch (content) {
        case "dds":
            return l10n.t("Damaged or unsupported DDS file");
        case "png":
            return l10n.t("Damaged or unsupported PNG file");
        default:
            return l10n.t("Not a DDS, PNG or TGA file");
    }
}

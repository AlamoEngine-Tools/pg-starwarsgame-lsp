// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The extension's own icon font, built from the glyph list in resources/icons/font/glyphs.json and contributed to
// VS Code as icons, which it paints in the theme's icon colour. A glyph is one filled outline: every stroke of its
// source becomes the shape it paints, and the parts are united. The panels draw the same outlines from a module
// written beside the font. `npm run icons` writes both; a unit test fails while either in the repository is not
// the one the glyph list builds.

const fs = require("node:fs");
const path = require("node:path");
const paper = require("paper");
const { PaperOffset } = require("paperjs-offset");
const { DOMParser } = require("@xmldom/xmldom");
const svg2ttf = require("svg2ttf");
const ttf2woff = require("ttf2woff");

/** Where the glyph list, its sources and the built font live. */
const FONT_DIR = path.join(__dirname, "..", "resources", "icons", "font");
const GLYPHS = path.join(FONT_DIR, "glyphs.json");
const FONT_FILE = path.join(FONT_DIR, "aet-icons.woff");
/** The module the panels draw the glyphs from. */
const GLYPH_MODULE = path.join(__dirname, "..", "src", "webview", "shared", "iconGlyphs.ts");
/** The font as the manifest names it. */
const FONT_PATH = "./resources/icons/font/aet-icons.woff";
/** A glyph's icon is this prefix and the glyph's id: `aet-eaw-edit-story`. */
const ICON_PREFIX = "aet-eaw-edit-";
/** The em square, in the codicons' proportions: the whole em above the baseline. */
const EM = 1000;
/** The panels' square: Tabler's, so a glyph sits among Tabler's icons at the same size. */
const PANEL_BOX = 24;
const PAINT = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "fill-rule"];
const SHAPES = new Set(["path", "circle", "ellipse", "rect", "line", "polyline", "polygon"]);

/** The glyph list: the font's name and each glyph's id, codepoint and source. */
function readGlyphs() {
    return JSON.parse(fs.readFileSync(GLYPHS, "utf8"));
}

/** A glyph's source SVG: a Tabler outline icon by name, or a file beside the glyph list. */
function sourceText(source) {
    if (source.startsWith("tabler:")) {
        const tabler = path.dirname(require.resolve("@tabler/icons/package.json"));
        return fs.readFileSync(path.join(tabler, "icons", "outline", `${source.slice("tabler:".length)}.svg`), "utf8");
    }
    return fs.readFileSync(path.join(FONT_DIR, source), "utf8");
}

/** A shape element as a paper item. */
function shapeOf(el) {
    const n = (name) => Number(el.getAttribute(name) || 0);
    switch (el.tagName) {
        case "path":
            return new paper.CompoundPath(el.getAttribute("d"));
        case "circle":
            return new paper.Path.Circle(new paper.Point(n("cx"), n("cy")), n("r"));
        case "ellipse":
            return new paper.Path.Ellipse({ center: [n("cx"), n("cy")], radius: [n("rx"), n("ry")] });
        case "rect": {
            const rect = new paper.Rectangle(n("x"), n("y"), n("width"), n("height"));
            const r = n("rx") || n("ry");
            return r ? new paper.Path.Rectangle(rect, new paper.Size(r, r)) : new paper.Path.Rectangle(rect);
        }
        case "line":
            return new paper.Path.Line(new paper.Point(n("x1"), n("y1")), new paper.Point(n("x2"), n("y2")));
        default: {
            const points = (el.getAttribute("points") || "").trim().split(/[\s,]+/).map(Number);
            const shape = new paper.Path();
            for (let i = 0; i + 1 < points.length; i += 2) shape.add(new paper.Point(points[i], points[i + 1]));
            shape.closed = el.tagName === "polygon";
            return shape;
        }
    }
}

/**
 * The area an SVG paints, in its own units: each filled shape as it is, each stroked one as its stroke's
 * outline, all united. A transform, or a colour other than the current one, means nothing in a glyph and fails
 * the build rather than drawing something else.
 */
function paintedArea(svgText, label) {
    const root = new DOMParser().parseFromString(svgText, "image/svg+xml").documentElement;
    const box = (root.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
    if (box.length !== 4 || box.some(Number.isNaN)) throw new Error(`${label}: no viewBox`);
    let area = null;
    const add = (part) => {
        area = area === null ? part : area.unite(part, { insert: false });
    };
    const walk = (el, inherited) => {
        const paint = { ...inherited };
        for (const name of PAINT) {
            if (el.hasAttribute(name)) paint[name] = el.getAttribute(name);
        }
        if (el.hasAttribute("transform")) throw new Error(`${label}: a transform on <${el.tagName}>`);
        if (SHAPES.has(el.tagName)) {
            const fill = paint.fill ?? "black";
            const stroke = paint.stroke ?? "none";
            for (const colour of [fill, stroke]) {
                if (colour !== "none" && colour !== "currentColor") throw new Error(`${label}: the colour ${colour}`);
            }
            if (fill !== "none") {
                const shape = shapeOf(el);
                shape.fillRule = paint["fill-rule"] || "nonzero";
                add(shape);
            }
            if (stroke !== "none") {
                const width = Number(paint["stroke-width"] ?? 1);
                add(
                    PaperOffset.offsetStroke(shapeOf(el), width / 2, {
                        cap: paint["stroke-linecap"] || "butt",
                        join: paint["stroke-linejoin"] || "miter",
                        insert: false,
                    }),
                );
            }
            return;
        }
        for (let child = el.firstChild; child; child = child.nextSibling) {
            if (child.nodeType === 1) walk(child, paint);
        }
    };
    walk(root, {});
    if (area === null) throw new Error(`${label}: paints nothing`);
    return { area, box };
}

/** A glyph's outline in font units: its view box scaled onto the em, y up from the baseline. */
function glyphPath(entry) {
    const { area, box } = paintedArea(sourceText(entry.source), entry.id);
    const [x, y, w, h] = box;
    const scale = EM / Math.max(w, h);
    area.transform(new paper.Matrix(scale, 0, 0, -scale, -x * scale, EM + y * scale));
    return area.pathData;
}

/** A glyph's outline in the panels' units: its view box scaled onto Tabler's square, y down. */
function panelPath(entry) {
    const { area, box } = paintedArea(sourceText(entry.source), entry.id);
    const [x, y, w, h] = box;
    const scale = PANEL_BOX / Math.max(w, h);
    area.transform(new paper.Matrix(scale, 0, 0, scale, -x * scale, -y * scale));
    return area.pathData;
}

/** The module the panels draw the glyphs from, formatted the way the repository formats its sources. */
async function glyphModule() {
    paper.setup(new paper.Size(EM, EM));
    const { glyphs } = readGlyphs();
    const text = [
        "// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.",
        "// Licensed under the MIT license. See LICENSE file in the project root for details.",
        "",
        "// Written by scripts/icon-font.js from resources/icons/font/glyphs.json: run npm run icons, never edit it",
        "// by hand. Each glyph of the extension's icon font as one filled outline in a 24-unit square.",
        "",
        "/** A glyph's outline by its id in glyphs.json. */",
        "export const ICON_GLYPHS = {",
        ...glyphs.map((g) => `    ${JSON.stringify(g.id)}: ${JSON.stringify(panelPath(g))},`),
        "} as const;",
        "",
        "/** A glyph of the extension's icon font. */",
        "export type IconGlyph = keyof typeof ICON_GLYPHS;",
        "",
    ].join("\n");
    const prettier = require("prettier");
    // The repository sets its style in .editorconfig, which the prettier CLI reads and the API reads only when asked.
    const options = (await prettier.resolveConfig(GLYPH_MODULE, { editorconfig: true })) ?? {};
    return prettier.format(text, { ...options, filepath: GLYPH_MODULE });
}

/** The font as WOFF bytes, the same for the same sources: the TrueType timestamp is fixed. */
function buildFont() {
    paper.setup(new paper.Size(EM, EM));
    const { font, glyphs } = readGlyphs();
    const seen = new Set();
    const lines = glyphs.map((g) => {
        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(g.id)) throw new Error(`${g.id}: an id is lower case words joined by -`);
        if (!/^E[0-9A-F]{3}$/.test(g.codepoint)) throw new Error(`${g.id}: the codepoint ${g.codepoint} is outside E000-EFFF`);
        if (seen.has(g.codepoint) || seen.has(g.id)) throw new Error(`${g.id}: a second glyph with its id or codepoint`);
        seen.add(g.codepoint);
        seen.add(g.id);
        return `<glyph glyph-name="${g.id}" unicode="&#x${g.codepoint};" horiz-adv-x="${EM}" d="${glyphPath(g)}"/>`;
    });
    const svgFont = [
        '<svg xmlns="http://www.w3.org/2000/svg"><defs>',
        `<font id="${font}" horiz-adv-x="${EM}">`,
        `<font-face font-family="${font}" units-per-em="${EM}" ascent="${EM}" descent="0"/>`,
        '<missing-glyph horiz-adv-x="0"/>',
        ...lines,
        "</font></defs></svg>",
    ].join("\n");
    const ttf = svg2ttf(svgFont, { ts: 0, version: "1.0" }).buffer;
    return Buffer.from(ttf2woff(new Uint8Array(ttf)).buffer);
}

if (require.main === module) {
    const font = buildFont();
    fs.writeFileSync(FONT_FILE, font);
    console.log(`icon font: ${readGlyphs().glyphs.length} glyphs, ${font.length} bytes -> ${path.relative(process.cwd(), FONT_FILE)}`);
    glyphModule().then((text) => {
        fs.writeFileSync(GLYPH_MODULE, text);
        console.log(`glyph module: ${text.length} characters -> ${path.relative(process.cwd(), GLYPH_MODULE)}`);
    });
}

module.exports = { FONT_DIR, FONT_FILE, FONT_PATH, GLYPH_MODULE, ICON_PREFIX, readGlyphs, buildFont, glyphModule };

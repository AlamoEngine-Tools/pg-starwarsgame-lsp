// The walk the contrast audit runs INSIDE a panel: every text and every icon the page draws, the
// colour it ends up with and the colour of what lies under it, as a contrast ratio (#488).
//
// Plain JavaScript and one function expression, because audit.spec.ts sends this file's text to the
// page as it stands: nothing here can lean on an import, a type or a build step.
//
// How a pair is measured. The page is walked from the top down, once. Each element lays its
// background colour over what is behind it; a text or icon colour is laid over the result; and an
// ancestor's opacity then mixes everything inside it back towards what was behind that ancestor,
// which is what a browser does with a group. What it does not see: a background image or gradient,
// a pseudo-element's background, and a colour a pointer or the keyboard focus would bring. Where no
// ancestor is opaque, what is under the element is looked up once per kind of place: a canvas or a
// picture there means the place is marked `over-picture`, as what the walk cannot judge - except in
// a state of the model preview, where the canvas is the 3D scene and the audit knows its backdrop:
// there the place is measured against each colour of `sceneGrounds`, the lowest ratio kept, and
// marked `over-scene`.
(function walk(options) {
    const TRANSPARENT = { r: 0, g: 0, b: 0, a: 0 };
    const alphaOf = (text) => (text.endsWith("%") ? parseFloat(text) / 100 : parseFloat(text));

    const parsed = new Map();
    const parse = (text) => {
        const value = (text || "").trim().toLowerCase();
        if (parsed.has(value)) return parsed.get(value);
        let colour = null;
        let m = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(value);
        if (m) colour = { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : alphaOf(m[4]) };
        m = /^color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)(?:\s*\/\s*([\d.e-]+%?))?\s*\)$/.exec(value);
        if (m) colour = { r: m[1] * 255, g: m[2] * 255, b: m[3] * 255, a: m[4] === undefined ? 1 : alphaOf(m[4]) };
        m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value);
        if (m) {
            const digits = m[1].length === 3 ? [...m[1]].map((d) => d + d).join("") : m[1];
            const at = (i) => parseInt(digits.slice(i, i + 2), 16);
            colour = { r: at(0), g: at(2), b: at(4), a: digits.length === 8 ? at(6) / 255 : 1 };
        }
        parsed.set(value, colour);
        return colour;
    };

    // `top` over an opaque `bottom`.
    const over = (top, bottom) => ({
        r: top.r * top.a + bottom.r * (1 - top.a),
        g: top.g * top.a + bottom.g * (1 - top.a),
        b: top.b * top.a + bottom.b * (1 - top.a),
        a: 1,
    });
    // `colour` at `share`, the rest `behind`: what an opacity does to everything inside it.
    const mix = (colour, behind, share) => over({ ...colour, a: share }, behind);
    const linear = (channel) => {
        const scaled = Math.min(255, Math.max(0, channel)) / 255;
        return scaled <= 0.04045 ? scaled / 12.92 : ((scaled + 0.055) / 1.055) ** 2.4;
    };
    const luminance = (c) => 0.2126 * linear(c.r) + 0.7152 * linear(c.g) + 0.0722 * linear(c.b);
    const ratio = (a, b) => {
        const [x, y] = [luminance(a), luminance(b)];
        return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    };
    const hex = (c) =>
        "#" + [c.r, c.g, c.b].map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("");

    const root = getComputedStyle(document.documentElement);
    const page = parse(root.getPropertyValue("--vscode-editor-background")) || { r: 255, g: 255, b: 255, a: 1 };
    const sceneGrounds = (options.sceneGrounds || []).map(parse).filter(Boolean);
    if (sceneGrounds.length === 0) sceneGrounds.push(page);

    // Which role a colour is. A theme gives many roles one colour, so the value says nothing; the
    // audit instead walks each state once with every role set to a marker colour of its own
    // (`markers`, in the order of `roles`), and this reads the role back off the marker. A colour
    // mixed from a role, or one no role gave, reads as no role. Empty outside that walk.
    const exact = (c) => `${c.r},${c.g},${c.b}`;
    const roleByMarker = new Map((options.markers || []).map((marker, i) => [exact(parse(marker)), options.roles[i]]));
    const rolesOf = (colour) => {
        const role = colour && colour.a === 1 ? roleByMarker.get(exact(colour)) : undefined;
        return role ? [role] : [];
    };

    // A name for where an element sits: itself and its two nearest ancestors that carry a class of
    // the stylesheets. A generated class (styled-components) says nothing and is left out.
    const own = (element) => [...element.classList].filter((c) => !/^sc-/.test(c) && !/[A-Z]/.test(c));
    const named = (element) =>
        element.tagName.toLowerCase() +
        own(element)
            .slice(0, 2)
            .map((c) => "." + c)
            .join("");
    const signature = (element) => {
        const parts = [named(element)];
        for (let up = element.parentElement; up && up !== document.body && parts.length < 3; up = up.parentElement) {
            if (own(up).length > 0) parts.unshift(named(up));
        }
        return parts.join(" > ");
    };

    // What is under a place none of whose ancestors is opaque, looked up once per kind of place.
    const under = new Map();
    const lookUnder = (element, where) => {
        if (under.has(where)) return under.get(where);
        let found = { colour: null, picture: false };
        const box = element.getBoundingClientRect();
        const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
        if (x >= 0 && y >= 0 && x < innerWidth && y < innerHeight) {
            for (const below of document.elementsFromPoint(x, y)) {
                if (below === element || below.contains(element) || element.contains(below)) continue;
                if (/^(canvas|img|video)$/i.test(below.tagName)) {
                    found = { colour: null, picture: true };
                    break;
                }
                const colour = parse(getComputedStyle(below).backgroundColor);
                if (colour && colour.a === 1) {
                    found = { colour, picture: false };
                    break;
                }
            }
        }
        under.set(where, found);
        return found;
    };

    const groups = new Map();
    let elements = 0;

    // `context` is what the element's ancestors made of the page: `layers` are the backgrounds from
    // the page down, `frames` the opacities met on the way with the number of layers each one was
    // met above.
    const measure = (element, style, context, kind, inkText) => {
        const ink = parse(inkText);
        // A text with no colour of its own to show (transparent, or faded out entirely) is not drawn.
        if (!ink || ink.a === 0 || context.product === 0) return;
        const where = signature(element);
        const flags = [];

        let bases = [page];
        if (!context.opaque) {
            const found = lookUnder(element, where);
            if (found.colour) bases = [found.colour];
            if (found.picture) {
                bases = sceneGrounds;
                flags.push(options.sceneGrounds && options.sceneGrounds.length > 0 ? "over-scene" : "over-picture");
            }
        }
        // What the place looks like over one base colour: the grounds at each depth, the base first.
        const drawnOver = (base) => {
            const grounds = [base];
            for (const layer of context.layers) grounds.push(over(layer, grounds[grounds.length - 1]));
            let ground = grounds[grounds.length - 1];
            let seen = over(ink, ground);
            for (let i = context.frames.length - 1; i >= 0; i--) {
                const frame = context.frames[i];
                const behind = grounds[frame.above];
                ground = mix(ground, behind, frame.opacity);
                seen = mix(seen, behind, frame.opacity);
            }
            return { ground, seen, ratio: ratio(seen, ground) };
        };
        // Over a backdrop of several colours, the one the place reads worst on.
        const { ground, seen, ratio: reached } = bases.map(drawnOver).sort((a, b) => a.ratio - b.ratio)[0];

        if (context.image) flags.push("background-image");
        if (element.closest(':disabled, [aria-disabled="true"], .disabled')) flags.push("disabled");
        if (options.fixed.some((selector) => element.closest(selector))) flags.push("fixed-colour");
        // What a lens dims on purpose: it shows one slice of the model, and the rest steps back.
        if ((options.lensDimmed || []).some((selector) => element.closest(selector))) flags.push("lens-dim");

        const group = {
            where,
            kind,
            ratio: Math.round(reached * 100) / 100,
            ink: hex(seen),
            ground: hex(ground),
            opacity: Math.round(context.product * 100) / 100,
            inkRoles: rolesOf(ink),
            groundRoles: rolesOf(context.nearest),
            fontSize: kind === "text" ? Math.round(parseFloat(style.fontSize) * 10) / 10 : undefined,
            flags,
            count: 1,
        };
        const id = [where, kind, group.ink, group.ground, flags.join("+")].join("|");
        const known = groups.get(id);
        if (known) known.count++;
        else groups.set(id, group);
        elements++;
    };

    const visit = (element, parent) => {
        const tag = element.tagName.toLowerCase();
        if (tag === "style" || tag === "script" || tag === "option") return;
        const style = getComputedStyle(element);
        if (style.display === "none") return;
        // A row the page does not render while it is out of sight (content-visibility: auto, the Mod
        // Browser's lists): asking for the style or the box of anything inside one makes the browser
        // render it for that one answer, row after row, and a list of thousands never finishes. The
        // rows in the window are drawn by the same rules and stand for the rest.
        if (style.contentVisibility === "auto") {
            const row = element.getBoundingClientRect();
            if (row.bottom < 0 || row.top > innerHeight || row.right < 0 || row.left > innerWidth) return;
        }

        const background = parse(style.backgroundColor) || TRANSPARENT;
        const opacity = parseFloat(style.opacity);
        const context = {
            layers: background.a > 0 ? [...parent.layers, background] : parent.layers,
            frames: opacity < 1 ? [...parent.frames, { opacity, above: parent.layers.length }] : parent.frames,
            opaque: parent.opaque || background.a === 1,
            nearest: background.a > 0 ? background : parent.nearest,
            image: parent.image || style.backgroundImage !== "none",
            product: parent.product * opacity,
        };

        const box = element.getBoundingClientRect();
        const drawn = style.visibility === "visible" && box.width > 0 && box.height > 0;
        if (tag === "svg") {
            const stroke = style.stroke;
            const fill = style.fill;
            // An icon, not a drawing: the story graph's minimap is an svg too.
            if (drawn && box.width <= 64 && box.height <= 64) {
                const ink = stroke && stroke !== "none" ? stroke : fill && fill !== "none" ? fill : style.color;
                measure(element, style, context, "mark", ink);
            }
            return;
        }
        if (drawn) {
            if (element.classList.contains("codicon")) {
                measure(element, style, context, "mark", style.color);
            } else if (tag === "input" || tag === "textarea" || tag === "select") {
                // A field that shows what was typed; a checkbox, a slider or a colour well shows none.
                const typed = tag !== "input" || /^(text|search|number|email|url|password|tel)$/.test(element.type);
                if (!typed) {
                    // Nothing to read.
                } else if (tag === "select" || element.value !== "") measure(element, style, context, "text", style.color);
                else if (element.placeholder)
                    measure(element, style, context, "text", getComputedStyle(element, "::placeholder").color);
            } else if ([...element.childNodes].some((node) => node.nodeType === 3 && node.data.trim() !== "")) {
                measure(element, style, context, "text", style.color);
            }
        }
        for (const child of element.children) visit(child, context);
    };

    visit(document.body, { layers: [], frames: [], opaque: false, nearest: null, image: false, product: 1 });

    return {
        theme: {
            id: document.body.dataset.vscodeThemeId || "",
            name: document.body.dataset.vscodeThemeName || "",
            kind: document.body.dataset.vscodeThemeKind || "",
        },
        elements,
        groups: [...groups.values()],
    };
})

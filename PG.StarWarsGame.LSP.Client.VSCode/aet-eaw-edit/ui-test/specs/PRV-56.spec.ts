// PRV-56 (#418): the preview filters and mipmaps a TGA texture as the game does, and the Game renderer draws
// the stencil shadow's darken after the opaque meshes and before the transparent ones. The fixture's model is
// the waypoint beacon - a shadow mesh, a hull and two additive rings - with a generated TGA under the name of
// its hull texture. The TGA is sampled LINEAR with a full mip chain in both renderers, and under Game every
// transparent mesh draws after the darken, so glass, engine glow and additive meshes are never darkened.
// Before, the TGA was sampled NEAREST from its top level alone.
// What reaches a translated shader is read off the live materials: the sun's highlight is twice the specular
// times the sun's intensity, its direction is the light rig's wherever the model stands, the resolution is the
// drawing buffer's with the half texels, and no value of the fill lights reaches one. The bloom blurs four
// times, and the heat bends by the strength its effect declares.
import fs from "node:fs";
import path from "node:path";
import { browser, expect } from "@wdio/globals";
import { eaw, serverReady } from "../protocol.js";
import {
    openInPreview,
    openSceneSettings,
    pickRenderer as pick,
    press,
    textureSampling as sampling,
} from "./preview.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";

const MODEL =
    "C:\\temp\\aet-test-PRV-filter\\Data\\Art\\Models\\Prv_filter.alo";
const TEXTURE = "eb_basewall.tga";
/** The generated texture's edge, in texels. */
const SIZE = 256;

/** Waits for the model's parts to arrive. Run inside the preview. */
async function loaded(): Promise<void> {
    await browser.waitUntil(
        async () =>
            browser.execute(() => {
                const v = (
                    window as unknown as {
                        aetDebugViewport?: { parts: Map<string, unknown> };
                    }
                ).aetDebugViewport;
                return v !== undefined && v.parts.size > 0;
            }),
        { timeout: 120_000, timeoutMsg: "The model did not load" },
    );
    await browser.pause(3_000);
}

interface Drawn {
    name: string;
    darken: boolean;
    transparent: boolean;
    shader: string;
}

/** The meshes one frame of the scene draws, in draw order. Run inside the preview. */
async function drawOrder(): Promise<Drawn[]> {
    await browser.execute(() => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const w = window as any;
        const v = w.aetDebugViewport;
        const renderer = v.renderer;
        const original = renderer.render;
        w.__prv56 = null;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        renderer.render = function (scene: any, camera: any) {
            if (scene !== v.scene || w.__prv56 !== null) {
                return original.call(this, scene, camera);
            }
            const log: unknown[] = [];
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const hooked: [any, any][] = [];
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            scene.traverse((node: any) => {
                if (node.isMesh !== true) {
                    return;
                }
                const before = node.onBeforeRender;
                hooked.push([node, before]);
                node.onBeforeRender = function (...args: unknown[]) {
                    log.push({
                        name: node.name,
                        darken: node.name === "aetShadowDarken",
                        model:
                            node.userData.alamo !== undefined &&
                            node.userData.aetShadowVolume !== true,
                        transparent: node.material.transparent === true,
                        shader: node.userData.alamo?.alamoShader ?? "",
                    });
                    return before.apply(this, args);
                };
            });
            const out = original.call(this, scene, camera);
            for (const [node, before] of hooked) {
                node.onBeforeRender = before;
            }
            renderer.render = original;
            w.__prv56 = log;
            return out;
        };
    });

    const frame: { drawn: (Drawn & { model: boolean })[] | null } = {
        drawn: null,
    };
    await browser.waitUntil(
        async () =>
            (frame.drawn = await browser.execute(
                () =>
                    (
                        window as unknown as {
                            __prv56: (Drawn & { model: boolean })[] | null;
                        }
                    ).__prv56,
            )) !== null,
        { timeout: 10_000, timeoutMsg: "No frame was drawn" },
    );
    return (frame.drawn ?? []).filter((d) => d.model || d.darken);
}

interface Handed {
    /** What a uniform carries, as `fx/semantics.ts` names it. */
    source: { kind: string; index?: number; channel?: string; space?: string };
    value: number[];
}

interface Frame {
    handed: Handed[];
    sun: { intensity: number; azimuth: number; elevation: number };
    specular: number[];
    /** How many lights each translated material was handed. */
    lights: number[];
    buffer: { width: number; height: number };
}

/** What one frame hands the translated shaders, with the model moved to `at`. Run inside the preview. */
async function handedAt(at: number[]): Promise<Frame> {
    return browser.execute((where: number[]) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const v = (window as any).aetDebugViewport;
        const before = v.modelRoot.position.clone();
        v.modelRoot.position.set(...where);
        v.modelRoot.updateMatrixWorld(true);
        // The step that hands every translated material its frame, as each animation frame runs it.
        const lights: number[] = [];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const { frameFor } = v.environment as { frameFor: (...args: any[]) => any };
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        v.environment.frameFor = function (...args: any[]) {
            const frame = frameFor.apply(this, args);
            lights.push(frame.lights.length);
            return frame;
        };
        v.materials.updateAlamoUniforms();
        delete v.environment.frameFor;
        const handed: unknown[] = [];
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        v.scene.traverse((node: any) => {
            for (const { name, source } of node.material?.bound ?? []) {
                const value = node.material.uniforms[name]?.value;
                if (["light", "resolution"].includes(source.kind) && value !== null && value !== undefined) {
                    handed.push({ source, value: Array.from(value.toArray?.() ?? value) });
                }
            }
        });
        const gl = v.renderer.getContext();
        v.modelRoot.position.copy(before);
        v.modelRoot.updateMatrixWorld(true);
        const { sun, specular } = v.environment.rig;
        return {
            handed,
            sun: { intensity: sun.intensity, azimuth: v.environment.lightAzimuth, elevation: v.environment.lightElevation },
            specular: Array.from(specular),
            lights,
            buffer: { width: gl.drawingBufferWidth, height: gl.drawingBufferHeight },
        };
    }, at) as Promise<Frame>;
}

const lightOf = (frame: Frame, channel: string, space: string): Handed[] =>
    frame.handed.filter((h) => h.source.kind === "light" && h.source.channel === channel && h.source.space === space);

const expectClose = (actual: number[], wanted: number[]): void =>
    wanted.forEach((n, i) => expect(Math.abs(actual[i] - n)).toBeLessThan(1e-4));

/** The number an effect of the shader folder declares for a parameter. Never written out: the sources are not ours. */
function declared(effect: string, parameter: string): number {
    const folder = JSON.parse(fs.readFileSync(path.join("C:\\temp\\aet-vscode", "PRV-56", "User", "settings.json"), "utf8"))[
        "aet-eaw-edit.shaders.directory"
    ] as string;
    const file = fs
        .readdirSync(folder, { recursive: true })
        .map(String)
        .find((f) => path.basename(f).toLowerCase() === effect.toLowerCase());
    const source = fs.readFileSync(path.join(folder, file!), "latin1");
    const match = new RegExp(`\\b${parameter}\\b[^=;]*=\\s*\\{?\\s*([-+.\\deE]+)`).exec(source);
    if (!match) throw new Error(`${effect} declares no ${parameter}`);
    return Number(match[1]);
}

describe("PRV-56", () => {
    before(async () => {
        await serverReady();
        await closeAll();
    });

    it("samples a TGA texture linearly with a full mip chain in both renderers", async () => {
        await openInPreview(MODEL);
        await inNewestWebview(async () => {
            await loaded();
            await openSceneSettings();
            const levels = Math.floor(Math.log2(SIZE)) + 1;

            await pick("Default");
            const plain = await sampling(TEXTURE);
            console.log("PRV-56 TGA under Default: " + JSON.stringify(plain));
            expect(plain.minFilter).toBe("LINEAR_MIPMAP_LINEAR");
            expect(plain.magFilter).toBe("LINEAR");
            expect(plain.levels).toBe(levels);

            await pick("Game");
            const game = await sampling(TEXTURE);
            console.log("PRV-56 TGA under Game: " + JSON.stringify(game));
            expect(game.minFilter).toBe("LINEAR_MIPMAP_LINEAR");
            expect(game.magFilter).toBe("LINEAR");
            expect(game.levels).toBe(levels);
        });
    });

    it("draws the shadow darken after the opaque meshes and before the transparent ones under Game", async () => {
        await closeAll();
        await openInPreview(MODEL);
        await inNewestWebview(async () => {
            await loaded();
            await openSceneSettings();
            await pick("Game");

            const order = await drawOrder();
            console.log("PRV-56 draw order: " + JSON.stringify(order));
            const darken = order.findIndex((d) => d.darken);
            expect(darken).toBeGreaterThanOrEqual(0);

            const opaque = order.filter((d) => !d.darken && !d.transparent);
            const transparent = order.filter((d) => !d.darken && d.transparent);
            expect(opaque.length).toBeGreaterThan(0);
            expect(transparent.length).toBeGreaterThan(0);

            const late = opaque
                .filter((d) => order.indexOf(d) > darken)
                .map((d) => `${d.name} (${d.shader})`);
            const early = transparent
                .filter((d) => order.indexOf(d) < darken)
                .map((d) => `${d.name} (${d.shader})`);
            expect(late).toEqual([]);
            expect(early).toEqual([]);
        });
    });

    it("hands a shader the sun and the frame as the game does, wherever the model stands", async () => {
        await closeAll();
        await openInPreview(MODEL);
        await inNewestWebview(async () => {
            await loaded();
            await openSceneSettings();
            await pick("Game");

            const home = await handedAt([0, 0, 0]);
            const highlight = lightOf(home, "specular", "world");
            expect(highlight.length).toBeGreaterThan(0);
            for (const { value } of highlight.filter((h) => h.source.index === 0)) {
                expectClose(value, home.specular.map((s) => 2 * s * home.sun.intensity));
            }

            // The direction TO the sun, off the rig's two angles.
            const azimuth = (home.sun.azimuth * Math.PI) / 180;
            const elevation = (home.sun.elevation * Math.PI) / 180;
            const toSun = [
                Math.cos(elevation) * Math.sin(azimuth),
                Math.sin(elevation),
                Math.cos(elevation) * Math.cos(azimuth),
            ];
            // Off the origin too: the light's PLACE follows the model, and its direction does not.
            for (const frame of [home, await handedAt([400, 250, -300])]) {
                const direction = [...lightOf(frame, "vector", "world"), ...lightOf(frame, "vector", "object")].filter(
                    (h) => h.source.index === 0,
                );
                expect(direction.length).toBeGreaterThan(0);
                for (const { value, source } of direction) {
                    if (source.space === "world") expectClose(value, toSun);
                    expect(Math.abs(Math.hypot(value[0], value[1], value[2]) - 1)).toBeLessThan(1e-4);
                }
            }
            const [near, far] = [home, await handedAt([400, 250, -300])].map((f) =>
                lightOf(f, "vector", "object").filter((h) => h.source.index === 0).map((h) => h.value),
            );
            near.forEach((value, i) => expectClose(far[i], value));

            const sizes = home.handed.filter((h) => h.source.kind === "resolution");
            expect(sizes.length).toBeGreaterThan(0);
            for (const { value } of sizes) {
                const { width, height } = home.buffer;
                expectClose(value, [width, height, 0.5 / width, 0.5 / height]);
            }

            // The sun is the one light handed over, so a fill's uniform keeps what its effect declares.
            expect(home.lights.length).toBeGreaterThan(0);
            expect(new Set(home.lights)).toEqual(new Set([1]));
        });
    });

    it("bends the frame by the strength the heat effect declares", async () => {
        await closeAll();
        await openInPreview(path.join(eaw, "Data", "Art", "Models", "Nb_bactatank.alo"));
        await inNewestWebview(async () => {
            await loaded();
            const held = async (): Promise<number | null> =>
                browser.execute(
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    () => (window as any).aetDebugViewport.environment.heatStrength as number | null,
                );
            await browser.waitUntil(async () => (await held()) !== null, {
                timeout: 60_000,
                timeoutMsg: "No heat strength arrived",
            });
            expect((await held()) === declared("SceneHeat.fx", "DistortionAmount")).toBe(true);
        });
    });

    it("draws the bloom once it is on, with the values the shader folder's effect declares", async () => {
        await closeAll();
        await openInPreview(MODEL);
        await inNewestWebview(async () => {
            await loaded();
            await openSceneSettings();
            const box = "//label[normalize-space()='Bloom']/input";
            const checkbox = await browser.$(box);
            await browser.waitUntil(async () => checkbox.isEnabled(), {
                timeout: 30_000,
                timeoutMsg: "Bloom stayed disabled with the shader sources there",
            });

            const off = await bloomFrames();
            expect(off.drawn).toBe(false);
            // What the values are is the effect's own business, and stays out of this repository.
            expect(off.declared).toEqual(["cutoff", "size", "strength"]);

            await press(box);
            await browser.pause(1_000);
            expect(await bloomFrames()).toMatchObject({ drawn: true, blurs: 4 });

            await press(box);
            await browser.pause(1_000);
            expect((await bloomFrames()).drawn).toBe(false);
        });
    });
});

/** Whether a frame runs the bloom, how often it blurs, and which of its values are in hand. Run inside the preview. */
async function bloomFrames(): Promise<{ drawn: boolean; blurs: number; declared: string[] }> {
    return browser.execute(async () => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const v = (window as any).aetDebugViewport;
        const copy = v.renderer.copyFramebufferToTexture;
        let copies = 0;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        v.renderer.copyFramebufferToTexture = function (...args: any[]) {
            copies++;
            return copy.apply(this, args);
        };
        // A blur is a full-screen draw whose square is set a width apart: the only material with that.
        const render = v.renderer.render;
        let blurs = 0;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        v.renderer.render = function (scene: any, camera: any) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            scene.traverse((node: any) => {
                if (node.material?.uniforms?.uDelta !== undefined) blurs++;
            });
            return render.call(this, scene, camera);
        };
        v.environment.renderFrame();
        v.renderer.render = render;
        v.renderer.copyFramebufferToTexture = copy;
        const held = v.environment.bloomParameters ?? {};
        return {
            drawn: copies > 0,
            blurs,
            declared: Object.keys(held)
                .filter((name) => Number.isFinite(held[name]))
                .sort(),
        };
    });
}

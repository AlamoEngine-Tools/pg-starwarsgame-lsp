// PRV-56 (#418): the preview filters and mipmaps a TGA texture as the game does, and the Game renderer draws
// the stencil shadow's darken after the opaque meshes and before the transparent ones. The fixture's model is
// the waypoint beacon - a shadow mesh, a hull and two additive rings - with a generated TGA under the name of
// its hull texture. The TGA is sampled LINEAR with a full mip chain in both renderers, and under Game every
// transparent mesh draws after the darken, so glass, engine glow and additive meshes are never darkened.
// Before, the TGA was sampled NEAREST from its top level alone.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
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
            expect((await bloomFrames()).drawn).toBe(true);

            await press(box);
            await browser.pause(1_000);
            expect((await bloomFrames()).drawn).toBe(false);
        });
    });
});

/** Whether a frame runs the bloom, and which of its values are in hand. Run inside the preview. */
async function bloomFrames(): Promise<{ drawn: boolean; declared: string[] }> {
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
        v.environment.renderFrame();
        v.renderer.copyFramebufferToTexture = copy;
        const held = v.environment.bloomParameters ?? {};
        return {
            drawn: copies > 0,
            declared: Object.keys(held)
                .filter((name) => Number.isFinite(held[name]))
                .sort(),
        };
    });
}

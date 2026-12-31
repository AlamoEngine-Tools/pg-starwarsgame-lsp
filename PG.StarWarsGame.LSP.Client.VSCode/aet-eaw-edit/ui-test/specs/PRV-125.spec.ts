// PRV-125: a turret's drag handles are drawn around the turret as it is drawn. They were sized from the whole
// model - six hundredths of its span - which on a capital ship stood far outside the turrets, and that span was
// the one measured when the first part arrived: with a turret model landing before its hull, one turret's. Sized
// by the turret instead, they counted every mesh under its bone: the AT-AT's muzzle flashes, which the model
// keeps switched off, reach half again as far as its head, and the track stood at twice the gun tips.
// And both tracks took the size of the traverse track: the T4B tank's barrel bone stands at the gun tip, so its
// elevation knob floated a whole traverse radius past the muzzle.
// And two tracks of one size about one point put both knobs on the same spot: the AT-AT turns and elevates on one
// bone, and only its traverse knob could be taken.
import { browser, expect } from "@wdio/globals";
import { serverReady } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import { modelShown, openUnit } from "./unitPreview.js";

interface Handles {
    /** The model's span as the preview remembers it, and measured anew. */
    span: number;
    fresh: number;
    /** Each turret's track radius, and how far what the preview draws of it reaches from its bone. */
    handles: { id: string; radius: number; drawn: number }[];
}

/** Run inside the preview. */
async function handles(): Promise<Handles> {
    return browser.execute(() => {
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        const found: { id: string; radius: number; drawn: number }[] = [];
        for (const [id, nodes] of v.turret.turretHandleNodes) {
            let drawn = 0;
            for (const piece of v.turret.turretShapes.get(id) ?? []) {
                if (!v.turret.context.levels.drawn(piece.mesh)) {
                    continue;
                }
                const { min, max } = piece.box;
                drawn = Math.max(
                    drawn,
                    Math.hypot(
                        Math.max(Math.abs(min.x), Math.abs(max.x)),
                        Math.max(Math.abs(min.y), Math.abs(max.y)),
                        Math.max(Math.abs(min.z), Math.abs(max.z)),
                    ),
                );
            }
            found.push({ id, radius: nodes.yaw.radius, drawn });
        }
        const span = v.cameraRig.modelSpan();
        v.cameraRig.forgetSpan();
        return { span, fresh: v.cameraRig.modelSpan(), handles: found };
    });
}

interface Elevation {
    /** The radius of the traverse track and of the elevation track. */
    yaw: number;
    pitch: number;
    /** How far the rigid meshes under the elevation track's bone reach from it, in the bone's own space. */
    own: number;
}

/** The first turret whose elevation has a bone of its own. Run inside the preview. */
async function elevation(): Promise<Elevation | null> {
    return browser.execute(() => {
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        for (const nodes of v.turret.turretHandleNodes.values()) {
            const bone = nodes.pitch.bone;
            if (bone === nodes.yaw.bone) {
                continue;
            }
            const toBone = bone.matrixWorld.clone().invert();
            let own = 0;
            const visit = (node: any): void => {
                if (node.userData.aetOverlay === true) {
                    return;
                }
                if (node.isMesh === true && node.isSkinnedMesh !== true) {
                    node.geometry.computeBoundingBox();
                    const { min, max } = node.geometry.boundingBox;
                    for (let corner = 0; corner < 8; corner++) {
                        const at = bone.position
                            .clone()
                            .set(corner & 1 ? max.x : min.x, corner & 2 ? max.y : min.y, corner & 4 ? max.z : min.z)
                            .applyMatrix4(node.matrixWorld)
                            .applyMatrix4(toBone);
                        own = Math.max(own, Math.abs(at.x), Math.abs(at.y), Math.abs(at.z));
                    }
                }
                node.children.forEach(visit);
            };
            visit(bone);
            return { yaw: nodes.yaw.radius, pitch: nodes.pitch.radius, own };
        }
        return null;
    });
}

interface Knobs {
    id: string;
    /** Whether one bone carries both axes. */
    oneBone: boolean;
    /** The traverse track's radius, and how far apart the two knobs stand, both in the model's own units. */
    yaw: number;
    apart: number;
}

/** Every turret's two knobs as they stand at rest. Run inside the preview. */
async function knobs(): Promise<Knobs[]> {
    return browser.execute(() => {
        const v = (window as unknown as { aetDebugViewport: any }).aetDebugViewport;
        const scale = v.turret.context.modelScale;
        const found: { id: string; oneBone: boolean; yaw: number; apart: number }[] = [];
        for (const [id, nodes] of v.turret.turretHandleNodes) {
            const yaw = nodes.yaw.knob.getWorldPosition(nodes.yaw.knob.position.clone());
            const pitch = nodes.pitch.knob.getWorldPosition(nodes.pitch.knob.position.clone());
            found.push({
                id,
                oneBone: nodes.yaw.bone === nodes.pitch.bone,
                yaw: nodes.yaw.radius,
                apart: yaw.distanceTo(pitch) / scale,
            });
        }
        return found;
    });
}

describe("PRV-125", () => {
    before(async () => {
        await serverReady();
    });

    it("draws the AT-AT's handles around its head, and knows the size of the whole model", async () => {
        await openUnit("AT_AT_Walker");
        const read = await inNewestWebview(async () => {
            await modelShown();
            return handles();
        });
        await closeAll();

        console.log("PRV-125: " + JSON.stringify(read));
        expect(read.handles.length).toBeGreaterThan(0);
        for (const handle of read.handles) {
            expect(handle.drawn).toBeGreaterThan(0);
            expect(Math.abs(handle.radius - 1.1 * handle.drawn)).toBeLessThan(0.01);
        }
        expect(Math.abs(read.span - read.fresh)).toBeLessThan(0.01);
    });

    it("draws the T4B's elevation track round its barrel bone, not at the size of the traverse track", async () => {
        await openUnit("T4B_Tank");
        const read = await inNewestWebview(async () => {
            await modelShown();
            return elevation();
        });
        await closeAll();

        console.log("PRV-125: " + JSON.stringify(read));
        expect(read).not.toBeNull();
        // The barrel bone carries a little at the gun tip; the turret bone carries the whole turret.
        expect(read!.own).toBeGreaterThan(0);
        expect(read!.pitch).toBeLessThan(read!.yaw);
        // No farther out than the farthest corner of what the bone carries, with the track's tenth.
        expect(read!.pitch).toBeLessThanOrEqual(1.1 * Math.sqrt(3) * read!.own + 0.01);
    });

    for (const unit of ["AT_AT_Walker", "Gargantuan_Battle_Platform"]) {
        it(`keeps the two knobs of each of ${unit}'s turrets apart`, async () => {
            await openUnit(unit);
            const read = await inNewestWebview(async () => {
                await modelShown();
                return knobs();
            });
            await closeAll();

            console.log("PRV-125: " + JSON.stringify(read));
            expect(read.length).toBeGreaterThan(0);
            for (const turret of read) {
                // Three tenths of the traverse radius, the least at which both are easy to take.
                expect(turret.apart).toBeGreaterThanOrEqual(0.3 * turret.yaw - 0.01);
            }
        });
    }
});

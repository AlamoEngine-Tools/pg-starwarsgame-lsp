// PRJ-31 (#486): a workspace whose first folder holds the others - the main project at its root, two
// mods in subfolders, each mod also a folder of its own - listed in an order that is not path order.
// The projects follow the workspace's folder order, in the log and in the Mod Browser's view.
import { expect } from "@wdio/globals";
import { outputChannels, projectsReady, viewTopLevel } from "../protocol.js";

const workspaceOrder = ["Order Main", "Order Zeta", "Order Alpha"];

describe("PRJ-31", () => {
    before(async () => {
        await projectsReady(3);
    });

    it("starts the projects in the workspace's folder order", () => {
        const log = outputChannels().get("EaWEdit") ?? "";
        expect(log).toMatch(/\] Projects: Order Main, Order Zeta, Order Alpha$/m);
    });

    it("lists the projects in the workspace's folder order in the Mod Browser's view", async () => {
        const items = await viewTopLevel("Mod Browser");
        expect(items.filter((i) => i.startsWith("Order "))).toEqual(workspaceOrder);
    });
});

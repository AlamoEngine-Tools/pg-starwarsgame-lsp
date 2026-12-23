// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LspGateway, serverNotRunning } from "./lspGateway";
import { RouteChanges, RoutedLspGateway } from "./routedLspGateway";

/** A gateway over a fake server that answers every request with its own name. */
function serverNamed(name: string, notified: string[] = []): LspGateway {
    return new LspGateway(() => ({
        sendRequest: <T>(method: string) =>
            Promise.resolve(`${name}:${method}` as T),
        sendNotification: (method: string) => {
            notified.push(`${name}:${method}`);
            return Promise.resolve();
        },
    }));
}

/**
 * The gateway the panels and the Mod Browser's view hold, over one server per project (#229).
 *
 * They were handed one gateway at construction and keep it for the session, while servers now come
 * and go per project. The routed gateway is that one object: each call goes to whichever project's
 * server the route names at that moment.
 */
describe("RoutedLspGateway", () => {
    it("sends each request to the server the route names at that moment", async () => {
        let current = serverNamed("alpha");
        const routed = new RoutedLspGateway(() => current);

        const first = await routed.request("aet/getStoryPlots");
        current = serverNamed("beta");
        const second = await routed.request("aet/getStoryPlots");

        assert.deepEqual(first, { ok: true, value: "alpha:aet/getStoryPlots" });
        assert.deepEqual(second, { ok: true, value: "beta:aet/getStoryPlots" });
    });

    // Every helper of the base class goes through the request path; a notification does not.
    it("sends a notification to the server the route names", async () => {
        const notified: string[] = [];
        const routed = new RoutedLspGateway(() =>
            serverNamed("alpha", notified),
        );

        const sent = await routed.sendNotification(
            "workspace/didChangeWatchedFiles",
            { changes: [] },
        );

        assert.equal(sent, true);
        assert.deepEqual(notified, ["alpha:workspace/didChangeWatchedFiles"]);
    });

    it("is offline with no server to route to", async () => {
        const routed = new RoutedLspGateway(() => undefined);

        assert.equal(routed.isRunning, false);
        assert.deepEqual(await routed.request("aet/listModels"), {
            ok: false,
            reason: "offline",
            message: serverNotRunning(),
        });
    });

    it("routes the helpers too, since they all go through request", async () => {
        const routed = new RoutedLspGateway(() => serverNamed("core"));

        assert.equal(
            await routed.requestOr("aet/getLanguages", {}, { languages: [] }),
            "core:aet/getLanguages",
        );
        assert.equal(await routed.executeCommand("aet-eaw-edit.reload"), true);
    });

    it("waits on the routed server's readiness", async () => {
        const server = serverNamed("alpha");
        const routed = new RoutedLspGateway(() => server);

        const waiting = routed.whenReady(1000);
        server.markReady();

        assert.equal(await waiting, true);
    });

    it("waits for a server to appear when there is none yet, then for it to be ready", async () => {
        let current: LspGateway | undefined;
        const routed = new RoutedLspGateway(() => current);

        const waiting = routed.whenReady(1000);
        current = serverNamed("alpha");
        routed.routesChanged();
        current.markReady();

        assert.equal(await waiting, true);
    });

    it("gives up when no server appears in time", async () => {
        const routed = new RoutedLspGateway(() => undefined);

        assert.equal(await routed.whenReady(10), false);
    });

    // Only the window's gateway was told when the routes changed. A project's own gateway, whose
    // client was between stopping and starting when a panel asked, sat out the whole timeout and
    // returned false (#318). Routes are an event now; every gateway built on it hears every change.
    it("hears a route change through the shared routes, whichever gateway it is", async () => {
        const routes = new RouteChanges();
        let window: LspGateway | undefined;
        let project: LspGateway | undefined;
        const windowGateway = new RoutedLspGateway(
            () => window,
            undefined,
            routes,
        );
        const projectGateway = new RoutedLspGateway(
            () => project,
            undefined,
            routes,
        );

        const windowWaits = windowGateway.whenReady(1000);
        const projectWaits = projectGateway.whenReady(1000);
        window = serverNamed("window");
        project = serverNamed("alpha");
        routes.fire();
        window.markReady();
        project.markReady();

        assert.equal(await windowWaits, true);
        assert.equal(await projectWaits, true);
    });

    it("waits for a restarting client rather than for the timeout", async () => {
        const routes = new RouteChanges();
        let current: LspGateway | undefined;
        const projectGateway = new RoutedLspGateway(
            () => current,
            undefined,
            routes,
        );
        const started = Date.now();

        const waiting = projectGateway.whenReady(2000);
        // The restart: the old client is gone, the new one registers and comes up.
        current = serverNamed("alpha");
        routes.fire();
        current.markReady();

        assert.equal(await waiting, true);
        assert.ok(
            Date.now() - started < 1000,
            "released by the route change, not the timeout",
        );
    });

    it("keeps waiting through a change that still routes nowhere", async () => {
        const routes = new RouteChanges();
        let current: LspGateway | undefined;
        const gateway = new RoutedLspGateway(() => current, undefined, routes);

        const waiting = gateway.whenReady(1000);
        routes.fire();
        current = serverNamed("alpha");
        routes.fire();
        current.markReady();

        assert.equal(await waiting, true);
    });
});

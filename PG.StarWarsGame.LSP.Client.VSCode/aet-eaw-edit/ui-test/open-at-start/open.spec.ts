// One start: the editor opens the project with a file already open, and the run ends once the server is
// ready. Whether the open reached the server is read from the server's log by run.mjs, not here: the
// page cannot see what the server was sent.
import { browser } from "@wdio/globals";
import { serverReady } from "../protocol.js";

describe("a file that is open when the editor starts", () => {
    it("is on screen until the server is ready", async () => {
        await serverReady();
        // An open that arrives during the load is handled once the load is over; two seconds are for
        // that and for the server's log to reach the disk.
        await browser.pause(2_000);
    });
});

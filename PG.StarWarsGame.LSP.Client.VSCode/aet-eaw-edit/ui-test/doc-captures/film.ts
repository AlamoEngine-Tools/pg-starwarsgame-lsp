// Films the capture window from the frames its page draws, over the DevTools connection the driver already
// opened. It needs no desktop in use: the window draws the same on a desktop of its own. What the page does
// not draw is not in the film - the mouse pointer, native tooltips, the list of a native select.
import fs from "node:fs";
import path from "node:path";
import { browser } from "@wdio/globals";
import { HEIGHT, WIDTH, WINDOW_TAG } from "./places.js";

export const FRAMES_PER_SECOND = 30;

interface Frame {
    /** Seconds since the epoch, when the page drew it. */
    at: number;
    file: string;
}

/** A film under way. */
export interface Film {
    /**
     * Ends the film and lays out `seconds` of it from `start` (milliseconds since the epoch) as numbered
     * frames, each the last one drawn by its moment. Returns the pattern ffmpeg reads them by and the last.
     */
    cut(
        start: number,
        seconds: number,
    ): Promise<{ pattern: string; last: string }>;
    /** Ends the film and keeps nothing. */
    drop(): void;
}

/** Starts filming the page into `dir`, which is emptied first. */
export async function film(dir: string): Promise<Film> {
    const address = (browser.capabilities as Record<string, any>)[
        "goog:chromeOptions"
    ]?.debuggerAddress;
    const targets: {
        type: string;
        title: string;
        webSocketDebuggerUrl: string;
    }[] = await (await fetch(`http://${address}/json`)).json();
    const page = targets.find(
        (t) => t.type === "page" && t.title.includes(WINDOW_TAG),
    );
    if (page === undefined)
        throw new Error("The capture window's page is not among the targets");

    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const frames: Frame[] = [];
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise<void>((resolve, reject) => {
        socket.onopen = () => resolve();
        socket.onerror = () =>
            reject(new Error("The page takes no DevTools connection"));
    });
    let id = 0;
    const send = (method: string, params: object = {}) =>
        socket.send(JSON.stringify({ id: ++id, method, params }));
    socket.onmessage = (message) => {
        const { method, params } = JSON.parse(String(message.data));
        if (method !== "Page.screencastFrame") return;
        send("Page.screencastFrameAck", { sessionId: params.sessionId });
        const file = path.join(dir, `drawn-${frames.length}.png`);
        fs.writeFileSync(file, Buffer.from(params.data, "base64"));
        frames.push({ at: params.metadata.timestamp, file });
    };
    send("Page.startScreencast", {
        format: "png",
        maxWidth: WIDTH,
        maxHeight: HEIGHT,
        everyNthFrame: 1,
    });
    const end = () => {
        if (socket.readyState === WebSocket.OPEN) send("Page.stopScreencast");
        socket.close();
    };
    return {
        async cut(start, seconds) {
            // The page sends a frame when it draws one; the last may still be on its way.
            await browser.pause(300);
            end();
            if (frames.length < 2)
                throw new Error(`The page drew ${frames.length} frames`);
            let drawn = 0;
            let last = frames[0].file;
            for (let i = 0; i < seconds * FRAMES_PER_SECOND; i++) {
                const moment = start / 1000 + i / FRAMES_PER_SECOND;
                while (
                    drawn + 1 < frames.length &&
                    frames[drawn + 1].at <= moment
                )
                    drawn++;
                last = frames[drawn].file;
                fs.linkSync(
                    last,
                    path.join(dir, `cut-${String(i).padStart(5, "0")}.png`),
                );
            }
            return { pattern: path.join(dir, "cut-%05d.png"), last };
        },
        drop: end,
    };
}

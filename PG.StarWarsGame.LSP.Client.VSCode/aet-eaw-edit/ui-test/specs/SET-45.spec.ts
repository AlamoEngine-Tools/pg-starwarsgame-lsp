// SET-45: a mod opened without a project file keeps saying so once the offer's notification has left the
// screen - VS Code takes an information notification off after about ten seconds. The status bar item reads
// "No project file" and offers again when pressed, and the command Create Project File from Folder writes the
// file from what the folder holds. The folder has the shape of the one reported: spaces in its path, Data/Xml,
// tools beside Data and no modinfo.json.
import fs from "node:fs";
import path from "node:path";
import { browser, expect } from "@wdio/globals";
import {
    clearNotifications,
    lspStatus,
    notification,
    projectOffer,
    serverReady,
    statusTooltip,
    takeNotificationAction,
} from "../protocol.js";

const mod = "C:\\temp\\aet-test-SET-45\\Mod at War\\Mod\\legacy-mod";
const offer = projectOffer(mod);
const missing = "$(warning) EaWEdit LSP: No project file";

/** The offer's notifications on screen now, without opening the notification centre. */
function offerToasts(): Promise<number> {
    return browser.execute(
        (message: string) =>
            Array.from(document.querySelectorAll(".notifications-toasts .notification-list-item-message")).filter(
                (n) => (n.textContent ?? "").trim() === message,
            ).length,
        offer,
    );
}

/** The project files the folder holds. */
const projectFiles = (): string[] => fs.readdirSync(mod).filter((f) => f.toLowerCase().endsWith(".pgproj"));

describe("SET-45", () => {
    it("reads No project file in the status bar once the offer has left the screen", async () => {
        await browser.waitUntil(async () => (await lspStatus()) !== null, {
            timeout: 60_000,
            timeoutMsg: "No EaWEdit LSP status item",
        });
        await browser.waitUntil(async () => (await offerToasts()) === 0, {
            timeout: 60_000,
            interval: 1000,
            timeoutMsg: "The offer's notification stayed on screen",
        });
        // Waited for, then read: the comparison names what the status bar reads in place of it.
        await browser
            .waitUntil(async () => (await lspStatus()) === missing, { timeout: 30_000, interval: 1000 })
            .catch(() => undefined);
        expect(await lspStatus()).toBe(missing);
        expect(await statusTooltip()).toContain("Mod without a project file");
    });

    it("offers again when the status bar item is pressed", async () => {
        await clearNotifications();
        const item = await browser.$("//*[contains(@class,'statusbar-item')][contains(normalize-space(.),'EaWEdit LSP')]");
        await item.click();
        const again = await notification((m) => m === offer, 15_000);
        expect(again.actions).toEqual(["Create project file", "Not now", "Not for this folder"]);
        await takeNotificationAction(offer, "Not now");
        expect(projectFiles()).toEqual([]);
        expect(await lspStatus()).toBe(missing);
    });

    it("writes the project file through the command, and the status bar reads ready on it", async () => {
        await browser.executeWorkbench((vscode) =>
            vscode.commands.executeCommand("aet-eaw-edit.lsp.createProjectFile").then(undefined, () => undefined),
        );
        await browser.waitUntil(async () => projectFiles().length === 1, {
            timeout: 30_000,
            timeoutMsg: "The command wrote no project file",
        });
        const written = JSON.parse(fs.readFileSync(path.join(mod, projectFiles()[0]), "utf8"));
        expect(written.directories).toEqual({ xml: ["Data/Xml"], scripts: ["Data/Scripts"] });
        expect(written.localisation).toEqual({ type: "CSV", directory: "Data/Text" });

        const workbench = await browser.getWorkbench();
        await browser.waitUntil(
            async () => (await workbench.getEditorView().getOpenEditorTitles()).includes(projectFiles()[0]),
            { timeout: 15_000, timeoutMsg: "The project file was not opened in an editor" },
        );
        await serverReady();
    });
});

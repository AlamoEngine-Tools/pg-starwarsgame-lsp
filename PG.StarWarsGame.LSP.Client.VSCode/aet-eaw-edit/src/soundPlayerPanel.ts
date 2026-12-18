// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

import * as vscode from "vscode";

import { PanelProject } from "./panelProject";
import type {
    SoundPlayerSound,
    SoundPlayerSubject,
    SoundPlayerToHost,
    SoundPlayerToWebview,
    SoundRole,
} from "./protocol/panels/soundPlayer";
import { fetchSound } from "./soundFetch";
import { LatestRequest } from "./latestRequest";
import { PanelRegistry, WebviewPanelHost } from "./webviewPanelHost";

/** The Mod Browser's list of sounds, which names each sound's entry. */
const AUDIO_PAGE = "audio";
/** The Mod Browser's list of SFX events, which names each event's entry. */
const SFX_EVENT_PAGE = "xml:SFXEvent";
/** The Mod Browser's outline the list of sounds belongs to, which names the project's layers. */
const ASSETS_OUTLINE = "assets";

/** What the player is asked to play: a sound file by its path or name, or an SFX event by its name. */
export type SoundSubjectKind = "file" | "sfxEvent";

/**
 * The sound player (#499): a sound file, or an SFX event's samples, on a stage that stacks a clip a sound,
 * a card a sound in the dock and the animation player's transport in the dock's foot.
 *
 * One panel per project that retargets, as the texture viewer does: clicking through a mod's sounds plays
 * each in turn rather than leaving a trail of tabs, and showing another sound stops the one before.
 */
export class SoundPlayerPanel extends WebviewPanelHost<
    SoundPlayerToHost,
    SoundPlayerToWebview
> {
    /** The open players, at most one per project - filed under the empty subject. */
    private static readonly _panels = new PanelRegistry<SoundPlayerPanel>();

    private _ready = false;
    private _pending: SoundPlayerSubject | null = null;
    /** The sound shown, and its file for Reveal. */
    private _name = "";
    private _file: string | null = null;
    /** The sound asked for last, so an answer for one shown before is dropped. */
    private readonly _loads = new LatestRequest();

    private constructor(extensionUri: vscode.Uri, project: PanelProject) {
        super(extensionUri, {
            project,
            viewType: "aetSoundPlayer",
            title: vscode.l10n.t("Sound player"),
            column: vscode.ViewColumn.Active,
            script: "soundPlayer.js",
            bodyStyle:
                "  html, body { margin: 0; padding: 0; height: 100%; }\n" +
                "  #root { height: 100%; }",
        });
    }

    /**
     * Plays a sound by its game-relative path or its file name, or an SFX event by its name, opening the
     * project's player or retargeting the open one.
     */
    static async show(
        extensionUri: vscode.Uri,
        project: PanelProject,
        path: string,
        kind: SoundSubjectKind = "file",
    ): Promise<void> {
        const panel =
            SoundPlayerPanel._panels.get(project.key, "") ??
            SoundPlayerPanel._panels.track(
                "",
                new SoundPlayerPanel(extensionUri, project),
            );
        panel.setTitle(vscode.l10n.t("Sound player - {0}", fileNameOf(path)));
        panel.reveal();
        await (kind === "sfxEvent"
            ? panel._loadEvent(path)
            : panel._load(path));
    }

    static disposeAll(): void {
        SoundPlayerPanel._panels.disposeAll();
    }

    protected async onMessage(msg: SoundPlayerToHost): Promise<void> {
        switch (msg.type) {
            case "ready":
                this._ready = true;
                if (this._pending !== null) {
                    this.post(this._pending);
                    this._pending = null;
                }
                return;
            case "reveal":
                if (this._file) {
                    await vscode.commands.executeCommand(
                        "revealFileInOS",
                        vscode.Uri.file(this._file),
                    );
                }
                return;
            case "copyName":
                if (this._name) {
                    await vscode.env.clipboard.writeText(this._name);
                }
                return;
            default:
                return;
        }
    }

    /** The sound's entry - where it comes from and its file - and its bytes, sent together. */
    private async _load(path: string): Promise<void> {
        const current = this._loads.begin();
        this._file = null;
        const gateway = this.project.gateway;

        const node = await gateway.request("aet/getSymbolNode", {
            page: AUDIO_PAGE,
            id: path,
        });
        const entry = node.ok ? node.value : undefined;
        // A name typed into the picker finds its entry; the entry's id is the path the bytes are read by.
        const soundPath = entry?.entry?.id ?? path;
        const reveal = entry?.actions?.find((a) => a.action === "reveal");
        const outline = await gateway.request("aet/getSymbolOutline", {
            outline: ASSETS_OUTLINE,
        });
        const sound = await fetchSound(gateway, soundPath);
        if (!current()) {
            return;
        }

        const name = entry?.entry?.name ?? fileNameOf(soundPath);
        this._name = name;
        this._file = entry?.file ?? null;
        this._send({
            type: "subject",
            kind: "file",
            name,
            reason: null,
            presets: [],
            playSequentially: false,
            origin: entry?.entry?.origin ?? null,
            originName: entry?.entry?.originName ?? null,
            layers: outline.ok ? outline.value.layers : [],
            revealReason: this._file ? null : (reveal?.reason ?? "notFound"),
            sounds: [
                {
                    name,
                    path: soundPath,
                    role: "main",
                    data: sound.data,
                    error: sound.error,
                },
            ],
        });
    }

    /**
     * An SFX event's entry and what it plays: its pre, primary and post samples as the server reads them -
     * presets copied - each found in the list of sounds by its name and fetched once however often the
     * lists repeat it.
     */
    private async _loadEvent(name: string): Promise<void> {
        const current = this._loads.begin();
        this._file = null;
        const gateway = this.project.gateway;

        const [event, node, outline] = await Promise.all([
            gateway.request("aet/getSfxEvent", { name }),
            gateway.request("aet/getSymbolNode", {
                page: SFX_EVENT_PAGE,
                id: name,
            }),
            gateway.request("aet/getSymbolOutline", {
                outline: ASSETS_OUTLINE,
            }),
        ]);
        const entry = node.ok ? node.value : undefined;
        const played = event.ok ? event.value : undefined;

        const fetched = new Map<string, Promise<SoundPlayerSound>>();
        const soundOf = (
            sample: string,
            role: SoundRole,
        ): Promise<SoundPlayerSound> => {
            const key = sample.toLowerCase();
            let found = fetched.get(key);
            if (found === undefined) {
                found = (async () => {
                    const sampleNode = await gateway.request(
                        "aet/getSymbolNode",
                        {
                            page: AUDIO_PAGE,
                            id: sample,
                        },
                    );
                    const path =
                        (sampleNode.ok
                            ? sampleNode.value.entry?.id
                            : undefined) ?? sample;
                    const bytes = await fetchSound(gateway, path);
                    return {
                        name: sample,
                        path,
                        role,
                        data: bytes.data,
                        error: bytes.error,
                    };
                })();
                fetched.set(key, found);
            }
            return found.then((sound) => ({ ...sound, name: sample, role }));
        };
        const texts = played?.sampleTexts ?? [];
        const sounds = await Promise.all([
            ...(played?.preSamples ?? []).map((s) => soundOf(s, "pre")),
            ...(played?.samples ?? []).map((s, i) =>
                soundOf(s, "main").then((sound) => ({
                    ...sound,
                    text: texts[i]
                        ? { key: texts[i].key, text: texts[i].text ?? null }
                        : null,
                })),
            ),
            ...(played?.postSamples ?? []).map((s) => soundOf(s, "post")),
        ]);
        if (!current()) {
            return;
        }

        const eventName = entry?.entry?.name ?? name;
        this._name = eventName;
        // An event's file is the XML that defines it; one only the game defines has none to show.
        this._file = entry?.location
            ? vscode.Uri.parse(entry.location.uri).fsPath
            : null;
        this._send({
            type: "subject",
            kind: "sfxEvent",
            name: eventName,
            reason: played
                ? (played.reason ?? null)
                : event.ok
                  ? null
                  : event.message,
            presets: played?.presets ?? [],
            playSequentially: played?.playSequentially ?? false,
            origin: entry?.entry?.origin ?? null,
            originName: entry?.entry?.originName ?? null,
            layers: outline.ok ? outline.value.layers : [],
            revealReason: this._file ? null : "shipped",
            sounds,
        });
    }

    private _send(subject: SoundPlayerSubject): void {
        if (this._ready) {
            this.post(subject);
        } else {
            this._pending = subject;
        }
    }
}

/** A path's last part: what a sound is called where no entry names it. */
function fileNameOf(path: string): string {
    return path.slice(
        Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1,
    );
}

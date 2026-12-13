// PRV-95: a sound plays from its entry (#499). A WAV tone and a silent MP3, each generated, open into a page whose
// Waveform tile draws the decoded sound and whose Sound tile reads its facts; a WAV whose codec nothing decodes
// opens with its facts and the reason in the waveform's place. A sound's first action, on its page and in its
// context menu, opens the sound player, where Play starts the sound and Pause stops it; Play Sound takes the
// next sound by its name, an MP3 included, and an unplayable one opens with the transport disabled.
import { browser, expect } from "@wdio/globals";
import { command, serverReady, tabLabels } from "../protocol.js";
import { closeAll, inNewestWebview } from "./storyGraph.js";
import {
    actions,
    contextMenu,
    openOutline,
    openRow,
    panels,
    railClick,
    resetSearch,
    rowOf,
    search,
    tableReady,
} from "./modBrowser.js";

/** The Sound tile's facts, by their labels. */
async function soundFacts(): Promise<Record<string, string>> {
    return browser.execute(() => {
        const facts: Record<string, string> = {};
        const tile = document.querySelector(
            "section.panel[aria-label='Sound']",
        );
        tile?.querySelectorAll("dt").forEach((dt) => {
            facts[(dt.textContent ?? "").trim()] = (
                dt.nextElementSibling?.textContent ?? ""
            ).trim();
        });
        return facts;
    });
}

/** The Waveform tile's reason, empty while it draws the waveform. */
async function waveformReason(): Promise<string> {
    return browser.execute(() =>
        (
            document.querySelector(
                "section.panel[aria-label='Waveform'] .sound-reason",
            )?.textContent ?? ""
        ).trim(),
    );
}

/** The list of sounds, with no search left behind by a case before to empty it. */
async function openAudio(): Promise<void> {
    await railClick("Audio");
    await resetSearch();
    await tableReady();
}

/** Opens a sound's page from the list and waits for its facts to be read. */
async function openSound(name: string, duration: string): Promise<void> {
    await tableReady();
    await openAudio();
    await search(name.replace(/\..*$/, ""));
    await openRow(name);
    await browser.waitUntil(async () => (await panels()).includes("Waveform"), {
        timeout: 60_000,
        timeoutMsg: `${name} opened no Waveform tile`,
    });
    let facts: Record<string, string> = {};
    await browser
        .waitUntil(
            async () => (facts = await soundFacts())["Duration"] === duration,
            { timeout: 60_000 },
        )
        .catch(() => {
            throw new Error(
                `${name} does not say it lasts ${duration}: ${JSON.stringify(facts)}`,
            );
        });
}

/** Runs `read` inside the sound player's frame, wherever it is among the webviews. */
async function inPlayer<T>(read: () => Promise<T>): Promise<T> {
    const workbench = await browser.getWorkbench();
    let found:
        | Awaited<ReturnType<typeof workbench.getAllWebviews>>[number]
        | undefined;
    await browser.waitUntil(
        async () => {
            for (const view of await workbench.getAllWebviews()) {
                await view.open();
                const player = await browser.execute(
                    () => document.querySelector(".sound-player") !== null,
                );
                await view.close();
                if (player) {
                    found = view;
                    return true;
                }
            }
            return false;
        },
        { timeout: 60_000, timeoutMsg: "No webview holds the sound player" },
    );
    await found!.open();
    try {
        return await read();
    } finally {
        await found!.close();
    }
}

/** The player's Play button: the transport's third, between Start and End. */
const PLAY = ".sound-player .player-row button:nth-of-type(3)";

/**
 * What the player shows: its subject's name - in lower case, as the asset lists may spell it either way -
 * what the header says it is, the current sound card's facts, one line each, whether it plays, and Play's
 * label and state.
 */
async function playerState(): Promise<{
    name: string;
    kind: string;
    facts: string;
    playing: string;
    play: string;
    playDisabled: boolean;
}> {
    return browser.execute((play) => {
        const button = document.querySelector(play) as HTMLButtonElement | null;
        return {
            name: (
                document.querySelector(".sound-head .name")?.textContent ?? ""
            )
                .trim()
                .toLowerCase(),
            kind: (
                document.querySelector(".sound-head .header-kind")
                    ?.textContent ?? ""
            ).trim(),
            facts: [
                ...document.querySelectorAll(
                    ".sound-cards .play-card.active .play-card-detail",
                ),
            ]
                .map((line) => (line.textContent ?? "").trim())
                .join("\n"),
            playing:
                document
                    .querySelector(".sound-stage")
                    ?.getAttribute("data-playing") ?? "",
            play: button?.getAttribute("aria-label") ?? "",
            playDisabled: button?.disabled ?? true,
        };
    }, PLAY);
}

/** Waits until the player's state matches, saying what it shows when it never does. */
async function playerBecomes(
    expected: Partial<Awaited<ReturnType<typeof playerState>>>,
    what: string,
): Promise<void> {
    let seen: Awaited<ReturnType<typeof playerState>> | undefined;
    await browser
        .waitUntil(
            async () => {
                seen = await playerState();
                return Object.entries(expected).every(
                    ([key, value]) =>
                        seen![key as keyof typeof expected] === value,
                );
            },
            { timeout: 60_000, interval: 100 },
        )
        .catch(() => {
            throw new Error(`${what}: ${JSON.stringify(seen)}`);
        });
}

/** Plays the sound shown, finds it playing, pauses it and finds it stopped. */
async function playAndStop(name: string): Promise<void> {
    await playerBecomes(
        { name: name.toLowerCase(), playDisabled: false },
        `${name} is not playable`,
    );
    await (await browser.$(PLAY)).click();
    await playerBecomes(
        { playing: "true", play: "Pause" },
        `${name} never plays`,
    );
    await (await browser.$(PLAY)).click();
    await playerBecomes(
        { playing: "false", play: "Play" },
        `${name} never stops`,
    );
}

describe("PRV-95", () => {
    before(async () => {
        await serverReady();
    });

    after(async () => {
        await closeAll();
    });

    it("opens a WAV and an MP3 with their waveform and facts", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            for (const [name, facts] of [
                [
                    "Prv95_Tone.wav",
                    {
                        Duration: "3.00 s",
                        "Sample rate": "22,050 Hz",
                        Channels: "Mono",
                        Encoding: "PCM 16-bit",
                    },
                ],
                [
                    "Prv95_Silence.mp3",
                    {
                        "Sample rate": "44,100 Hz",
                        Channels: "Mono",
                        Encoding: "MPEG-1 Layer III",
                    },
                ],
            ] as const) {
                // An MP3 decoder's length counts its own delay and padding, so the MP3's is not fixed here.
                if (name.endsWith(".wav")) {
                    await openSound(name, facts.Duration!);
                } else {
                    await tableReady();
                    await openAudio();
                    await search(name.replace(/\..*$/, ""));
                    await openRow(name);
                    await browser.waitUntil(
                        async () =>
                            /s$/.test((await soundFacts())["Duration"] ?? ""),
                        {
                            timeout: 60_000,
                            timeoutMsg: `${name} says no length: ${JSON.stringify(await soundFacts())}`,
                        },
                    );
                }
                expect(await soundFacts()).toMatchObject(facts);
                expect(await waveformReason()).toBe("");
            }
        });
    });

    it("says why a sound no decoder plays has no waveform, with its facts", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            await openSound("Prv95_Unplayable.wav", "Not playable");
            expect(await soundFacts()).toMatchObject({
                "Sample rate": "22,050 Hz",
                Channels: "Mono",
                Encoding: "Format tag 0x1234",
            });
            expect(await waveformReason()).not.toBe("");
        });
    });

    it("opens the sound player as a sound's first action, which plays and stops", async () => {
        await openOutline("Assets");
        await inNewestWebview(async () => {
            await tableReady();
            await openAudio();
            await search("Prv95_Tone");
            await (
                await browser.$(rowOf("Prv95_Tone.wav"))
            ).waitForExist({
                timeout: 30_000,
                timeoutMsg: "The search found no Prv95_Tone.wav",
            });
            // The menu offers what the server answered for the entry, which arrives a moment after it opens.
            let menu: string[] = [];
            await browser
                .waitUntil(
                    async () => {
                        try {
                            menu = (await contextMenu("Prv95_Tone.wav")).map(
                                (m) => m.label,
                            );
                        } catch (e) {
                            menu = [String(e).slice(0, 200)];
                        }
                        return menu[0] === "Play sound";
                    },
                    { timeout: 60_000, interval: 1_000 },
                )
                .catch(() => {
                    throw new Error(
                        `The menu does not start with Play sound: ${JSON.stringify(menu)}`,
                    );
                });
            await openRow("Prv95_Tone.wav");
            await browser.waitUntil(async () => (await actions()).length > 1, {
                timeout: 60_000,
                timeoutMsg: "The sound's page drew no actions",
            });
            expect((await actions())[0]).toMatchObject({
                label: "Play sound",
                disabled: false,
            });
            await (await browser.$("nav.preview-actions .dock-tile")).click();
        });
        let labels: string[] = [];
        await browser
            .waitUntil(
                async () =>
                    (labels = await tabLabels()).some((t) =>
                        t
                            .toLowerCase()
                            .startsWith("sound player - prv95_tone.wav"),
                    ),
                { timeout: 60_000 },
            )
            .catch(() => {
                throw new Error(
                    `No sound player tab opened: ${JSON.stringify(labels)}`,
                );
            });
        await inPlayer(async () => {
            await playAndStop("Prv95_Tone.wav");
            expect(await playerState()).toMatchObject({
                kind: "Sound file",
                facts: expect.stringMatching(
                    /^WAV - 22,050 Hz - Mono - 3\.00 s\nPCM 16-bit - \d/,
                ),
            });
        });

        // The open player takes the next sound Play Sound names: an MP3 plays as a WAV does.
        await command("aet-eaw-edit.lsp.playSound", "Prv95_Silence.mp3");
        await inPlayer(async () => {
            await playAndStop("Prv95_Silence.mp3");
        });

        // A sound no decoder plays opens with its facts, and Play says why it cannot be pressed.
        await command("aet-eaw-edit.lsp.playSound", "Prv95_Unplayable.wav");
        await inPlayer(async () => {
            await playerBecomes(
                { name: "prv95_unplayable.wav", playDisabled: true },
                "The unplayable sound's Play is not disabled",
            );
            const state = await playerState();
            expect(state.facts).toMatch(
                /^WAV - 22,050 Hz - Mono\nFormat tag 0x1234 - .*\nNo decoder plays /,
            );
            expect(state.play).toMatch(/^No decoder plays /);
        });
    });

    it("lists the sound as a card whose button plays and pauses it", async () => {
        await command("aet-eaw-edit.lsp.playSound", "Prv95_Tone.wav");
        await inPlayer(async () => {
            await playerBecomes(
                { name: "prv95_tone.wav", playDisabled: false },
                "The tone is not playable",
            );
            const card = ".sound-cards .play-card .play-card-button";
            const cards = await browser.execute(() =>
                [...document.querySelectorAll(".sound-cards .play-card")].map(
                    (c) => ({
                        name: (
                            c.querySelector(".play-card-name")?.textContent ??
                            ""
                        ).toLowerCase(),
                        active: c.classList.contains("active"),
                    }),
                ),
            );
            expect(cards).toEqual([{ name: "prv95_tone.wav", active: true }]);
            await (await browser.$(card)).click();
            await playerBecomes(
                { playing: "true", play: "Pause" },
                "The card's button does not play the tone",
            );
            expect(
                await (await browser.$(card)).getAttribute("aria-pressed"),
            ).toBe("true");
            await (await browser.$(card)).click();
            await playerBecomes(
                { playing: "false", play: "Play" },
                "The card's button does not pause the tone",
            );
        });
    });

    it("zooms and scrolls a clip on its own, and Reset view shows it whole again", async () => {
        await command("aet-eaw-edit.lsp.playSound", "Prv95_Tone.wav");
        await inPlayer(async () => {
            await playerBecomes(
                { name: "prv95_tone.wav", playDisabled: false },
                "The tone is not playable",
            );
        });
        await zoomScrollReset();
    });

    it("opens an SFX event with a clip and a card a sample, its lists apart and its preset named", async () => {
        await command(
            "aet-eaw-edit.lsp.playSound",
            "Prv95_Blast",
            undefined,
            "SFXEvent",
        );
        await inPlayer(async () => {
            await playerBecomes(
                { name: "prv95_blast", kind: "SFX event - 3 sounds" },
                "The player does not open the event",
            );
            const lists = await browser.execute(() =>
                [...document.querySelectorAll(".right-dock .dock-section")]
                    .filter((s) => s.querySelector(".sound-cards"))
                    .map((s) => ({
                        title: (
                            s.querySelector(".dock-section-title")
                                ?.textContent ?? ""
                        ).trim(),
                        cards: [...s.querySelectorAll(".play-card-name")].map(
                            (n) => (n.textContent ?? "").toLowerCase(),
                        ),
                    })),
            );
            expect(lists).toEqual([
                {
                    title: expect.stringMatching(/^Event/),
                    cards: ["prv95_blast"],
                },
                {
                    title: expect.stringMatching(/^Samples/),
                    cards: ["prv95_tone.wav", "prv95_silence.mp3"],
                },
                {
                    title: expect.stringMatching(/^Post samples/),
                    cards: ["prv95_unplayable.wav"],
                },
            ]);
            expect(
                await browser.execute(
                    () =>
                        document.querySelectorAll(".sound-stage .sound-clip")
                            .length,
                ),
            ).toBe(3);

            // The header's details card names the preset the event copies.
            await (await browser.$(".sound-header-row .sound-details")).click();
            let facts: string[] = [];
            await browser
                .waitUntil(
                    async () =>
                        (facts = await browser.execute(() =>
                            [
                                ...document.querySelectorAll(".sound-info dd"),
                            ].map((d) => (d.textContent ?? "").trim()),
                        )).length > 0,
                    { timeout: 10_000 },
                )
                .catch(() => {
                    throw new Error("The details card shows no facts");
                });
            expect(facts).toEqual(["Prv95_Preset", "0", "2", "1"]);
        });
    });

    it("plays the event as the game does: its samples in turn, as its preset says, each with its text", async () => {
        await command(
            "aet-eaw-edit.lsp.playSound",
            "Prv95_Blast",
            undefined,
            "SFXEvent",
        );
        await inPlayer(async () => {
            await playerBecomes(
                { name: "prv95_blast", kind: "SFX event - 3 sounds" },
                "The player does not open the event",
            );
            // Each sample's line, labelled as the event's text: its Text_ID key, as the fixture's project holds no
            // text for it.
            let lines: string[] = [];
            await browser
                .waitUntil(
                    async () =>
                        (lines = await browser.execute(() =>
                            [
                                ...document.querySelectorAll(
                                    ".sound-clip .clip-text",
                                ),
                            ].map((p) => (p.textContent ?? "").trim()),
                        )).length === 2,
                    { timeout: 10_000 },
                )
                .catch(() => {
                    throw new Error(
                        `The samples' text lines: ${JSON.stringify(lines)}`,
                    );
                });
            expect(lines).toEqual([
                "Event text (no subtitle): TEXT_SFX_PRV95_TONE - no text",
                "Event text (no subtitle): TEXT_SFX_PRV95_SILENCE - no text",
            ]);

            /** The sample that is selected, and whether the event's card reads as playing. */
            const state = () =>
                browser.execute(() => ({
                    selected: (
                        document
                            .querySelector(".sound-clip.selected")
                            ?.getAttribute("data-clip") ?? ""
                    ).toLowerCase(),
                    event:
                        document
                            .querySelector(".sound-event .play-card-button")
                            ?.getAttribute("aria-pressed") ?? "",
                }));
            const eventCard = ".sound-event .play-card-button";
            for (const sample of ["prv95_tone.wav", "prv95_silence.mp3"]) {
                await (await browser.$(eventCard)).click();
                let seen: Awaited<ReturnType<typeof state>> | undefined;
                await browser
                    .waitUntil(
                        async () =>
                            (seen = await state()).selected === sample &&
                            seen.event === "true",
                        { timeout: 10_000, interval: 100 },
                    )
                    .catch(() => {
                        throw new Error(
                            `The event does not play ${sample} next: ${JSON.stringify(seen)}`,
                        );
                    });
                // Pressed again, the play under way stops.
                await (await browser.$(eventCard)).click();
                await browser.waitUntil(
                    async () => (await state()).event === "false",
                    {
                        timeout: 10_000,
                        timeoutMsg: "The event's card does not stop the play",
                    },
                );
            }
        });
    });

    async function zoomScrollReset(): Promise<void> {
        await inPlayer(async () => {
            /** The clip's zoom, its map window as percentages, its ruler's first mark and Reset view's state. */
            const clip = () =>
                browser.execute(() => {
                    const window = document.querySelector(
                        ".sound-clip .clip-window",
                    ) as HTMLElement | null;
                    const reset = document.querySelector(
                        ".sound-header-row .sound-reset",
                    ) as HTMLButtonElement | null;
                    return {
                        zoom: (
                            document.querySelector(".clip-zoom-level")
                                ?.textContent ?? ""
                        ).trim(),
                        left: parseFloat(window?.style.left ?? "NaN"),
                        width: parseFloat(window?.style.width ?? "NaN"),
                        firstTick: (
                            document.querySelector(
                                ".sound-clip .sound-ruler .tick",
                            )?.textContent ?? ""
                        ).trim(),
                        resetDisabled: reset?.disabled ?? false,
                        reset: reset?.getAttribute("aria-label") ?? "",
                    };
                });
            const becomes = async (
                check: (c: Awaited<ReturnType<typeof clip>>) => boolean,
                what: string,
            ) => {
                let seen: Awaited<ReturnType<typeof clip>> | undefined;
                await browser
                    .waitUntil(async () => check((seen = await clip())), {
                        timeout: 10_000,
                        interval: 100,
                    })
                    .catch(() => {
                        throw new Error(`${what}: ${JSON.stringify(seen)}`);
                    });
            };

            await becomes(
                (c) => c.zoom === "1x" && c.width === 100 && c.resetDisabled,
                "The clip does not open whole, with Reset view disabled",
            );
            await (
                await browser.$(".clip-zoom button[aria-label='Zoom in']")
            ).click();
            await becomes(
                (c) =>
                    c.zoom === "2x" &&
                    Math.abs(c.width - 50) < 0.5 &&
                    // The zoom keeps the playhead in place, which stands at the tone's start.
                    c.left === 0 &&
                    c.firstTick === "0.0 s" &&
                    !c.resetDisabled &&
                    c.reset === "Reset view",
                "Zoom in does not show the first half of the tone",
            );

            // A press at the map's right end moves the window there; it stops at the tone's end.
            const map = await browser.$(".sound-clip .clip-map");
            const size = await map.getSize();
            await map.click({ x: Math.floor(size.width / 2) - 3 });
            await becomes(
                (c) =>
                    Math.abs(c.left + c.width - 100) < 0.5 &&
                    c.firstTick !== "0.0 s",
                "A press at the map's end does not scroll to the tone's end",
            );

            await (await browser.$(".sound-header-row .sound-reset")).click();
            await becomes(
                (c) =>
                    c.zoom === "1x" &&
                    c.width === 100 &&
                    c.left === 0 &&
                    c.resetDisabled,
                "Reset view does not show the tone whole again",
            );
        });
    }
});

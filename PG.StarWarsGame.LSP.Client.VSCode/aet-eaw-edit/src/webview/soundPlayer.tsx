// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The sound player (#499): the one place a sound plays, laid out as every heavy panel is - the page
// toolbar, the stage, and the right dock with its header, content and foot. The stage stacks one clip a
// sound, each with its own map, ruler, waveform and zoom, and moves the playhead where a clip is pressed.
// The dock's header names the subject and what it is, and its Reset view puts every clip, whole, on one
// time axis; its content holds a card a sound, in the animation cards' shape, with the sound's facts; its
// foot holds the animation player's transport.
//
// A subject is not a file: it plays a list of sounds, which the transport steps through. A sound file is
// a subject of one. Whatever played stops when the subject changes and when the tab closes.

import "./shared/l10nSetup";
import * as l10n from "@vscode/l10n";
import { Fragment, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { PartBoundary } from "./shared/PartBoundary";
import styled from "styled-components";

import type {
    SoundRole,
    SoundPlayerSubject,
    SoundPlayerToHost,
    SoundPlayerToWebview,
} from "../protocol/panels/soundPlayer";
import { actionReasonLabel, originLabel } from "./modBrowserModel";
import { IconButton } from "./shared/Button";
import { DetailsFlyout } from "./shared/DetailsFlyout";
import { DockSection } from "./shared/DockSection";
import {
    detailsFlyoutCss,
    dockBodyCss,
    dockChromeCss,
    dockHeaderCss,
    dockOverviewCss,
    playCardCss,
    playerCss,
    rightDockCss,
} from "./shared/dockChrome";
import { PageToolbar } from "./shared/PageToolbar";
import { initPanelLayout } from "./shared/panelLayoutBridge";
import { PlayCard } from "./shared/PlayCard";
import { RightDock } from "./shared/RightDock";
import { SeverityTag } from "./shared/SeverityTag";
import { TransportBar } from "./shared/TransportBar";
import { useFlyoutBesideDock } from "./shared/useFlyoutBesideDock";
import { poster, useHostMessages, vscodeApi } from "./shared/vscodeApi";
import { alignedViews, type ClipView } from "./sound/clipView";
import { soundCanvasCss } from "./sound/soundCanvasCss";
import { SoundClip } from "./sound/SoundClip";
import { soundClipCss } from "./sound/soundClipCss";
import { cardFacts, roleGroups, volumeLabel } from "./sound/soundModel";
import { readSound, type SoundReading } from "./sound/soundReading";
import { subjectFacts, subjectKindLabel } from "./sound/subjectFacts";
import { pickPlay, type Positions, START } from "./sound/eventPick";
import { useSoundPlayback } from "./sound/useSoundPlayback";

const post = poster<SoundPlayerToHost>();

initPanelLayout(vscodeApi);

const Shell = styled.div`
    ${dockChromeCss}
    ${rightDockCss}
    ${dockHeaderCss}
    ${dockBodyCss}
    ${dockOverviewCss}
    ${playerCss}
    ${playCardCss}
    ${detailsFlyoutCss}
    ${soundCanvasCss}
    ${soundClipCss}

    height: 100%;
    display: flex;
    flex-direction: column;
    min-height: 0;
    font-family: var(--font-family-ui);
    font-size: var(--font-size-12);

    .body {
        flex: 1;
        display: flex;
        min-height: 0;
    }

    /* The stage: one clip a sound. A lone clip fills it; several keep one height each, under their
       list's heading, and the stage scrolls. */
    .sound-stage {
        position: relative;
        flex: 1;
        min-width: 0;
        min-height: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-12);
        padding: var(--space-8) var(--space-12) var(--space-12);
        background: var(--colour-panel);
    }
    .sound-stage.several {
        overflow-y: auto;
        padding-top: 0;
    }
    .sound-stage .dock-section-body {
        gap: var(--space-16);
    }
    /* A list's heading stays at the top while its clips scroll under it. */
    .sound-stage .dock-section-title {
        position: sticky;
        top: 0;
        z-index: 1;
        padding: var(--space-8) 0;
        background: var(--colour-panel);
    }
    .sound-ruler {
        position: relative;
        height: 18px;
        flex: none;
        border-bottom: var(--space-1) solid var(--colour-line);
        color: var(--colour-muted);
        font-size: var(--font-size-11);
        font-variant-numeric: tabular-nums;
    }
    .sound-ruler .tick {
        position: absolute;
        bottom: 0;
        height: 100%;
        padding-left: var(--space-4);
        border-left: var(--space-1) solid var(--colour-line-strong);
        white-space: nowrap;
    }

    /* The header: the subject's name with its origin and what it is under it, Reset view at its right. */
    .sound-header-row {
        display: flex;
        align-items: center;
        gap: var(--space-4);
        min-width: 0;
        max-width: 100%;
    }
    .sound-head {
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-2);
        min-width: 0;
        max-width: 100%;
    }
    .header-title {
        display: inline-flex;
        align-items: center;
        gap: var(--space-6);
        justify-content: center;
        font-weight: 600;
        min-width: 0;
        max-width: 100%;
    }
    .header-title .name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
    .header-kind {
        color: var(--colour-muted);
        text-align: center;
    }

    .sound-cards {
        display: flex;
        flex-direction: column;
        gap: var(--space-4);
    }

    /* The details card's facts: a label column and a value column. */
    .sound-info {
        display: grid;
        grid-template-columns: auto 1fr;
        gap: var(--space-2) var(--space-8);
        margin: 0;
    }
    .sound-info dt {
        color: var(--colour-muted);
    }
    .sound-info dd {
        margin: 0;
        overflow-wrap: anywhere;
    }
`;

/** The heading of each list an SFX event plays from, on the stage and in the dock. */
const ROLE_TITLES: Record<SoundRole, () => string> = {
    pre: () => l10n.t("Pre samples"),
    main: () => l10n.t("Samples"),
    post: () => l10n.t("Post samples"),
};

/**
 * The reading of every sound of the subject, read again when the subject changes: each clip draws its
 * own. A reading is undefined while it is read.
 */
function useReadings(
    subject: SoundPlayerSubject | null,
): (SoundReading | undefined)[] {
    const [readings, setReadings] = useState<(SoundReading | undefined)[]>([]);
    useEffect(() => {
        const sounds = subject?.sounds ?? [];
        setReadings(sounds.map(() => undefined));
        let current = true;
        sounds.forEach((sound, i) => {
            const done = (read: SoundReading) => {
                if (current) {
                    setReadings((before) => {
                        const after = [...before];
                        after[i] = read;
                        return after;
                    });
                }
            };
            if (sound.data === null) {
                done({
                    audio: null,
                    facts: null,
                    reason: sound.error ?? l10n.t("No file found"),
                });
                return;
            }
            void readSound(sound.data).then(done);
        });
        return () => {
            current = false;
        };
    }, [subject]);
    return readings;
}

/** One line of a sound card's facts: whole facts, a line break only ever between two of them. */
function FactLine({ facts }: { facts: string[] }): React.JSX.Element {
    return (
        <span className="play-card-detail">
            {facts.map((fact, f) => (
                <Fragment key={f}>
                    {f > 0 && " - "}
                    <span className="fact">{fact}</span>
                </Fragment>
            ))}
        </span>
    );
}

/**
 * A sound's card: its play button, its name and its facts, or why it does not play. Its body selects the
 * sound's clip without playing it.
 */
function SoundCard({
    name,
    reading,
    active,
    running,
    onPress,
    onSelect,
}: {
    name: string;
    reading: SoundReading | undefined;
    active: boolean;
    running: boolean;
    onPress: () => void;
    onSelect: () => void;
}): React.JSX.Element {
    return (
        <PlayCard
            name={name}
            title={
                running ? l10n.t("Pause {0}", name) : l10n.t("Play {0}", name)
            }
            selectTitle={l10n.t("Go to {0}", name)}
            icon={running ? "pause" : "play"}
            active={active}
            pressed={running}
            onPress={onPress}
            onSelect={onSelect}
        >
            {reading?.facts &&
                cardFacts(reading.facts).map((line, l) => (
                    <FactLine key={l} facts={line} />
                ))}
            {reading === undefined ? (
                <span className="play-card-detail">{l10n.t("Loading...")}</span>
            ) : (
                reading.audio === null && (
                    <span className="play-card-detail">
                        {reading.reason ?? l10n.t("Not playable")}
                    </span>
                )
            )}
        </PlayCard>
    );
}

function App(): React.JSX.Element {
    const [subject, setSubject] = useState<SoundPlayerSubject | null>(null);
    const [index, setIndex] = useState(0);
    // Each clip's view; null where the clip still stands where Reset view puts it.
    const [views, setViews] = useState<(ClipView | null)[]>([]);
    // A press on a clip other than the one played selects it; the press's moment waits for its sound.
    const pendingSeek = useRef<number | null>(null);
    // A card pressed other than the one played selects it; it plays once its sound is taken up.
    const pendingPlay = useRef(false);
    // Where each SFX event's lists stand when they play in turn: one position per event name for the
    // player's session, as the game keeps one per event for its whole run.
    const positions = useRef(new Map<string, Positions>());
    // A play of the event as the game plays it: the sounds it picked, in turn, and the one playing.
    const [run, setRun] = useState<{ queue: number[]; at: number } | null>(
        null,
    );
    // Whether the run's current sound has started: until then a stopped transport is the next one
    // loading, not the reader stopping it.
    const runStarted = useRef(false);
    // The header's details card: what the subject is, beside the dock at the button that opened it.
    const [detailsOpen, setDetailsOpen] = useState(false);
    const detailsBox = useRef<HTMLDivElement>(null);
    const detailsAt = useFlyoutBesideDock(
        detailsOpen ? ".sound-header-row .sound-details" : null,
        detailsBox,
    );

    useHostMessages<SoundPlayerToWebview>((msg) => {
        if (msg.type === "subject") {
            setSubject(msg);
            setIndex(0);
            setViews([]);
        }
    });
    useEffect(() => {
        post({ type: "ready" });
    }, []);

    const readings = useReadings(subject);
    const reading = readings[index];
    const playback = useSoundPlayback(reading?.audio ?? null);

    useEffect(() => {
        if (reading?.audio && pendingSeek.current !== null) {
            playback.seek(pendingSeek.current);
            pendingSeek.current = null;
        }
        if (reading?.audio && pendingPlay.current) {
            playback.play();
        }
        pendingPlay.current = false;
        // eslint-disable-next-line react-hooks/exhaustive-deps -- Runs when the selected clip's sound arrives, after the playback has taken it up.
    }, [reading?.audio]);

    const sounds = subject?.sounds ?? [];
    const aligned = alignedViews(
        readings.map((read) => read?.audio?.duration ?? 0),
    );
    const viewOf = (i: number): ClipView | null =>
        readings[i]?.audio ? (views[i] ?? aligned[i] ?? null) : null;
    const setView = (i: number, view: ClipView) =>
        setViews((before) => {
            const after = [...before];
            after[i] = view;
            return after;
        });
    const reset = views.every((view) => (view ?? null) === null);
    const playable = (reading?.audio ?? null) !== null;
    const failed = reading !== undefined && !playable;
    // Why the transport is disabled: the subject plays nothing, its sound is still loading, or no
    // decoder plays it.
    const idleReason =
        subject?.reason ??
        (failed
            ? (reading.reason ?? l10n.t("Not playable"))
            : l10n.t("Loading..."));
    const name = subject?.name ?? "";
    const kind = subject ? subjectKindLabel(subject) : "";
    const revealReason = subject?.revealReason ?? "notFound";
    const step = (by: number): void =>
        setIndex((i) => (i + by + sounds.length) % sounds.length);
    /** A card's button: plays or pauses its sound, or selects it and plays it. */
    const pressCard = (i: number): void => {
        if (i !== index) {
            pendingPlay.current = true;
            setIndex(i);
        } else if (playback.playing) {
            playback.pause();
        } else if (playable) {
            playback.play();
        }
    };
    const groups = roleGroups(sounds);

    /** Sound `i`'s clip on the stage: pressing it anywhere selects it without playing it. */
    const clip = (i: number): React.JSX.Element => {
        const sound = sounds[i];
        return (
            <SoundClip
                key={`${i}:${sound.path}`}
                name={sound.name}
                reading={readings[i]}
                view={viewOf(i)}
                text={
                    sound.text
                        ? (sound.text.text ??
                          l10n.t("{0} - no text", sound.text.key))
                        : null
                }
                selected={i === index}
                position={i === index && playable ? playback.position : null}
                onSelect={() => setIndex(i)}
                onSeek={(seconds) => {
                    if (i === index) {
                        playback.seek(seconds);
                    } else {
                        pendingSeek.current = seconds;
                    }
                }}
                onView={(view) => setView(i, view)}
            />
        );
    };

    // The stage and the dock follow the selected sound, wherever it was selected from: the clip and the
    // card are scrolled into view, each list moving only as far as it must. Both list the sounds in the
    // groups' order, which is how the selected one is found in each.
    const stageRef = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const at = groups.flatMap(({ indices }) => indices).indexOf(index);
        if (at < 0) {
            return;
        }
        const options: ScrollIntoViewOptions = {
            block: "nearest",
            behavior: "smooth",
        };
        stageRef.current
            ?.querySelectorAll(".sound-clip")
            [at]?.scrollIntoView(options);
        document
            .querySelectorAll(".sound-samples .play-card")
            [at]?.scrollIntoView(options);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- A new selection or subject scrolls; the groups are derived anew on every render.
    }, [index, subject]);

    const atEnd =
        !playback.loop &&
        playback.duration > 0 &&
        playback.position >= playback.duration - 1e-3;

    /** Plays sound `queue[at]` of a run: selects it and plays it once its sound is taken up. */
    const playRunStep = (queue: number[], at: number): void => {
        const i = queue[at];
        runStarted.current = false;
        setRun({ queue, at });
        if (i === index) {
            playback.seek(0);
            playback.play();
        } else {
            pendingPlay.current = true;
            setIndex(i);
        }
    };

    /**
     * The event's card: plays the event as the game does - a pre sample, a primary and a post sample,
     * each picked by the game's rules, one after another - or stops the play under way.
     */
    const pressEvent = (): void => {
        if (subject === null) {
            return;
        }
        if (run !== null) {
            playback.pause();
            setRun(null);
            return;
        }
        const count = (role: SoundRole) =>
            sounds.filter((s) => s.role === role).length;
        const lists = {
            pre: count("pre"),
            main: count("main"),
            post: count("post"),
            sequential: subject.playSequentially,
        };
        const next = pickPlay(
            lists,
            positions.current.get(subject.name.toLowerCase()) ?? START,
            Math.random,
        );
        positions.current.set(subject.name.toLowerCase(), next.positions);
        const queue = [
            next.pick.pre,
            next.pick.main === null ? null : lists.pre + next.pick.main,
            next.pick.post === null
                ? null
                : lists.pre + lists.main + next.pick.post,
        ].filter(
            (i): i is number =>
                i !== null && (readings[i]?.audio ?? null) !== null,
        );
        if (queue.length > 0) {
            playRunStep(queue, 0);
        }
    };

    // A run moves on when its sound has played to the end, and ends when the reader stops it.
    useEffect(() => {
        if (run === null) {
            return;
        }
        if (playback.playing) {
            runStarted.current = true;
            return;
        }
        if (!runStarted.current) {
            return;
        }
        if (atEnd && run.at + 1 < run.queue.length) {
            playRunStep(run.queue, run.at + 1);
        } else {
            setRun(null);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- The playback's start and end step the run; the run is read as it is then.
    }, [playback.playing, atEnd]);

    // Another subject ends whatever run was under way.
    useEffect(() => setRun(null), [subject]);

    return (
        <Shell className="sound-player">
            <PageToolbar
                actions={
                    <>
                        <IconButton
                            icon="reveal"
                            title={l10n.t("Reveal in File Explorer")}
                            disabled={
                                subject === null || !!subject.revealReason
                            }
                            disabledReason={l10n.t(
                                "Reveal in File Explorer - {0}",
                                actionReasonLabel(revealReason),
                            )}
                            onClick={() => post({ type: "reveal" })}
                        />
                        <IconButton
                            icon="copy"
                            title={l10n.t("Copy name")}
                            disabled={subject === null}
                            disabledReason={l10n.t("Loading...")}
                            onClick={() => post({ type: "copyName" })}
                        />
                    </>
                }
                verdict={
                    <SeverityTag
                        severity={failed ? "error" : "ok"}
                        count={failed ? 1 : 0}
                        title={reading?.reason ?? ""}
                        disabled
                        disabledReason={
                            failed
                                ? (reading.reason ?? "")
                                : l10n.t("No problems")
                        }
                        onClick={() => undefined}
                    />
                }
            />
            <div className="body">
                <div
                    className={
                        sounds.length > 1
                            ? "sound-stage several"
                            : "sound-stage"
                    }
                    data-playing={playback.playing ? "true" : "false"}
                    ref={stageRef}
                >
                    {subject?.reason && (
                        <p className="sound-reason">{subject.reason}</p>
                    )}
                    {sounds.length > 1
                        ? groups
                              .filter(({ indices }) => indices.length > 0)
                              .map(({ role, indices }) => (
                                  <DockSection
                                      key={role}
                                      title={ROLE_TITLES[role]()}
                                      count={indices.length}
                                  >
                                      {indices.map(clip)}
                                  </DockSection>
                              ))
                        : sounds.map((_, i) => clip(i))}
                </div>

                <RightDock
                    memoKey="soundPlayer.dock"
                    initialWidth={260}
                    minWidth={220}
                    maxWidth={420}
                    header={
                        <div className="sound-header-row">
                            <IconButton
                                icon="details"
                                className="sound-details"
                                title={l10n.t("Details")}
                                expanded={detailsOpen}
                                disabled={subject === null}
                                disabledReason={l10n.t("Loading...")}
                                onClick={() => setDetailsOpen((open) => !open)}
                            />
                            <div className="sound-head">
                                <span className="header-title" title={name}>
                                    <span className="name">{name}</span>
                                    {subject?.origin && (
                                        <span className="tag">
                                            {originLabel(
                                                subject.origin,
                                                subject.originName,
                                                subject.layers,
                                            )}
                                        </span>
                                    )}
                                </span>
                                <span className="header-kind">{kind}</span>
                            </div>
                            <IconButton
                                icon="sceneReset"
                                className="sound-reset"
                                title={
                                    sounds.length > 1
                                        ? l10n.t(
                                              "Reset view and align time axis",
                                          )
                                        : l10n.t("Reset view")
                                }
                                disabled={reset}
                                disabledReason={l10n.t(
                                    "Reset view - Nothing zoomed or scrolled",
                                )}
                                onClick={() => setViews([])}
                            />
                        </div>
                    }
                    content={
                        <>
                            {subject?.kind === "sfxEvent" && (
                                <DockSection title={l10n.t("Event")}>
                                    <div className="sound-cards sound-event">
                                        <PlayCard
                                            name={subject.name}
                                            title={
                                                run !== null
                                                    ? l10n.t(
                                                          "Stop {0}",
                                                          subject.name,
                                                      )
                                                    : subject.playSequentially
                                                      ? l10n.t(
                                                            "Play {0} - the next sample in turn, as the game does",
                                                            subject.name,
                                                        )
                                                      : l10n.t(
                                                            "Play {0} - a sample at random each play, as the game does",
                                                            subject.name,
                                                        )
                                            }
                                            icon={
                                                run !== null ? "stop" : "play"
                                            }
                                            active={run !== null}
                                            pressed={run !== null}
                                            onPress={pressEvent}
                                        >
                                            <span className="play-card-detail">
                                                {subject.playSequentially
                                                    ? l10n.t("Samples in turn")
                                                    : l10n.t(
                                                          "Samples at random",
                                                      )}
                                            </span>
                                        </PlayCard>
                                    </div>
                                </DockSection>
                            )}
                            {groups.map(({ role, indices }) => (
                                <DockSection
                                    key={role}
                                    title={ROLE_TITLES[role]()}
                                    count={indices.length}
                                >
                                    <div className="sound-cards sound-samples">
                                        {indices.map((i) => (
                                            <SoundCard
                                                key={`${i}:${sounds[i].path}`}
                                                name={sounds[i].name}
                                                reading={readings[i]}
                                                active={i === index}
                                                running={
                                                    i === index &&
                                                    playback.playing
                                                }
                                                onPress={() => pressCard(i)}
                                                onSelect={() => setIndex(i)}
                                            />
                                        ))}
                                    </div>
                                </DockSection>
                            ))}
                            {detailsOpen && subject && (
                                <DetailsFlyout
                                    title={subject.name}
                                    subtitle={kind}
                                    at={detailsAt}
                                    ref={detailsBox}
                                    onClose={() => setDetailsOpen(false)}
                                >
                                    <dl className="sound-info">
                                        {subjectFacts(subject).map(
                                            ([label, value]) => (
                                                <Fragment key={label}>
                                                    <dt>{label}</dt>
                                                    <dd>{value}</dd>
                                                </Fragment>
                                            ),
                                        )}
                                    </dl>
                                </DetailsFlyout>
                            )}
                        </>
                    }
                    overview={
                        <div className="dock-section player-section">
                            <div className="dock-section-title">
                                {l10n.t("Playback")}
                            </div>
                            <TransportBar
                                controls={
                                    <>
                                        <IconButton
                                            icon="previousClip"
                                            title={l10n.t("Previous sound")}
                                            disabled={sounds.length < 2}
                                            disabledReason={l10n.t(
                                                "Only one sound",
                                            )}
                                            onClick={() => step(-1)}
                                        />
                                        <IconButton
                                            icon="firstFrame"
                                            title={l10n.t("Start")}
                                            disabled={!playable}
                                            disabledReason={idleReason}
                                            onClick={() => playback.seek(0)}
                                        />
                                        <IconButton
                                            icon={
                                                playback.playing
                                                    ? "pause"
                                                    : "play"
                                            }
                                            title={
                                                playback.playing
                                                    ? l10n.t("Pause")
                                                    : atEnd
                                                      ? l10n.t(
                                                            "Play again from the start",
                                                        )
                                                      : l10n.t("Play")
                                            }
                                            pressed={playback.playing}
                                            disabled={!playable}
                                            disabledReason={idleReason}
                                            onClick={
                                                playback.playing
                                                    ? playback.pause
                                                    : playback.play
                                            }
                                        />
                                        <IconButton
                                            icon="lastFrame"
                                            title={l10n.t("End")}
                                            disabled={!playable}
                                            disabledReason={idleReason}
                                            onClick={() =>
                                                playback.seek(playback.duration)
                                            }
                                        />
                                        <IconButton
                                            icon="nextClip"
                                            title={l10n.t("Next sound")}
                                            disabled={sounds.length < 2}
                                            disabledReason={l10n.t(
                                                "Only one sound",
                                            )}
                                            onClick={() => step(1)}
                                        />
                                        <IconButton
                                            icon="loop"
                                            className={
                                                playback.loop
                                                    ? "active"
                                                    : undefined
                                            }
                                            pressed={playback.loop}
                                            title={
                                                playback.loop
                                                    ? l10n.t(
                                                          "Looping. Press to play the sound once.",
                                                      )
                                                    : l10n.t(
                                                          "Playing once. Press to loop.",
                                                      )
                                            }
                                            disabled={!playable}
                                            disabledReason={idleReason}
                                            onClick={() =>
                                                playback.setLoop(!playback.loop)
                                            }
                                        />
                                    </>
                                }
                                clock={l10n.t(
                                    "{0} / {1}s",
                                    playback.position.toFixed(2),
                                    playback.duration.toFixed(2),
                                )}
                                middle={
                                    <input
                                        className="player-scrub"
                                        type="range"
                                        disabled={!playable}
                                        min={0}
                                        max={Math.max(playback.duration, 0.001)}
                                        step={0.001}
                                        value={playback.position}
                                        title={l10n.t("Drag to a moment")}
                                        onChange={(e) =>
                                            playback.seek(
                                                Number(e.target.value),
                                            )
                                        }
                                    />
                                }
                                speed={{
                                    readout: l10n.t(
                                        "{0}x",
                                        playback.speed.toFixed(2),
                                    ),
                                    slider: (
                                        <input
                                            type="range"
                                            disabled={!playable}
                                            min={0.25}
                                            max={2}
                                            step={0.05}
                                            value={playback.speed}
                                            title={l10n.t("Playback speed")}
                                            onChange={(e) =>
                                                playback.setSpeed(
                                                    Number(e.target.value),
                                                )
                                            }
                                        />
                                    ),
                                }}
                                volume={{
                                    readout: volumeLabel(playback.volume),
                                    // Set before a sound plays as well as while it does: the games' sounds
                                    // are mastered loud, and the first press should not be.
                                    slider: (
                                        <input
                                            className="player-volume"
                                            type="range"
                                            min={0}
                                            max={1}
                                            step={0.01}
                                            value={playback.volume}
                                            title={l10n.t("Volume")}
                                            onChange={(e) =>
                                                playback.setVolume(
                                                    Number(e.target.value),
                                                )
                                            }
                                        />
                                    ),
                                }}
                            />
                        </div>
                    }
                />
            </div>
        </Shell>
    );
}

createRoot(document.getElementById("root")!).render(
    <PartBoundary part="page">
        <App />
    </PartBoundary>,
);

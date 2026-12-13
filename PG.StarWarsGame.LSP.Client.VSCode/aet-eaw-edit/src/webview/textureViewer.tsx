// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The texture viewer (#498): the heavy view of one texture, laid out as every heavy panel is - the page
// toolbar, the stage, and the right dock with its header, content and foot. The stage holds the shared
// TextureCanvas and answers the pointer: drag to pan, the wheel to zoom where it points, a double click
// to fit, and the texel under the pointer read out at the top. The dock lists the levels; its foot
// holds the view: channels, ground, tiling and zoom.
//
// The level, zoom and pan belong to the texture and start over with the next one. The channels, the
// ground and the tiling are how the reader is looking, and stay.

import "./shared/l10nSetup";
import * as l10n from "@vscode/l10n";
import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import styled from "styled-components";

import type {
    TextureViewerSubject,
    TextureViewerToHost,
    TextureViewerToWebview,
} from "../protocol/panels/textureViewer";
import { actionReasonLabel, originLabel } from "./modBrowserModel";
import { Button, IconButton } from "./shared/Button";
import { DockSection } from "./shared/DockSection";
import {
    dockBodyCss,
    dockChromeCss,
    dockHeaderCss,
    dockOverviewCss,
    rightDockCss,
    stageRowCss,
} from "./shared/dockChrome";
import { Field } from "./shared/Field";
import { hoverGround, selectedGround } from "./shared/grounds";
import { ModeSelector } from "./shared/ModeSelector";
import { PageToolbar } from "./shared/PageToolbar";
import { initPanelLayout } from "./shared/panelLayoutBridge";
import { RightDock } from "./shared/RightDock";
import { SeverityTag } from "./shared/SeverityTag";
import { StageSlots } from "./shared/Stage";
import { poster, transport, vscodeApi } from "./shared/vscodeApi";
import { ZoomSlider } from "./shared/ZoomSlider";
import {
    DEFAULT_TEXTURE_VIEW,
    TextureCanvas,
    type TextureSampler,
    type TextureView,
} from "./texture/TextureCanvas";
import { textureCanvasCss } from "./texture/textureCanvasCss";
import { readTexture, type TextureReading } from "./texture/textureReading";
import {
    type Channels,
    factsLine,
    fitZoom,
    layoutOf,
    mipLevels,
    type Point,
    texelAt,
    texelReadout,
} from "./texture/textureViewerModel";

const post = poster<TextureViewerToHost>();

initPanelLayout(vscodeApi);

/** The zoom's range, in device pixels a texel: a sixteenth to thirty-two times the actual size. */
const ZOOM_MIN = 1 / 16;
const ZOOM_MAX = 32;
/** How much one notch of the wheel zooms. */
const WHEEL_STEP = 1.25;

const clampZoom = (zoom: number): number =>
    Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));

const CHANNEL_KEYS: readonly (keyof Channels)[] = ["r", "g", "b", "a"];

function channelLabel(channel: keyof Channels): string {
    switch (channel) {
        case "r":
            return l10n.t("Red channel");
        case "g":
            return l10n.t("Green channel");
        case "b":
            return l10n.t("Blue channel");
        case "a":
            return l10n.t("Alpha channel");
    }
}

const GROUNDS = [
    { id: "checker" as const, label: l10n.t("Checker") },
    { id: "black" as const, label: l10n.t("Black") },
    { id: "white" as const, label: l10n.t("White") },
];

const Shell = styled.div`
    ${dockChromeCss}
    ${rightDockCss}
    ${dockHeaderCss}
    ${dockBodyCss}
    ${dockOverviewCss}
    ${stageRowCss}
    ${textureCanvasCss}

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

    /* The stage: the picture on a dark ground, the readout along its top. */
    .texture-stage {
        position: relative;
        flex: 1;
        min-width: 0;
        min-height: 0;
        overflow: hidden;
        background: var(--colour-scene-ground);
        cursor: grab;
        touch-action: none;
    }
    .texture-stage.panning {
        cursor: grabbing;
    }
    .texture-stage .stage-row {
        position: absolute;
        inset: 0 0 auto 0;
        pointer-events: none;
    }
    .texel-readout {
        display: inline-flex;
        align-items: center;
        gap: var(--space-6);
        padding: var(--space-2) var(--space-8);
        border: var(--space-1) solid var(--colour-line-strong);
        border-radius: var(--radius-6);
        background: var(--colour-panel);
        font-family: var(--font-family-code);
        font-size: var(--font-size-11);
    }
    .texel-swatch {
        width: 10px;
        height: 10px;
        border-radius: var(--radius-3);
    }

    /* The header: the name with its origin, and the facts under it. */
    .texture-head {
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
    .header-facts {
        color: var(--colour-muted);
        text-align: center;
    }

    .mip-list {
        list-style: none;
        margin: 0;
        padding: 0;
        display: flex;
        flex-direction: column;
        gap: var(--space-1);
    }
    .mip-row {
        all: unset;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        gap: var(--space-8);
        width: 100%;
        height: 22px;
        padding: 0 var(--space-8);
        border-radius: var(--radius-3);
        cursor: pointer;
    }
    .mip-row:hover:not(:disabled) {
        ${hoverGround}
    }
    .mip-row:disabled {
        cursor: default;
        color: var(--colour-faint);
    }
    .mip-row[aria-pressed="true"]:not(:disabled) {
        ${selectedGround}
        outline: var(--space-1) solid var(--colour-focus);
    }
    .mip-row .detail {
        margin-left: auto;
        color: var(--colour-muted);
        font-family: var(--font-family-code);
        font-size: var(--font-size-11);
    }
`;

/** The texture the host sent, read: its reading and its own facts. */
interface Shown {
    subject: TextureViewerSubject;
    reading: TextureReading;
}

function readingOf(subject: TextureViewerSubject): TextureReading {
    return subject.data
        ? readTexture(subject.data)
        : {
              texture: null,
              facts: null,
              reason: subject.error ?? l10n.t("No file found"),
          };
}

/** The stage's box, in CSS pixels, as it changes. */
function useBox(ref: React.RefObject<HTMLElement | null>): {
    width: number;
    height: number;
} {
    const [box, setBox] = useState({ width: 1, height: 1 });
    useEffect(() => {
        const element = ref.current;
        if (element === null) {
            return;
        }
        const measure = (): void =>
            setBox({
                width: Math.max(1, element.clientWidth),
                height: Math.max(1, element.clientHeight),
            });
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        measure();
        return () => observer.disconnect();
    }, [ref]);
    return box;
}

function App(): React.JSX.Element {
    const [shown, setShown] = useState<Shown | null>(null);
    const [view, setView] = useState<TextureView>(DEFAULT_TEXTURE_VIEW);
    const [readout, setReadout] = useState<{
        text: string;
        colour: string;
    } | null>(null);
    const [panning, setPanning] = useState(false);
    const stageRef = useRef<HTMLDivElement>(null);
    const samplerRef = useRef<TextureSampler | null>(null);
    const drag = useRef<{ x: number; y: number; pan: Point } | null>(null);
    const box = useBox(stageRef);

    useEffect(() => {
        const stop = transport.listen((data) => {
            const msg = data as TextureViewerToWebview;
            if (msg.type === "subject") {
                setShown({ subject: msg, reading: readingOf(msg) });
                // The level, zoom and pan are the texture's; the rest is how the reader looks.
                setView((v) => ({
                    ...v,
                    mip: 0,
                    zoom: null,
                    pan: { x: 0, y: 0 },
                }));
                setReadout(null);
            }
        });
        post({ type: "ready" });
        return stop;
    }, []);

    // A texture shown no more is let go of on the GPU.
    useEffect(() => {
        const texture = shown?.reading.texture;
        return () => texture?.dispose();
    }, [shown]);

    const facts = shown?.reading.facts ?? null;
    const levels = useMemo(() => (facts ? mipLevels(facts) : []), [facts]);
    const level = levels[Math.min(view.mip, levels.length - 1)];
    const ratio = window.devicePixelRatio || 1;
    const fit = level ? fitZoom(level, view.tiled, box, ratio) : 1;
    const zoom = view.zoom ?? fit;

    const pointOf = (e: React.PointerEvent | React.WheelEvent): Point => {
        const rect = stageRef.current!.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const readAt = (point: Point): void => {
        if (!level) {
            return;
        }
        const layout = layoutOf(level, view.tiled, zoom, view.pan, box, ratio);
        const texel = texelAt(point, layout, level, view.tiled);
        const rgba = texel ? samplerRef.current?.(texel, level.level) : null;
        setReadout(
            texel && rgba
                ? {
                      text: texelReadout(texel, rgba),
                      colour: `rgb(${rgba[0]}, ${rgba[1]}, ${rgba[2]})`,
                  }
                : null,
        );
    };

    /** Zooms to a zoom, keeping the texel under a point where it is. */
    const zoomTo = (next: number, at?: Point): void => {
        if (!level) {
            return;
        }
        const target = clampZoom(next);
        const point = at ?? { x: box.width / 2, y: box.height / 2 };
        const before = layoutOf(level, view.tiled, zoom, view.pan, box, ratio);
        const after = layoutOf(
            level,
            view.tiled,
            target,
            { x: 0, y: 0 },
            box,
            ratio,
        );
        const u = (point.x - before.left) / before.scale;
        const v = (point.y - before.top) / before.scale;
        setView((current) => ({
            ...current,
            zoom: target,
            pan: {
                x: point.x - u * after.scale - after.left,
                y: point.y - v * after.scale - after.top,
            },
        }));
    };

    const fitView = (): void =>
        setView((v) => ({ ...v, zoom: null, pan: { x: 0, y: 0 } }));

    const name = shown?.subject.name ?? "";
    const failed = shown !== null && shown.reading.texture === null;
    const revealReason = shown?.subject.revealReason ?? "notFound";

    return (
        <Shell className="texture-viewer">
            <PageToolbar
                actions={
                    <>
                        <IconButton
                            icon="reveal"
                            title={l10n.t("Reveal in File Explorer")}
                            disabled={
                                shown === null || !!shown.subject.revealReason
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
                            disabled={shown === null}
                            disabledReason={l10n.t("Loading...")}
                            onClick={() => post({ type: "copyName" })}
                        />
                    </>
                }
                verdict={
                    <SeverityTag
                        severity={failed ? "error" : "ok"}
                        count={failed ? 1 : 0}
                        title={shown?.reading.reason ?? ""}
                        disabled
                        disabledReason={
                            failed
                                ? (shown.reading.reason ?? "")
                                : l10n.t("Nothing to report about this texture")
                        }
                        onClick={() => undefined}
                    />
                }
            />
            <div className="body">
                <div
                    ref={stageRef}
                    className={"texture-stage" + (panning ? " panning" : "")}
                    onPointerDown={(e) => {
                        if (e.button !== 0) {
                            return;
                        }
                        e.currentTarget.setPointerCapture(e.pointerId);
                        drag.current = {
                            x: e.clientX,
                            y: e.clientY,
                            pan: view.pan,
                        };
                        setPanning(true);
                    }}
                    onPointerMove={(e) => {
                        const start = drag.current;
                        if (start !== null) {
                            setView((v) => ({
                                ...v,
                                zoom: v.zoom ?? fit,
                                pan: {
                                    x: start.pan.x + e.clientX - start.x,
                                    y: start.pan.y + e.clientY - start.y,
                                },
                            }));
                        }
                        readAt(pointOf(e));
                    }}
                    onPointerUp={() => {
                        drag.current = null;
                        setPanning(false);
                    }}
                    onPointerLeave={() => setReadout(null)}
                    onWheel={(e) =>
                        zoomTo(
                            e.deltaY < 0
                                ? zoom * WHEEL_STEP
                                : zoom / WHEEL_STEP,
                            pointOf(e),
                        )
                    }
                    onDoubleClick={fitView}
                    title={l10n.t(
                        "Drag to move, scroll to zoom, double-click to fit",
                    )}
                >
                    <TextureCanvas
                        reading={shown?.reading}
                        view={view}
                        samplerRef={samplerRef}
                    />
                    <StageSlots
                        edge="top"
                        end={
                            readout && (
                                <span className="texel-readout">
                                    <span
                                        className="texel-swatch"
                                        style={{ background: readout.colour }}
                                    />
                                    {readout.text}
                                </span>
                            )
                        }
                    />
                </div>

                <RightDock
                    memoKey="textureViewer.dock"
                    initialWidth={260}
                    minWidth={200}
                    maxWidth={420}
                    header={
                        <div className="texture-head">
                            <span className="header-title" title={name}>
                                <span className="name">{name}</span>
                                {shown?.subject.origin && (
                                    <span className="tag">
                                        {originLabel(
                                            shown.subject.origin,
                                            shown.subject.originName,
                                            shown.subject.layers,
                                        )}
                                    </span>
                                )}
                            </span>
                            <span className="header-facts">
                                {facts
                                    ? factsLine(facts)
                                    : failed
                                      ? l10n.t("Not readable")
                                      : ""}
                            </span>
                        </div>
                    }
                    content={
                        <DockSection
                            title={l10n.t("Mips")}
                            count={levels.length}
                        >
                            <ul className="mip-list">
                                {levels.map((l) => (
                                    <li key={l.level}>
                                        <button
                                            type="button"
                                            className="mip-row"
                                            disabled={failed}
                                            title={
                                                failed
                                                    ? (shown.reading.reason ??
                                                      undefined)
                                                    : undefined
                                            }
                                            aria-pressed={
                                                l.level === level?.level
                                            }
                                            onClick={() =>
                                                setView((v) => ({
                                                    ...v,
                                                    mip: l.level,
                                                }))
                                            }
                                        >
                                            <span className="mip-name">
                                                {l10n.t("Mip {0}", l.level)}
                                            </span>
                                            <span className="detail">
                                                {l10n.t(
                                                    "{0} x {1}",
                                                    l.width,
                                                    l.height,
                                                )}
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </DockSection>
                    }
                    overview={
                        <>
                            <Field label={l10n.t("Channels")}>
                                <span className="tag-row" role="group">
                                    {CHANNEL_KEYS.map((key) => (
                                        <button
                                            key={key}
                                            type="button"
                                            className={
                                                view.channels[key]
                                                    ? "tag"
                                                    : "tag outline"
                                            }
                                            aria-label={channelLabel(key)}
                                            title={channelLabel(key)}
                                            aria-pressed={view.channels[key]}
                                            onClick={() =>
                                                setView((v) => ({
                                                    ...v,
                                                    channels: {
                                                        ...v.channels,
                                                        [key]: !v.channels[key],
                                                    },
                                                }))
                                            }
                                        >
                                            {key.toUpperCase()}
                                        </button>
                                    ))}
                                </span>
                            </Field>
                            <Field label={l10n.t("Ground")}>
                                <ModeSelector
                                    label={l10n.t("Ground")}
                                    value={view.ground}
                                    options={GROUNDS}
                                    onSelect={(ground) =>
                                        setView((v) => ({ ...v, ground }))
                                    }
                                />
                            </Field>
                            <Field label={l10n.t("Zoom")}>
                                <ZoomSlider
                                    value={zoom}
                                    min={ZOOM_MIN}
                                    max={ZOOM_MAX}
                                    logarithmic
                                    label={l10n.t("Zoom")}
                                    title={l10n.t(
                                        "Drag, or scroll over the picture",
                                    )}
                                    onZoom={(next) => zoomTo(next)}
                                />
                            </Field>
                            <span className="view-row">
                                <IconButton
                                    icon="tiled"
                                    title={l10n.t("Tiled 2 x 2")}
                                    pressed={view.tiled}
                                    onClick={() =>
                                        setView((v) => ({
                                            ...v,
                                            tiled: !v.tiled,
                                            zoom: null,
                                            pan: { x: 0, y: 0 },
                                        }))
                                    }
                                />
                                <Button
                                    compact
                                    title={l10n.t(
                                        "Fit the picture to the stage",
                                    )}
                                    onClick={fitView}
                                >
                                    {l10n.t("Fit")}
                                </Button>
                                <Button
                                    compact
                                    title={l10n.t("One texel a screen pixel")}
                                    onClick={() => zoomTo(1)}
                                >
                                    {l10n.t("Actual size")}
                                </Button>
                            </span>
                        </>
                    }
                />
            </div>
        </Shell>
    );
}

createRoot(document.getElementById("root")!).render(<App />);

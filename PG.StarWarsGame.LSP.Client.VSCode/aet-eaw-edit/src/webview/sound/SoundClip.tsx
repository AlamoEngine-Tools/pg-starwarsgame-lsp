// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// One clip on the sound player's stage (#499): a sound with a view of its own. Top to bottom, the map -
// the whole sound, with a window over the part shown that is dragged to scroll and dragged by its edges to
// zoom - the time ruler over that part, and the waveform, with the clip's name and its zoom pill on it.
// A sound file is one clip; a subject of several sounds stacks one clip a sound.

import * as l10n from "@vscode/l10n";
import { useEffect, useRef, useState } from "react";

import { IconButton } from "../shared/Button";
import {
    type ClipView,
    mapWindow,
    MIN_SPAN,
    scrollTo,
    secondsAt,
    viewFraction,
    viewFromMap,
    viewTicks,
    wholeView,
    zoomBy,
    zoomLabel,
    ZOOM_STEP,
} from "./clipView";
import { SoundCanvas } from "./SoundCanvas";
import type { SoundReading } from "./soundReading";

export interface SoundClipProps {
    name: string;
    reading: SoundReading | undefined;
    /** The part shown; null until the sound's length is known. */
    view: ClipView | null;
    /** The event's text for the sound, its `Text_ID` entry, which the game shows no subtitle for; or null. */
    text?: string | null;
    /** This clip is the one the transport plays. */
    selected: boolean;
    /** Where the playhead stands, in seconds of this clip; null while another clip is selected. */
    position: number | null;
    /** Pressed anywhere on the clip: this clip becomes the one played, without playing it. */
    onSelect: () => void;
    onSeek: (seconds: number) => void;
    onView: (view: ClipView) => void;
}

/** What a drag on the map moves: the whole window, or one of its edges. */
type MapDrag = {
    part: "window" | "left" | "right";
    /** The pointer's place when the drag began, as a fraction of the map. */
    from: number;
    /** The window's edges when the drag began, as fractions of the map. */
    left: number;
    right: number;
};

/** The width of the element `ref` holds, in CSS pixels, as it changes. */
function useWidth(ref: React.RefObject<HTMLElement | null>): number {
    const [width, setWidth] = useState(0);
    useEffect(() => {
        const element = ref.current;
        if (element === null) {
            return;
        }
        const observer = new ResizeObserver(() =>
            setWidth(element.clientWidth),
        );
        observer.observe(element);
        return () => observer.disconnect();
    }, [ref]);
    return width;
}

export function SoundClip({
    name,
    reading,
    view,
    text = null,
    selected,
    position,
    onSelect,
    onSeek,
    onView,
}: SoundClipProps): React.JSX.Element {
    const rulerRef = useRef<HTMLDivElement>(null);
    const rulerWidth = useWidth(rulerRef);
    const mapRef = useRef<HTMLDivElement>(null);
    const drag = useRef<MapDrag | null>(null);

    const audio = reading?.audio ?? null;
    const length = audio?.duration ?? 0;
    const shown = view !== null && audio !== null ? view : null;
    const frame = shown ? mapWindow(shown, length) : { left: 0, width: 1 };
    const whole = wholeView(length);
    const atWhole =
        shown === null ||
        (shown.start === 0 && Math.abs(shown.span - length) < 1e-9);
    const atClosest =
        shown === null || shown.span <= Math.min(MIN_SPAN, length) + 1e-9;
    const atWidest = shown === null || shown.span >= length - 1e-9;
    // A zoom keeps the playhead where it stands when the view shows it, the view's middle otherwise.
    const about =
        shown === null
            ? 0
            : position !== null && viewFraction(shown, position) !== null
              ? position
              : shown.start + shown.span / 2;
    const unplayable = reading?.reason ?? l10n.t("Loading...");

    /** The pointer's place over the map, as a fraction of its width. */
    const mapFraction = (clientX: number): number => {
        const rect = mapRef.current?.getBoundingClientRect();
        if (!rect || rect.width <= 0) {
            return 0;
        }
        return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    };

    const startDrag = (
        e: React.PointerEvent<HTMLElement>,
        part: MapDrag["part"],
    ) => {
        if (shown === null || e.button !== 0) {
            return;
        }
        e.stopPropagation();
        mapRef.current?.setPointerCapture(e.pointerId);
        drag.current = {
            part,
            from: mapFraction(e.clientX),
            left: frame.left,
            right: frame.left + frame.width,
        };
    };

    const moveDrag = (clientX: number) => {
        const d = drag.current;
        if (d === null || shown === null) {
            return;
        }
        const by = mapFraction(clientX) - d.from;
        if (d.part === "window") {
            onView(scrollTo(shown, (d.left + by) * length, length));
        } else if (d.part === "left") {
            onView(
                viewFromMap(Math.min(d.left + by, d.right), d.right, length),
            );
        } else {
            onView(viewFromMap(d.left, Math.max(d.right + by, d.left), length));
        }
    };

    return (
        <div
            className={selected ? "sound-clip selected" : "sound-clip"}
            data-clip={name}
            // In the capture phase: the map's drags stop the press from bubbling.
            onPointerDownCapture={(e) => {
                if (e.button === 0 && !selected) {
                    onSelect();
                }
            }}
        >
            <div
                className="clip-map"
                ref={mapRef}
                title={l10n.t("Drag to scroll, drag an edge to zoom")}
                onPointerDown={(e) => {
                    // A press beside the window moves the window there, centred on the press.
                    if (shown === null || e.button !== 0) {
                        return;
                    }
                    onView(
                        scrollTo(
                            shown,
                            mapFraction(e.clientX) * length - shown.span / 2,
                            length,
                        ),
                    );
                    startDrag(e, "window");
                }}
                onPointerMove={(e) => moveDrag(e.clientX)}
                onPointerUp={() => {
                    drag.current = null;
                }}
            >
                <SoundCanvas
                    // The map draws a waveform or nothing: why a sound does not play is said once, on
                    // its waveform, not squeezed into the strip above it.
                    reading={audio === null ? undefined : reading}
                    progress={
                        position !== null && length > 0
                            ? position / length
                            : null
                    }
                />
                {shown !== null && (
                    <div
                        className="clip-window"
                        style={{
                            left: `${frame.left * 100}%`,
                            width: `${frame.width * 100}%`,
                        }}
                        onPointerDown={(e) => startDrag(e, "window")}
                    >
                        <span
                            className="clip-window-edge left"
                            onPointerDown={(e) => startDrag(e, "left")}
                        />
                        <span
                            className="clip-window-edge right"
                            onPointerDown={(e) => startDrag(e, "right")}
                        />
                    </div>
                )}
            </div>

            <div className="sound-ruler" ref={rulerRef}>
                {shown !== null &&
                    viewTicks(shown, rulerWidth).map((tick) => (
                        <span
                            key={tick.at}
                            className="tick"
                            style={{
                                left: `${((tick.at - shown.start) / shown.span) * 100}%`,
                            }}
                        >
                            {tick.label}
                        </span>
                    ))}
            </div>

            <div className="clip-wave">
                <SoundCanvas
                    reading={reading}
                    view={shown ?? undefined}
                    progress={
                        shown !== null && position !== null
                            ? viewFraction(shown, position)
                            : null
                    }
                    onSeek={(fraction) => {
                        if (shown === null) {
                            return;
                        }
                        onSelect();
                        onSeek(secondsAt(shown, fraction, length));
                    }}
                />
                <span className="clip-label" title={name}>
                    {name}
                </span>
                <div className="clip-zoom">
                    <IconButton
                        icon="zoomOut"
                        title={l10n.t("Zoom out")}
                        disabled={atWidest}
                        disabledReason={
                            shown === null
                                ? unplayable
                                : l10n.t("Zoom out - Whole sound shown")
                        }
                        onClick={() =>
                            shown &&
                            onView(zoomBy(shown, 1 / ZOOM_STEP, about, length))
                        }
                    />
                    <span className="clip-zoom-level">
                        {shown === null ? "" : zoomLabel(shown, length)}
                    </span>
                    <IconButton
                        icon="zoomIn"
                        title={l10n.t("Zoom in")}
                        disabled={atClosest}
                        disabledReason={
                            shown === null
                                ? unplayable
                                : l10n.t("Zoom in - Closest zoom reached")
                        }
                        onClick={() =>
                            shown &&
                            onView(zoomBy(shown, ZOOM_STEP, about, length))
                        }
                    />
                    <span className="clip-zoom-divider" />
                    <IconButton
                        icon="frame"
                        title={l10n.t("Whole sound")}
                        disabled={atWhole}
                        disabledReason={
                            shown === null
                                ? unplayable
                                : l10n.t("Whole sound - Already shown")
                        }
                        onClick={() => onView(whole)}
                    />
                </div>
            </div>
            {text !== null && (
                <p className="clip-text" title={text}>
                    <span
                        className="clip-text-label"
                        title={l10n.t(
                            "The game does not show an SFX event's text as a subtitle",
                        )}
                    >
                        {l10n.t("Event text (no subtitle):")}
                    </span>{" "}
                    {text}
                </p>
            )}
        </div>
    );
}

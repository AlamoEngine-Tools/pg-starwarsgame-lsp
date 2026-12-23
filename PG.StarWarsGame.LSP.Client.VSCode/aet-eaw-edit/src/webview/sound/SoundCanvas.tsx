// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The sound canvas (#499): a sound's waveform, one lane a channel, drawn from the peaks under each pixel
// column. It holds no control. A host passes where the playhead stands and, where pressing the waveform
// should move it, what to do with the press - the Mod Browser's tile passes neither, the sound player both.
// A host that zooms passes the part of the sound to draw; past the sound's end the columns stay empty.

import { useEffect, useMemo, useRef, useState } from "react";

import { type ClipView, rangePeaks } from "./clipView";
import { peaks } from "./soundModel";
import type { SoundReading } from "./soundReading";
import { useThemeEpoch } from "../shared/themeChange";

export interface SoundCanvasProps {
    /** The reading to draw; undefined while it is read. */
    reading: SoundReading | undefined;
    /** The part of the sound to draw across the width; the whole sound when absent. */
    view?: ClipView;
    /** Where the playhead stands, as a fraction of the width; null when it is not on it. */
    progress?: number | null;
    /** A press or a drag on the waveform, as a fraction of its width. Absent where the canvas only shows. */
    onSeek?: (fraction: number) => void;
}

/** The gap between two channels' lanes, in CSS pixels. */
const LANE_GAP = 6;

export function SoundCanvas({
    reading,
    view,
    progress = null,
    onSeek,
}: SoundCanvasProps): React.JSX.Element {
    const box = useRef<HTMLDivElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const [size, setSize] = useState({ width: 0, height: 0 });
    const seeking = useRef(false);
    // The canvas keeps the colours it was drawn in, so a theme switch draws it again.
    const themeEpoch = useThemeEpoch();

    useEffect(() => {
        const element = box.current;
        if (element === null) {
            return;
        }
        const observer = new ResizeObserver(() =>
            setSize({
                width: element.clientWidth,
                height: element.clientHeight,
            }),
        );
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    const scale = window.devicePixelRatio || 1;
    const columns = Math.max(1, Math.floor(size.width * scale));
    const audio = reading?.audio ?? null;
    const lanes = useMemo(() => {
        if (audio === null) {
            return [];
        }
        return Array.from({ length: audio.numberOfChannels }, (_, c) =>
            view === undefined
                ? peaks(audio.getChannelData(c), columns)
                : rangePeaks(
                      audio.getChannelData(c),
                      audio.sampleRate,
                      view,
                      columns,
                  ),
        );
        // eslint-disable-next-line react-hooks/exhaustive-deps -- The view's two numbers, not the object: a host rebuilds it on every render.
    }, [audio, columns, view?.start, view?.span]);

    useEffect(() => {
        const element = canvas.current;
        const context = element?.getContext("2d");
        if (!element || !context) {
            return;
        }
        const width = columns;
        const height = Math.max(1, Math.floor(size.height * scale));
        element.width = width;
        element.height = height;
        context.clearRect(0, 0, width, height);
        if (lanes.length === 0) {
            return;
        }

        const style = getComputedStyle(element);
        const played = style.getPropertyValue("--colour-data-blue").trim();
        const ahead = style.getPropertyValue("--colour-data-neutral").trim();
        const head = style.getPropertyValue("--colour-ink").trim();
        const gap = LANE_GAP * scale;
        const lane = (height - gap * (lanes.length - 1)) / lanes.length;
        const playedTo = progress === null ? 0 : progress * width;

        lanes.forEach((pairs, l) => {
            const mid = l * (lane + gap) + lane / 2;
            for (let x = 0; x < pairs.length / 2; x++) {
                const low = pairs[x * 2];
                const high = pairs[x * 2 + 1];
                const top = mid - (high * lane) / 2;
                const span = Math.max(scale, ((high - low) * lane) / 2);
                context.fillStyle = x < playedTo ? played : ahead;
                context.fillRect(x, top, 1, span);
            }
        });
        if (progress !== null) {
            context.fillStyle = head;
            context.fillRect(
                Math.min(width - 2 * scale, playedTo),
                0,
                2 * scale,
                height,
            );
        }
    }, [lanes, progress, columns, size.height, scale, themeEpoch]);

    const seekTo = (clientX: number) => {
        const rect = box.current?.getBoundingClientRect();
        if (onSeek && rect && rect.width > 0) {
            onSeek(
                Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)),
            );
        }
    };

    return (
        <div
            ref={box}
            className={onSeek ? "sound-canvas seeks" : "sound-canvas"}
            onPointerDown={(e) => {
                if (!onSeek || e.button !== 0 || audio === null) {
                    return;
                }
                e.currentTarget.setPointerCapture(e.pointerId);
                seeking.current = true;
                seekTo(e.clientX);
            }}
            onPointerMove={(e) => {
                if (seeking.current) {
                    seekTo(e.clientX);
                }
            }}
            onPointerUp={() => {
                seeking.current = false;
            }}
        >
            <canvas ref={canvas} />
            {reading && reading.audio === null && (
                <p className="sound-reason">{reading.reason}</p>
            )}
        </div>
    );
}

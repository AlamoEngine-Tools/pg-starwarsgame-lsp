// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The combat lens's damage log: what every shot and every repair did to the subject, the flyout it
// is read in - its size, whether it is open and the pill it opens from - and the flash on the Fire
// button. The lines themselves are `damageLog.ts`'s.

import { useCallback, useEffect, useRef, useState } from "react";
import { type PreviewScene } from "../../protocol/modelPreview";
import { useEdgeResize } from "../shared/useEdgeResize";
import { readPanelSize, writePanelSize } from "../../shared/panelLayout";
import { type DamageLogEntry } from "./damageLog";

export type DamageLog = ReturnType<typeof useDamageLog>;

export function useDamageLog(scene: PreviewScene | null) {
    /**
     * What every shot did, newest first.
     *
     * TIER 2 - it describes what has been done to THIS subject, so it clears with the scene. A log
     * carried across subjects would read as damage to a unit that never took any.
     */
    const [damageLog, setDamageLog] = useState<DamageLogEntry[]>([]);

    useEffect(() => {
        setDamageLog([]);
    }, [scene]);

    /**
     * How tall the log flyout stands, remembered across opens.
     *
     * It carries the full arithmetic of every shot now - the armour factor, the shield, the blast
     * division, each pool before and after - so the height that suited a one-line-per-shot list is
     * no longer the height a reader wants. Same hook and same store as the problems panels, so the
     * grip behaves identically wherever it appears.
     */
    const { size: logHeight, handleProps: logResizeN } = useEdgeResize(
        readPanelSize("preview.damageLog", 260),
        120,
        620,
        "n",
        (value) => {
            writePanelSize("preview.damageLog", value);
        },
    );

    // Width as well as height. The lines are long - a factor, both operands and the pool either
    // side of the shot - and a fixed 304px column wrapped nearly every one of them.
    const { size: logWidth, handleProps: logResizeW } = useEdgeResize(
        readPanelSize("preview.damageLog.width", 340),
        280,
        720,
        "w",
        (value) => {
            writePanelSize("preview.damageLog.width", value);
        },
    );
    const [logOpen, setLogOpen] = useState(false);

    /**
     * A moment of red on the Fire button, so a press is visibly a press.
     *
     * The button never latches, and a shot at a full capital ship moves a bar by a percent or two -
     * so without this the only evidence anything happened was a number you had to go looking for.
     */
    const [justFired, setJustFired] = useState(false);

    /* Clears itself. A timer per press rather than a CSS animation, because the flash has to
       restart on a SECOND press - an animation on a class that is already there does not replay,
       so firing twice quickly would have flashed once. */
    useEffect(() => {
        if (!justFired) {
            return;
        }

        const handle = setTimeout(() => setJustFired(false), 180);

        return () => clearTimeout(handle);
    }, [justFired]);

    /** Flashes the Fire button for a press. */
    const flashFired = useCallback((): void => {
        // Off first, so a second press inside the flash restarts it rather than extending the first
        // - the timer above is keyed on the flag going true.
        setJustFired(false);
        requestAnimationFrame(() => setJustFired(true));
    }, []);

    const logRef = useRef<HTMLDivElement | null>(null);

    /** The pill that opens the damage log, which is where the log opens. */
    const logPillRef = useRef<HTMLButtonElement | null>(null);

    return {
        damageLog,
        setDamageLog,
        logHeight,
        logResizeN,
        logWidth,
        logResizeW,
        logOpen,
        setLogOpen,
        justFired,
        flashFired,
        logRef,
        logPillRef,
    };
}

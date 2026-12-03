// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Any number of picks out of a list, as a pill on a plate.
//
// It is PillSelect's pill - the glyph of what is picked, the value, the mark of a list - for a
// filter that takes several values at once. The platform's own list picks one, so this one opens
// a list of checkboxes of its own, above the pill: the plates it stands on are anchored by their
// bottom edge. The list stays open while values are picked; a press outside it or Escape closes it.
// What is picked is listed nearest the field, in a block of its own at the list's end - the list opens
// upward - which stays in view while the rest scrolls above it.

import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { type Enablement } from "./Button";
import { Icon, type IconName } from "./Icon";
import { PillClear } from "./PillClear";

export interface PillMultiOption {
    value: string;
    /** The row of the list: the value and whatever else is worth saying about it. */
    label: string;
    /** Why it cannot be picked, for one that cannot. */
    disabledReason?: string;
}

export type PillMultiSelectProps = Enablement & {
    /** What is being picked, as a glyph. */
    icon: IconName;

    /** The values picked. None is the resting state. */
    values: readonly string[];

    /** What the pill shows for them. */
    shown: string;

    options: readonly PillMultiOption[];

    /** The tooltip and the list's accessible name: what is picked and what it currently is. */
    title: string;

    /** What the button that takes every pick back is called. */
    clearLabel: string;

    /** The list starts open. For a test: there is no press in a static render. */
    startOpen?: boolean;

    onToggle: (value: string) => void;

    /** Takes every pick back. */
    onClear: () => void;
};

export function PillMultiSelect({
    icon,
    values,
    shown,
    options,
    title,
    clearLabel,
    startOpen = false,
    disabled,
    disabledReason,
    onToggle,
    onClear,
}: PillMultiSelectProps): React.JSX.Element {
    const [open, setOpen] = useState(startOpen);
    const frame = useRef<HTMLDivElement>(null);
    const list = useRef<HTMLDivElement>(null);
    /** The value last toggled: its row moves, and the focus goes with it. */
    const moved = useRef<string | null>(null);
    // The reason REPLACES the title, as on a button: see `Enablement`.
    const says = disabled ? disabledReason : title;
    const listed = open && !disabled;
    const isPicked = (option: PillMultiOption): boolean =>
        values.includes(option.value);
    const blocks = [
        {
            className: "pill-rest",
            rows: options.filter((option) => !isPicked(option)),
        },
        { className: "pill-picked", rows: options.filter(isPicked) },
    ].filter((block) => block.rows.length > 0);

    // A picked row changes its block, which draws it anew.
    useLayoutEffect(() => {
        const value = moved.current;
        moved.current = null;
        if (value !== null) {
            [...(list.current?.querySelectorAll("input") ?? [])]
                .find((input) => input.value === value)
                ?.focus({ preventScroll: true });
        }
    }, [values]);

    useEffect(() => {
        if (!listed) {
            return;
        }

        const onDown = (event: MouseEvent): void => {
            if (!frame.current?.contains(event.target as Node)) {
                setOpen(false);
            }
        };
        const onKey = (event: KeyboardEvent): void => {
            if (event.key === "Escape") {
                setOpen(false);
            }
        };
        document.addEventListener("mousedown", onDown);
        document.addEventListener("keydown", onKey);
        return () => {
            document.removeEventListener("mousedown", onDown);
            document.removeEventListener("keydown", onKey);
        };
    }, [listed]);

    return (
        <div
            className={[
                "pill-select",
                values.length > 0 ? "set" : null,
                disabled ? "disabled" : null,
            ]
                .filter(Boolean)
                .join(" ")}
            title={says}
            ref={frame}
        >
            <Icon name={icon} size={14} />
            <span className="pill-value">{shown}</span>
            <span className="pill-mark" aria-hidden="true">
                <Icon name="picker" size={12} />
            </span>
            <button
                type="button"
                className="pill-list"
                aria-haspopup="true"
                aria-expanded={listed}
                aria-label={says}
                disabled={disabled}
                onClick={() => setOpen(!open)}
            />
            <PillClear
                label={clearLabel}
                set={values.length > 0}
                pillDisabledReason={disabled ? disabledReason : undefined}
                onClear={onClear}
            />
            {listed && (
                <div
                    className="pill-flyout"
                    role="group"
                    aria-label={title}
                    ref={list}
                >
                    {blocks.map((block) => (
                        <div key={block.className} className={block.className}>
                            {block.rows.map((option) => (
                                <label
                                    key={option.value}
                                    className="check-field"
                                    title={option.disabledReason}
                                >
                                    <input
                                        type="checkbox"
                                        value={option.value}
                                        checked={isPicked(option)}
                                        // A picked value stays enabled, so it can be unpicked.
                                        disabled={
                                            option.disabledReason !==
                                                undefined && !isPicked(option)
                                        }
                                        onChange={() => {
                                            moved.current = option.value;
                                            onToggle(option.value);
                                        }}
                                    />
                                    <span>{option.label}</span>
                                </label>
                            ))}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

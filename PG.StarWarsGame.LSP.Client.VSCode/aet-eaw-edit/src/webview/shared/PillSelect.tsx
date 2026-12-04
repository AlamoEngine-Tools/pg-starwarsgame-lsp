// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// One pick out of a list, as a pill on a stage plate.
//
// The pill holds the glyph of what is picked, the value, and the mark of a list behind a divider -
// the divider and the mark are what tell it from a toggle, which is a pill too. It is as wide as
// its value and no wider, which is the whole reason it exists: a slider with its value written
// beside it took 261px of a 538px slot for a number between 0 and 3.
//
// The LIST is the platform's own. An invisible `<select>` lies over the whole pill, so a press
// anywhere opens it, the keyboard works as on any select, a screen reader hears a select - and
// each row of the list can say more than the pill has room for. The pill shows `2`; its row says
// `2 (12 meshes, 1,507 tris)`. The platform also decides which way the list opens, by the room it
// finds, so the mark points both ways instead of promising one.
//
// For a SHORT ORDERED list on a plate that has no room for a slider. A long list in a form is a
// `SelectField`; one choice out of three that should all stay on screen is a `ModeSelector`.
//
// A filter's pill may keep a pin (#381), as PillMultiSelect's does: the last row of the list, behind
// a separator, pins the pick for the project; the pill carries a mark while a pin is kept, and its
// clear button goes back to the pin rather than to the value that narrows nothing.

import * as l10n from "@vscode/l10n";

import { type Enablement } from "./Button";
import { Icon, type IconName } from "./Icon";
import { PillClear } from "./PillClear";

export interface PillOption<T extends string | number> {
    value: T;
    /** The row of the list: the value and whatever else is worth saying about it. */
    label: string;
}

/** A pick a filter's pill keeps for the project, which its clear button goes back to. */
export interface PillSelectPin<T extends string | number> {
    /** The value pinned; null while nothing is. */
    value: T | null;

    /** What the pill is called, for the clear button's words. */
    name: string;

    /** Pins the pick, replacing a pin there was. */
    onPin: () => void;

    onUnpin: () => void;
}

export type PillSelectProps<T extends string | number> = Enablement & {
    /** What is being picked, as a glyph. */
    icon: IconName;

    value: T;

    /** What the pill shows for the value. The value itself when not given. */
    shown?: string;

    options: readonly PillOption<T>[];

    /**
     * The tooltip and the list's accessible name: what is picked and what it currently is, since
     * the pill itself has room for the value alone.
     */
    title: string;

    /** A placement class for the host. Added to the base class, never replacing it. */
    className?: string;

    /**
     * For a filter: the value that narrows nothing, which its clear button goes back to, and what
     * that button is called. Away from that value the pill carries the accent.
     */
    clear?: { label: string; resting: T };

    /** The pick kept for the project, on a filter's pill; absent on a pill that keeps none. */
    pin?: PillSelectPin<T>;

    onPick: (value: T) => void;
};

export function PillSelect<T extends string | number>({
    icon,
    value,
    shown,
    options,
    title,
    className,
    clear,
    pin,
    disabled,
    disabledReason,
    onPick,
}: PillSelectProps<T>): React.JSX.Element {
    // The reason REPLACES the title, as on a button: see `Enablement`.
    const says = disabled ? disabledReason : title;
    const set = clear !== undefined && value !== clear.resting;
    const pinned = pin?.value ?? null;
    const atPin = pinned !== null && value === pinned;
    /** Where the clear button goes: the pin while one is kept, the value that narrows nothing otherwise. */
    const back = pinned ?? clear?.resting;
    const pinRow = atPin
        ? l10n.t("Unpin")
        : pinned !== null
          ? l10n.t("Replace the pin")
          : l10n.t("Pin the selection");

    return (
        <div
            className={[
                "pill-select",
                className,
                set ? "set" : null,
                disabled ? "disabled" : null,
            ]
                .filter(Boolean)
                .join(" ")}
            title={says}
        >
            <Icon name={icon} size={14} />
            <span className="pill-value">{shown ?? String(value)}</span>
            {pinned !== null && (
                <span className="pill-pinned" aria-hidden="true">
                    <Icon name="pinnedSelection" size={12} />
                </span>
            )}
            <span className="pill-mark" aria-hidden="true">
                <Icon name="picker" size={12} />
            </span>
            <select
                className="pill-list"
                aria-label={says}
                value={String(value)}
                disabled={disabled}
                onChange={(event) => {
                    // The pin's row is the one after the options; the separator is no option.
                    if (pin && event.target.selectedIndex === options.length) {
                        (atPin ? pin.onUnpin : pin.onPin)();
                        return;
                    }
                    const picked = options.find(
                        (option) => String(option.value) === event.target.value,
                    );
                    if (picked !== undefined) {
                        onPick(picked.value);
                    }
                }}
            >
                {options.map((option) => (
                    <option
                        key={String(option.value)}
                        value={String(option.value)}
                    >
                        {option.label}
                    </option>
                ))}
                {pin && <hr />}
                {pin && (
                    <option value={PIN_ROW} disabled={!set}>
                        {set ? pinRow : l10n.t("{0} - nothing picked", pinRow)}
                    </option>
                )}
            </select>
            {clear !== undefined && (
                <PillClear
                    label={
                        pinned !== null && pin
                            ? l10n.t("Back to the pin - {0}", pin.name)
                            : clear.label
                    }
                    set={value !== back}
                    restingReason={
                        pinned !== null && pin
                            ? l10n.t("{0} - at the pin", pin.name)
                            : undefined
                    }
                    pillDisabledReason={disabled ? disabledReason : undefined}
                    onClear={() => onPick(back ?? clear.resting)}
                />
            )}
        </div>
    );
}

/** The pin row's value: never read, since the row is told by its place, but never a real option's. */
const PIN_ROW = "pill-pin-row";

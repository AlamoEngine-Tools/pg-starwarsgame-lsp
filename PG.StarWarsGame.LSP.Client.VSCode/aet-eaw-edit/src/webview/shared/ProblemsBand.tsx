// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// A list of problems along the foot of an editor, with the tools of the Problems view: the count, a
// filter field holding the level filter, Collapse All and Close. Every editor that lists problems
// shows them here; an editor that knows which problems are in view adds that to the level filter, as
// the Problems view adds Show Active File Only.

import * as l10n from "@vscode/l10n";
import { type ReactNode, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Button, IconButton } from "./Button";
import { Icon, type Severity, SeverityMark } from "./Icon";
import { PartBoundary } from "./PartBoundary";
import { PortalMenuStyles } from "./PortalMenu";
import { type ProblemMenuItem, ProblemRows } from "./ProblemRows";
import {
    ALL_LEVELS,
    applyProblemFilter,
    groupByFile,
    type ListedProblem,
} from "./problemList";
import { ProblemsPanel } from "./ProblemsPanel";
import { MENU, useMenuDismiss } from "./useMenuDismiss";

/** An editor's own entry in the level filter: the story graph's problems in view. */
export interface ViewFilterItem {
    label: string;
    on: boolean;
    /** Off when it would hold nothing back; it says so in its label then. */
    enabled: boolean;
    onToggle: () => void;
}

export interface ProblemsBandProps {
    className: string;
    memoKey: string;
    defaultHeight: number;
    /** The heading, where the list is not called Problems: the encyclopedia's notes. */
    title?: string;
    onClose: () => void;
    /** The problems to list. */
    problems: readonly ListedProblem[];
    /** Every problem, where the editor's own filter holds some back before they reach the list. */
    total?: number;
    viewFilter?: ViewFilterItem;
    actions?: (problem: ListedProblem) => ReactNode;
    menu?: (problem: ListedProblem) => ProblemMenuItem[];
    /**
     * Why the last check could not run, and how to run it again. Drawn first, as a strip in the red
     * of the failed mark: a failed check is no list of problems, and an empty list would read as none.
     */
    failure?: { reason: string; onRetry: () => void } | null;
}

const LEVELS: { level: Severity; label: () => string }[] = [
    { level: "error", label: () => l10n.t("Show Errors") },
    { level: "warning", label: () => l10n.t("Show Warnings") },
    { level: "info", label: () => l10n.t("Show Infos") },
];

export function ProblemsBand(props: ProblemsBandProps): React.JSX.Element {
    const [text, setText] = useState("");
    const [levels, setLevels] = useState<ReadonlySet<Severity>>(ALL_LEVELS);
    const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
    const [menuAt, setMenuAt] = useState<{ left: number; top: number } | null>(
        null,
    );
    const button = useRef<HTMLButtonElement>(null);
    const menu = useRef<HTMLDivElement>(null);

    const shown = applyProblemFilter(props.problems, { text, levels });
    const total = props.total ?? props.problems.length;
    const files = groupByFile(props.problems).flatMap((group) =>
        group.file === null ? [] : [group.file.key],
    );
    const holding =
        levels.size < ALL_LEVELS.size || props.viewFilter?.on === true;
    const filtering = shown.length < total;

    useMenuDismiss(
        menuAt !== null,
        () => [menu.current, button.current],
        () => setMenuAt(null),
        MENU,
    );

    const toggleMenu = (): void => {
        if (menuAt !== null) {
            setMenuAt(null);
            return;
        }
        const box = button.current?.getBoundingClientRect();
        if (box) {
            setMenuAt({ left: box.left, top: box.bottom + 2 });
        }
    };

    const toggleLevel = (level: Severity): void => {
        setLevels((was) => {
            const next = new Set(was);
            if (next.has(level)) {
                next.delete(level);
            } else {
                next.add(level);
            }
            return next;
        });
    };

    const tools = (
        <>
            <div className="problem-filter">
                <input
                    type="text"
                    value={text}
                    placeholder={l10n.t("Filter (e.g. text, !exclude)")}
                    aria-label={l10n.t("Filter problems")}
                    onChange={(event) => setText(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === "Escape" && text !== "") {
                            setText("");
                            event.stopPropagation();
                        }
                    }}
                />
                {filtering && (
                    <span className="problem-filter-count">
                        {l10n.t("{0} of {1}", shown.length, total)}
                    </span>
                )}
                <IconButton
                    ref={button}
                    icon="filter"
                    title={l10n.t("Filter by level")}
                    className={holding ? "holding" : undefined}
                    expanded={menuAt !== null}
                    onClick={toggleMenu}
                />
            </div>
            <IconButton
                icon="collapseAll"
                title={l10n.t("Collapse All")}
                disabled={files.length === 0}
                disabledReason={l10n.t("Collapse All - no files to fold")}
                onClick={() => setCollapsed(new Set(files))}
            />
        </>
    );

    return (
        <ProblemsPanel
            className={props.className}
            memoKey={props.memoKey}
            defaultHeight={props.defaultHeight}
            title={props.title ?? l10n.t("Problems")}
            count={total}
            tools={tools}
            onClose={props.onClose}
        >
            <PortalMenuStyles />
            {props.failure && (
                <div className="check-failed" role="alert">
                    <SeverityMark
                        severity="error"
                        className="check-failed-mark"
                    />
                    <span className="check-failed-reason">
                        {l10n.t("The check failed: {0}", props.failure.reason)}
                    </span>
                    <Button compact onClick={props.failure.onRetry}>
                        {l10n.t("Try again")}
                    </Button>
                </div>
            )}
            <PartBoundary part="Problems">
                <ProblemRows
                    problems={shown}
                    collapsed={collapsed}
                    onToggleFile={(key) =>
                        setCollapsed((was) => {
                            const next = new Set(was);
                            if (next.has(key)) {
                                next.delete(key);
                            } else {
                                next.add(key);
                            }
                            return next;
                        })
                    }
                    actions={props.actions}
                    menu={props.menu}
                />
            </PartBoundary>
            {menuAt !== null &&
                createPortal(
                    <div
                        ref={menu}
                        className="portal-menu"
                        role="menu"
                        style={{ left: menuAt.left, top: menuAt.top }}
                    >
                        {LEVELS.map(({ level, label }) => (
                            <button
                                key={level}
                                type="button"
                                role="menuitemcheckbox"
                                aria-checked={levels.has(level)}
                                onClick={() => toggleLevel(level)}
                            >
                                <span className="menu-check">
                                    {levels.has(level) && (
                                        <Icon name="check" size={14} />
                                    )}
                                </span>
                                {label()}
                            </button>
                        ))}
                        {props.viewFilter !== undefined && (
                            <button
                                type="button"
                                role="menuitemcheckbox"
                                aria-checked={props.viewFilter.on}
                                disabled={!props.viewFilter.enabled}
                                onClick={props.viewFilter.onToggle}
                            >
                                <span className="menu-check">
                                    {props.viewFilter.on && (
                                        <Icon name="check" size={14} />
                                    )}
                                </span>
                                {props.viewFilter.label}
                            </button>
                        )}
                    </div>,
                    document.body,
                )}
        </ProblemsPanel>
    );
}

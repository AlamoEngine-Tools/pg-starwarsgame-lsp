// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The rows of a list of problems, as the Problems view draws them: a file row for each file with its
// count, folding the problems under it, and a row per problem - the mark, the message, then
// source(code) and the place, dim. A click selects a row and shows what it is about; the arrows walk
// the rows and Enter shows the selected one; the row's menu copies it. What a row holds is
// `ListedProblem`; how it reads is `problemList`.

import * as l10n from "@vscode/l10n";
import { Fragment, type ReactNode, useState } from "react";

import { Icon, SeverityMark } from "./Icon";
import {
    groupByFile,
    type ListedProblem,
    problemDetail,
    problemLine,
    problemTip,
} from "./problemList";
import { menuAction, RowMenuFrame } from "./RowMenu";

/** One of a row's own entries in its menu, after Copy and Copy Message. */
export interface ProblemMenuItem {
    label: string;
    run: () => void;
}

export interface ProblemRowsProps {
    problems: readonly ListedProblem[];
    /** The files whose problems are folded away, by key. */
    collapsed: ReadonlySet<string>;
    onToggleFile: (key: string) => void;
    /** A row's own actions, on the row pointed at and the row selected: the story graph's Open in XML. */
    actions?: (problem: ListedProblem) => ReactNode;
    /** A row's own menu entries. */
    menu?: (problem: ListedProblem) => ProblemMenuItem[];
}

/** A row's key in the page, apart from the rows of a table the list may sit under. */
const rowKey = (problem: ListedProblem): string => `problem:${problem.key}`;

export function ProblemRows(props: ProblemRowsProps): React.JSX.Element {
    const [selected, setSelected] = useState<string | null>(null);
    const [menu, setMenu] = useState<{
        x: number;
        y: number;
        problem: ListedProblem;
    } | null>(null);
    const groups = groupByFile(props.problems);
    const visible = groups.flatMap((group) =>
        group.file !== null && props.collapsed.has(group.file.key)
            ? []
            : group.problems,
    );

    const pick = (problem: ListedProblem): void => {
        setSelected(problem.key);
        problem.open?.();
    };

    const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
        const at = visible.findIndex((problem) => problem.key === selected);
        const step = (to: number): void => {
            const next = visible[Math.max(0, Math.min(visible.length - 1, to))];
            if (next !== undefined) {
                setSelected(next.key);
                document
                    .querySelector(
                        `[data-row-key="${CSS.escape(rowKey(next))}"]`,
                    )
                    ?.scrollIntoView({ block: "nearest" });
            }
            event.preventDefault();
        };
        switch (event.key) {
            case "ArrowDown":
                step(at + 1);
                break;
            case "ArrowUp":
                step(at < 0 ? visible.length - 1 : at - 1);
                break;
            case "Home":
                step(0);
                break;
            case "End":
                step(visible.length - 1);
                break;
            case "Enter":
                if (at >= 0) {
                    visible[at].open?.();
                    event.preventDefault();
                }
                break;
        }
    };

    const copy = (text: string): void => {
        void navigator.clipboard.writeText(text);
    };
    const close = (): void => setMenu(null);

    return (
        <div
            className="problem-list"
            role="tree"
            aria-label={l10n.t("Problems")}
            tabIndex={0}
            onKeyDown={onKeyDown}
        >
            {groups.map((group) => {
                const folded =
                    group.file !== null && props.collapsed.has(group.file.key);
                return (
                    <Fragment key={group.file?.key ?? ""}>
                        {group.file !== null && (
                            <div
                                className="problem-file"
                                role="treeitem"
                                aria-expanded={!folded}
                                title={`${group.file.dir}/${group.file.name}`}
                                onClick={() =>
                                    props.onToggleFile(group.file!.key)
                                }
                            >
                                <Icon
                                    name={folded ? "collapsed" : "expanded"}
                                    size={14}
                                />
                                <Icon name="file" size={14} />
                                <span className="problem-file-name">
                                    {group.file.name}
                                </span>
                                <span className="problem-file-dir">
                                    {group.file.dir}
                                </span>
                                <span className="panel-count">
                                    {group.problems.length}
                                </span>
                            </div>
                        )}
                        {!folded &&
                            group.problems.map((problem) => {
                                const detail = problemDetail(problem);
                                return (
                                    <div
                                        key={problem.key}
                                        className={[
                                            "problem-row",
                                            group.file !== null
                                                ? "in-file"
                                                : null,
                                            problem.open !== null
                                                ? "clickable"
                                                : null,
                                            selected === problem.key
                                                ? "selected"
                                                : null,
                                        ]
                                            .filter(Boolean)
                                            .join(" ")}
                                        role="treeitem"
                                        aria-selected={selected === problem.key}
                                        data-row-key={rowKey(problem)}
                                        title={problemTip(problem)}
                                        onClick={() => pick(problem)}
                                        onContextMenu={(event) => {
                                            event.preventDefault();
                                            setSelected(problem.key);
                                            setMenu({
                                                x: event.clientX,
                                                y: event.clientY,
                                                problem,
                                            });
                                        }}
                                    >
                                        <SeverityMark
                                            severity={problem.level}
                                            className={`sev-${problem.level}`}
                                        />
                                        <span className="problem-msg">
                                            {problem.message}
                                        </span>
                                        {detail !== "" && (
                                            <span className="problem-detail">
                                                {detail}
                                            </span>
                                        )}
                                        {problem.place !== null && (
                                            <span className="problem-place">
                                                [{problem.place}]
                                            </span>
                                        )}
                                        {props.actions !== undefined && (
                                            <span
                                                className="problem-actions"
                                                onClick={(event) =>
                                                    event.stopPropagation()
                                                }
                                            >
                                                {props.actions(problem)}
                                            </span>
                                        )}
                                    </div>
                                );
                            })}
                    </Fragment>
                );
            })}

            {menu !== null && (
                <RowMenuFrame
                    x={menu.x}
                    y={menu.y}
                    anchorKey={rowKey(menu.problem)}
                    onClose={close}
                    focusFirst
                >
                    <button
                        type="button"
                        role="menuitem"
                        onClick={menuAction(
                            () => copy(problemLine(menu.problem)),
                            close,
                        )}
                    >
                        {l10n.t("Copy")}
                    </button>
                    <button
                        type="button"
                        role="menuitem"
                        onClick={menuAction(
                            () => copy(menu.problem.message),
                            close,
                        )}
                    >
                        {l10n.t("Copy Message")}
                    </button>
                    {(props.menu?.(menu.problem) ?? []).map((item, index) => (
                        <Fragment key={item.label}>
                            {index === 0 && <div className="sep" />}
                            <button
                                type="button"
                                role="menuitem"
                                onClick={menuAction(item.run, close)}
                            >
                                {item.label}
                            </button>
                        </Fragment>
                    ))}
                </RowMenuFrame>
            )}
        </div>
    );
}

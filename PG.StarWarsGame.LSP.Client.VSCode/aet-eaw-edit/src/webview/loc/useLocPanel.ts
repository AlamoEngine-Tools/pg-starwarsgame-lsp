// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The half of a localisation editor that is the same whatever the file holds: talking to the panel,
// holding the staged queue, knowing whether the last Validate still describes what is staged, and
// the view both grids share - the search, the columns, the text below the file and the problems.
//
// Generic over the command type, because that is precisely what differs between the two editors -
// translations address entries by key, credits address rows by position - and nothing else here
// cares which.

import * as l10n from "@vscode/l10n";
import { useCallback, useEffect, useMemo, useState } from "react";

import { LocProblemDto } from "../../protocol";
import type {
    LocalisationEditorToHost,
    LocalisationEditorToWebview,
} from "../../protocol/panels/localisationEditor";
import { buildRowFilter, type FilterMode } from "../locFilter";
import { loadDialogGeometry } from "../shared/dialogGeometryStore";
import { LocRow } from "../loc/locRow";
import {
    FILTER_DEBOUNCE_MS,
    useDebounced,
    VALIDATE_DEBOUNCE_MS,
} from "../shared/useDebounced";
import { type PinnedPick, usePinnedPick } from "../shared/viewPins";
import { type BaselineRow, toBaselineRows } from "../translationInherited";
import { useLocChannel } from "./locChannel";
import { cellValue } from "./gridStaging";
import { ALL_FIELDS } from "./LocSearchPlate";
import { type CellFinding, findingsByCell, severityByRow } from "./rowSeverity";
import { type LocColumns, useLocColumns } from "./useLocColumns";
import { checkVerdict } from "./validateState";

import { initPanelLayout } from "../shared/panelLayoutBridge";
import { transport, vscodeApi } from "../shared/vscodeApi";
import { requestDiscard } from "../shared/discardRequest";
import { useChannelMessages } from "../shared/channelMessages";

// Reads the dock and drawer sizes the host seeded into the page, and reports
// every drag back to it. Must run before anything measures itself.
initPanelLayout(vscodeApi);

/**
 * A validation finding, in the editors' own vocabulary.
 *
 * The union of what the two validators report - see LocProblemDto in ../../protocol for why every
 * locator on it is optional. Aliased rather than re-declared so the ~15 call sites in this folder
 * keep reading in grid terms.
 */
export type LocProblem = LocProblemDto;

export type ValidationState =
    "unvalidated" | "failed" | "ok" | "info" | "warning" | "error";

/** What the panel sends this webview; an editor sees the messages the shared hook leaves to it. */
export type LocPanelMessage = LocalisationEditorToWebview;

export interface LocPanel<C> {
    rows: LocRow[];
    setRows: React.Dispatch<React.SetStateAction<LocRow[]>>;
    languages: string[];
    /**
     * Adds a language column locally, alongside staging the command.
     *
     * The staged rows gain their empty cell from applyStaged, but the column list comes from the
     * server and would not catch up until the next read - so the column the user just asked for
     * would not appear until after Save, which looks exactly like the button doing nothing.
     */
    setLanguages: React.Dispatch<React.SetStateAction<string[]>>;
    ordered: boolean;
    category: string;
    /** Whether this file's format can hold more than one language. The server decides; see
     *  LocalisationDocumentEditor.SupportsMultipleLanguages. */
    canAddLanguage: boolean;
    /** Shown alone at first, when the tab was opened on one language of a set. */
    focusLanguage: string | null;
    /** Adding a language here means creating a sibling file, not a column. */
    addLanguageCreatesFile: boolean;
    /** Why the file is shown and not edited, or null when it is edited - see ./readOnly. */
    readOnlyReason: string | null;
    /** The languages the engine officially supports - the only ones worth adding. */
    supportedLanguages: string[];
    error: string | null;
    loaded: boolean;

    queue: C[];
    problems: LocProblem[];
    validation: ValidationState;
    /** Why the last check could not run, while that is the verdict; null otherwise. */
    checkFailure: string | null;

    /** Applies a command locally and adds it to the queue. Nothing reaches disk before Save. */
    stage: (command: C) => void;
    save: () => void;
    /** Drops what is staged, once the reader has agreed, and reads the file again. */
    discard: () => void;
    validate: () => void;
    post: (message: LocalisationEditorToHost<unknown>) => void;

    // The view both grids share.

    /** The search as typed; `rowFilter` applies it once typing settles. */
    filter: string;
    setFilter: (filter: string) => void;
    mode: FilterMode;
    setMode: (mode: FilterMode) => void;
    /** Which column the search reads: where the project's pin says, where the file has that column. */
    scope: PinnedPick;
    rowFilter: ReturnType<typeof buildRowFilter>;
    /** What the layers below the file say, which a grid compares it with and fills it from. */
    baseline: BaselineRow[];
    /** Which language columns are shown. Hiding the column the search reads widens the search. */
    columns: LocColumns;
    /** Whether the problems list is open: a new result, or a failed check, opens it. */
    problemsOpen: boolean;
    setProblemsOpen: (open: boolean) => void;
    /** Why the last check could not run, and how to run it again, for the problems list. */
    problemsFailure: { reason: string; onRetry: () => void } | null;
    /** The worst level reported against each row, by its index. */
    rowSeverities: Map<number, string>;
    /** What each cell is squiggled with, by row index and language; null is the key. */
    cellFindings: Map<number, Map<string | null, CellFinding>>;
}

export function useLocPanel<C>(options: {
    /** Materialises a staged command locally, so an edit shows the moment it is made. */
    applyStaged: (rows: LocRow[], command: C) => LocRow[];
    /** Folds a queue down before it is sent. */
    coalesce: (queue: C[]) => C[];
    /** Called when a different file arrives, so the editor can drop its own per-file state. */
    onFileLoaded?: () => void;
    /** Messages this editor understands and the shared protocol does not. */
    onMessage?: (message: LocPanelMessage) => void;
    /** The pin that holds which column this editor's search reads. */
    searchPin: string;
    /**
     * Whether a tab can be opened on one language of its set, which is then shown alone. A text set
     * can; credits never are, since their rows are addressed by position and so cannot be merged
     * by key.
     */
    showsFocusLanguage: boolean;
}): LocPanel<C> {
    const channel = useLocChannel();
    const post = channel.post;
    const [rows, setRows] = useState<LocRow[]>([]);
    const [languages, setLanguages] = useState<string[]>([]);
    const [ordered, setOrdered] = useState(false);
    const [category, setCategory] = useState("text");
    const [canAddLanguage, setCanAddLanguage] = useState(false);
    const [focusLanguage, setFocusLanguage] = useState<string | null>(null);
    const [addLanguageCreatesFile, setAddLanguageCreatesFile] = useState(false);
    const [readOnlyReason, setReadOnlyReason] = useState<string | null>(null);
    const [supportedLanguages, setSupportedLanguages] = useState<string[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [loaded, setLoaded] = useState(false);

    const [queue, setQueue] = useState<C[]>([]);
    const [problems, setProblems] = useState<LocProblem[]>([]);
    const [validation, setValidation] =
        useState<ValidationState>("unvalidated");
    const [checkFailure, setCheckFailure] = useState<string | null>(null);

    const [filter, setFilter] = useState("");
    // What the box shows is immediate; what the grid applies waits for typing to settle.
    const appliedFilter = useDebounced(filter, FILTER_DEBOUNCE_MS);
    const [mode, setMode] = useState<FilterMode>("text");
    const [baseline, setBaseline] = useState<BaselineRow[]>([]);
    // View only. A hidden column is still edited by every command and still written on save - a
    // wide file is simply easier to read a few languages at a time. Null means "not chosen", in
    // which case the languages the file says nothing in are hidden; a choice stands once made.
    const [hiddenLanguages, setHiddenLanguages] = useState<Set<string> | null>(
        null,
    );
    const [problemsOpen, setProblemsOpen] = useState(false);

    const { onFileLoaded, onMessage } = options;

    useChannelMessages<LocPanelMessage>(channel, (msg) => {
        switch (msg.type) {
            case "rows":
                setRows(msg.rows);
                setLanguages(msg.languages);
                setOrdered(msg.ordered);
                setCategory(msg.category);
                setCanAddLanguage(msg.canAddLanguage === true);
                setFocusLanguage(msg.focusLanguage ?? null);
                setAddLanguageCreatesFile(msg.addLanguageCreatesFile === true);
                setReadOnlyReason(msg.readOnlyReason ?? null);
                setSupportedLanguages(msg.supportedLanguages ?? []);
                // Seeded here rather than on a message of its own: it arrives with the file,
                // before any dialog can be opened, which is the only ordering that matters.
                loadDialogGeometry(msg.dialogGeometry, (id, geometry) =>
                    post({ type: "saveDialogGeometry", id, geometry }),
                );
                setQueue([]);
                setProblems([]);
                setValidation("unvalidated");
                setCheckFailure(null);
                setError(null);
                setLoaded(true);
                // A different file has a different text below it and other columns, so neither may
                // linger and decide what this one shows.
                setBaseline([]);
                setHiddenLanguages(null);
                onFileLoaded?.();
                post({ type: "requestBaseline" });
                // Validate what just arrived, with nothing staged. A file can already have
                // problems - a duplicate key it was saved with - and they are worth knowing
                // about before an edit is made rather than only after one. This also means the
                // indicator says something true from the moment the file opens, instead of
                // sitting inert until it is clicked.
                post({ type: "validateBatch", commands: [] });
                break;

            case "problems": {
                // The tag reads out the highest level reported - see worstSeverity, which is the
                // rule the story graph editor's Validate button uses too - or that the check
                // failed, which is no verdict on the file.
                const verdict = checkVerdict(msg.problems ?? [], msg.error);
                setProblems(msg.problems ?? []);
                setValidation(verdict.validation);
                setCheckFailure(verdict.failure);
                break;
            }

            case "saveResult":
                if (msg.success) {
                    setQueue([]);
                    setProblems([]);
                    setValidation("unvalidated");
                    setCheckFailure(null);
                    post({ type: "fetch" });
                }
                break;

            // The tab was re-aimed at one language of its set, or back at all of them.
            case "focusLanguage":
                setFocusLanguage(msg.language ?? null);
                // Re-aimed at another language of its set: columns hidden by hand go, so the new
                // focus decides what is shown rather than a choice made about a different view.
                setHiddenLanguages(null);
                break;

            case "baselineRows":
                setBaseline(toBaselineRows(msg.entries ?? []));
                break;

            case "invalidate":
                // Only re-read when nothing is staged: reloading over unsaved edits would
                // discard work still on screen. A dirty tab keeps what it has until Save.
                if (!msg.dirty) {
                    post({ type: "fetch" });
                }
                break;

            case "error":
                setError(msg.message);
                setLoaded(true);
                break;

            default:
                onMessage?.(msg);
                break;
        }
    });
    useEffect(() => {
        post({ type: "ready" });
    }, [post]);

    // The panel mirrors the queue so it can offer to save if the tab is closed while dirty.
    useEffect(() => {
        post({ type: "pendingSync", commands: queue });
    }, [post, queue]);

    const { applyStaged, coalesce } = options;

    /**
     * Re-checks the file as staged edits settle.
     *
     * A batch is applied all or nothing, so a single bad change refuses the save and takes every
     * other change with it. Checking only on demand meant that was discovered at Save - by which
     * point the offending edit could be two hundred edits back, with no indication which one it
     * was. Now the problem appears against the row that caused it, while it is still the thing on
     * screen.
     */
    const settledQueue = useDebounced(queue, VALIDATE_DEBOUNCE_MS);
    useEffect(() => {
        if (settledQueue.length === 0) {
            return;
        }
        post({
            type: "validateBatch",
            commands: coalesce(settledQueue),
        });
    }, [post, settledQueue, coalesce]);

    const stage = useCallback(
        (command: C) => {
            // The controls of a file that is not edited are disabled; this holds whatever reaches
            // here by another way, so nothing is ever staged against such a file.
            if (readOnlyReason !== null) {
                return;
            }

            setRows((current) => applyStaged(current, command));
            setQueue((current) => [...current, command]);
            // Any edit invalidates the last Validate result - it described a different document.
            setValidation("unvalidated");
            setCheckFailure(null);
            setProblems([]);
        },
        [applyStaged, readOnlyReason],
    );

    const save = useCallback(() => {
        post({ type: "saveBatch", commands: coalesce(queue) });
    }, [post, queue, coalesce]);

    // Drops what is staged: the file is read again, which clears the queue with the rows it brings.
    // The host is told why, or it would not send an unchanged file a second time.
    const discard = useCallback(() => {
        void requestDiscard(transport, queue.length).then((confirmed) => {
            if (confirmed) {
                post({ type: "fetch", discarded: true });
            }
        });
    }, [post, queue]);

    const validate = useCallback(() => {
        post({
            type: "validateBatch",
            commands: coalesce(queue),
        });
    }, [post, queue, coalesce]);

    // A fresh result opens the list; closing it is a decision about that result, not a standing
    // preference to never see the next one. A check that failed says so there.
    useEffect(() => {
        if (problems.length > 0 || checkFailure !== null) {
            setProblemsOpen(true);
        }
    }, [problems, checkFailure]);

    const scope = usePinnedPick(
        options.searchPin,
        l10n.t("Search in"),
        ALL_FIELDS,
        (value) => value === "key" || languages.includes(value),
    );
    // Compiled once per filter change rather than once per row: it is the same pattern for every
    // row, and rebuilding it 19,000 times a keystroke is what made typing stall.
    const rowFilter = useMemo(
        () => buildRowFilter(appliedFilter, mode, scope.value),
        [appliedFilter, mode, scope.value],
    );

    // Hiding the column the search reads would leave the grid filtered by something no longer on
    // screen - the results would look arbitrary - so the search goes back to every field.
    const { value: scoped, pick: pickScope } = scope;
    const onColumnHidden = useCallback(
        (language: string) => {
            if (scoped === language) {
                pickScope(ALL_FIELDS);
            }
        },
        [scoped, pickScope],
    );
    const columns = useLocColumns({
        rows,
        languages,
        hiddenLanguages,
        setHiddenLanguages,
        focusLanguage: options.showsFocusLanguage ? focusLanguage : null,
        onHidden: onColumnHidden,
    });

    // Built from the whole row set, not the visible slice: a row scrolled out of view is still the
    // row a finding is about. Keyed by index, so the grid looks each up per row.
    const rowSeverities = useMemo(
        () => severityByRow(problems, rows),
        [problems, rows],
    );
    const cellFindings = useMemo(
        () =>
            findingsByCell(
                problems,
                rows,
                (row, language) => cellValue(row, language) === "",
            ),
        [problems, rows],
    );

    return {
        rows,
        setRows,
        languages,
        setLanguages,
        ordered,
        category,
        canAddLanguage,
        focusLanguage,
        addLanguageCreatesFile,
        readOnlyReason,
        supportedLanguages,
        error,
        loaded,
        queue,
        problems,
        validation,
        checkFailure,
        stage,
        save,
        discard,
        validate,
        post,
        filter,
        setFilter,
        mode,
        setMode,
        scope,
        rowFilter,
        baseline,
        columns,
        problemsOpen,
        setProblemsOpen,
        problemsFailure:
            checkFailure === null
                ? null
                : { reason: checkFailure, onRetry: validate },
        rowSeverities,
        cellFindings,
    };
}

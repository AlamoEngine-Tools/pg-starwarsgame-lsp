// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The translation editor: a lookup table of keys by language.
//
// Everything is addressed by key, because that is what the file is - the order rows sit in carries
// no meaning the user can see, which is also why the grid can be sorted freely and why adding an
// entry never asks where to put it.

import "./shared/l10nSetup";
import * as l10n from "@vscode/l10n";
import { useCallback, useEffect, useMemo, useState } from "react";

import { BaselineSuggestion, suggestBaselineKeys } from "./baselineSuggestions";
import { CellInput } from "./loc/LocCells";
import { menuAction, RowMenuFrame } from "./shared/RowMenu";
import { gridFooterLabel } from "./loc/gridFooter";
import type { ConvertibleFormat } from "../shared/localisationFormats";
import { LocFileActions } from "./loc/LocFileActions";
import { emptyCellCount, languageCopyValues } from "./loc/languageCopy";
import { languageFillValues } from "./loc/languageFill";
import { LocColumnMenu } from "./loc/LocColumnMenu";
import { LocPageToolbar } from "./loc/LocPageToolbar";
import { useLocColumns } from "./loc/useLocColumns";
import { LocGridMessage, LocGridShell } from "./loc/LocGridShell";
import { EditMenuItem } from "./loc/readOnly";
import {
    ALL_FIELDS,
    LocSearchPlate,
    TRANSLATIONS_SEARCH_IN_PIN,
} from "./loc/LocSearchPlate";
import { usePinnedPick } from "./shared/viewPins";
import { LocProblemsBar } from "./loc/LocProblemsBar";
import { LocRow } from "./loc/locRow";
import { findingsByCell, severityByRow } from "./loc/rowSeverity";
import { levelTip } from "./shared/problemList";
import { problemLook } from "./shared/problemLook";
import { FILTER_DEBOUNCE_MS, useDebounced } from "./shared/useDebounced";
import { useLocChannel } from "./loc/locChannel";
import { LocPanelMessage, LocProblem, useLocPanel } from "./loc/useLocPanel";
import { DIALOG_IDS } from "./shared/dialogGeometryStore";
import { ResizeHandles } from "./shared/ResizeHandles";
import { useMovableDialog } from "./shared/useMovableDialog";
import { buildRowFilter, FilterMode } from "./locFilter";
import {
    BaselineRow,
    baselineValuesFor,
    findInheritedKeys,
    hideInherited,
    toBaselineRows,
} from "./translationInherited";
import {
    blankDraft,
    draftToCommandValues,
    NewRowDraft,
    normaliseKey,
    validateNewKey,
} from "./translationNewRow";
import {
    applyStaged,
    coalesce,
    TranslationCommand,
} from "./translationStaging";
import { sortRows } from "./translationView";
import type { DataColumn } from "./shared/DataTable";
import { SortState } from "./shared/tableSort";
import { Button, IconButton } from "./shared/Button";
import { Field } from "./shared/Field";
import { Icon, SeverityMark } from "./shared/Icon";

/** The key column, as the sort names it. */
const KEY_COLUMN = "key";

/** A row as the table names it: by its place in the file, since a file may hold one key twice. */
const rowIndexKey = (row: LocRow): string => String(row.index);

/**
 * The translation grid: a localisation file, or a set of language siblings, as one table addressed
 * by key (#384).
 */
export function TranslationEditor(): React.JSX.Element {
    const { post } = useLocChannel();
    const [filter, setFilter] = useState("");
    // What the box shows is immediate; what the grid applies waits for typing to settle.
    const appliedFilter = useDebounced(filter, FILTER_DEBOUNCE_MS);
    const [mode, setMode] = useState<FilterMode>("text");
    // View order only. Null is the order the file has on disk.
    const [sort, setSort] = useState<SortState | null>(null);
    // What the layers below this file already say. Entries merely repeating it are hidden by
    // default: a mod's text file is largely a copy of the game's, and the point is what it changes.
    const [baseline, setBaseline] = useState<BaselineRow[]>([]);
    const [showInherited, setShowInherited] = useState(false);
    // View only. A hidden column is still edited by every command and still written on save - a
    // wide file is simply easier to read a few languages at a time.
    //
    // Null means "the user has not chosen", in which case the languages the file says nothing in
    // are hidden. Once they touch the picker their choice is explicit and stands, including for a
    // language they have just added and not yet written anything in.
    const [hiddenLanguages, setHiddenLanguages] = useState<Set<string> | null>(
        null,
    );
    // Open when adding an entry. The key is validated before the row exists, so there is never a
    // blank half-row in the grid waiting to be filled in.
    const [adding, setAdding] = useState(false);
    const [selected, setSelected] = useState<string | null>(null);
    // Set by an add; consumed once the entry exists so it can be scrolled to and focused.
    const [pendingFocus, setPendingFocus] = useState<number | null>(null);
    const [menu, setMenu] = useState<{
        x: number;
        y: number;
        key: string;
        index: number;
    } | null>(null);
    const [problemsOpen, setProblemsOpen] = useState(false);

    // A different file has a different baseline and a different order, so neither may linger and
    // decide what this one hides or how it is sorted.
    const onFileLoaded = useCallback(() => {
        setSort(null);
        setHiddenLanguages(null);
        setBaseline([]);
        setShowInherited(false);
        setSelected(null);
        post({ type: "requestBaseline" });
    }, [post]);

    const onMessage = useCallback((msg: LocPanelMessage) => {
        if (msg.type === "baselineRows") {
            setBaseline(toBaselineRows(msg.entries ?? []));
        }
    }, []);

    // Re-aiming the tab at another language of its set drops any by-hand column choices, so the new
    // focus decides what is shown rather than a choice made about a different view of the set.
    const onFocusLanguageChanged = useCallback(
        () => setHiddenLanguages(null),
        [],
    );

    const panel = useLocPanel<TranslationCommand>({
        applyStaged,
        coalesce,
        onFileLoaded,
        onFocusLanguageChanged,
        onMessage,
    });

    const {
        rows,
        languages,
        setLanguages,
        canAddLanguage,
        addLanguageCreatesFile,
        focusLanguage,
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
    } = panel;

    // Which column the search reads: where the project's pin says, where this file has that column.
    const scopePick = usePinnedPick(
        TRANSLATIONS_SEARCH_IN_PIN,
        l10n.t("Search in"),
        ALL_FIELDS,
        (value) => value === "key" || languages.includes(value),
    );
    const scope = scopePick.value;
    const pickScope = scopePick.pick;

    /** Adds a fully formed entry from the dialog. Position is never asked for. */
    const addEntry = useCallback(
        (draft: NewRowDraft) => {
            const key = normaliseKey(draft.key);
            stage({
                kind: "addEntry",
                key,
                values: draftToCommandValues(draft),
            });

            // The new entry carries real content, but a filter or sort would still decide where - or
            // whether - it appears. Both are dropped so it is simply there, at the end, in view.
            setFilter("");
            setSort(null);
            setSelected(key);
            setPendingFocus(rows.length);
            setAdding(false);
        },
        [rows.length, stage],
    );

    const deleteEntry = useCallback(
        (key: string) => {
            stage({ kind: "deleteEntry", key });
            setSelected((current) => (current === key ? null : current));
        },
        [stage],
    );

    /**
     * Puts an entry back to what the layer below it says, staged like any other edit so it is
     * undone by discarding rather than by a second round of typing.
     */
    const resetEntry = useCallback(
        (key: string) => {
            const values = baselineValuesFor(key, baseline, languages);
            if (values === null) {
                return;
            }

            // The reset makes this entry inherited, so with inherited entries hidden it would drop off
            // screen the instant it was clicked - indistinguishable from the Delete directly beneath it
            // in the same menu. Showing them keeps it in place, dimmed, which is the actual result.
            setShowInherited(true);

            for (const value of values) {
                stage({
                    kind: "setValue",
                    key,
                    language: value.language,
                    value: value.value,
                });
            }
        },
        [baseline, languages, stage],
    );

    /** Entries identical to what a lower layer already provides. */
    const inherited = useMemo(
        () => findInheritedKeys(rows, baseline, languages),
        [rows, baseline, languages],
    );

    // Compiled once per filter change rather than once per row: this is the same pattern for every
    // row, and rebuilding it 19,000 times a keystroke is what made typing here stall.
    const rowFilter = useMemo(
        () => buildRowFilter(appliedFilter, mode, scope),
        [appliedFilter, mode, scope],
    );

    // Hide inherited, then filter, then order. All three are projections over the staged rows;
    // edits address entries by key, so none of them can move an edit onto the wrong entry.
    const visible = useMemo(
        () =>
            sortRows(
                hideInherited(rows, inherited, showInherited).filter(
                    rowFilter.test,
                ),
                sort,
            ),
        [rows, inherited, showInherited, rowFilter, sort],
    );

    // The editor selects an entry by its key; the table marks the row it draws it as.
    const selectedRowKey = useMemo(() => {
        if (selected === null) {
            return null;
        }
        const row = visible.find((candidate) => candidate.key === selected);
        return row === undefined ? null : rowIndexKey(row);
    }, [selected, visible]);

    // Built from the whole row set, not the visible slice: a row scrolled out of view is still the
    // row a finding is about, and the map is keyed by index so the grid can look it up per row.
    const rowSeverities = useMemo(
        () => severityByRow(problems, rows),
        [problems, rows],
    );
    // What each cell is squiggled with: the worst finding against it, by row and language.
    const cellFindings = useMemo(
        () =>
            findingsByCell(
                problems,
                rows,
                (row, language) => valueOf(row, language) === "",
            ),
        [problems, rows],
    );

    const problemKeys = useMemo(() => {
        const byKey = new Map<string, LocProblem>();
        for (const problem of problems) {
            if (problem.key) {
                byKey.set(problem.key, problem);
            }
        }
        return byKey;
    }, [problems]);

    // A fresh validation result reopens the bar; closing it is a decision about that result, not a
    // standing preference to never see the next one. A check that failed says so there.
    useEffect(() => {
        if (problems.length > 0 || checkFailure !== null) {
            setProblemsOpen(true);
        }
    }, [problems, checkFailure]);

    /**
     * Takes the user to the entry a problem names.
     *
     * The entry may be hidden by the filter, or by inherited entries being hidden - jumping to
     * something that is not on screen would do nothing visible, so whatever is concealing it is
     * lifted first.
     */
    const jumpToProblem = useCallback(
        (problem: LocProblem) => {
            if (!problem.key) {
                return null;
            }
            const target = rows.find((row) => row.key === problem.key);
            if (target === undefined) {
                return null;
            }

            return () => {
                setFilter("");
                if (inherited.has(target.key)) {
                    setShowInherited(true);
                }
                setSelected(target.key);
                setPendingFocus(target.index);
            };
        },
        [rows, inherited],
    );

    // Hiding the column the search is scoped to would leave the grid filtered by something the
    // user can no longer see - the results would look arbitrary - so the scope goes back to
    // everything.
    const onColumnHidden = useCallback(
        (language: string) => {
            if (scope === language) {
                pickScope(ALL_FIELDS);
            }
        },
        [scope, pickScope],
    );

    const { hidden, shownLanguages, toggleLanguage, materialise } =
        useLocColumns({
            rows,
            languages,
            hiddenLanguages,
            setHiddenLanguages,
            focusLanguage,
            onHidden: onColumnHidden,
        });

    if (error) {
        return <LocGridMessage>{error}</LocGridMessage>;
    }
    if (!loaded) {
        return <LocGridMessage>{l10n.t("Loading...")}</LocGridMessage>;
    }

    // Two things can hold rows back here, and the footer says how many are doing so.
    const activeFilters =
        (filter.trim().length > 0 ? 1 : 0) +
        (!showInherited && inherited.size > 0 ? 1 : 0);

    const overlays = (
        <>
            {menu && (
                <TranslationRowMenu
                    x={menu.x}
                    y={menu.y}
                    index={menu.index}
                    onClose={() => setMenu(null)}
                    onAdd={() => setAdding(true)}
                    // Empty when the click missed every row, which is the only way into an empty
                    // file - there is nothing to delete or reset there.
                    onDelete={
                        menu.key === "" ? null : () => deleteEntry(menu.key)
                    }
                    onReset={
                        menu.key !== "" &&
                        baselineValuesFor(menu.key, baseline, languages) !==
                            null &&
                        !inherited.has(menu.key)
                            ? () => resetEntry(menu.key)
                            : null
                    }
                />
            )}
            {adding && (
                <AddTranslationDialog
                    languages={languages}
                    existingKeys={rows.map((row) => row.key)}
                    baseline={baseline}
                    onCancel={() => setAdding(false)}
                    onAdd={addEntry}
                />
            )}
        </>
    );

    // The key, then a column per language on screen. Every one sorts: sorting a language puts the
    // untranslated entries together, which is the quickest way to see what is still missing.
    const tableColumns: DataColumn<LocRow>[] = [
        {
            key: KEY_COLUMN,
            label: l10n.t("Key"),
            // Wide enough to read a key in, however many languages stand beside it.
            width: 260,
            cell: (row) => (
                <CellInput
                    value={row.key}
                    finding={cellFindings.get(row.index)?.get(null)}
                    onCommit={(next) =>
                        stage({ kind: "renameKey", key: row.key, newKey: next })
                    }
                />
            ),
        },
        ...shownLanguages.map((language): DataColumn<LocRow> => ({
            key: language,
            label: language,
            minWidth: 160,
            cell: (row) => (
                <CellInput
                    value={valueOf(row, language)}
                    finding={cellFindings.get(row.index)?.get(language)}
                    onCommit={(next) =>
                        stage({
                            kind: "setValue",
                            key: row.key,
                            language,
                            value: next,
                        })
                    }
                />
            ),
        })),
    ];

    // What the page does to its file as a whole. The translation grid lists nothing beside its
    // table, so it has no dock: these stand in the page toolbar.
    const fileActions = (
        <>
            <LocFileActions
                languages={languages}
                canAddLanguage={canAddLanguage}
                addLanguageCreatesFile={addLanguageCreatesFile}
                supportedLanguages={supportedLanguages}
                rowCount={rows.length}
                baselineFillCount={(language) =>
                    languageFillValues(language, rows, baseline).length
                }
                emptyCellCount={(language) => emptyCellCount(language, rows)}
                onAddLanguage={(language, fillFromBaseline) => {
                    // A single-language format cannot take a column - the language goes in a new
                    // file beside this one, which the host has to create because it is not an edit
                    // to this document and cannot be staged with the rest of the batch.
                    if (addLanguageCreatesFile) {
                        post({ type: "addLanguageFile", language });
                        return;
                    }

                    stage({ kind: "addLanguage", language });
                    setLanguages((current) => [...current, language]);
                    // Explicit from here on, so the column just added is not hidden for being empty.
                    materialise();

                    // Staged as ordinary edits, so the filled text is visible in the grid before it
                    // is saved and is discarded with everything else if the tab is abandoned.
                    if (fillFromBaseline) {
                        const filled = languageFillValues(
                            language,
                            rows,
                            baseline,
                        );

                        // Filling from the baseline makes those entries match the layer below in
                        // every language - which is the definition of inherited, so with inherited
                        // entries hidden they would drop off screen the moment the column arrived.
                        // Adding a language must not look like losing most of the file.
                        if (filled.length > 0) {
                            setShowInherited(true);
                        }

                        for (const value of filled) {
                            stage({
                                kind: "setValue",
                                key: value.key,
                                language,
                                value: value.value,
                            });
                        }
                    }
                }}
                copyLanguageCount={(from, to) =>
                    languageCopyValues(from, to, rows).length
                }
                onCopyLanguage={(from, to) => {
                    for (const copied of languageCopyValues(from, to, rows)) {
                        stage({
                            kind: "setValue",
                            key: copied.key,
                            language: to,
                            value: copied.value,
                        });
                    }
                }}
                onFillFromBaseline={(language) => {
                    const filled = languageFillValues(language, rows, baseline);
                    // Same reason as the add-language fill: these entries now match the layer below
                    // in every language, so hiding inherited entries would make them vanish as they
                    // arrive.
                    if (filled.length > 0) {
                        setShowInherited(true);
                    }
                    for (const value of filled) {
                        stage({
                            kind: "setValue",
                            key: value.key,
                            language,
                            value: value.value,
                        });
                    }
                }}
                onConvertFormat={(format: ConvertibleFormat) =>
                    post({ type: "convertFormat", targetFormat: format })
                }
                onExportDat={() => post({ type: "exportDat" })}
            />
        </>
    );

    const toolbar = (
        <LocPageToolbar
            queue={queue}
            problems={problems}
            validation={validation}
            onSave={save}
            onDiscard={discard}
            onValidate={validate}
            actions={fileActions}
        />
    );

    const searchPlate = (
        <LocSearchPlate
            memoKey="localisation.searchPlate"
            filter={filter}
            onFilter={setFilter}
            mode={mode}
            onMode={setMode}
            scope={scope}
            resting={scopePick.resting}
            pin={scopePick.pin}
            onScope={scopePick.pick}
            languages={languages}
            error={rowFilter.error}
            placeholders={PLACEHOLDERS}
            keyScopeLabel={l10n.t("Key only")}
            toggled={!showInherited && inherited.size > 0}
            onResetToggles={() => setShowInherited(true)}
        >
            {/* A quick filter, beside the magnifier. Pressed is where it rests: the entries that only
                repeat their parent are hidden, which is the filter, so the reset lets it go and shows
                them. The count is how many it hides. With none to hide it has nothing to do. */}
            <IconButton
                icon="layerAbove"
                className={
                    !showInherited && inherited.size > 0 ? "active" : undefined
                }
                pressed={!showInherited && inherited.size > 0}
                disabled={inherited.size === 0}
                disabledReason={l10n.t("No identical parent translations")}
                title={l10n.t("Hide identical parent translations")}
                badge={
                    inherited.size > 0 ? (
                        <span className="search-plate-count">
                            {inherited.size}
                        </span>
                    ) : undefined
                }
                onClick={() => setShowInherited((shown) => !shown)}
            />
        </LocSearchPlate>
    );

    return (
        <LocGridShell
            readOnlyReason={panel.readOnlyReason}
            label={l10n.t("Translations")}
            rows={visible}
            columns={tableColumns}
            // By its place in the file, not by its key: a file may hold one key twice, and the
            // validator reports exactly that row.
            rowKey={rowIndexKey}
            selected={selectedRowKey}
            sortable={[KEY_COLUMN, ...shownLanguages]}
            sort={sort}
            onSort={setSort}
            headEnd={
                <LocColumnMenu
                    languages={languages}
                    hidden={hidden}
                    onToggle={toggleLanguage}
                />
            }
            rowClassName={(row) =>
                // Only visible when showing them, since they are otherwise filtered out entirely.
                inherited.has(row.key) ? "inherited" : ""
            }
            rowSeverity={(row) => {
                const severity = rowSeverities.get(row.index);
                return severity === undefined
                    ? undefined
                    : problemLook(severity).tone;
            }}
            rowTitle={(row) => {
                const problem = problemKeys.get(row.key);
                return problem
                    ? levelTip(
                          problemLook(problem.severity).tone,
                          problem.message,
                      )
                    : undefined;
            }}
            onRowFocus={(row) => setSelected(row.key)}
            onRowMenu={(row, x, y) => {
                setSelected(row.key);
                setMenu({
                    x,
                    y,
                    key: row.key,
                    index: row.index,
                });
            }}
            focusRowIndex={pendingFocus}
            onFocused={() => setPendingFocus(null)}
            overlays={overlays}
            problemsBar={
                (problems.length > 0 || checkFailure !== null) &&
                problemsOpen ? (
                    <LocProblemsBar
                        problems={problems}
                        labelOf={(problem) => problem.key ?? null}
                        jumpTo={jumpToProblem}
                        onClose={() => setProblemsOpen(false)}
                        failure={
                            checkFailure === null
                                ? null
                                : { reason: checkFailure, onRetry: validate }
                        }
                    />
                ) : undefined
            }
            footer={gridFooterLabel(rows.length, visible.length, activeFilters)}
            onEmptyAreaMenu={(x, y) => setMenu({ x, y, key: "", index: -1 })}
            toolbar={toolbar}
            searchPlate={searchPlate}
        />
    );
}

/**
 * Right-click menu for a translation entry.
 *
 * There is no insert-above or insert-below: position means nothing here, so there would be nothing
 * to choose between them. Add opens a dialog that settles the key before the entry exists.
 */
function TranslationRowMenu(props: {
    x: number;
    y: number;
    index: number;
    onClose: () => void;
    onAdd: () => void;
    /** Null when the menu was opened on empty space rather than on an entry. */
    onDelete: (() => void) | null;
    /** Null when the entry has no inherited value to go back to, or already matches it. */
    onReset: (() => void) | null;
}): React.JSX.Element {
    const run = (action: () => void) => menuAction(action, props.onClose);

    return (
        <RowMenuFrame
            x={props.x}
            y={props.y}
            anchorKey={String(props.index)}
            onClose={props.onClose}
        >
            <EditMenuItem onClick={run(props.onAdd)}>
                {l10n.t("Add translation...")}
            </EditMenuItem>

            {props.onReset && (
                <>
                    <div className="sep" />
                    <EditMenuItem
                        title={l10n.t(
                            "Replace this entry with the value the layer below it provides",
                        )}
                        onClick={run(() => props.onReset?.())}
                    >
                        {l10n.t("Reset to inherited value")}
                    </EditMenuItem>
                </>
            )}

            {props.onDelete && (
                <>
                    <div className="sep" />
                    <EditMenuItem
                        className="danger"
                        onClick={run(() => props.onDelete?.())}
                    >
                        {l10n.t("Delete row")}
                    </EditMenuItem>
                </>
            )}
        </RowMenuFrame>
    );
}

/**
 * Collects a whole translation before it becomes an entry.
 *
 * The alternative - dropping an empty row into the grid and letting it be filled in - leaves an
 * entry with no key in the file, which is exactly what the batch validator rejects, and gives no
 * indication that the key is required or already taken until Save.
 */
function AddTranslationDialog(props: {
    languages: string[];
    existingKeys: string[];
    baseline: BaselineRow[];
    onCancel: () => void;
    onAdd: (draft: NewRowDraft) => void;
}): React.JSX.Element {
    const [draft, setDraft] = useState<NewRowDraft>(() =>
        blankDraft(props.languages),
    );
    // The key error is shown once the field has been visited, so the dialog does not open already
    // complaining about a field nobody has touched.
    const [touched, setTouched] = useState(false);
    // Dismissed once a suggestion is taken, so the list does not reappear over the filled-in form.
    const [picked, setPicked] = useState(false);

    const error = validateNewKey(draft.key, props.existingKeys);

    const suggestions = useMemo(
        () =>
            picked
                ? []
                : suggestBaselineKeys(
                      draft.key,
                      props.baseline,
                      props.existingKeys,
                      props.languages,
                  ),
        [
            picked,
            draft.key,
            props.baseline,
            props.existingKeys,
            props.languages,
        ],
    );

    const submit = (): void => {
        setTouched(true);
        if (error === null) {
            props.onAdd(draft);
        }
    };

    const setValue = (language: string, value: string): void =>
        setDraft((current) => ({
            ...current,
            values: current.values.map((v) =>
                v.language === language ? { language, value } : v,
            ),
        }));

    /** Takes a suggestion: its key, and the inherited text as a starting point for editing. */
    const take = (suggestion: BaselineSuggestion): void => {
        setDraft({ key: suggestion.key, values: suggestion.values });
        setPicked(true);
    };

    // Movable and resizable like every other dialog: this one carries a key, a value per language
    // and a suggestion list, so it is the one most likely to need more room - and to need moving
    // aside to read the row it is about to duplicate.
    const { dialogProps, dragHandleProps, resizeHandleProps } =
        useMovableDialog(DIALOG_IDS.addTranslation);

    return (
        <div
            className="modal-backdrop"
            onPointerDown={(e) => {
                if (e.target === e.currentTarget) {
                    props.onCancel();
                }
            }}
        >
            <form
                className="modal modal-wide"
                role="dialog"
                aria-modal="true"
                aria-label={l10n.t("Add translation")}
                onSubmit={(e) => {
                    e.preventDefault();
                    submit();
                }}
                onKeyDown={(e) => {
                    if (e.key === "Escape") {
                        props.onCancel();
                    }
                }}
                {...dialogProps}
            >
                <h2 className="drag-handle" {...dragHandleProps}>
                    {l10n.t("Add translation")}
                </h2>

                {/* Pinned: the key is what every other field is about, and its error is the reason
                    Add is disabled - both have to stay readable while the language list scrolls,
                    or a small dialog hides the thing you are being asked to fix. */}
                <div className="modal-pinned">
                    <Field label={l10n.t("Key")} as="label">
                        <input
                            type="text"
                            value={draft.key}
                            autoFocus
                            spellCheck={false}
                            aria-invalid={touched && error !== null}
                            onChange={(e) => {
                                setPicked(false);
                                setDraft((current) => ({
                                    ...current,
                                    key: e.target.value,
                                }));
                            }}
                            onBlur={() => setTouched(true)}
                        />
                    </Field>
                    {touched && error !== null && (
                        <p className="field-error">
                            <SeverityMark severity="error" />
                            {error}
                        </p>
                    )}

                    {/* Keys the layers below define but this file does not - which is exactly what an
                    override is. Taking one fills in the inherited text to edit from. */}
                    {suggestions.length > 0 && (
                        <ul className="suggestions">
                            {suggestions.map((suggestion) => (
                                <li key={suggestion.key}>
                                    <button
                                        type="button"
                                        onClick={() => take(suggestion)}
                                    >
                                        <span className="suggestion-key">
                                            {suggestion.key}
                                        </span>
                                        <span className="suggestion-value">
                                            {suggestion.values.find(
                                                (v) => v.value,
                                            )?.value ?? ""}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>

                {/* The scrolling middle, so the title bar, the key and the buttons stay put when the
                    dialog is resized small. */}
                <div className="modal-body">
                    <div className="languages">
                        {props.languages.map((language) => (
                            <Field label={language} as="label" key={language}>
                                <input
                                    type="text"
                                    value={
                                        draft.values.find(
                                            (v) => v.language === language,
                                        )?.value ?? ""
                                    }
                                    onChange={(e) =>
                                        setValue(language, e.target.value)
                                    }
                                />
                            </Field>
                        ))}
                    </div>
                </div>

                <div className="dialog-actions">
                    {/* Not required: a key with no text yet is a legitimate thing to add, and the
                        untranslated cells are visible in the grid afterwards. On the button row so
                        it is still there when the language list has been scrolled past it. */}
                    <p className="modal-footnote">
                        <Icon name="note" />
                        {l10n.t("Languages left empty stay empty.")}
                    </p>
                    <Button onClick={props.onCancel}>{l10n.t("Cancel")}</Button>
                    <Button
                        submit
                        className="primary"
                        disabled={error !== null}
                        disabledReason={
                            error ?? l10n.t("Fill in the fields above")
                        }
                    >
                        {l10n.t("Add")}
                    </Button>
                </div>
                <ResizeHandles handleProps={resizeHandleProps} />
            </form>
        </div>
    );
}

function valueOf(row: LocRow, language: string): string {
    return row.values.find((v) => v.language === language)?.value ?? "";
}

// Examples from this file's own vocabulary.
const PLACEHOLDERS: Record<FilterMode, string> = {
    text: l10n.t("Filter rows..."),
    wildcard: "TEXT_*_NAME",
    regex: "^TEXT_.*NAME$",
};

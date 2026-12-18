// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The credits editor: an ordered list of rows, addressed by position.
//
// A credits file is a running order the crawl plays top to bottom. The same key repeats on hundreds
// of rows because it is a formatting directive rather than an identifier, and blank rows are
// content. None of that can be named by key, which is why this editor and the translation editor
// are separate programs over a shared grid rather than one grid deciding what kind of file it has.

import "./shared/l10nSetup";
import * as l10n from "@vscode/l10n";
import { useCallback, useEffect, useMemo, useState } from "react";

import { CreditsCrawl } from "./creditsCrawl";
import {
    BLANK_SENTINEL_VALUE,
    CREDITS_DIRECTIVES,
    isSpacerRow,
} from "./creditsCrawlModel";
import { applyStaged, coalesce, LocCommand } from "./creditsStaging";
import {
    CREDITS_STEPS,
    CreditsStep,
    directiveOptionText,
    DropRow,
    DropTarget,
    dropTargetAt,
    stepById,
} from "./creditsSteps";
import { CellInput } from "./loc/LocCells";
import { menuAction, RowMenuFrame } from "./shared/RowMenu";
import { gridFooterLabel } from "./loc/gridFooter";
import type { ConvertibleFormat } from "../shared/localisationFormats";
import { LocFileActions } from "./loc/LocFileActions";
import { LocGridMessage, LocGridShell } from "./loc/LocGridShell";
import { EditMenuItem, useReadOnly } from "./loc/readOnly";
import { LocColumnMenu } from "./loc/LocColumnMenu";
import { LocPageToolbar } from "./loc/LocPageToolbar";
import { useLocColumns } from "./loc/useLocColumns";
import { creditsBaselineValues } from "./loc/creditsBaselineFill";
import {
    creditsBaselineSeed,
    creditsFileSeed,
    CreditsSeedRow,
} from "./loc/creditsSeed";
import { BaselineRow, toBaselineRows } from "./translationInherited";
import { emptyCellCount, languageCopyValues } from "./loc/languageCopy";
import { LocTile, LocTileGrid } from "./loc/LocTile";
import {
    ALL_FIELDS,
    CREDITS_SEARCH_IN_PIN,
    LocSearchPlate,
} from "./loc/LocSearchPlate";
import { usePinnedPick } from "./shared/viewPins";
import { LocProblemsBar } from "./loc/LocProblemsBar";
import { LocRow } from "./loc/locRow";
import {
    type CellFinding,
    findingsByCell,
    severityByRow,
} from "./loc/rowSeverity";
import { levelTip } from "./shared/problemList";
import { problemLook } from "./shared/problemLook";
import { FILTER_DEBOUNCE_MS, useDebounced } from "./shared/useDebounced";
import { useLocChannel } from "./loc/locChannel";
import { LocPanelMessage, LocProblem, useLocPanel } from "./loc/useLocPanel";
import type { LocalisationSeedSource } from "../protocol/panels/localisationEditor";
import { DockSection } from "./shared/DockSection";
import { buildRowFilter, FilterMode } from "./locFilter";
import type { DataColumn } from "./shared/DataTable";

/**
 * The drag payload: which kind of line is being placed.
 *
 * A custom type rather than `text/plain`, so text dragged in from anywhere else is not mistaken for
 * a step and dropped into the file as a row.
 */
const STEP_MIME = "application/x-aet-credits-step";

/**
 * Another language file of this project, offered as a starting point for a file with nothing in it.
 *
 * Sent by the host only when this file is empty - see LocalisationSession._sendSeedSources.
 * It carries the rows, so picking one stages the copy locally like any other edit: nothing reaches
 * disk until Save, and discarding puts the file back to empty.
 */
type SeedSource = LocalisationSeedSource;

/** The column of a row's formatting instruction. */
const FORMAT_COLUMN = "format";

/** A row as the table names it: by its place in the file, which is what a credits edit addresses. */
const rowIndexKey = (row: LocRow): string => String(row.index);

/** The credits editor: a credits file as an ordered list addressed by position (#384). */
export function CreditsEditor(): React.JSX.Element {
    const { post } = useLocChannel();
    const [filter, setFilter] = useState("");
    // What the box shows is immediate; what the grid applies waits for typing to settle.
    const appliedFilter = useDebounced(filter, FILTER_DEBOUNCE_MS);
    const [mode, setMode] = useState<FilterMode>("text");
    // Set when the crawl is playing over the editor itself, which is what the full-screen button
    // does; the plain preview button opens a panel beside instead.
    const [previewing, setPreviewing] = useState(false);
    // True once a side-by-side preview is open, so later edits keep pushing rows to it.
    const [previewOpen, setPreviewOpen] = useState(false);
    const [pendingCrawl, setPendingCrawl] = useState<
        "beside" | "fullScreen" | null
    >(null);

    // Driven from the editor title bar, where a preview button belongs and where Markdown and
    // LaTeX editors already put theirs.
    const onMessage = useCallback((msg: LocPanelMessage) => {
        if (msg.type === "baselineRows") {
            setBaseline(toBaselineRows(msg.entries ?? []));
            return;
        }

        if (msg.type === "seedSources") {
            setSeedSources(msg.sources ?? []);
            return;
        }

        if (msg.type !== "requestCrawlRows") {
            return;
        }
        setPendingCrawl(msg.fullScreen ? "fullScreen" : "beside");
    }, []);

    // The game's own credits, for filling a language from what it already ships. Requested per
    // file: the server answers with the credits baseline for a credits file and the MasterText one
    // for a text file, so which arrives depends on what is open.
    const [baseline, setBaseline] = useState<BaselineRow[]>([]);
    // Null means "the user has not chosen", in which case the languages this file says nothing in
    // are hidden - see the translation editor for the same rule.
    const [hiddenLanguages, setHiddenLanguages] = useState<Set<string> | null>(
        null,
    );
    // Only ever non-empty for a file with nothing in it; the panel decides and sends them unasked.
    const [seedSources, setSeedSources] = useState<SeedSource[]>([]);
    const onFileLoaded = useCallback(() => {
        setBaseline([]);
        setHiddenLanguages(null);
        // A different file has different siblings, and the panel re-sends them if they apply.
        setSeedSources([]);
        post({ type: "requestBaseline" });
    }, [post]);
    // The row the caret last sat in. "Insert above/below" is meaningless without it: here position
    // is the content, so the user has to be able to say where.
    const [selected, setSelected] = useState<number | null>(null);
    // Set by an insert; consumed once the new row exists so it can be scrolled to and focused.
    const [pendingFocus, setPendingFocus] = useState<number | null>(null);
    // Row operations live on a right-click menu rather than in the dock: they act on a row, so the
    // row is where they belong, and the dock stays about the file as a whole.
    const [menu, setMenu] = useState<{
        x: number;
        y: number;
        index: number;
    } | null>(null);
    const [problemsOpen, setProblemsOpen] = useState(false);

    const panel = useLocPanel<LocCommand>({
        applyStaged,
        coalesce,
        onFileLoaded,
        onMessage,
    });
    const {
        rows,
        languages,
        setLanguages,
        canAddLanguage,
        addLanguageCreatesFile,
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
        CREDITS_SEARCH_IN_PIN,
        l10n.t("Search in"),
        ALL_FIELDS,
        (value) => value === "key" || languages.includes(value),
    );
    const scope = scopePick.value;
    const pickScope = scopePick.pick;

    /**
     * Inserts a row and takes the user to it.
     *
     * `where` is relative to the row the action was invoked on. An ordered file is a running list,
     * so appending at the end is rarely what was meant.
     */
    const insertRow = useCallback(
        (where: "above" | "below" | "end", value = "", anchor?: number) => {
            // The anchor is the row the action was invoked on. It is passed explicitly because the
            // right-click menu targets the row under the pointer, which is not necessarily the row the
            // caret was last in - relying on the selection put inserts on the wrong line.
            const target = anchor ?? selected;
            const at =
                where === "end" || target === null
                    ? rows.length
                    : where === "above"
                      ? target
                      : target + 1;

            stage({
                kind: "insertRow",
                index: at,
                key: CREDITS_DIRECTIVES[0],
                values: languages.map((language) => ({ language, value })),
            });

            // A new row is empty, so an active filter would hide the thing just created.
            setFilter("");
            setSelected(at);
            setPendingFocus(at);
        },
        [rows.length, selected, languages, stage],
    );

    /**
     * Drops a step from the library at a position.
     *
     * Unlike the menu's insert, the position is wherever it was dropped rather than relative to a
     * row that was clicked, so it is passed as an absolute index.
     */
    const insertStep = useCallback(
        (step: CreditsStep, at: number) => {
            stage({
                kind: "insertRow",
                index: at,
                key: step.key,
                values: languages.map((language) => ({
                    language,
                    value: step.value,
                })),
            });

            // The new row is empty, so an active filter would hide the thing just placed.
            setFilter("");
            setSelected(at);
            setPendingFocus(at);
        },
        [languages, stage],
    );

    const deleteRow = useCallback(
        (index: number) => {
            stage({ kind: "deleteRow", index });
            setSelected((current) =>
                current === null || current < index
                    ? current
                    : current === index
                      ? null
                      : current - 1,
            );
        },
        [stage],
    );

    const moveRow = useCallback(
        (index: number, to: number) => {
            stage({ kind: "moveRow", index, toIndex: to });
            setSelected(to);
            setPendingFocus(to);
        },
        [stage],
    );

    // Compiled once per filter change rather than once per row - see buildRowFilter.
    const rowFilter = useMemo(
        () => buildRowFilter(appliedFilter, mode, scope),
        [appliedFilter, mode, scope],
    );

    const visible = useMemo(
        () => rows.filter(rowFilter.test),
        [rows, rowFilter],
    );

    const crawlLanguage =
        scope !== "all" && scope !== "key" ? scope : (languages[0] ?? "");

    // Answers the title bar's request for rows. Deferred through state rather than sent from the
    // message handler so it always sends the current staged rows rather than the ones captured when
    // the listener was bound.
    useEffect(() => {
        if (pendingCrawl === null) {
            return;
        }

        if (pendingCrawl === "fullScreen") {
            setPreviewing(true);
            void requestFullScreen();
        } else {
            post({
                type: "crawlRows",
                open: true,
                rows,
                languages,
                language: crawlLanguage,
            });
            setPreviewOpen(true);
        }

        setPendingCrawl(null);
    }, [pendingCrawl, rows, languages, crawlLanguage, post]);

    // A preview beside shows what is staged, so it follows the edits rather than the file.
    useEffect(() => {
        if (!previewOpen) {
            return;
        }
        post({
            type: "crawlRows",
            open: false,
            rows,
            languages,
            language: crawlLanguage,
        });
    }, [previewOpen, rows, languages, crawlLanguage, post]);

    // A fresh validation result reopens the bar; closing it is a decision about that result, not a
    // standing preference to never see the next one. A check that failed says so there.
    useEffect(() => {
        if (problems.length > 0 || checkFailure !== null) {
            setProblemsOpen(true);
        }
    }, [problems, checkFailure]);

    /** Takes the user to the row a problem names, lifting any filter concealing it. */
    const jumpToProblem = useCallback(
        (problem: LocProblem) => {
            const index = problem.index;
            if (
                index === null ||
                index === undefined ||
                rows[index] === undefined
            ) {
                return null;
            }

            return () => {
                setFilter("");
                setSelected(index);
                setPendingFocus(index);
            };
        },
        [rows],
    );

    // Where a dragged step would land, and the line marking it. Null when nothing is over the grid.
    const [dropTarget, setDropTarget] = useState<DropTarget | null>(null);

    /** Row boundaries as the browser currently has them - the drag has to hit-test against what is
     *  on screen, and the grid is virtualised so only those rows exist. */
    const rowBoundaries = (): DropRow[] =>
        [...document.querySelectorAll<HTMLElement>("tr[data-row-key]")]
            .map((el) => {
                const box = el.getBoundingClientRect();
                return {
                    // The table names a credits row by its place in the file.
                    index: Number(el.dataset.rowKey),
                    top: box.top,
                    bottom: box.bottom,
                };
            })
            .sort((a, b) => a.top - b.top);

    const onGridDragOver = useCallback(
        (e: React.DragEvent) => {
            if (!e.dataTransfer.types.includes(STEP_MIME)) {
                return;
            }
            // Without this the browser refuses the drop and shows a "no entry" cursor.
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            setDropTarget(
                dropTargetAt(e.clientY, rowBoundaries(), rows.length),
            );
        },
        [rows.length],
    );

    const onGridDrop = useCallback(
        (e: React.DragEvent) => {
            const step = stepById(e.dataTransfer.getData(STEP_MIME));
            if (step === null) {
                return;
            }
            e.preventDefault();

            const target = dropTargetAt(
                e.clientY,
                rowBoundaries(),
                rows.length,
            );
            setDropTarget(null);
            insertStep(step, target.index);
        },
        [rows.length, insertStep],
    );

    // See the translation editor: keyed by row index so the grid can tint per row.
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

    const problemRows = useMemo(() => {
        const byIndex = new Map<number, LocProblem>();
        for (const problem of problems) {
            if (problem.index !== null && problem.index !== undefined) {
                byIndex.set(problem.index, problem);
            }
        }
        return byIndex;
    }, [problems]);

    // See the translation editor: hiding the column the search is scoped to would leave the grid
    // filtered by something the user can no longer see.
    const onColumnHidden = useCallback(
        (language: string) => {
            if (scope === language) {
                pickScope(ALL_FIELDS);
            }
        },
        [scope, pickScope],
    );

    // No focusLanguage: a credits set is never opened one language at a time, since credits stay
    // one file per tab - their rows are addressed by position, so merging them by key is not
    // defined. The default here is therefore always "hide the empty columns".
    const { hidden, shownLanguages, toggleLanguage, materialise } =
        useLocColumns({
            rows,
            languages,
            hiddenLanguages,
            setHiddenLanguages,
            onHidden: onColumnHidden,
        });

    // Nothing on screen is what "empty" means to whoever is looking at it, whatever the file
    // happens to hold. It is also the one state in which seeding cannot overwrite anything.
    const isEmptyFile = rows.length === 0;

    /**
     * Turns seed rows into staged inserts.
     *
     * Appended one at a time: each insert lands at the end of what is there so far, and the running
     * order IS the content of a credits file. Staged like any other edit, so nothing reaches disk
     * until Save and discarding puts the file back to empty.
     */
    const seedInto = (seeds: CreditsSeedRow[], language: string): void =>
        seeds.forEach((seed, at) =>
            stage({
                kind: "insertRow",
                index: at,
                key: seed.key,
                values: languages.map((l) => ({
                    language: l,
                    value: l === language ? seed.value : "",
                })),
            }),
        );

    if (error) {
        return <LocGridMessage>{error}</LocGridMessage>;
    }
    if (!loaded) {
        return <LocGridMessage>{l10n.t("Loading...")}</LocGridMessage>;
    }

    const overlays = (
        <>
            {menu && (
                <CreditsRowMenu
                    x={menu.x}
                    y={menu.y}
                    index={menu.index}
                    spacer={
                        rows[menu.index] !== undefined &&
                        isSpacerRow(rows[menu.index])
                    }
                    lastIndex={rows.length - 1}
                    onClose={() => setMenu(null)}
                    onInsert={(where) => insertRow(where, "", menu.index)}
                    onInsertSpacer={(where) =>
                        insertRow(where, BLANK_SENTINEL_VALUE, menu.index)
                    }
                    onDelete={(index) => deleteRow(index)}
                    onMove={(index, to) => moveRow(index, to)}
                />
            )}
            {previewing && (
                <CreditsCrawl
                    rows={rows}
                    languages={languages}
                    initialLanguage={crawlLanguage}
                    onClose={() => {
                        setPreviewing(false);
                        // Leaving the preview leaves full screen with it, so Esc does not strand
                        // the user in a chromeless window.
                        if (document.fullscreenElement) {
                            void document.exitFullscreen();
                        }
                    }}
                />
            )}
        </>
    );

    // No sorting: the running order is the content, so there is no view to re-order into.
    // The first column holds a formatting instruction, not an identifier - calling it "Key" would
    // misdescribe it. None of the columns sorts: the order of a credits file is its meaning.
    const tableColumns: DataColumn<LocRow>[] = [
        {
            key: FORMAT_COLUMN,
            label: l10n.t("Format"),
            width: 260,
            cell: (row) => (
                <DirectiveSelect
                    value={row.key}
                    finding={cellFindings.get(row.index)?.get(null)}
                    onCommit={(next) =>
                        stage({
                            kind: "setKey",
                            index: row.index,
                            key: next,
                        })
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
                            kind: "setCell",
                            index: row.index,
                            language,
                            value: next,
                            // Lets the server refuse rather than edit the wrong row if the two
                            // views of row order have drifted.
                            expectedKey: row.key,
                        })
                    }
                />
            ),
        })),
    ];

    // Nothing to edit: a spacer is a marker. Shown as one, spanning the row, and removed rather
    // than typed over.
    const spanning = (row: LocRow): React.JSX.Element | undefined =>
        isSpacerRow(row) ? (
            <div className="spacer-cell" tabIndex={0}>
                <span className="spacer-rule" />
                <span className="spacer-label">{l10n.t("blank line")}</span>
                <span className="spacer-rule" />
            </div>
        ) : undefined;

    // What the page does to its file as a whole: in the page toolbar, after Save.
    const fileActions = (
        <>
            <LocFileActions
                languages={languages}
                canAddLanguage={canAddLanguage}
                addLanguageCreatesFile={addLanguageCreatesFile}
                supportedLanguages={supportedLanguages}
                rowCount={rows.length}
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

                    // Matched by text, since a credits key names a format and not an entry.
                    if (fillFromBaseline) {
                        for (const value of creditsBaselineValues(
                            language,
                            rows,
                            baseline,
                        )) {
                            stage({
                                kind: "setCell",
                                index: value.index,
                                language,
                                value: value.value,
                            });
                        }
                    }
                    // Explicit from here on, so the column just added is not hidden for being empty.
                    materialise();
                }}
                copyLanguageCount={(from, to) =>
                    languageCopyValues(from, to, rows).length
                }
                emptyCellCount={(language) => emptyCellCount(language, rows)}
                onCopyLanguage={(from, to) => {
                    // Positional here: a credits row is addressed by where it sits, and its key is
                    // a formatting directive that several rows share.
                    for (const copied of languageCopyValues(from, to, rows)) {
                        stage({
                            kind: "setCell",
                            index: copied.index,
                            language: to,
                            value: copied.value,
                        });
                    }
                }}
                // An empty table is seeded, a populated one is filled - see fillFromBaseline.
                baselineFillCount={(language) =>
                    isEmptyFile
                        ? creditsBaselineSeed(language, baseline).length
                        : creditsBaselineValues(language, rows, baseline).length
                }
                fillsByAdding={isEmptyFile}
                seedSources={seedSources}
                onSeedFrom={(filePath, language) => {
                    const source = seedSources.find(
                        (s) => s.filePath === filePath,
                    );
                    if (source === undefined) {
                        return;
                    }
                    seedInto(
                        creditsFileSeed(source.rows, source.language),
                        language,
                    );
                }}
                // Offered when the file is empty, or when a second language is present to match
                // lines by. Absent otherwise, which hides the Fill tile: credits are matched by
                // text, so filling a language a populated file already has needs another language
                // to identify each line by - the target's own text is what is being replaced. With
                // one language and rows on screen it could never fill anything, and the dialog only
                // said so after opening it: "there is nothing left to fill in", every time.
                onFillFromBaseline={
                    !isEmptyFile && languages.length < 2
                        ? undefined
                        : (language) => {
                              if (isEmptyFile) {
                                  seedInto(
                                      creditsBaselineSeed(language, baseline),
                                      language,
                                  );
                                  return;
                              }

                              for (const value of creditsBaselineValues(
                                  language,
                                  rows,
                                  baseline,
                              )) {
                                  stage({
                                      kind: "setCell",
                                      index: value.index,
                                      language,
                                      value: value.value,
                                  });
                              }
                          }
                }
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

    // The dock is the editor's inventory: the three kinds of line the format is built from, as
    // things to pick up and place. Dropping says where far more directly than choosing "insert
    // above" does.
    const dockContent = (
        <>
            <DockSection title={l10n.t("Content elements")}>
                <LocTileGrid>
                    {CREDITS_STEPS.map((step) => (
                        <LocTile
                            edits
                            key={step.id}
                            icon={step.icon}
                            label={step.label}
                            // The token this becomes in the file, so the tile and the Format column
                            // are visibly the same thing.
                            badge={step.token}
                            title={l10n.t(
                                "Drag onto the table, or click to add at the end - {0}",
                                step.description,
                            )}
                            draggable
                            onDragStart={(e) => {
                                e.dataTransfer.setData(STEP_MIME, step.id);
                                e.dataTransfer.effectAllowed = "copy";
                            }}
                            onDragEnd={() => setDropTarget(null)}
                            // Clicking appends, so the library works without dragging at all.
                            onClick={() => insertStep(step, rows.length)}
                        />
                    ))}
                </LocTileGrid>
                {/* How to use the tiles - which a file that is not edited has no use for. */}
                {panel.readOnlyReason === null && (
                    <p className="step-help">
                        {l10n.t(
                            "Drag onto the table to place, or click to add at the end.",
                        )}
                    </p>
                )}
            </DockSection>
        </>
    );

    const searchPlate = (
        <LocSearchPlate
            memoKey="credits.searchPlate"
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
            keyScopeLabel={l10n.t("Format only")}
        />
    );

    return (
        <LocGridShell
            readOnlyReason={panel.readOnlyReason}
            label={l10n.t("Credits")}
            rows={visible}
            columns={tableColumns}
            rowKey={rowIndexKey}
            selected={selected === null ? null : String(selected)}
            headEnd={
                <LocColumnMenu
                    languages={languages}
                    hidden={hidden}
                    onToggle={toggleLanguage}
                />
            }
            spanning={spanning}
            rowSeverity={(row) => {
                const severity = rowSeverities.get(row.index);
                return severity === undefined
                    ? undefined
                    : problemLook(severity).tone;
            }}
            rowTitle={(row) => {
                const problem = problemRows.get(row.index);
                return problem
                    ? levelTip(
                          problemLook(problem.severity).tone,
                          problem.message,
                      )
                    : undefined;
            }}
            onRowFocus={(row) => setSelected(row.index)}
            onRowMenu={(row, x, y) => {
                setSelected(row.index);
                setMenu({ x, y, index: row.index });
            }}
            focusRowIndex={pendingFocus}
            onFocused={() => setPendingFocus(null)}
            overlays={overlays}
            problemsBar={
                (problems.length > 0 || checkFailure !== null) &&
                problemsOpen ? (
                    <LocProblemsBar
                        problems={problems}
                        labelOf={(problem) =>
                            problem.index === null ||
                            problem.index === undefined
                                ? null
                                : l10n.t("Row {0}", problem.index + 1)
                        }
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
            footer={gridFooterLabel(
                rows.length,
                visible.length,
                filter.trim().length > 0 ? 1 : 0,
            )}
            drop={{
                onOver: onGridDragOver,
                onDrop: onGridDrop,
                onLeave: () => setDropTarget(null),
                lineY: dropTarget?.y ?? null,
            }}
            onEmptyAreaMenu={(x, y) =>
                // Anchored on the last row, so "insert below" appends. On an empty file the anchor
                // is -1, which the menu reads as "there is no row here" and offers only the two
                // items that still mean something.
                setMenu({ x, y, index: rows.length - 1 })
            }
            toolbar={toolbar}
            dockContent={dockContent}
            searchPlate={searchPlate}
        />
    );
}

/**
 * Right-click menu for a credits row.
 *
 * Everything here is about position, because that is what the file is. A spacer offers the same
 * placement items as any other row - putting a real row next to a blank line is how a credits block
 * gets built - but nothing to type into.
 */
function CreditsRowMenu(props: {
    x: number;
    y: number;
    index: number;
    spacer: boolean;
    lastIndex: number;
    onClose: () => void;
    onInsert: (where: "above" | "below" | "end") => void;
    onInsertSpacer: (where: "above" | "below" | "end") => void;
    onDelete: (index: number) => void;
    onMove: (index: number, to: number) => void;
}): React.JSX.Element {
    const run = (action: () => void) => menuAction(action, props.onClose);
    // Opened on empty space rather than on a row - which is the only way into a file with no rows
    // at all. Nothing that acts on a row belongs here.
    const onRow = props.index >= 0;

    return (
        <RowMenuFrame
            x={props.x}
            y={props.y}
            anchorKey={String(props.index)}
            onClose={props.onClose}
        >
            {onRow ? (
                <>
                    <EditMenuItem onClick={run(() => props.onInsert("above"))}>
                        {l10n.t("Insert row above")}
                    </EditMenuItem>
                    <EditMenuItem onClick={run(() => props.onInsert("below"))}>
                        {l10n.t("Insert row below")}
                    </EditMenuItem>
                    <EditMenuItem
                        onClick={run(() => props.onInsertSpacer("above"))}
                    >
                        {l10n.t("Insert blank line above")}
                    </EditMenuItem>
                    <EditMenuItem
                        onClick={run(() => props.onInsertSpacer("below"))}
                    >
                        {l10n.t("Insert blank line below")}
                    </EditMenuItem>
                </>
            ) : (
                <>
                    <EditMenuItem onClick={run(() => props.onInsert("end"))}>
                        {l10n.t("Add row")}
                    </EditMenuItem>
                    <EditMenuItem
                        onClick={run(() => props.onInsertSpacer("end"))}
                    >
                        {l10n.t("Add blank line")}
                    </EditMenuItem>
                </>
            )}

            {onRow && (
                <>
                    <div className="sep" />
                    <EditMenuItem
                        disabled={props.index === 0}
                        onClick={run(() =>
                            props.onMove(props.index, props.index - 1),
                        )}
                    >
                        {l10n.t("Move up")}
                    </EditMenuItem>
                    <EditMenuItem
                        disabled={props.index >= props.lastIndex}
                        onClick={run(() =>
                            props.onMove(props.index, props.index + 1),
                        )}
                    >
                        {l10n.t("Move down")}
                    </EditMenuItem>

                    <div className="sep" />
                    <EditMenuItem
                        className="danger"
                        onClick={run(() => props.onDelete(props.index))}
                    >
                        {props.spacer
                            ? l10n.t("Remove blank line")
                            : l10n.t("Delete row")}
                    </EditMenuItem>
                </>
            )}
        </RowMenuFrame>
    );
}

/**
 * The key cell for a credits file: a chooser over the engine's formatting directives.
 *
 * Free text here is a trap - `CENTRE`, a trailing space or a lower-case spelling all produce a row
 * the renderer does not recognise, with no feedback until the credits run. A file that already
 * contains an unrecognised directive keeps it as an extra option rather than having it silently
 * rewritten, so opening a file can never change it.
 */
function DirectiveSelect(props: {
    value: string;
    onCommit: (next: string) => void;
    /** The worst finding against the row's own cell: squiggled under its text, named in its tooltip. */
    finding?: CellFinding;
}): React.JSX.Element {
    const readOnly = useReadOnly();
    const known = CREDITS_DIRECTIVES as readonly string[];
    const recognised = known.includes(props.value.trim().toUpperCase());
    const options = recognised ? known : [...known, props.value];

    return (
        <select
            className={
                "directive" +
                (props.finding ? ` squiggle-${props.finding.level}` : "")
            }
            disabled={readOnly !== null}
            title={
                readOnly ??
                (props.finding
                    ? levelTip(props.finding.level, props.finding.message)
                    : undefined)
            }
            value={recognised ? props.value.trim().toUpperCase() : props.value}
            onChange={(e) => props.onCommit(e.target.value)}
        >
            {options.map((option) => (
                <option key={option} value={option}>
                    {directiveOptionText(option)}
                </option>
            ))}
        </select>
    );
}

function valueOf(row: LocRow, language: string): string {
    return row.values.find((v) => v.language === language)?.value ?? "";
}

/**
 * Asks the host for real full screen, and carries on without it if refused.
 *
 * A webview is an iframe, and whether it is allowed to go full screen is the host's decision, not
 * ours. The crawl covers its tab either way, so a refusal still leaves it filling the tab - this
 * only removes the chrome around the tab where it is allowed.
 */
async function requestFullScreen(): Promise<void> {
    try {
        await document.documentElement.requestFullscreen?.();
    } catch {
        // Refused or unsupported; the crawl over the whole tab is the fallback.
    }
}

// Examples from this file's own vocabulary.
const PLACEHOLDERS: Record<FilterMode, string> = {
    text: l10n.t("Filter rows..."),
    wildcard: "CENTER*",
    regex: "^HEADER$",
};

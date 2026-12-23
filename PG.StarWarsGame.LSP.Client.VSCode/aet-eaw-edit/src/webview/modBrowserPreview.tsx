// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// An entry's preview in the Mod Browser (#270): the tiles the server's adapter lists, laid out on a
// grid after Scout's tile grid, with the entry's actions in a column of their own. Every tile is a
// shared piece the other panels draw too: the entry's header with tags and key/value lines, a Panel
// per list, problems as the problems band's rows, the definition with a ModeSelector, and the
// actions as dock tiles. The server decides which tiles an entry gets and their cells; this file
// only draws them.

import * as l10n from "@vscode/l10n";
import {
    Fragment,
    ReactNode,
    useContext,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from "react";

import type {
    GetSymbolOutlineResult,
    GetSymbolPreviewTileResult,
    PreviewEntry,
    PreviewTile,
    SymbolAction,
    SymbolLocation,
    SymbolRow,
} from "../protocol/modBrowser";
import type { GetModelDetailResult } from "../protocol/modelPreview";
import {
    actionItems,
    locationLabel,
    originLabel,
    PREVIEW_ACTIONS,
    PREVIEW_CELL,
    previewLayout,
    problemMessage,
    relationLabel,
    factLabel,
    fileSize,
    noteLabel,
    propertyLabel,
    propertyValue,
    rowTypeLabel,
    stackOrder,
    tileLabel,
    tileReasonLabel,
} from "./modBrowserModel";
import { treeItemsFromDetail } from "./preview/modelTreeItems";
import { ArrangeGrid, ArrangePanel, Arranging } from "./modBrowserArrange";
import { askTile, settledTile } from "./modBrowser/tileAnswers";
import {
    buildTree,
    defaultCollapsed,
    visibleTreeRows,
} from "./preview/previewTree";
import { DockTile, DockTileGrid } from "./shared/DockTile";
import { Icon, IconName } from "./shared/Icon";
import { Panel, PanelChrome } from "./shared/Panel";
import { problemLook } from "./shared/problemLook";
import {
    fileOf,
    lineAndColumn,
    type ListedProblem,
    SERVER_SOURCE,
} from "./shared/problemList";
import { ProblemRows } from "./shared/ProblemRows";
import { TreeRow } from "./shared/TreeRow";
import { SoundCanvas } from "./sound/SoundCanvas";
import { channelsLabel, durationLabel, rateLabel } from "./sound/soundModel";
import type { SoundReading } from "./sound/soundReading";
import { TextureCanvas } from "./texture/TextureCanvas";
import type { TextureReading } from "./texture/textureReading";

/** What the preview asks of the panel around it. */
export interface PreviewHandlers {
    /** Opens a related entry in a tab. */
    onOpenRow: (row: SymbolRow) => void;
    /** Opens the variant base in a tab. */
    onOpenBase: (base: string) => void;
    onOpenLocation: (location: SymbolLocation) => void;
    onAct: (action: string) => void;
    /** The encyclopedia card, drawn to fit a width. */
    card: (objectId: string, width: number) => ReactNode;
    /** A model's detail - its bones, meshes and proxies - from its project's server. */
    modelDetail: (model: string) => Promise<GetModelDetailResult | null>;
    /** A texture's reading by its name, shared by its Picture and Texture tiles (#498). */
    texture: (name: string) => Promise<TextureReading>;
    /** A sound's reading by its path, shared by its Waveform and Sound tiles (#499). */
    sound: (path: string) => Promise<SoundReading>;
    /** Takes a removed tile out of the page's saved layout (#347). */
    onRemoveTile: (id: string) => void;
    /**
     * A tile the page left pending, by its id, filled by a request of its own; null when the server
     * did not answer in time.
     */
    tile: (tileId: string) => Promise<GetSymbolPreviewTileResult | null>;
}

/** The icon each action shows. */
export const ACTION_ICONS: Record<string, IconName> = {
    definition: "definition",
    previewUnit: "preview3d",
    previewModel: "preview3d",
    previewClip: "preview3d",
    viewTexture: "texture",
    playSound: "waveform",
    encyclopedia: "encyclopediaCard",
    effectiveObject: "effectiveObject",
    // A story's graph: the graph proper, opened in a panel of its own.
    storyGraph: "flow",
    copyName: "copy",
    reveal: "reveal",
};

/**
 * What a panel's own padding and a scrollbar take off its width: content sized to fit the panel,
 * as the encyclopedia card is, is sized to what is left.
 */
const PANEL_INSET = 40;

export function PreviewPage({
    tiles,
    columns,
    rows,
    actions,
    layers,
    handlers,
    arranging,
}: {
    tiles: PreviewTile[];
    /** The adapter's grid. */
    columns: number;
    rows: number;
    /** The entry's actions, once the server has opened it. */
    actions: SymbolAction[] | undefined;
    layers: GetSymbolOutlineResult["layers"];
    handlers: PreviewHandlers;
    /** The arrange mode, while it is on (#347): the grid becomes its editor, the actions its panel. */
    arranging?: Arranging;
}): React.JSX.Element {
    const page = useRef<HTMLElement>(null);
    const [width, setWidth] = useState(0);
    useLayoutEffect(() => {
        const element = page.current;
        if (!element) {
            return;
        }
        setWidth(element.clientWidth);
        const watch = new ResizeObserver(() => setWidth(element.clientWidth));
        watch.observe(element);
        return () => watch.disconnect();
    }, []);
    const layout = previewLayout(width, columns);
    const across = (cells: number) =>
        layout.stacked
            ? layout.cellWidth
            : cells * layout.cellWidth + (cells - 1) * PREVIEW_CELL.gap;
    const down = (cells: number) =>
        cells * PREVIEW_CELL.height + (cells - 1) * PREVIEW_CELL.gap;
    // A narrow tab stacks the tiles in reading order, one to a row, each as tall as its cells.
    const placed = layout.stacked ? stackOrder(tiles) : tiles;

    if (arranging) {
        // Arranged on its grid at every width: a narrow tab scrolls rather than stacking.
        const cell = Math.max(PREVIEW_CELL.width, layout.cellWidth);
        return (
            <section ref={page} className="preview beside arranging">
                <ArrangeGrid
                    arranging={arranging}
                    tiles={tiles}
                    renderTile={(tile, place) => (
                        <Tile
                            tile={tile}
                            pageTiles={tiles}
                            layers={layers}
                            handlers={handlers}
                            width={
                                tile.width * cell +
                                (tile.width - 1) * PREVIEW_CELL.gap
                            }
                            place={place}
                        />
                    )}
                />
                <ArrangePanel arranging={arranging} />
            </section>
        );
    }

    return (
        <section
            ref={page}
            className={`preview${layout.actionsBeside ? " beside" : ""}`}
        >
            <div
                className={`layout-grid${layout.stacked ? " stacked" : ""}`}
                style={
                    layout.stacked
                        ? { gap: `${PREVIEW_CELL.gap}px` }
                        : {
                              // The layout's grid, stretched over the tab from each cell's least size.
                              gridTemplateColumns: `repeat(${columns}, minmax(${PREVIEW_CELL.width}px, 1fr))`,
                              // Rows keep their designated height: the grid ends where its last row
                              // does rather than stretching that row to the bottom of the tab
                              // (maintainer, 2026-10-22). What a tile holds scrolls inside it.
                              gridTemplateRows: `repeat(${rows}, ${PREVIEW_CELL.height}px)`,
                              gap: `${PREVIEW_CELL.gap}px`,
                          }
                }
            >
                {/* Every tile, in its place whatever it holds for this entry (#347). */}
                {placed.map((tile, i) => (
                    <Tile
                        key={
                            tile.id ??
                            `${tile.kind}-${tile.relation ?? ""}-${i}`
                        }
                        tile={tile}
                        pageTiles={tiles}
                        layers={layers}
                        handlers={handlers}
                        width={across(tile.width)}
                        place={
                            layout.stacked
                                ? { height: `${down(tile.height)}px` }
                                : {
                                      // Its own cells and no others.
                                      gridColumn: `${tile.x + 1} / span ${tile.width}`,
                                      gridRow: `${tile.y + 1} / span ${tile.height}`,
                                  }
                        }
                    />
                ))}
            </div>
            <Actions
                actions={actions}
                onAct={handlers.onAct}
                width={layout.actionsBeside ? PREVIEW_ACTIONS : undefined}
            />
        </section>
    );
}

function Tile({
    tile,
    pageTiles,
    layers,
    handlers,
    width,
    place,
}: {
    tile: PreviewTile;
    /** The page's tiles as the server answered them: a pending tile asks again for each new page. */
    pageTiles: readonly PreviewTile[];
    layers: GetSymbolOutlineResult["layers"];
    handlers: PreviewHandlers;
    /** The tile's width in pixels, for what has to fit it. */
    width: number;
    place: React.CSSProperties;
}): React.JSX.Element | null {
    if (tile.state === "pending") {
        return (
            <PendingTile
                tile={tile}
                pageTiles={pageTiles}
                layers={layers}
                handlers={handlers}
                width={width}
                place={place}
            />
        );
    }
    if ((tile.state ?? "content") !== "content") {
        return (
            <StateTile
                tile={tile}
                place={place}
                onRemove={handlers.onRemoveTile}
            />
        );
    }
    switch (tile.kind) {
        case "identity":
            return (
                <EntryHead
                    tile={tile}
                    layers={layers}
                    handlers={handlers}
                    place={place}
                />
            );
        case "problems":
            return (
                <Panel
                    title={l10n.t("Problems")}
                    count={tile.count ?? undefined}
                    flush
                    className="prose-problems"
                    style={place}
                >
                    <Problems
                        entries={tile.entries ?? []}
                        onOpen={handlers.onOpenLocation}
                    />
                </Panel>
            );
        case "encyclopedia":
            return (
                <Panel title={l10n.t("Encyclopedia")} style={place}>
                    {tile.objectId &&
                        handlers.card(tile.objectId, width - PANEL_INSET)}
                </Panel>
            );
        case "hierarchy":
            return tile.objectId ? (
                <ModelTreePanel
                    model={tile.objectId}
                    place={place}
                    load={handlers.modelDetail}
                />
            ) : null;
        case "picture":
            return tile.objectId ? (
                <PicturePanel
                    name={tile.objectId}
                    place={place}
                    load={handlers.texture}
                />
            ) : null;
        case "texture":
            return tile.objectId ? (
                <TextureFactsPanel
                    name={tile.objectId}
                    place={place}
                    load={handlers.texture}
                />
            ) : null;
        case "waveform":
            return tile.objectId ? (
                <WaveformPanel
                    path={tile.objectId}
                    place={place}
                    load={handlers.sound}
                />
            ) : null;
        case "sound":
            return tile.objectId ? (
                <SoundFactsPanel
                    path={tile.objectId}
                    place={place}
                    load={handlers.sound}
                />
            ) : null;
        case "entries":
            // Every entry of the relation: the tile scrolls, so none is held back.
            return (
                <Panel
                    title={
                        tile.id
                            ? tileLabel(tile.id)
                            : relationLabel(tile.relation ?? "")
                    }
                    count={tile.count?.toLocaleString()}
                    flush
                    style={place}
                >
                    <EntryList
                        entries={tile.entries ?? []}
                        onOpen={(row) => handlers.onOpenRow(row)}
                        plain={isAbilityList(tile.relation)}
                    />
                </Panel>
            );
        case "relations":
            // Every relation the entry names, each under its own name with its count (#347).
            return (
                <Panel
                    title={tileLabel("relations")}
                    count={(tile.groups ?? [])
                        .reduce((sum, g) => sum + g.count, 0)
                        .toLocaleString()}
                    flush
                    style={place}
                >
                    {(tile.groups ?? []).map((group) => (
                        <section
                            key={group.relation}
                            className="relation-group"
                            aria-label={relationLabel(group.relation)}
                        >
                            <div className="relation-group-head">
                                <span>{relationLabel(group.relation)}</span>
                                <span className="section-count">
                                    {group.count.toLocaleString()}
                                </span>
                            </div>
                            <EntryList
                                entries={group.entries}
                                onOpen={(row) => handlers.onOpenRow(row)}
                            />
                        </section>
                    ))}
                </Panel>
            );
        case "documentation":
            return (
                <Panel title={l10n.t("Documentation")} style={place}>
                    <Documentation tile={tile} />
                </Panel>
            );
        case "values":
            // An enum's values, said rather than opened: a value is not an entry of its own.
            return (
                <Panel
                    title={relationLabel("values")}
                    count={tile.count?.toLocaleString()}
                    flush
                    style={place}
                >
                    <ul className="entry-list">
                        {(tile.entries ?? []).map((e) => (
                            <li key={e.name} className="entry-row plain">
                                <span className="entry-name">
                                    {e.name}
                                    {e.value && (
                                        <span className="entry-value">
                                            {e.value}
                                        </span>
                                    )}
                                </span>
                                {e.detail && (
                                    <span className="entry-detail">
                                        {e.detail}
                                    </span>
                                )}
                            </li>
                        ))}
                    </ul>
                </Panel>
            );
        default:
            return null;
    }
}

/** Whether a relation lists a unit's abilities, which are named rather than opened (#347). */
function isAbilityList(relation: string | null | undefined): boolean {
    return relation === "activeAbilities" || relation === "passiveAbilities";
}

/**
 * A tile the page left pending, filled by a request of its own: a definition's problems take its
 * whole file's diagnostics, and the page is drawn without waiting for them. Asked for once per page
 * (tileAnswers), however often the tile is drawn. Until the answer the tile stands in its place,
 * busy; an answer that never comes, or an entry the server no longer holds, is said inside the tile,
 * and the page around it stays.
 */
function PendingTile({
    tile,
    pageTiles,
    layers,
    handlers,
    width,
    place,
}: {
    tile: PreviewTile;
    pageTiles: readonly PreviewTile[];
    layers: GetSymbolOutlineResult["layers"];
    handlers: PreviewHandlers;
    width: number;
    place: React.CSSProperties;
}): React.JSX.Element {
    const id = tile.id ?? tile.kind;
    const load = handlers.tile;
    // A page's tile drawn again - in the arrange grid, or back out of it - has its answer at once.
    const [answer, setAnswer] = useState<
        GetSymbolPreviewTileResult | null | undefined
    >(() => settledTile(pageTiles, id)?.value);
    useEffect(() => {
        let live = true;
        const asked = askTile(pageTiles, id, load);
        if (asked.settled) {
            setAnswer(asked.settled.value);
            return;
        }
        setAnswer(undefined);
        void asked.answer.then((result) => {
            if (live) {
                setAnswer(result);
            }
        });
        return () => {
            live = false;
        };
    }, [pageTiles, id, load]);

    const filled = answer?.tile;
    if (filled) {
        // In the pending tile's cells: the answer is the tile unplaced.
        return (
            <Tile
                tile={{
                    ...filled,
                    id: tile.id,
                    x: tile.x,
                    y: tile.y,
                    width: tile.width,
                    height: tile.height,
                }}
                pageTiles={pageTiles}
                layers={layers}
                handlers={handlers}
                width={width}
                place={place}
            />
        );
    }
    return (
        <Panel title={tileLabel(id)} busy={answer === undefined} style={place}>
            <p className="empty">
                {answer === undefined
                    ? l10n.t("Loading...")
                    : answer === null
                      ? l10n.t("No answer in time")
                      : l10n.t("Not found")}
            </p>
        </Panel>
    );
}

/**
 * A tile with nothing to show for the entry, in its place (#347): empty where it applies and has
 * nothing - Problems with a check - out of scope where it does not apply, with the reason, and a
 * removed tile's placeholder, whose one action takes it out of the layout.
 */
function StateTile({
    tile,
    place,
    onRemove,
}: {
    tile: PreviewTile;
    place: React.CSSProperties;
    onRemove: (id: string) => void;
}): React.JSX.Element {
    const id = tile.id ?? tile.relation ?? tile.kind;
    if (tile.state === "removed") {
        return (
            <Panel title={tileLabel(id)} className="removed" style={place}>
                <div className="tile-face">
                    <span className="tile-reason">
                        <Icon name="removedTile" size={14} />
                        {l10n.t("Removed tile")}
                    </span>
                    <button
                        type="button"
                        className="link"
                        onClick={() => onRemove(id)}
                    >
                        {l10n.t("Remove from layout")}
                    </button>
                </div>
            </Panel>
        );
    }
    const outOfScope = tile.state === "outOfScope";
    const passed = tile.reason === "noProblems";
    return (
        <Panel
            title={tileLabel(id)}
            className={outOfScope ? "out-of-scope" : undefined}
            style={place}
        >
            <div className="tile-face">
                <span className="tile-reason">
                    {outOfScope && <Icon name="notApplicable" size={14} />}
                    {passed && (
                        <span className="passed">
                            <Icon name="check" size={14} />
                        </span>
                    )}
                    {tileReasonLabel(tile.reason)}
                </span>
            </div>
        </Panel>
    );
}

/**
 * A schema element's documentation, as its hover says it: its properties, its description and its
 * notes, each note led by what sort of note it is.
 */
function Documentation({ tile }: { tile: PreviewTile }): React.JSX.Element {
    const properties = tile.properties ?? [];
    const notes = tile.notes ?? [];
    if (properties.length === 0 && !tile.text && notes.length === 0) {
        return <p className="empty">{l10n.t("Not documented")}</p>;
    }
    return (
        <div className="documentation">
            {properties.length > 0 && (
                <dl className="kv-rows">
                    {properties.map((p) => (
                        <Fragment key={p.key}>
                            <dt>{propertyLabel(p.key)}</dt>
                            <dd>{propertyValue(p)}</dd>
                        </Fragment>
                    ))}
                </dl>
            )}
            {tile.text && <p className="doc-text">{tile.text}</p>}
            {notes.length > 0 && (
                <ul className="doc-notes">
                    {notes.map((n, i) => (
                        <li key={`${n.kind}-${i}`}>
                            <b>
                                {n.value
                                    ? `${noteLabel(n.kind)} ${n.value}`
                                    : noteLabel(n.kind)}
                            </b>
                            {n.text && <span> - {n.text}</span>}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

/**
 * The entry's header, the one bold thing on the page: its name, tags for what classifies it, and
 * where the definition the game uses comes from.
 */
function EntryHead({
    tile,
    layers,
    handlers,
    place,
}: {
    tile: PreviewTile;
    layers: GetSymbolOutlineResult["layers"];
    handlers: Pick<PreviewHandlers, "onOpenBase" | "onOpenLocation">;
    /** Its cells, on the preview grid. */
    place: React.CSSProperties;
}): React.JSX.Element | null {
    // The arrange mode's controls, given from around the tile (#347): the header has no title row of
    // its own, so it takes one while it is arranged.
    const chrome = useContext(PanelChrome);
    const entry = tile.entry;
    if (!entry) {
        return null;
    }
    return (
        <section
            className="panel entry-head"
            style={chrome ? { ...place, position: "relative" } : place}
        >
            {chrome && (
                <div className="dock-section-title">
                    {chrome.start}
                    <span className="dock-section-name">
                        {tileLabel("identity")}
                    </span>
                    <span className="title-end">{chrome.end}</span>
                </div>
            )}
            <div className="panel-body">
                <h2 className="entry-title">{entry.name}</h2>
                <div className="tag-row">
                    {entry.type && (
                        <span className="tag">{rowTypeLabel(entry)}</span>
                    )}
                    {entry.kinds.map((k) => (
                        <span key={k} className="tag">
                            {k}
                        </span>
                    ))}
                    <span className="tag outline">
                        {originLabel(entry.origin, entry.originName, layers)}
                    </span>
                </div>
                <dl className="kv-rows">
                    {tile.location && (
                        <>
                            <dt>{l10n.t("Defined in")}</dt>
                            <dd>
                                <button
                                    type="button"
                                    className="link"
                                    onClick={() =>
                                        handlers.onOpenLocation(tile.location!)
                                    }
                                >
                                    {locationLabel(tile.location)}
                                </button>
                            </dd>
                        </>
                    )}
                    {entry.overrides.length > 0 && (
                        <>
                            <dt>{l10n.t("Overrides")}</dt>
                            <dd>
                                {entry.overrides
                                    .map((o) => originLabel(o, null, layers))
                                    .join(", ")}
                            </dd>
                        </>
                    )}
                    {tile.variantOf && (
                        <>
                            <dt>{l10n.t("Variant of")}</dt>
                            <dd>
                                <button
                                    type="button"
                                    className="link"
                                    onClick={() =>
                                        handlers.onOpenBase(tile.variantOf!)
                                    }
                                >
                                    {tile.variantOf}
                                </button>
                            </dd>
                        </>
                    )}
                    {/* A model's counts: what it holds, at a glance beside where it comes from. */}
                    {(tile.facts ?? []).map((f) => (
                        <Fragment key={f.key}>
                            <dt>{factLabel(f.key)}</dt>
                            <dd className="number">
                                {f.value.toLocaleString()}
                            </dd>
                        </Fragment>
                    ))}
                    {/* The file on disk, for an asset or a script that has one. */}
                    {tile.file && (
                        <>
                            <dt>{l10n.t("Size")}</dt>
                            <dd className="number">
                                {fileSize(tile.file.size)}
                            </dd>
                            {typeof tile.file.lines === "number" && (
                                <>
                                    <dt>{l10n.t("Lines")}</dt>
                                    <dd className="number">
                                        {tile.file.lines.toLocaleString()}
                                    </dd>
                                </>
                            )}
                            {/* The day, which fits the header's column; the time is on its tooltip. */}
                            <dt>{l10n.t("Modified")}</dt>
                            <dd
                                title={new Date(
                                    tile.file.modified,
                                ).toLocaleString()}
                            >
                                {new Date(
                                    tile.file.modified,
                                ).toLocaleDateString()}
                            </dd>
                            <dt>{l10n.t("Created")}</dt>
                            <dd
                                title={new Date(
                                    tile.file.created,
                                ).toLocaleString()}
                            >
                                {new Date(
                                    tile.file.created,
                                ).toLocaleDateString()}
                            </dd>
                        </>
                    )}
                </dl>
            </div>
            {chrome?.overlay}
        </section>
    );
}

/**
 * The problems inside the definition, drawn as the Problems view draws them: under their file, the
 * mark, the message, then source(code) and the line, dim. A click goes to the line.
 */
function Problems({
    entries,
    onOpen,
}: {
    entries: PreviewEntry[];
    onOpen: (location: SymbolLocation) => void;
}): React.JSX.Element {
    const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
    const listed: ListedProblem[] = entries.map((e, i) => {
        const location = e.location ?? null;
        // A problem the server found in an asset is no diagnostic: it has no id to show.
        const diagnostic = !e.reason && !!e.detail;
        return {
            key: `${e.name}-${i}`,
            level: problemLook(e.severity ?? "warning").tone,
            message: problemMessage(e),
            source: diagnostic ? SERVER_SOURCE : null,
            code: diagnostic ? (e.detail ?? null) : null,
            place: location
                ? lineAndColumn(location.line, location.column ?? 0)
                : null,
            file: location ? fileOf(location.uri) : null,
            open: location ? () => onOpen(location) : null,
        };
    });

    return (
        <ProblemRows
            problems={listed}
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
        />
    );
}

/**
 * A picture's or a sound's reading, asked for when its tile opens; undefined until it arrives. The
 * loader keeps the reading, so the second tile of the same file asks nothing.
 */
function useReading<R>(
    key: string,
    load: (key: string) => Promise<R>,
): R | undefined {
    const [reading, setReading] = useState<R | undefined>();
    useEffect(() => {
        let live = true;
        setReading(undefined);
        void load(key).then((result) => {
            if (live) {
                setReading(result);
            }
        });
        return () => {
            live = false;
        };
    }, [key, load]);
    return reading;
}

/** A texture's picture, fitted to the tile over a checkered ground (#498). */
function PicturePanel({
    name,
    place,
    load,
}: {
    name: string;
    place: React.CSSProperties;
    load: (name: string) => Promise<TextureReading>;
}): React.JSX.Element {
    const reading = useReading(name, load);
    return (
        <Panel title={tileLabel("picture")} flush style={place}>
            <TextureCanvas reading={reading} />
        </Panel>
    );
}

/** What the file says about itself, its header alone where no decoder reads it: its dimensions, format, mip levels and alpha channel. */
function TextureFactsPanel({
    name,
    place,
    load,
}: {
    name: string;
    place: React.CSSProperties;
    load: (name: string) => Promise<TextureReading>;
}): React.JSX.Element {
    const reading = useReading(name, load);
    const facts = reading?.facts ?? null;
    return (
        <Panel title={tileLabel("texture")} style={place}>
            {reading === undefined ? null : facts === null ? (
                <p className="empty">{l10n.t("Not readable")}</p>
            ) : (
                <dl className="kv-rows">
                    <dt>{l10n.t("Dimensions")}</dt>
                    <dd className="number">
                        {l10n.t("{0} x {1}", facts.width, facts.height)}
                    </dd>
                    <dt>{l10n.t("Format")}</dt>
                    <dd>{facts.format}</dd>
                    <dt>{l10n.t("Mip levels")}</dt>
                    <dd className="number">{facts.mips.toLocaleString()}</dd>
                    <dt>{l10n.t("Alpha channel")}</dt>
                    <dd>
                        {facts.alpha === null
                            ? l10n.t("Unknown")
                            : facts.alpha
                              ? l10n.t("Yes")
                              : l10n.t("No")}
                    </dd>
                </dl>
            )}
        </Panel>
    );
}

/** A sound's waveform across the page (#499). It plays nothing: the sound player does. */
function WaveformPanel({
    path,
    place,
    load,
}: {
    path: string;
    place: React.CSSProperties;
    load: (path: string) => Promise<SoundReading>;
}): React.JSX.Element {
    const reading = useReading(path, load);
    return (
        <Panel title={tileLabel("waveform")} flush style={place}>
            <SoundCanvas reading={reading} />
        </Panel>
    );
}

/** What the decoded file says about itself: its length, sample rate, channels and encoding. */
function SoundFactsPanel({
    path,
    place,
    load,
}: {
    path: string;
    place: React.CSSProperties;
    load: (path: string) => Promise<SoundReading>;
}): React.JSX.Element {
    const reading = useReading(path, load);
    const facts = reading?.facts ?? null;
    return (
        <Panel title={tileLabel("sound")} style={place}>
            {reading === undefined ? null : facts === null ? (
                <p className="empty">{l10n.t("Not readable")}</p>
            ) : (
                <dl className="kv-rows">
                    <dt>{l10n.t("Duration")}</dt>
                    <dd className="number">
                        {facts.duration === null
                            ? l10n.t("Not playable")
                            : durationLabel(facts.duration)}
                    </dd>
                    <dt>{l10n.t("Sample rate")}</dt>
                    <dd className="number">{rateLabel(facts.sampleRate)}</dd>
                    <dt>{l10n.t("Channels")}</dt>
                    <dd>{channelsLabel(facts.channels)}</dd>
                    <dt>{l10n.t("Encoding")}</dt>
                    <dd>{facts.encoding}</dd>
                    <dt>{l10n.t("File size")}</dt>
                    <dd className="number">{fileSize(facts.size)}</dd>
                </dl>
            )}
        </Panel>
    );
}

/**
 * A model's bones, meshes and effects as the model preview's tree draws them - the same rows, the
 * same nesting and the same subtrees folded at first - read from the model by its project's server.
 * To look, not to act: the eyes and the inspector are the model preview's, a click away.
 */
function ModelTreePanel({
    model,
    place,
    load,
}: {
    model: string;
    place: React.CSSProperties;
    load: (model: string) => Promise<GetModelDetailResult | null>;
}): React.JSX.Element {
    const [answer, setAnswer] = useState<GetModelDetailResult | null>(null);
    const [collapsed, setCollapsed] = useState<Set<string> | null>(null);
    useEffect(() => {
        let live = true;
        setAnswer(null);
        setCollapsed(null);
        void load(model).then((result) => {
            if (live) {
                setAnswer(result ?? { detail: null, error: null });
            }
        });
        return () => {
            live = false;
        };
    }, [model, load]);

    const roots = useMemo(
        () =>
            answer?.detail ? buildTree(treeItemsFromDetail(answer.detail)) : [],
        [answer],
    );
    const folded = collapsed ?? defaultCollapsed(roots);
    const rows = visibleTreeRows(roots, folded);
    const toggle = (id: string) => {
        const next = new Set(folded);
        if (!next.delete(id)) {
            next.add(id);
        }
        setCollapsed(next);
    };

    return (
        <Panel
            title={tileLabel("hierarchy")}
            count={
                answer?.detail
                    ? answer.detail.bones.length.toLocaleString()
                    : undefined
            }
            flush
            style={place}
        >
            {answer === null ? (
                <p className="empty">{l10n.t("Loading...")}</p>
            ) : !answer.detail ? (
                <p className="empty">
                    {answer.error ?? l10n.t("The model could not be read")}
                </p>
            ) : (
                <ul className="tree-list">
                    {rows.map(({ node, expandable, expanded }) => (
                        <TreeRow
                            key={node.id}
                            id={node.id}
                            kind={node.kind}
                            name={node.name}
                            depth={node.depth}
                            expandable={expandable}
                            expanded={expanded}
                            onToggle={() => toggle(node.id)}
                        />
                    ))}
                </ul>
            )}
        </Panel>
    );
}

/**
 * Every relation in a preview: a name that opens what it names, and a quieter line saying what it
 * is or where. An entry with nothing to open is greyed, as in the table.
 */
function EntryList({
    entries,
    onOpen,
    plain = false,
}: {
    entries: PreviewEntry[];
    onOpen: (row: SymbolRow) => void;
    /** Names that are no entries of their own - a unit's abilities - said rather than opened. */
    plain?: boolean;
}): React.JSX.Element {
    if (entries.length === 0) {
        return <p className="empty">{l10n.t("None")}</p>;
    }
    if (plain) {
        return (
            <ul className="entry-list">
                {entries.map((e, i) => (
                    <li key={`${e.name}-${i}`} className="entry-row plain">
                        <span className="entry-name">{e.name}</span>
                        {e.detail && (
                            <span className="entry-detail">{e.detail}</span>
                        )}
                    </li>
                ))}
            </ul>
        );
    }
    return (
        <ul className="entry-list">
            {entries.map((e, i) => (
                <li key={`${e.name}-${i}`}>
                    <button
                        type="button"
                        className="entry-row"
                        disabled={!e.row?.page}
                        title={e.row?.page ? undefined : l10n.t("Not found")}
                        onClick={() => e.row && onOpen(e.row)}
                    >
                        <span className="entry-name">{e.name}</span>
                        {e.detail && (
                            <span className="entry-detail">{e.detail}</span>
                        )}
                    </button>
                </li>
            ))}
        </ul>
    );
}

/**
 * The entry's actions as dock tiles, in one order everywhere (`actionItems`): the type's default
 * first where it has one, go to definition next, the type's own after, copying the name last. One
 * that does not apply stays, disabled, with why. A column beside the grid when there is room for one,
 * a row above it when there is not.
 */
function Actions({
    actions,
    onAct,
    width,
}: {
    actions: SymbolAction[] | undefined;
    onAct: (action: string) => void;
    /** The column's width, beside the grid; absent when the actions run across above it. */
    width?: number;
}): React.JSX.Element {
    const items = actionItems(actions);
    return (
        <nav
            className="preview-actions"
            aria-label={l10n.t("Actions")}
            style={width ? { width: `${width}px` } : undefined}
        >
            <DockTileGrid>
                {items.map((c) => (
                    <DockTile
                        key={c.action}
                        glyph={<Icon name={ACTION_ICONS[c.action] ?? "open"} />}
                        label={c.label}
                        title={c.label}
                        disabled={c.disabled ?? false}
                        disabledReason={c.reason ?? ""}
                        onClick={() => onAct(c.action)}
                    />
                ))}
            </DockTileGrid>
        </nav>
    );
}

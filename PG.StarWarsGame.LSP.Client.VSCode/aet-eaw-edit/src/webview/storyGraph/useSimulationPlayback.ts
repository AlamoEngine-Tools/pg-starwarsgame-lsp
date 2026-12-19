// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The story simulator as the graph page plays it: the state the server last sent, the pace, the
// auto-resume and the lenses the person keeps, the queue that plays each step on the canvas, and
// every request the dock makes. The page tells it what arrives; it tells the page what to draw.

import {
    type RefObject,
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";
import {
    StoryGraphEdgeDto,
    StoryGraphNodeDto,
    StorySimStateDto,
    StorySimStepDto,
} from "../../protocol";
import { battleKeyOfNode } from "../../storyBattles";
import {
    DEFAULT_LENSES,
    DEFAULT_PACE,
    type SimLenses,
    type SimPace,
    type SimulationView,
} from "../../shared/simulationView";
import { prefersReducedMotion } from "../shared/reducedMotion";
import { type StoryGraphChannel } from "./channel";
import { type EditorHandle, type Session } from "./editor/handle";
import { retireLegacySimulation } from "./legacySimulation";
import { type SimActions, type SimSelection } from "./SimDock";
import {
    galacticReturnNode,
    hangingDecision,
    paceIntervalMs,
    selectionAnswered,
    shouldResumeAfterAnswer,
} from "./simModel";

/** The graph as the server sent it. */
export interface SimGraph {
    nodes: StoryGraphNodeDto[];
    edges: StoryGraphEdgeDto[];
}

/** The simulator as the page plays it, and what the page tells it. */
export interface SimulationPlayback {
    /** The state the server last sent, or null before the first. */
    state: StorySimStateDto | null;
    pace: SimPace;
    setPace: (next: SimPace) => void;
    playing: boolean;
    autoResume: boolean;
    setAutoResume: (on: boolean) => void;
    lenses: SimLenses;
    setLenses: (next: SimLenses) => void;
    /** What the server last refused, until the next state arrives. */
    notice: string | null;
    /** The whole trace seen so far. */
    steps: StorySimStepDto[];
    /** What the detail dialog beside the dock shows. */
    selection: SimSelection | null;
    select: (next: SimSelection | null) => void;
    /** The graph as the server sent it, for the dialogs' arming lines and the trace's names. */
    graphRef: RefObject<SimGraph>;
    /** Counts the graphs that arrived, so a dialog drawn from the last one is drawn again. */
    graphVersion: number;
    labelOf: (id: string) => string | undefined;
    /** Every request the dock can make. */
    actions: SimActions;
    /** A fresh state from the server; `replay` plays its steps before painting it. */
    apply: (state: StorySimStateDto | null, replay?: boolean) => void;
    /** The graph the page received. */
    takeGraph: (nodes: StoryGraphNodeDto[], edges: StoryGraphEdgeDto[]) => void;
    /** How the person plays the simulator, as the host keeps it; `carried` retires the page's own copy. */
    takeView: (view: SimulationView, carried: boolean) => void;
    /** The server refused a command, for this reason. */
    refused: (message: string) => void;
    /** The session changed on the server: its state is asked for. */
    refresh: () => void;
    /** Simulation entered: a simulation starts unless one runs. */
    start: () => void;
    /** Simulation left: a running simulation stops. */
    stop: () => void;
    /** A running simulation painted again over a graph rebuilt under it. */
    repaint: () => void;
    /** A node picked on the canvas: its detail opens beside the dock. */
    pickNode: (nodeId: string) => void;
}

export function useSimulationPlayback({
    post,
    session,
    editorRef,
}: {
    post: StoryGraphChannel["post"];
    session: Session;
    editorRef: RefObject<EditorHandle | null>;
}): SimulationPlayback {
    const sendSim = useCallback(
        (method: string, args?: Record<string, unknown>): void =>
            post({ type: "sim", method, args }),
        [post],
    );
    const simRequest = useCallback(
        (of: Session, method: string, args?: Record<string, unknown>): void =>
            sendSim(method, { sinceSeq: of.simLastSeq, ...(args ?? {}) }),
        [sendSim],
    );
    const [simState, setSimState] = useState<StorySimStateDto | null>(null);
    const simRef = useRef<StorySimStateDto | null>(null);
    // Playback: step deltas are played in order on one promise chain; the transport's timer only
    // sends the next tick once the previous response has landed (inFlight), and a halt or a
    // decision stops it.
    const playQueueRef = useRef<Promise<void>>(Promise.resolve());
    // The speed, auto-resume and the lenses are the person's, kept by the host (#505): the defaults
    // until it answers the first message.
    const [pace, setPaceState] = useState<SimPace>(DEFAULT_PACE);
    const paceRef = useRef(pace);
    const [playing, setPlaying] = useState(false);
    const playingRef = useRef(false);
    // Auto-resume: whether the last pause was the clock waiting on the author rather than the
    // reader pressing pause, and whether the state now arriving answers something - what decides
    // if play picks itself up again.
    const pausedForWaitRef = useRef(false);
    const [autoResume, setAutoResumeState] = useState(true);
    // Mirror for the state routine, which outlives the render that set it.
    const autoResumeRef = useRef(autoResume);
    autoResumeRef.current = autoResume;
    const [simLenses, setSimLensesState] = useState<SimLenses>(DEFAULT_LENSES);
    const simLensesRef = useRef(simLenses);
    simLensesRef.current = simLenses;
    // Whether the host has said how the simulator plays. Before that a change is made to the defaults,
    // and kept it would overwrite what the document holds.
    const simulationKnownRef = useRef(false);
    /** Has the host keep the three, as they are now. */
    const keepSimulation = useCallback(() => {
        if (simulationKnownRef.current) {
            post({
                type: "setSimulationView",
                view: {
                    pace: paceRef.current,
                    autoResume: autoResumeRef.current,
                    lenses: simLensesRef.current,
                },
            });
        }
    }, [post]);
    // What the server last refused, shown beside the chip until the next state arrives.
    const [simNotice, setSimNotice] = useState<string | null>(null);
    // Whether this battle panel already handed the reader back to the galaxy for its outcome.
    const resolvedOnceRef = useRef(false);
    // The decision the last state hung on, so it opens once when it becomes that and not per tick.
    const hangRef = useRef<string | null>(null);
    const answeredRef = useRef(false);
    const inFlightRef = useRef<number | null>(null);
    const setPace = useCallback(
        (next: SimPace) => {
            paceRef.current = next;
            setPaceState(next);
            keepSimulation();
        },
        [keepSimulation],
    );
    const setAutoResume = useCallback(
        (on: boolean) => {
            autoResumeRef.current = on;
            setAutoResumeState(on);
            keepSimulation();
        },
        [keepSimulation],
    );
    const setPlayingBoth = useCallback((next: boolean) => {
        playingRef.current = next;
        setPlaying(next);
    }, []);
    const [simSteps, setSimSteps] = useState<StorySimStepDto[]>([]);
    // Mirrors for the paint after a graph rebuild, which runs from a promise chain rather than a
    // render: the accumulated trace and the overlay routine itself.
    const simStepsRef = useRef<StorySimStepDto[]>([]);
    const applySimOverlayRef = useRef<
        ((state: StorySimStateDto | null, replay?: boolean) => void) | null
    >(null);
    // What the simulation's detail dialog shows, and which lenses the canvas wears.
    const [simSelection, setSimSelection] = useState<SimSelection | null>(null);
    // Mirror for the overlay routine, which decides whether a wait already has its decision open.
    const simSelectionRef = useRef<SimSelection | null>(null);
    simSelectionRef.current = simSelection;
    const setSimLenses = useCallback(
        (next: SimLenses) => {
            simLensesRef.current = next;
            setSimLensesState(next);
            keepSimulation();
        },
        [keepSimulation],
    );
    // The overview honours the lenses too, so a zoom across the LOD threshold changes nothing.
    useEffect(() => {
        editorRef.current?.setSimLenses(simLenses);
    }, [editorRef, simLenses]);
    // The graph as the server sent it, for the event dialog's arming lines and the trace's node names.
    // Refs rather than state: the graph changes rarely and the canvas already re-renders on it.
    const simGraphRef = useRef<{
        nodes: StoryGraphNodeDto[];
        edges: StoryGraphEdgeDto[];
    }>({ nodes: [], edges: [] });
    const [simGraphVersion, setSimGraphVersion] = useState(0);
    const labelOf = useCallback(
        (id: string): string | undefined =>
            simGraphRef.current.nodes.find((n) => n.id === id)?.label,
        [],
    );

    /**
     * A fresh state from the server. `replay` plays the delta steps before painting the final
     * state; a re-render of the graph passes false and only repaints, since those steps were
     * played already.
     */
    const applySimOverlay = useCallback(
        (state: StorySimStateDto | null, replay = true) => {
            simRef.current = state;
            setSimState(state);
            inFlightRef.current = null;
            setSimNotice(null);
            // A battle that has resolved takes no more ticks: play stops here rather than being
            // refused once per interval - and the moment the outcome lands, the galaxy takes the
            // reader back on the event the story goes on from, as the game returns to the galactic map.
            if (state?.outcome) {
                setPlayingBoth(false);
                if (state.scope && !resolvedOnceRef.current) {
                    resolvedOnceRef.current = true;
                    const target = galacticReturnNode(
                        simGraphRef.current.nodes,
                        simGraphRef.current.edges,
                        state.outcome,
                    );
                    if (target) {
                        post({
                            type: "revealScope",
                            nodeId: target,
                        });
                    }
                }
            } else {
                resolvedOnceRef.current = false;
            }
            const handle = editorRef.current;
            if (!state?.running) {
                session.simLastSeq = 0;
                setPlayingBoth(false);
                setSimSteps([]);
                simStepsRef.current = [];
                setSimSelection(null);
                handle?.resetSimVisuals();
                handle?.applyLifecycles(null);
                handle?.applyFireCounts(null);
                handle?.applyBattles(null);
                return;
            }
            const lifecycles = new Map(
                state.nodes.map((n) => [n.nodeId, n.lifecycle]),
            );
            const fireCounts = new Map(
                state.nodes.map((n) => [n.nodeId, n.fireCount]),
            );
            const nodeStates = new Map(state.nodes.map((n) => [n.nodeId, n]));
            const breakpoints = new Set(state.breakpoints);
            // Every state, not only a rebuild: the lens effect can run before the editor exists, and
            // the overview must dim from the first state on. Measured: without this the zoomed-out
            // view drew every unreached event at full strength while the detail view greyed it.
            handle?.setSimLenses(simLensesRef.current);
            // Play pauses itself only where the clock cannot go on: a breakpoint, or nothing left for
            // the clock alone to change. Not on a new decision - on a real campaign one arms nearly
            // every tick (measured on Underworld: play stopped after each tick and read as broken),
            // and stopping there is what run-to-decision is for.
            const waiting =
                state.interventions.length > 0 &&
                (state.clockPending ?? 1) === 0;
            // The decision the story hangs on (simModel.hangingDecision): a pending or starting battle
            // whatever the clock still owes, else - once the clock has nothing left - the decision
            // armed last. It opens beside the dock with its node in view the moment it becomes that
            // decision, and not again while it stays so: a dialog the reader closed stays closed until
            // the story hangs on something else.
            // A decision's dialog closes once the decision is answered - by its own answer, or by a
            // battle's outcome landing - rather than staying up with nothing left to answer.
            if (
                simSelectionRef.current &&
                selectionAnswered(simSelectionRef.current, state)
            ) {
                setSimSelection(null);
            }
            const battleDecision = state.interventions.find(
                (i) => i.kind === "battle",
            );
            const hang =
                battleDecision ??
                (waiting
                    ? hangingDecision(state.interventions, simStepsRef.current)
                    : null);
            const hangId = hang?.nodeId ?? null;
            if (hangId && hangId !== hangRef.current) {
                const current = simSelectionRef.current;
                if (!(
                    current?.kind === "decision" && current.nodeId === hangId
                )) {
                    setSimSelection({ kind: "decision", nodeId: hangId });
                    editorRef.current?.centerNode(hangId);
                }
            }
            hangRef.current = hangId;
            if (state.haltedAt || waiting) {
                // Remember that it was the wait, not the reader, that stopped play: an answer resumes it.
                if (playingRef.current && !state.haltedAt) {
                    pausedForWaitRef.current = true;
                }
                setPlayingBoth(false);
            } else if (
                answeredRef.current &&
                shouldResumeAfterAnswer({
                    autoResume: autoResumeRef.current,
                    pausedForWait: pausedForWaitRef.current,
                    stillWaiting: waiting,
                    halted: !!state.haltedAt,
                })
            ) {
                pausedForWaitRef.current = false;
                setPlayingBoth(true);
            }
            answeredRef.current = false;
            if (!handle) {
                session.simLastSeq = state.totalSteps;
                return;
            }
            // The battles' standing is the galactic session's word, whole every time.
            handle.applyBattles(state.battles ?? null);
            if (!replay) {
                // The graph was rebuilt under the simulation: paint everything the server's state says,
                // paths taken included, from the whole trace seen so far.
                handle.setSimLenses(simLensesRef.current);
                handle.applyLifecycles(lifecycles);
                handle.applyFireCounts(fireCounts);
                handle.applySimMarks(nodeStates, breakpoints);
                handle.applyFlow(simStepsRef.current);
                return;
            }
            // A rewind (seek, restart) hands back the trace from the top: repaint from nothing.
            const rewind =
                state.totalSteps < session.simLastSeq ||
                state.steps.some((s) => s.seq < session.simLastSeq);
            const fresh = session.simLastSeq === 0;
            const delta = rewind
                ? state.steps
                : state.steps.filter((s) => s.seq >= session.simLastSeq);
            session.simLastSeq = state.totalSteps;
            // The trace panel shows the whole record; each response carries only the steps after the
            // last one played, so they accumulate here and a rewind starts the record over.
            setSimSteps((prev) => {
                const next =
                    rewind || fresh ? [...state.steps] : [...prev, ...delta];
                simStepsRef.current = next;
                return next;
            });
            const tickMs =
                fresh || rewind || prefersReducedMotion()
                    ? 0
                    : Math.min(600, paceIntervalMs(paceRef.current) * 0.6);
            playQueueRef.current = playQueueRef.current
                .then(() => {
                    if (rewind) {
                        handle.resetSimVisuals();
                    }
                    return handle.playSimSteps(delta, tickMs);
                })
                .then(() => {
                    // The state is authoritative; playback only staged the way there.
                    handle.applyLifecycles(lifecycles);
                    handle.applyFireCounts(fireCounts);
                    handle.applySimMarks(nodeStates, breakpoints);
                })
                .catch(() => undefined);
        },
        [editorRef, post, session, setPlayingBoth],
    );
    applySimOverlayRef.current = applySimOverlay;

    // The transport timer: while playing in pulse or custom pace, request one tick per interval,
    // never more than one in flight. A response that never comes (an error dialog took it)
    // releases the slot after a few seconds so the timer cannot wedge.
    useEffect(() => {
        if (!playing || pace.mode === "step") {
            return;
        }
        const requestTick = (): void => {
            const now = Date.now();
            if (
                inFlightRef.current !== null &&
                now - inFlightRef.current < 5000
            ) {
                return;
            }
            inFlightRef.current = now;
            simRequest(session, "tick", { count: 1 });
        };
        requestTick();
        const id = setInterval(requestTick, paceIntervalMs(pace));
        return () => clearInterval(id);
    }, [playing, pace, session, simRequest]);

    // Every request the dock can make. Built once: the callbacks read refs, so a re-render of the
    // dock never has to wait for a new object.
    const simActions = useMemo<SimActions>(
        () => ({
            playPause: () => {
                if (paceRef.current.mode === "step") {
                    simRequest(session, "tick", { count: 1 });
                    return;
                }
                setPlayingBoth(!playingRef.current);
            },
            tick: () => {
                setPlayingBoth(false);
                simRequest(session, "tick", { count: 1 });
            },
            back: () => {
                setPlayingBoth(false);
                const tick = simRef.current?.tick ?? 0;
                if (tick > 0) {
                    sendSim("seek", { tick: tick - 1 });
                }
            },
            restart: () => {
                setPlayingBoth(false);
                sendSim("seek", { tick: 0 });
            },
            runToDecision: () => {
                setPlayingBoth(false);
                simRequest(session, "runToDecision");
            },
            satisfy: (nodeId) => {
                answeredRef.current = true;
                simRequest(session, "satisfyTrigger", { nodeId });
            },
            // Ruling a listener out answers the wait as much as firing it does; reconsidering does not.
            ruleOut: (nodeId, ruledOut) => {
                if (ruledOut) {
                    answeredRef.current = true;
                }
                simRequest(session, "ruleOut", { nodeId, ruledOut });
            },
            world: (change) => {
                answeredRef.current = true;
                simRequest(session, "world", { change });
            },
            // The battle's own panel, straight into Simulation when the reader is entering it; the
            // resolution names the battle, and the answer is this panel's own scope.
            openBattle: (battleKey, label, simulate) =>
                post({
                    type: "openScope",
                    scope: battleKey,
                    label,
                    simulate,
                }),
            resolveBattle: (battleKey, won, picks) => {
                answeredRef.current = true;
                simRequest(session, "resolveBattle", {
                    battle: battleKey,
                    won,
                    flags: picks?.length ? [...picks] : undefined,
                });
            },
            retryBattle: (battleKey) => {
                simRequest(session, "retryBattle", { battle: battleKey });
            },
            luaNotify: (id) => {
                answeredRef.current = true;
                simRequest(session, "luaNotify", { id });
            },
            setFlag: (flag, value) => {
                answeredRef.current = true;
                simRequest(session, "setFlag", { flag, value });
            },
            setBreakpoints: (nodeIds, onConditionalGates) =>
                sendSim("breakpoints", { nodeIds, onConditionalGates }),
            setMediaCompletes: (on) =>
                sendSim("options", { assumeMediaCompletes: on }),
            centerNode: (nodeId) => editorRef.current?.centerNode(nodeId),
            copy: (text) => post({ type: "copy", text }),
        }),
        [editorRef, post, sendSim, session, setPlayingBoth, simRequest],
    );

    const takeGraph = useCallback(
        (nodes: StoryGraphNodeDto[], edges: StoryGraphEdgeDto[]) => {
            simGraphRef.current = { nodes, edges };
            setSimGraphVersion((v) => v + 1);
        },
        [],
    );
    const takeView = useCallback((view: SimulationView, carried: boolean) => {
        simulationKnownRef.current = true;
        paceRef.current = view.pace;
        setPaceState(view.pace);
        setAutoResumeState(view.autoResume);
        setSimLensesState(view.lenses);
        if (carried) {
            retireLegacySimulation();
        }
    }, []);
    const refused = useCallback(
        (message: string) => {
            // The slot is free, play stops - the next tick would be refused the same way - and the
            // dock says why until the next state arrives.
            inFlightRef.current = null;
            setPlayingBoth(false);
            setSimNotice(message);
        },
        [setPlayingBoth],
    );
    const refresh = useCallback(
        () => simRequest(session, "getState"),
        [session, simRequest],
    );
    const start = useCallback(() => {
        if (!simRef.current?.running) {
            session.simLastSeq = 0;
            sendSim("start");
        }
    }, [sendSim, session]);
    const stop = useCallback(() => {
        if (simRef.current?.running) {
            setPlayingBoth(false);
            setSimSelection(null);
            sendSim("stop");
        }
    }, [sendSim, setPlayingBoth]);
    const repaint = useCallback(() => {
        if (simRef.current?.running) {
            applySimOverlayRef.current?.(simRef.current, false);
        }
    }, []);
    const pickNode = useCallback((nodeId: string) => {
        const kind = simGraphRef.current.nodes.find(
            (n) => n.id === nodeId,
        )?.kind;
        const battleKey = battleKeyOfNode(nodeId);
        if (kind === "Event") {
            setSimSelection({ kind: "node", nodeId });
        } else if (kind === "TacticalPlot" && battleKey) {
            setSimSelection({ kind: "battle", key: battleKey });
        }
    }, []);

    return {
        state: simState,
        pace,
        setPace,
        playing,
        autoResume,
        setAutoResume,
        lenses: simLenses,
        setLenses: setSimLenses,
        notice: simNotice,
        steps: simSteps,
        selection: simSelection,
        select: setSimSelection,
        graphRef: simGraphRef,
        graphVersion: simGraphVersion,
        labelOf,
        actions: simActions,
        apply: applySimOverlay,
        takeGraph,
        takeView,
        refused,
        refresh,
        start,
        stop,
        repaint,
        pickNode,
    };
}

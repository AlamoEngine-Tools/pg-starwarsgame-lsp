// Where a documentation capture run keeps its files, and what it is run for. Node only and free of the
// driver, so the config can read it before any session exists; run.mjs mirrors the folders.
import path from "node:path";
import { repo } from "../paths.js";

export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
export const COLOR_THEMES: Record<Theme, string> = {
    light: "Default Light Modern",
    dark: "Default Dark Modern",
};

/** Everything a run writes but the frames: the workspace, its pristine copy, results, rejected frames. */
export const root = path.join("C:\\temp\\aet-vscode", "doc-captures");
/** The showcase mod as the session opens it; its folder name is what the Explorer shows. */
export const workspace = path.join(root, "StevesEwokMod");
/** The same export, never opened, to restore a file a capture saved. */
export const pristine = path.join(root, "pristine");
/** The session's VS Code profile, emptied at every start. */
export const profile = path.join("C:\\temp\\aet-vscode", "doc-captures-ui");
/** Frames whose checks failed, kept for a look and never shipped. */
export const rejected = path.join(root, "rejected");
export const docsRepo =
    process.env.AET_DOCS_REPO ?? path.resolve(repo, "..", "eaw-doc-pages");
export const assets = path.join(docsRepo, "src", "assets", "editor");
/** Part of the window title, so the sizing scripts find this window and no other VS Code. */
export const WINDOW_TAG = "aet-doc-capture";
export const WIDTH = 1600;
export const HEIGHT = 1000;

/** The theme this session runs in; run.mjs starts one session per theme. */
export const theme = (process.env.AET_CAPTURE_THEME ?? "dark") as Theme;
/** The capture ids this session takes, in order. */
export const ids = (process.env.AET_CAPTURE_IDS ?? "")
    .split(",")
    .filter((id) => id !== "");
/** The workspace state the session opened: see plan.json. */
export const session = process.env.AET_CAPTURE_SESSION ?? "finished";
/** Where the session writes each capture's outcome for run.mjs. */
export const results =
    process.env.AET_CAPTURE_RESULTS ??
    path.join(root, `results.${theme}.${session}.json`);

/** A file of the workspace by its path under the mod's folder. */
export function file(...parts: string[]): string {
    return path.join(workspace, ...parts);
}

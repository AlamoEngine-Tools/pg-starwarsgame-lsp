// Every capture the suite takes, by the id of its brief. plan.json says which session each runs in and
// why the ones it does not take are skipped; run.mjs holds both lists to scripts/captures.json.
import { editorCaptures } from "./editor.js";
import { type Capture } from "./harness.js";
import { panelCaptures } from "./panels.js";
import { storyCaptures } from "./story.js";

export const captures: Record<string, Capture> = {
    ...editorCaptures,
    ...storyCaptures,
    ...panelCaptures,
};

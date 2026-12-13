// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Where the commands that opened an editor of their own land in the Mod Browser (#386): on a
// localisation file, which opens as the grid, on a story or a battle beneath its campaign.

import type {
    ModBrowserEntryTarget,
    ModBrowserPath,
    ModBrowserStoryTarget,
} from "./protocol/panels/modBrowser";

/** The outline of the languages, each holding the files it is in. */
const LOCALISATION_OUTLINE = "localisation";
/** The page every localisation file is an entry of. */
const LOCALISATION_FILES = "loc:files";
/** The outline whose one list is the campaigns, each holding its stories in its own place. */
const STORY_OUTLINE = "story";
const CAMPAIGN_LIST = "xml:Campaign";
/** A campaign's stories and a story's battles, as the server names the relations. */
const STORIES = "factions";
const BATTLES = "battles";

/** A localisation file, beneath its language; a file of a set of language files lands on the set. */
export function localisationTarget(filePath: string): ModBrowserEntryTarget {
    return {
        outline: LOCALISATION_OUTLINE,
        entry: { page: LOCALISATION_FILES, id: filePath },
    };
}

/**
 * A story beneath its campaign, or one battle of it beneath the story. The ids are the server's: a
 * story is its campaign and its faction, a battle the story and the battle's key.
 */
export function storyTarget(story: ModBrowserStoryTarget): ModBrowserPath {
    const told = `${story.campaign}/${story.faction}`;
    return {
        outline: STORY_OUTLINE,
        list: CAMPAIGN_LIST,
        steps: [
            { id: story.campaign },
            { relation: STORIES, id: told },
            ...(story.scope
                ? [{ relation: BATTLES, id: `${told}/${story.scope}` }]
                : []),
        ],
    };
}

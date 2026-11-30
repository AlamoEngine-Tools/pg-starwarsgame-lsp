// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Which credits grid a crawl command applies to (#384).
//
// The two crawl commands sit in the editor title bar, and a title-bar command carries no argument
// naming the tab it was pressed on. The standalone credits editor answered that with a static of
// its own; the grid is a page of the Mod Browser as well now, whose tab shows a credits file only
// some of the time. So the answer is kept here, once, for every kind of tab: the tab in front says
// which credits grid it shows, or that it shows none.
//
// No import of the editor's API, so the rule is tested without a window.

/** A credits grid, as far as a crawl command needs it. */
export interface CrawlSubject {
    /** Asks the grid for its staged rows: played over the grid, or opened in a tab beside. */
    requestCrawl(fullScreen: boolean): void;
}

export class CrawlTarget {
    private _tab: object | null = null;
    private _subject: CrawlSubject | null = null;

    /**
     * @param _announce Told whether a crawl can be asked for, each time that changes - what the
     *     title-bar buttons of a tab that shows credits only some of the time are shown by.
     */
    constructor(private readonly _announce: (available: boolean) => void) {}

    /** A tab came to the front, showing a credits grid or none. */
    front(tab: object, subject: CrawlSubject | null): void {
        this._tab = tab;
        this._set(subject);
    }

    /** What a tab shows changed. Counts for the tab in front alone. */
    shows(tab: object, subject: CrawlSubject | null): void {
        if (tab === this._tab) {
            this._set(subject);
        }
    }

    /** A tab closed. */
    closed(tab: object): void {
        if (tab === this._tab) {
            this._tab = null;
            this._set(null);
        }
    }

    /** Asks the credits grid in front for its crawl; nothing where the tab in front shows none. */
    request(fullScreen: boolean): void {
        this._subject?.requestCrawl(fullScreen);
    }

    private _set(subject: CrawlSubject | null): void {
        const was = this._subject !== null;
        this._subject = subject;
        if (was !== (subject !== null)) {
            this._announce(subject !== null);
        }
    }
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// Rules that are written once. Each of these had a second copy, and the copies disagreed: seven
// ways to compare two paths (#324) - an eighth came back with the Mod Browser, which kept a trailing
// slash - and a message listener per page, each with its own cast of what arrived (#208).

const assert = require('node:assert/strict');
const {describe, it} = require('node:test');
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
const sources = fs
    .readdirSync(SRC, {recursive: true})
    .map((file) => file.replace(/\\/g, '/'))
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));
const holding = (pattern, files = sources) =>
    files.filter((file) => pattern.test(fs.readFileSync(path.join(SRC, file), 'utf8')));

describe('a rule written once', () => {
    it('folds a path to compare it in pathKey.ts alone', () => {
        assert.deepEqual(holding(/replace\(\/\\\\\/g, "\/"\)[\s\S]{0,60}\.toLowerCase\(\)/), ['pathKey.ts']);
    });

    // A page listens through `useHostMessages`, an editor on a channel through `useChannelMessages`,
    // and a question outside a component through `hostAnswer` or the request relay.
    it('listens to the host in the shared modules and the channels alone', () => {
        const webview = sources.filter((file) => file.startsWith('webview/') && !file.startsWith('webview/shared/'));
        assert.deepEqual(holding(/\.listen\(/, webview).sort(), [
            'webview/loc/pageChannel.ts',
            'webview/storyGraph/channel.ts',
        ]);
    });
});

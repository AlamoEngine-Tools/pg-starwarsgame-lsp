// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// How a component reaches the editor session it belongs to.
//
// The page provides its session to everything it renders. The node views are rendered by rete, each
// in a root of its own, where the page's context does not reach: the editor wraps each of them in
// the same provider, so a component reads its session the same way wherever it is mounted.

import React, { createContext, useContext } from "react";

import { type EditorSession, type SessionEditor } from "./session";

// The context itself is untyped in the editor's type: each page asks for its own through the hook.
const EditorSessionContext = createContext<unknown>(null);

export function EditorSessionProvider<TEditor extends SessionEditor>(props: {
    session: EditorSession<TEditor>;
    children: React.ReactNode;
}): React.JSX.Element {
    return (
        <EditorSessionContext.Provider value={props.session}>
            {props.children}
        </EditorSessionContext.Provider>
    );
}

/** The session of the editor this component is part of. Fails outside one. */
export function useEditorSession<
    TEditor extends SessionEditor = SessionEditor,
>(): EditorSession<TEditor> {
    const session = useContext(EditorSessionContext);
    if (!session) {
        throw new Error(
            "No editor session: the component is outside an editor.",
        );
    }
    return session as EditorSession<TEditor>;
}

/** The component, rendered inside the session. For the views rete mounts in roots of their own. */
export function inSession<TEditor extends SessionEditor, P extends object>(
    session: EditorSession<TEditor>,
    View: React.ComponentType<P>,
): React.ComponentType<P> {
    return function InSession(props: P): React.JSX.Element {
        return (
            <EditorSessionProvider session={session}>
                <View {...props} />
            </EditorSessionProvider>
        );
    };
}

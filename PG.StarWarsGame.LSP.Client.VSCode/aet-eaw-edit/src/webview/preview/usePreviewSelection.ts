// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// What the reader has picked in the preview: the tree rows selected - which the viewport boxes and
// whose bones it labels - from the tree, a weapon row's fire bone or a targeting mark, and the
// hardpoint a mark stands for, which aims the attacker.

import {
    type Dispatch,
    type RefObject,
    type SetStateAction,
    useCallback,
    useMemo,
    useState,
} from "react";
import { type PreviewScene } from "../../protocol/modelPreview";
import { boneIndexOfRow, toggleSelected } from "./previewTree";
import { boneRowIndex } from "./weaponRows";
import { type PreviewViewport } from "./viewport";

/** What usePreviewSelection reads from the rest of the preview. */
export interface PreviewSelectionInputs {
    sceneRef: RefObject<PreviewScene | null>;
    viewportRef: RefObject<PreviewViewport | null>;
    /**
     * The combat lens's aim. The lens is made after the selection, which the panels it feeds read
     * first, so its setter is handed over through a ref the page fills once the lens exists.
     */
    fireTargetRef: RefObject<Dispatch<SetStateAction<string>> | null>;
}

export type PreviewSelection = ReturnType<typeof usePreviewSelection>;

export function usePreviewSelection({
    sceneRef,
    viewportRef,
    fireTargetRef,
}: PreviewSelectionInputs) {
    /** Multi-select, so a run of meshes can be switched together. */
    const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
    const [anchor, setAnchor] = useState<string | null>(null);
    /* No `selectedBone` state. It was a single index kept beside `selected`, which is a set of
       rows - two pieces of state for one fact, and the smaller one won: picking a second fire bone
       drew its axes and silently took the first one's away. The indices are DERIVED below. */

    /**
     * Drops the selection, and with it the box drawn round it in the viewport.
     *
     * The bone labels it lit go too, because they are derived from it: a label left lit for a row
     * nothing is pointing at is the same defect in a different place.
     */
    const clearSelection = useCallback(() => {
        setSelected(new Set());
        setAnchor(null);
    }, []);

    /**
     * Points at a bone from somewhere that is not the tree.
     *
     * Sets exactly what a tree click sets - the row selection that draws the box, and the bone the
     * labels highlight - so a muzzle picked off a weapon row and the same bone picked in the tree
     * are one state rather than two that can disagree.
     */
    const selectBoneRow = useCallback((rowId: string | undefined): void => {
        if (rowId === undefined) {
            return;
        }

        // TOGGLES into the selection rather than replacing it. Replacing meant a weapon with two
        // fire points could never have both boxed at once - press the second and the first let go -
        // and comparing two fire points is the whole reason for pressing either.
        setSelected((current) => {
            const next = toggleSelected(current, rowId);

            setAnchor(next.has(rowId) ? rowId : null);

            return next;
        });
    }, []);

    /**
     * Picks the hardpoint a targeting mark stands for, or lets it go.
     *
     * Aims the attacker at it, which is what the marks are FOR - they show what can be shot - and
     * selects its attachment bone so the viewport boxes it too.
     *
     * A second click on the same mark clears both again, exactly as a second click on a tree row or
     * a bone label does. Anything that can be selected has to be UN-selectable from the same
     * control: the first build only ever selected, so once a mark had been clicked there was no way
     * back to an unselected ship without going hunting in the tree.
     */
    const selectHardpoint = useCallback(
        (hardpointId: string): void => {
            const bone = sceneRef.current?.hardpoints.find(
                (h) => h.id === hardpointId,
            )?.attachBone;
            const rowId =
                bone === null || bone === undefined
                    ? undefined
                    : boneRowIndex(
                          viewportRef.current?.rows.treeItems() ?? [],
                      ).get(bone.toLowerCase());

            fireTargetRef.current?.((current) => {
                const isSame = current === hardpointId;

                // The bone selection travels WITH the target - one press, one meaning - so it is
                // settled here rather than by a second reducer that could disagree about which hardpoint
                // is current.
                if (isSame) {
                    setSelected(new Set());
                    setAnchor(null);
                } else if (rowId !== undefined) {
                    setSelected(new Set([rowId]));
                    setAnchor(rowId);
                }

                return isSame ? "hull" : hardpointId;
            });
        },
        [fireTargetRef, sceneRef, viewportRef],
    );

    /* The bones the selected ROWS stand for. Derived rather than stored, so a bone cannot be lit
       while its row is not - which is exactly what the old single index kept doing. */
    const selectedBones = useMemo(
        () =>
            new Set(
                [...selected]
                    .map(boneIndexOfRow)
                    .filter((index): index is number => index !== null),
            ),
        [selected],
    );

    return {
        selected,
        setSelected,
        anchor,
        setAnchor,
        clearSelection,
        selectBoneRow,
        selectHardpoint,
        selectedBones,
    };
}

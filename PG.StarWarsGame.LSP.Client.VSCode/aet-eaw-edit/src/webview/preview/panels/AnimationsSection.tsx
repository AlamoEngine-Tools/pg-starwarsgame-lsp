// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

// The clip library, grouped by family and action, each action a tile that plays it.

import type { AnimationTransport } from "../useAnimationTransport";
import * as l10n from "@vscode/l10n";
import type { PreviewAnimationSets } from "../../../protocol/modelPreview";
import { DockSection } from "../../shared/DockSection";
import { Icon } from "../../shared/Icon";
import { PlayCard } from "../../shared/PlayCard";
import { AnimationTile } from "../AnimationTile";
import { animationSetPill, setName } from "../animationSets";

export interface AnimationsSectionProps {
    player: AnimationTransport;
    /** The set the scene plays (#164), or null for a scene that names none. */
    sets?: PreviewAnimationSets | null;
    /** Whether the list of sets is open beside the section. */
    setOpen?: boolean;
    onToggleSet?: () => void;
}

export function AnimationsSection({
    player,
    sets = null,
    setOpen = false,
    onToggleSet,
}: AnimationsSectionProps): React.JSX.Element {
    const pill = sets === null ? null : animationSetPill(sets);

    return (
        <DockSection
            title={l10n.t("Animations")}
            count={player.animations.length}
            lead={
                pill !== null &&
                sets !== null && (
                    // Whose clips the list holds, and the way to another model's. In the title
                    // because it says what the count beside it is a count of.
                    <button
                        type="button"
                        className={
                            "pill-select anim-set-pill" +
                            (pill.chosen ? " chosen" : "") +
                            (setOpen ? " active" : "")
                        }
                        aria-haspopup="dialog"
                        aria-expanded={setOpen}
                        title={pill.title}
                        onClick={onToggleSet}
                    >
                        <span className="pill-value">{pill.name}</span>
                        {pill.chosen ? (
                            <span className="pill-flag chosen">
                                <Icon name="warning" size={12} />
                            </span>
                        ) : (
                            sets.override && (
                                <span className="pill-flag declared">
                                    <Icon name="animationOverride" size={12} />
                                </span>
                            )
                        )}
                        <span className="pill-mark" aria-hidden="true">
                            <Icon name="picker" size={12} />
                        </span>
                    </button>
                )
            }
        >
            {player.animations.length === 0 ? (
                <div className="field-note">
                    {sets === null
                        ? l10n.t("No animations")
                        : l10n.t(
                              "No animations found for the model {0}",
                              setName(sets.current),
                          )}
                </div>
            ) : (
                <div className="anim-list">
                    {/* A dropdown made every clip but one invisible, and hid
                                            the one thing a modder wants from an animation list:
                                            what KINDS of motion this unit has.

                                            The rest pose is a card of the clips' own shape, its stop
                                            in their play column. It was a row half their height
                                            with its glyph beside the name (#294, review). */}
                    <PlayCard
                        name={l10n.t("Rest pose")}
                        title={l10n.t("Stop - show the rest pose")}
                        icon="stop"
                        active={player.animation === null}
                        pressed={player.animation === null}
                        onPress={() => player.setAnimation(null)}
                    />

                    {/* Family, then action, then its takes.

                                            Three levels because the names carry three facts and
                                            flattening them lost two: nine idle files read as nine
                                            idles rather than as ONE idle the engine has nine
                                            recordings of, and `crouchidle` read as its own kind of
                                            motion rather than as the idle held while the unit is
                                            spread out. See `animationNames.ts`.

                                            Tiles and a foldable heading, which is the shape the
                                            story graph's palette already uses for its events and
                                            rewards - the reader asked for that one by name. */}
                    {player.animationGroups.map((group) => {
                        const folded = player.foldedFamilies.has(group.family);

                        return (
                            <div
                                className="dock-section anim-family"
                                key={group.family}
                            >
                                <div
                                    className="dock-section-title as-fold"
                                    role="button"
                                    tabIndex={0}
                                    aria-expanded={!folded}
                                    title={
                                        folded
                                            ? l10n.t(
                                                  "Open {0}",
                                                  group.label.toLowerCase(),
                                              )
                                            : l10n.t(
                                                  "Fold {0} away",
                                                  group.label.toLowerCase(),
                                              )
                                    }
                                    onClick={() =>
                                        player.toggleFamily(group.family)
                                    }
                                    onKeyDown={(event) => {
                                        if (
                                            event.key === "Enter" ||
                                            event.key === " "
                                        ) {
                                            event.preventDefault();
                                            player.toggleFamily(group.family);
                                        }
                                    }}
                                >
                                    <Icon
                                        name={folded ? "collapsed" : "expanded"}
                                        size={13}
                                    />
                                    {group.label}
                                    <span className="title-end">
                                        <span className="section-count">
                                            {group.actions.length}
                                        </span>
                                    </span>
                                </div>

                                {!folded && (
                                    <div className="anim-list">
                                        {group.actions.map((action) => (
                                            <AnimationTile
                                                key={action.id}
                                                action={action}
                                                playing={player.animation}
                                                running={player.playing}
                                                overlay={player.overlay}
                                                goesOver={player.playsOver(
                                                    action.takes[0].name,
                                                )}
                                                onPress={player.pressAction}
                                                onPressTake={player.pressTake}
                                            />
                                        ))}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </DockSection>
    );
}

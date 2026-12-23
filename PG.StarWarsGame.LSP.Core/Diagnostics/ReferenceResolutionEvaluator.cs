// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Core.Diagnostics;

/// <summary>
///     Shared cross-language reference validation. Used by both the XML diagnostics pipeline and
///     the Lua diagnostics publisher so that the GameObjectType wildcard exemption, message text,
///     and severity are consistent across languages.
/// </summary>
public static class ReferenceResolutionEvaluator
{
    /// <summary>
    ///     Evaluates a reference and returns a diagnostic, or <c>null</c> when the reference is valid.
    /// </summary>
    /// <param name="targetId">The referenced id, as written.</param>
    /// <param name="expectedTypeName">The type the slot expects, or null when any type will do.</param>
    /// <param name="resolved">The symbol the id resolved to, or null when nothing did.</param>
    /// <param name="indexedTypeNames">
    ///     Every type name the workspace index holds at least one instance of, or <c>null</c> from a
    ///     caller that does not track it. When an unresolved reference expects a type absent from this
    ///     set, the type is not indexed AT ALL - the name cannot be judged, and saying no such object
    ///     exists would be false. See <see cref="DiagnosticIds.ReferenceTypeNotIndexed" />.
    /// </param>
    /// <param name="expectedKind">
    ///     Set when the slot's <c>referenceType</c> names an object KIND rather than a type. What
    ///     the slot accepts is then a predicate over the object's content, so the type name it
    ///     happens to carry says nothing - a planet declared as <c>&lt;My_Planet&gt;</c> is a planet.
    /// </param>
    /// <param name="index">
    ///     Needed to judge a kind, since behaviours come through the variant chain. Without it, and
    ///     for a predicate resting on facts the index does not hold, the reference goes unjudged:
    ///     an error on data we cannot read is the one outcome the author cannot act on.
    /// </param>
    /// <param name="messages">The catalogue the message is taken from.</param>
    /// <param name="exactCase">
    ///     The game reaches this target by the name as written (a Lua <c>StoryModeEvents</c> key),
    ///     so a definition that matches only by case is reported rather than accepted.
    /// </param>
    public static (string Message, DiagnosticId Id)? Evaluate(
        string targetId, string? expectedTypeName, GameSymbol? resolved, IMessageCatalog messages,
        IReadOnlySet<string>? indexedTypeNames = null,
        ObjectKindDefinition? expectedKind = null, GameIndex? index = null, bool exactCase = false)
    {
        // A kind is judged by what the object IS, so it is answered here and the type name is never
        // consulted: the index types a planet "GameObjectType" like everything else in its file, and
        // comparing that against "Planet" is the mismatch kinds exist to stop reporting.
        if (resolved is not null && expectedKind is not null && !IsCaseOnlyMatch(targetId, resolved, exactCase))
            return KindMismatch(targetId, resolved, expectedKind, messages, index);

        return EvaluateByType(targetId, expectedTypeName, resolved, indexedTypeNames, exactCase) is { } judged
            ? (messages.Format(judged.Message), judged.Id)
            : null;
    }

    /// <summary>
    ///     <see cref="Evaluate" /> for a slot that names a type rather than a kind, with the message
    ///     left as catalogue text for a caller that formats at the edge, such as a story dialog script.
    /// </summary>
    /// <param name="targetId">The referenced id, as written.</param>
    /// <param name="expectedTypeName">The type the slot expects, or null when any type will do.</param>
    /// <param name="resolved">
    ///     The symbol the id resolved to, preferring <paramref name="expectedTypeName" />'s id space,
    ///     or null when nothing did.
    /// </param>
    /// <param name="indexedTypeNames">As for <see cref="Evaluate" />.</param>
    /// <param name="exactCase">As for <see cref="Evaluate" />.</param>
    public static (CatalogueText Message, DiagnosticId Id)? EvaluateByType(
        string targetId, string? expectedTypeName, GameSymbol? resolved,
        IReadOnlySet<string>? indexedTypeNames = null, bool exactCase = false)
    {
        // Scoped ability IDs are stored as "OWNER$name"; show only the bare name to the user.
        var displayId = StripOwnerPrefix(targetId);

        if (resolved is null)
        {
            // An EMPTY set means nothing is indexed yet - startup, or a fixture - not that this type
            // is unsupported. Claiming "not indexed yet" there would silence every genuine missing
            // reference until the index loads. ListMapHandler guards its key lookup the same way.
            if (expectedTypeName is not null && indexedTypeNames is { Count: > 0 }
                                             && !indexedTypeNames.Contains(expectedTypeName))
                // The gap is the tool's (the AI tree, for one, is a later milestone), so the notice
                // names it as an unsupported check rather than as something missing from the data.
                return (new CatalogueText("ReferenceResolution_CannotVerify", displayId, expectedTypeName),
                    DiagnosticIds.ReferenceTypeNotIndexed);

            return (new CatalogueText("ReferenceResolution_CannotResolve", displayId),
                DiagnosticIds.UnresolvedReference);
        }

        if (IsCaseOnlyMatch(targetId, resolved, exactCase))
            return (new CatalogueText("ReferenceResolution_CaseOnlyMatch", displayId, resolved.Id),
                DiagnosticIds.CaseOnlyMatch);

        if (expectedTypeName is null)
            return null;

        if (string.Equals(expectedTypeName, GameTypeNames.GameObjectType, StringComparison.OrdinalIgnoreCase))
            return null;

        if (string.Equals(resolved.TypeName, expectedTypeName, StringComparison.OrdinalIgnoreCase))
            return null;

        // SpecialAbility has no schema-level type hierarchy (types.yaml lists concrete ability
        // subtypes as flat siblings) - consult the hardcoded family allowlist instead of requiring
        // an exact match, so e.g. GUI_Activated_Ability_Name accepts any concrete ability type.
        if (string.Equals(expectedTypeName, "SpecialAbility", StringComparison.OrdinalIgnoreCase) &&
            resolved.TypeName is not null && SpecialAbilityTypeFamily.TypeNames.Contains(resolved.TypeName))
            return null;

        return (new CatalogueText("ReferenceResolution_TypeMismatch", displayId, expectedTypeName, resolved.TypeName),
            DiagnosticIds.TypeMismatch);
    }

    // The index folds case, as the game does for almost every name. Where the game does not, a
    // definition found only by case is one the game never finds.
    private static bool IsCaseOnlyMatch(string targetId, GameSymbol resolved, bool exactCase)
    {
        return exactCase && !string.Equals(resolved.Id, targetId, StringComparison.Ordinal);
    }

    private static (string Message, DiagnosticId Id)? KindMismatch(string targetId, GameSymbol resolved,
        ObjectKindDefinition expectedKind, IMessageCatalog messages, GameIndex? index)
    {
        if (index is null || ObjectKinds.Match(index, resolved, expectedKind) != KindMatch.No)
            return null;

        var id = StripOwnerPrefix(targetId);
        var message = expectedKind.Behaviors.Count > 0
            ? messages.Format("ReferenceResolution_KindWithoutBehaviour", id, expectedKind.Kind,
                string.Join(messages.Format("ReferenceResolution_BehaviourSeparator"), expectedKind.Behaviors))
            : messages.Format("ReferenceResolution_KindMismatch", id, expectedKind.Kind);
        return (message, DiagnosticIds.TypeMismatch);
    }

    /// <summary>
    ///     Returns the user-visible portion of a symbol ID, stripping an owner prefix separated by
    ///     <c>$</c> (e.g. <c>"MY_UNIT$Medic_Healing"</c> -> <c>"Medic_Healing"</c>).
    ///     IDs without a <c>$</c> are returned as-is.
    /// </summary>
    public static string StripOwnerPrefix(string id)
    {
        var idx = id.IndexOf('$');
        return idx >= 0 ? id[(idx + 1)..] : id;
    }
}
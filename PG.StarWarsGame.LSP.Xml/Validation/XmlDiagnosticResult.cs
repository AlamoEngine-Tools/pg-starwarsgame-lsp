// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;

namespace PG.StarWarsGame.LSP.Xml.Validation;

/// <summary>
///     Lightweight diagnostic observation returned by a handler. Position comes from the originating
///     <see cref="XmlFact" />; override fields are used only when a handler must report at a different
///     location than the fact (e.g. each occurrence in a duplicate-tag set).
///     <see cref="OverrideEndLine" />/<see cref="OverrideEndColumn" /> mirror
///     <see cref="XmlFact.EndLine" />/<see cref="XmlFact.EndColumn" /> - set them when a handler needs
///     a cross-line range different from what the fact itself carries; otherwise the fact's own
///     EndLine/EndColumn (if any) are used.
///     <para>
///         The level is the id's: <see cref="DiagnosticId.DefaultLevel" /> of <see cref="Id" />, or of
///         the handler's default id the registry stamps on. <see cref="Level" /> is set only to
///         promote or demote that, and says why at the call site.
///     </para>
/// </summary>
public record XmlDiagnosticResult(
    string Message,
    int? OverrideLine = null,
    int? OverrideColumn = null,
    int? OverrideLength = null,
    string? SuggestedFix = null,
    string? CreateLocalisationKey = null,
    string? SquadronSyncJson = null,
    IReadOnlyList<XmlDiagnosticTag>? Tags = null,
    bool RemoveRedundantOverride = false,
    int? OverrideEndLine = null,
    int? OverrideEndColumn = null,
    // Navigable companion positions rendered as LSP DiagnosticRelatedInformation (clickable in
    // the editor) - e.g. the OTHER definitions of a duplicate symbol. Only editor-openable
    // file:// URIs belong here.
    IReadOnlyList<XmlRelatedLocation>? RelatedLocations = null,
    // Marks the diagnostic as eligible for the "remove earlier duplicate occurrences" quick fix
    // (duplicate singleton tags within one object; the game keeps the last occurrence).
    bool OfferRemoveEarlierDuplicates = false,
    // Stable identity of this KIND of diagnostic, published as the LSP diagnostic code and used to
    // match suppressions. Always a member of DiagnosticIds - never constructed inline. Null only
    // while a handler has not been given an id yet (#68); such a diagnostic cannot be suppressed
    // by id, so the goal is that none remain.
    DiagnosticId? Id = null,
    // NEW PARAMETERS GO HERE, AT THE END. This record is constructed in well over a hundred places
    // and some of those pass positionally, so inserting a parameter in the middle silently rebinds
    // every argument after it - the compiler is happy, the diagnostic comes out wrong, and only a
    // guard that happens to cover that handler notices. Appending cannot do that.
    //
    // Title for the SuggestedFix quick fix, where "Replace with 'X'" would understate what is on
    // offer. The engine repairs several of these values itself at load, and applying its own
    // correction changes nothing about how the game behaves - it only stops the file from
    // disagreeing with it. That is a different proposition from a spelling suggestion, which
    // changes everything, so it does not read the same in the lightbulb menu.
    string? FixTitle = null,
    // The engine's own correction, where it lands somewhere other than the reported range - see
    // XmlEngineRepair. Null unless the repair was read out of the binary.
    XmlEngineRepair? EngineRepair = null,
    // A level other than the id's default: a promotion or demotion, never a restatement of it.
    DiagnosticLevel? Level = null)
{
    /// <summary>The level this result is reported at: <see cref="Level" />, else its id's default.</summary>
    /// <exception cref="InvalidOperationException">Neither is known.</exception>
    public DiagnosticLevel Severity =>
        Level ?? Id?.DefaultLevel ?? throw new InvalidOperationException(
            $"No level for '{Message}': its id {Id?.ToString() ?? "(none)"} declares none and the result sets none.");
}

/// <summary>A navigable location referenced by a diagnostic (LSP related information).</summary>
public sealed record XmlRelatedLocation(string Uri, int Line, int? Column, string Message);
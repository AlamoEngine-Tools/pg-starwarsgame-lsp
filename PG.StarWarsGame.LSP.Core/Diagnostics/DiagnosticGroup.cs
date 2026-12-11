// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Messages;

namespace PG.StarWarsGame.LSP.Core.Diagnostics;

/// <summary>
///     Coarse category of a <see cref="DiagnosticId" /> - the first segment of
///     <c>aetswg-000-0000</c>. Grouping exists so a user can silence a whole class of diagnostic
///     ("stop checking whether asset files exist") without listing every id.
///     <para>
///         This axis is deliberately independent of the schema's <c>valueGroup</c> and of
///         <c>validationOverride.validationId</c>: those describe what a tag's value <em>is</em>,
///         whereas this describes what kind of problem was <em>reported</em>. Numbers are a
///         published contract - append new groups, never renumber existing ones.
///     </para>
///     <para>
///         Each member's summary is the line a reader sees next to the group's name, the
///         <c>DiagnosticGroupDescription_*</c> text of the catalogue; the remarks are for us.
///     </para>
/// </summary>
public enum DiagnosticGroup
{
    /// <summary>References that do not resolve, or are empty where a target is required</summary>
    /// <remarks>A reference that does not resolve, or is empty where a target is required.</remarks>
    References = 1,

    /// <summary>Values outside the set their enum allows</summary>
    /// <remarks>A value outside the set its enum allows.</remarks>
    Enums = 2,

    /// <summary>Malformed numbers, booleans, and tuples, and lists with the wrong number of items</summary>
    /// <remarks>Malformed scalars and tuples: numbers, booleans, value shape and arity.</remarks>
    Values = 3,

    /// <summary>Model, texture, audio, and map files that are missing or unreadable</summary>
    /// <remarks>Referenced asset file (model, texture, audio, map) is missing or unreadable.</remarks>
    Assets = 4,

    /// <summary>Localisation keys and the text tables behind them</summary>
    Localisation = 5,

    /// <summary>Duplicated singleton tags and misplaced or repeated elements</summary>
    /// <remarks>Document structure: duplicated singleton tags, misplaced or repeated elements.</remarks>
    Structure = 6,

    /// <summary>Rules that span two or more tags of one object</summary>
    /// <remarks>Constraints spanning sibling tags of one object.</remarks>
    CrossTag = 7,

    /// <summary>Inheritance through Variant_Of_Existing_Type</summary>
    /// <remarks>Variant inheritance (<c>Variant_Of_Existing_Type</c>) behaviour.</remarks>
    Variants = 8,

    /// <summary>Story chains, plot graphs, story event parameters, and campaign story attachment</summary>
    /// <remarks>Campaign story chain, plot graph and story events.</remarks>
    Story = 9,

    /// <summary>Unnamed objects, names defined more than once, and names whose CRC-32 collides</summary>
    /// <remarks>
    ///     Symbol identity: which definition of a name the game uses, by load order and registry rule.
    ///     The cross-layer and cross-type shadowing ids it started with are retired.
    /// </remarks>
    Symbols = 10,

    /// <summary>XML data and Lua scripts that conflict with behaviour compiled into the game engine</summary>
    /// <remarks>
    ///     Engine-hardcoded expectations the schema encodes (ordered sets, reserved values), and the
    ///     engine's script host: state machines, pooled script state, call forms.
    /// </remarks>
    Engine = 11,

    /// <summary>Files that do not parse, including XML files the game drops</summary>
    /// <remarks>
    ///     The document does not parse: malformed syntax, unexpected or missing tokens.
    ///     <para>
    ///         Numbers 1-2999 belong to Loretta, which supplies Lua's parse errors already
    ///         numbered - they are mapped straight across rather than reassigned, so the band is
    ///         reserved and never hand-assigned. Ours start at 3000.
    ///     </para>
    /// </remarks>
    Syntax = 12,

    /// <summary>Suppression comments that name nothing valid or cover nothing</summary>
    /// <remarks>
    ///     The suppression mechanism reporting on itself: directives that name nothing, name
    ///     something unparseable, or cover nothing.
    ///     <para>
    ///         Its own group rather than <see cref="Syntax" /> so that silencing a language's parse
    ///         errors does not also blind the user to their broken suppression comments - the one
    ///         thing that would leave them with no way to find out why suppression is not working.
    ///     </para>
    /// </remarks>
    Suppression = 13,

    /// <summary>Missing models, bones, and definitions found while assembling a unit for the model preview</summary>
    /// <remarks>
    ///     What the model preview found while assembling a subject: a hull that is not there, a
    ///     hardpoint anchored to a bone the model does not have, a death clone named but never
    ///     defined.
    ///     <para>
    ///         Its own group because the findings are its own: they come from walking a unit's
    ///         whole assembly - the variant chain, its hardpoints, their models, their weapons -
    ///         which nothing else in the server does. A reader silencing "the preview complains
    ///         about my unfinished turret" must not also silence every unresolved reference.
    ///     </para>
    /// </remarks>
    Preview = 14,

    /// <summary>XML the game reads that standard XML tools reject, or reads differently</summary>
    /// <remarks>
    ///     XML the game reads that standard XML tools reject, or that the game reads differently
    ///     from what the document shows: one id per category from the corpus survey. Separate from
    ///     <see cref="Syntax" />, where a file the game drops is reported, because it is a WARNING
    ///     tier and an author who silences it must keep seeing every lost file.
    /// </remarks>
    XmlStrictness = 15,

    /// <summary>Unused or redefined locals, unbalanced assignments, and other findings that hold for any Lua</summary>
    /// <remarks>
    ///     Findings folded in from the Lua analyzer sidecar: one id per analyzer rule name, assigned
    ///     in order of adoption and never renumbered. Separate from <see cref="Syntax" /> (the
    ///     analyzer's parse errors go there, numbered from 3000) so that silencing one rule never
    ///     silences a parse error.
    /// </remarks>
    LuaAnalyzer = 16
}

/// <summary>
///     Display names and one-line descriptions for <see cref="DiagnosticGroup" />, shown in
///     suppression UI and hovers.
/// </summary>
public static class DiagnosticGroups
{
    public static string NameOf(DiagnosticGroup group, IMessageCatalog messages)
    {
        return group switch
        {
            DiagnosticGroup.References => messages.Format("DiagnosticGroup_References"),
            DiagnosticGroup.Enums => messages.Format("DiagnosticGroup_Enums"),
            DiagnosticGroup.Values => messages.Format("DiagnosticGroup_Values"),
            DiagnosticGroup.Assets => messages.Format("DiagnosticGroup_Assets"),
            DiagnosticGroup.Localisation => messages.Format("DiagnosticGroup_Localisation"),
            DiagnosticGroup.Structure => messages.Format("DiagnosticGroup_Structure"),
            DiagnosticGroup.CrossTag => messages.Format("DiagnosticGroup_CrossTag"),
            DiagnosticGroup.Variants => messages.Format("DiagnosticGroup_Variants"),
            DiagnosticGroup.Story => messages.Format("DiagnosticGroup_Story"),
            DiagnosticGroup.Symbols => messages.Format("DiagnosticGroup_Symbols"),
            DiagnosticGroup.Engine => messages.Format("DiagnosticGroup_Engine"),
            DiagnosticGroup.Syntax => messages.Format("DiagnosticGroup_Syntax"),
            DiagnosticGroup.Suppression => messages.Format("DiagnosticGroup_Suppression"),
            DiagnosticGroup.Preview => messages.Format("DiagnosticGroup_Preview"),
            DiagnosticGroup.XmlStrictness => messages.Format("DiagnosticGroup_XmlStrictness"),
            DiagnosticGroup.LuaAnalyzer => messages.Format("DiagnosticGroup_LuaAnalyzer"),
            _ => group.ToString()
        };
    }

    /// <summary>What the group covers, in one line, for the reader deciding whether to silence it.</summary>
    public static string DescriptionOf(DiagnosticGroup group, IMessageCatalog messages)
    {
        return group switch
        {
            DiagnosticGroup.References => messages.Format("DiagnosticGroupDescription_References"),
            DiagnosticGroup.Enums => messages.Format("DiagnosticGroupDescription_Enums"),
            DiagnosticGroup.Values => messages.Format("DiagnosticGroupDescription_Values"),
            DiagnosticGroup.Assets => messages.Format("DiagnosticGroupDescription_Assets"),
            DiagnosticGroup.Localisation => messages.Format("DiagnosticGroupDescription_Localisation"),
            DiagnosticGroup.Structure => messages.Format("DiagnosticGroupDescription_Structure"),
            DiagnosticGroup.CrossTag => messages.Format("DiagnosticGroupDescription_CrossTag"),
            DiagnosticGroup.Variants => messages.Format("DiagnosticGroupDescription_Variants"),
            DiagnosticGroup.Story => messages.Format("DiagnosticGroupDescription_Story"),
            DiagnosticGroup.Symbols => messages.Format("DiagnosticGroupDescription_Symbols"),
            DiagnosticGroup.Engine => messages.Format("DiagnosticGroupDescription_Engine"),
            DiagnosticGroup.Syntax => messages.Format("DiagnosticGroupDescription_Syntax"),
            DiagnosticGroup.Suppression => messages.Format("DiagnosticGroupDescription_Suppression"),
            DiagnosticGroup.Preview => messages.Format("DiagnosticGroupDescription_Preview"),
            DiagnosticGroup.XmlStrictness => messages.Format("DiagnosticGroupDescription_XmlStrictness"),
            DiagnosticGroup.LuaAnalyzer => messages.Format("DiagnosticGroupDescription_LuaAnalyzer"),
            _ => group.ToString()
        };
    }
}
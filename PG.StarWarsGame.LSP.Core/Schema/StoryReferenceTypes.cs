// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Core.Schema;

/// <summary>
///     The story-scoped <c>referenceType</c> names on <c>StoryEventType</c>/<c>StoryRewardType</c>
///     params and the symbol <c>TypeName</c> strings they map to. Story references resolve
///     campaign-scoped (an event name may legally repeat across threads and campaigns), so the
///     generic index-wide existence and duplicate validation must not own them - the campaign
///     graph diagnostics do.
/// </summary>
public static class StoryReferenceTypes
{
    // referenceType names in the YAML param definitions.
    public const string EventName = "StoryEventName";
    public const string Flag = "StoryFlag";
    public const string AiTrigger = "StoryAiTrigger";
    public const string PlotFile = "StoryPlotFile";
    public const string Branch = "StoryBranch";
    public const string Notification = "StoryNotification";

    /// <summary>
    ///     Every story <c>referenceType</c> name. The schema's <c>references.yaml</c> declares the same
    ///     names; a schema test holds the two together.
    /// </summary>
    public static readonly IReadOnlyList<string> All = [EventName, Flag, AiTrigger, PlotFile, Branch, Notification];

    // Symbol TypeName strings (GameSymbol.TypeName / GameReference.ExpectedTypeName).
    public const string EventSymbol = "StoryEvent";
    public const string FlagSymbol = "StoryFlag";
    public const string AiTriggerSymbol = "StoryAiTrigger";
    public const string NotificationSymbol = "StoryNotification";

    /// <summary>The longest flag name the game keeps; it cuts a longer one there.</summary>
    public const int MaxFlagNameLength = 31;

    /// <summary>
    ///     The story thread file type from the metafile registry. The generic symbol pass indexes
    ///     every <c>&lt;Event&gt;</c> block as an object of this type.
    /// </summary>
    public const string ThreadFileTypeName = "StoryParser";

    /// <summary>The plot-manifest (<c>Story_Mode_Plots</c>) file type from the metafile registry.</summary>
    public const string PlotManifestFileTypeName = "StoryPlotManifest";

    /// <summary>Whether the referenceType belongs to the story domain (campaign-scoped semantics).</summary>
    public static bool IsStoryScoped(string referenceTypeName)
    {
        return referenceTypeName is EventName or Flag or AiTrigger or PlotFile or Branch or Notification;
    }

    /// <summary>Whether the symbol TypeName is a story symbol (exempt from index-wide duplicate/existence checks).</summary>
    public static bool IsStorySymbolType(string? typeName)
    {
        return typeName is EventSymbol or FlagSymbol or AiTriggerSymbol or NotificationSymbol;
    }

    /// <summary>((event/reward type, 0-based position) -> referenceType) lookup over a schema enum.</summary>
    public static Dictionary<(string Type, int Position), string> BuildParamMap(EnumDefinition? definition)
    {
        var map = new Dictionary<(string, int), string>();
        foreach (var value in definition?.Values ?? [])
        foreach (var param in value.Params ?? (IReadOnlyList<ParamDefinition>)[])
            if (param.ReferenceTypeName is not null)
                map[(value.Name.ToUpperInvariant(), param.Position)] = param.ReferenceTypeName;
        return map;
    }

    /// <summary>Splits a story list param value (space/comma separated) into tokens.</summary>
    public static IEnumerable<string> SplitList(string rawValue)
    {
        return rawValue.Split([' ', '\t', ','], StringSplitOptions.RemoveEmptyEntries);
    }

    /// <summary>
    ///     Collapses a story file reference - written either xml-dir-relative
    ///     (<c>"Story_Plots_X.xml"</c>) or game-root-relative (<c>"DATA\XML\CAMPAIGNS_X.XML"</c>)
    ///     - to a single xml-dir-relative shape with '/' separators, preserving casing. The
    ///     shared normal form so a reference can be correlated wherever it's written against
    ///     wherever it's discovered.
    /// </summary>
    public static string NormalizeRelativePath(string reference)
    {
        var normalized = GamePaths.Normalize(reference);
        const string xmlPrefix = "data/xml/";
        return normalized.StartsWith(xmlPrefix, StringComparison.OrdinalIgnoreCase)
            ? normalized[xmlPrefix.Length..]
            : normalized;
    }
}
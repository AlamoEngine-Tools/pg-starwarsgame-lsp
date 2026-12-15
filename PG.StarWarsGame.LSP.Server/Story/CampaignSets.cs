// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Server.Story;

/// <summary>
///     Which <c>Campaign_Set</c> a campaign belongs to, as the index records it. One reading for the
///     story plots feed and the Mod Browser's campaign list (#385), so the two cannot group the same
///     campaign differently.
/// </summary>
public static class CampaignSets
{
    /// <summary>
    ///     The set of each campaign definition, by where the definition is written. Derived from the
    ///     workspace group index, which is keyed set -> members. Only Campaign members are considered,
    ///     so an SFXEvent Overlap_Test group sharing the mechanism never reads as a campaign set.
    /// </summary>
    public static Dictionary<(string Uri, int Line), string> ByDefinition(GameIndex index)
    {
        var map = new Dictionary<(string, int), string>();
        foreach (var (set, members) in index.AllGroupMemberships)
        foreach (var m in members)
            if (string.Equals(m.MemberTypeName, "Campaign", StringComparison.OrdinalIgnoreCase)
                && m.MemberOrigin is FileOrigin fo)
                map[(fo.Uri, fo.Line)] = set;
        return map;
    }

    /// <summary>
    ///     Where a campaign's <c>Campaign_Set</c> value is written, when the project may rewrite it:
    ///     the campaign's own membership of <paramref name="set" /> in a document of the project's
    ///     own layer. A dependency's document is read-only here, so it yields nothing, and neither does
    ///     the game's, which is no file of the project.
    /// </summary>
    public static DocumentGroupMembership? WrittenAt(GameIndex index, FileOrigin? definition, string? set)
    {
        if (definition is null || set is null) return null;
        if (!index.Documents.TryGetValue(definition.Uri, out var document)) return null;
        if (document.GroupMemberships.IsDefaultOrEmpty || document.LayerRank < index.LeafLayerRank) return null;

        return document.GroupMemberships.FirstOrDefault(m =>
            string.Equals(m.Membership.GroupKey, set, StringComparison.OrdinalIgnoreCase)
            && string.Equals(m.Membership.MemberTypeName, "Campaign", StringComparison.OrdinalIgnoreCase)
            && m.Membership.MemberOrigin is FileOrigin member
            && DocumentUris.Same(member.Uri, definition.Uri) && member.Line == definition.Line);
    }
}
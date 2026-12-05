// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Server.Story;

/// <summary>
///     Which <c>Campaign_Set</c> a campaign belongs to, as the index records it. One reading for the
///     campaign navigator's feed and the Mod Browser's Story outline (#385), so the two cannot group
///     the same campaign differently.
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
}
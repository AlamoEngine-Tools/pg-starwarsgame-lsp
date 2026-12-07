// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Core.Tests.Symbols;

/// <summary>
///     The unit lists an object writes itself (#347), as the workspace parser and the baseline's facts
///     reader both record them on the symbol.
/// </summary>
public sealed class ObjectMemberListsTest
{
    private static readonly string[] s_lists = ["Squadron_Units", "Company_Units"];

    // The list repeats and adds: a unit its second occurrence names is as much a member.
    [Fact]
    public void EveryOccurrence_Adds_EachNameOnce_InTheOrderFirstWritten()
    {
        var lists = ObjectMemberLists.FromTags([
            ("Squadron_Units", "X_Wing, X_Wing"), ("Max_Health", "10"), ("Squadron_Units", "Y_Wing x_wing")
        ], s_lists);

        Assert.Equal(["X_Wing", "Y_Wing"], Assert.Single(lists, l => l.Key == "Squadron_Units").Value);
    }

    [Fact]
    public void ATagAsTheFileSpellsIt_IsKeyedAsTheSchemaSpellsIt()
    {
        var lists = ObjectMemberLists.FromTags([("company_units", "Rebel_Trooper")], s_lists);

        Assert.Equal(["Rebel_Trooper"], lists["Company_Units"]);
    }

    // Inspected and writes none is an empty record, not a missing one.
    [Fact]
    public void AnObjectThatWritesNoList_RecordsNone()
    {
        var lists = ObjectMemberLists.FromTags([
            ("Max_Health", "10"), ("Squadron_Units", " "),
            ("Company_Units", "TBD")
        ], s_lists);

        Assert.Empty(lists);
    }
}
// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Xml.Abilities;

namespace PG.StarWarsGame.LSP.Xml.Tests.Abilities;

/// <summary>Reading a sub-object list's blocks: a unit's buttons and the abilities its type carries.</summary>
public sealed class UnitAbilityReaderTest
{
    private const string Abilities = """
                                     <Abilities SubObjectList="Yes">
                                       <Stealth_Ability Name="Smuggler_Stealth">
                                         <Activation_Style>Take_Damage</Activation_Style>
                                       </Stealth_Ability>
                                       <Blast_Ability Name="Self_Destruct">
                                         <Activation_Style>User_Input</Activation_Style>
                                       </Blast_Ability>
                                     </Abilities>
                                     """;

    // Every block whatever its element, each by its Name, with the element as the file writes it.
    [Fact]
    public void EveryBlock_IsReadByItsName_WithItsElementAsWritten()
    {
        var blocks = UnitAbilityReader.ReadEveryBlock(Abilities);

        Assert.Equal(
            [("Smuggler_Stealth", "Stealth_Ability", "Take_Damage"), ("Self_Destruct", "Blast_Ability", "User_Input")],
            blocks.Select(b => (b.Type, b.Element, b.Tag("Activation_Style"))));
    }

    [Fact]
    public void NoFragment_HasNoBlocks()
    {
        Assert.Empty(UnitAbilityReader.ReadEveryBlock(null));
    }
}
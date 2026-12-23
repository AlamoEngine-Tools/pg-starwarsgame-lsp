// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Server.Assets;

namespace PG.StarWarsGame.LSP.Server.Tests.Assets;

/// <summary>The bone names of a clip, read once and kept until the clip changes on disk.</summary>
public sealed class AnimationTrackIndexTest
{
    private static AnimationTrackIndex Sut(CountingAssetResolver resolver)
    {
        return new AnimationTrackIndex(resolver, NullLogger<AnimationTrackIndex>.Instance);
    }

    [Fact]
    public void AClipIsReadOnce()
    {
        var resolver = new CountingAssetResolver([1, 2, 3, 4]);
        var sut = Sut(resolver);

        sut.TrackNamesOf("Data/Art/Models/Ship_Die.ala");
        sut.TrackNamesOf("data/art/models/ship_die.ala");

        Assert.Equal(1, resolver.Reads);
    }

    /// <summary>A clip changed on disk is read again; one that did not change stays as read.</summary>
    [Fact]
    public void AChangedClip_IsReadAgain()
    {
        var resolver = new CountingAssetResolver([1, 2, 3, 4]);
        var sut = Sut(resolver);
        sut.TrackNamesOf("Data/Art/Models/Ship_Die.ala");
        sut.TrackNamesOf("Data/Art/Models/Ship_Idle.ala");

        sut.Forget([Path.Combine("c:", "mod", "Data", "Art", "Models", "SHIP_DIE.ALA")]);
        sut.TrackNamesOf("Data/Art/Models/Ship_Die.ala");
        sut.TrackNamesOf("Data/Art/Models/Ship_Idle.ala");

        Assert.Equal(3, resolver.Reads);
    }

    /// <summary>An archive packs any clip, so a changed one forgets them all.</summary>
    [Fact]
    public void AChangedArchive_ForgetsEveryClip()
    {
        var resolver = new CountingAssetResolver([1, 2, 3, 4]);
        var sut = Sut(resolver);
        sut.TrackNamesOf("Data/Art/Models/Ship_Die.ala");

        sut.Forget([Path.Combine("c:", "mod", "Data", "Models.meg")]);
        sut.TrackNamesOf("Data/Art/Models/Ship_Die.ala");

        Assert.Equal(2, resolver.Reads);
    }
}
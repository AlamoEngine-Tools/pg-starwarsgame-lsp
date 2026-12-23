// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Core.Tests.Util;

/// <summary>
///     Where the user state lives: the person's home, unless a test run names another one (#505). The UI
///     tests run every spec on one machine; sharing the real home, one spec's saved preview room was the
///     next one's starting state - and the run wrote into the developer's own home.
/// </summary>
public sealed class UserHomeTest
{
    [Fact]
    public void NoOverride_IsThePersonsHome()
    {
        Assert.Equal("C:/Users/someone", UserHome.Directory(_ => null, () => "C:/Users/someone"));
    }

    [Fact]
    public void Override_IsUsedInsteadOfTheHome()
    {
        var home = UserHome.Directory(
            name => name == UserHome.OverrideVariable ? "C:/temp/aet-vscode/PRV-13-ui/home" : null,
            () => "C:/Users/someone");

        Assert.Equal("C:/temp/aet-vscode/PRV-13-ui/home", home);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void BlankOverride_IsNoOverride(string blank)
    {
        Assert.Equal("C:/Users/someone", UserHome.Directory(_ => blank, () => "C:/Users/someone"));
    }

    /// <summary>A cache every server shares is kept in the person's home, under <c>.aetswg</c>.</summary>
    [Fact]
    public void ASharedCache_IsInThePersonsHome()
    {
        Assert.Equal(Path.Combine("C:/Users/someone", ".aetswg", "baselines"),
            UserHome.SharedCache("baselines", () => "C:/Users/someone"));
    }
}
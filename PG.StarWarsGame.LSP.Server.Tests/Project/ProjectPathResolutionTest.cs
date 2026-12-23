// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Server.Project;

namespace PG.StarWarsGame.LSP.Server.Tests.Project;

/// <summary>
///     The segment walk a project's references are resolved with: the same on every system, and never
///     above the root of what it started on.
/// </summary>
public sealed class ProjectPathResolutionTest
{
    [Theory]
    [InlineData("C:/mods/a", "../b/b.pgproj", "C:/mods/b/b.pgproj")]
    [InlineData("/home/u/mods/a", "../b/b.pgproj", "/home/u/mods/b/b.pgproj")]
    [InlineData("C:/mods/a", "./lib/../b.pgproj", "C:/mods/a/b.pgproj")]
    [InlineData("", "b/b.pgproj", "./b/b.pgproj")]
    public void Resolve_WalksTheCandidateOntoTheDirectory(string directory, string candidate, string expected)
    {
        Assert.Equal(expected, ProjectPathResolution.Resolve(directory, candidate));
    }

    // Both slashes of a share are what tells it from a folder named server at the root. One slash of
    // them was dropped, and a project on a share looked for its library on the local disk.
    [Theory]
    [InlineData("//server/share/mods/a", "../b/b.pgproj", "//server/share/mods/b/b.pgproj")]
    [InlineData("//server/share/mods/a", "lib/lib.pgproj", "//server/share/mods/a/lib/lib.pgproj")]
    [InlineData("//server/share", "a/a.pgproj", "//server/share/a/a.pgproj")]
    public void Resolve_OnAShare_KeepsBothSlashesOfItsServer(string directory, string candidate, string expected)
    {
        Assert.Equal(expected, ProjectPathResolution.Resolve(directory, candidate));
    }

    // More ".." than depth lands at the root, as on a drive. The root of a share is the share.
    [Theory]
    [InlineData("//server/share/mods", "../../../../b.pgproj", "//server/share/b.pgproj")]
    [InlineData("/home/u", "../../../b.pgproj", "/b.pgproj")]
    public void Resolve_NeverWalksAboveTheRoot(string directory, string candidate, string expected)
    {
        Assert.Equal(expected, ProjectPathResolution.Resolve(directory, candidate));
    }

    [Theory]
    [InlineData("/home/u/a.pgproj", true)]
    [InlineData("//server/share/a.pgproj", true)]
    [InlineData("C:/mods/a.pgproj", true)]
    [InlineData("../a.pgproj", false)]
    [InlineData("a.pgproj", false)]
    public void IsRooted_ForARootAShareAndADrive(string path, bool rooted)
    {
        Assert.Equal(rooted, ProjectPathResolution.IsRooted(path));
    }
}

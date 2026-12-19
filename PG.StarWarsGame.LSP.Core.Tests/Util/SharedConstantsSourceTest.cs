// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.RegularExpressions;

namespace PG.StarWarsGame.LSP.Core.Tests.Util;

/// <summary>
///     A name the code shares is written in one place and used from there: the object type every object is
///     one of, the type a plot file registers as, and the person's home the shared caches live in.
/// </summary>
public sealed partial class SharedConstantsSourceTest
{
    [Theory]
    [InlineData("\"GameObjectType\"", "GameTypeNames.cs")]
    [InlineData("\"StoryParser\"", "StoryReferenceTypes.cs")]
    [InlineData("SpecialFolder.UserProfile", "UserHome.cs")]
    public void ASharedName_IsWrittenInOnePlace(string written, string owner)
    {
        // The solution's own projects: a checkout may hold further copies of the repository below it.
        var found = Directory.EnumerateDirectories(RepositoryFiles.Root, "PG.StarWarsGame.LSP.*")
            .SelectMany(p => Directory.EnumerateFiles(p, "*.cs", SearchOption.AllDirectories))
            .Where(f => !Excluded().IsMatch(f))
            .Where(f => File.ReadLines(f).Any(line => !line.TrimStart().StartsWith("//", StringComparison.Ordinal)
                                                      && line.Contains(written, StringComparison.Ordinal)))
            .Select(Path.GetFileName)
            .Order(StringComparer.Ordinal);

        Assert.Equal([owner], found);
    }

    [GeneratedRegex(@"[\\/](bin|obj|node_modules)[\\/]|[\\/][^\\/]*\.(Tests|Testing)[\\/]")]
    private static partial Regex Excluded();
}
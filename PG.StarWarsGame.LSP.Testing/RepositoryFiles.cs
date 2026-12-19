// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Testing;

/// <summary>The repository's own files, for a test that compares the server with the client's sources.</summary>
public static class RepositoryFiles
{
    /// <summary>The folder the solution file is in, found upwards from the test's output directory.</summary>
    public static readonly string Root = FindRoot();

    /// <summary>The client's source folder, <c>aet-eaw-edit/src</c>.</summary>
    public static readonly string ClientSources =
        Path.Combine(Root, "PG.StarWarsGame.LSP.Client.VSCode", "aet-eaw-edit", "src");

    private static string FindRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "PG.StarWarsGame.LSP.slnx")))
            dir = dir.Parent;
        return dir?.FullName
               ?? throw new InvalidOperationException(
                   "Could not locate repo root (PG.StarWarsGame.LSP.slnx) above the test output directory.");
    }
}
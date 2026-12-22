// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     Opens a copy of <c>e2e-workspace-load-order/</c> below a folder whose name holds what an address
///     reads as its own: <see cref="FolderName" />. The copy is made for the run and removed with it.
/// </summary>
// E2e is spelled as a word throughout the E2E test project.
// ReSharper disable once InconsistentNaming
public sealed class E2eOddFolderServerFixture : E2eWorkspaceServerFixture
{
    /// <summary>
    ///     <c>#</c> starts an address's fragment, a space and <c>+</c> are encoded by some writers and
    ///     not by others, and <c>%41</c> is the letter A to whoever decodes a name twice.
    /// </summary>
    public const string FolderName = "#wip %41 a+b";

    private readonly string _parent =
        Path.Combine(Path.GetTempPath(), "aetswg-e2e-odd-" + Guid.NewGuid().ToString("N"));

    private string? _modPath;

    public override string? ModPath => _modPath;

    public override int Layers => 1;

    protected override string ResolveWorkspacePath()
    {
        if (LspTestEnvironment.E2eLoadOrderWorkspacePath is not { } source)
            return TestDataDirectory;

        _modPath = Path.Combine(_parent, FolderName, "load-order");
        Copy(source, _modPath);
        return _modPath;
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        try
        {
            if (Directory.Exists(_parent)) Directory.Delete(_parent, true);
        }
        catch (IOException)
        {
            // A temporary folder the system clears; a server still letting go of it costs nothing.
        }
    }

    /// <summary>The mod's own files, without the caches a server left beside them.</summary>
    private static void Copy(string source, string target)
    {
        Directory.CreateDirectory(target);
        foreach (var file in Directory.EnumerateFiles(source))
            File.Copy(file, Path.Combine(target, Path.GetFileName(file)));
        foreach (var folder in Directory.EnumerateDirectories(source))
            if (!Path.GetFileName(folder).StartsWith('.'))
                Copy(folder, Path.Combine(target, Path.GetFileName(folder)));
    }
}

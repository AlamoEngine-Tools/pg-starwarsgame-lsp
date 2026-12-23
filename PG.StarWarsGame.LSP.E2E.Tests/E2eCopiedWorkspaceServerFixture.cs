// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     Opens a copy of <c>e2e-workspace-load-order/</c> at a place whose address is out of the ordinary.
///     The copy is made for the run and removed with it.
/// </summary>
// E2e is spelled as a word throughout the E2E test project.
// ReSharper disable once InconsistentNaming
public abstract class E2eCopiedWorkspaceServerFixture : E2eWorkspaceServerFixture
{
    private readonly string _parent =
        Path.Combine(Path.GetTempPath(), "aetswg-e2e-copy-" + Guid.NewGuid().ToString("N"));

    private string? _modPath;

    public override string? ModPath => _modPath;

    public override int Layers => 1;

    /// <summary>
    ///     The folder the copy goes into, as the editor names it: <paramref name="temporary" /> or a folder
    ///     below it, by whatever path. Null where this machine has no such path; the tests are skipped then.
    /// </summary>
    protected abstract string? PlaceOf(string temporary);

    protected override string ResolveWorkspacePath()
    {
        Directory.CreateDirectory(_parent);
        if (LspTestEnvironment.E2eLoadOrderWorkspacePath is not { } source || PlaceOf(_parent) is not { } place)
            return TestDataDirectory;

        _modPath = Path.Combine(place, "load-order");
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

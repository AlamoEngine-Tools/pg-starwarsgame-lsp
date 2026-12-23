// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     The copy opened over the network: the temporary folder by the share Windows keeps of each drive for
///     its administrators. A machine without it, or an account that may not use it, skips the tests.
/// </summary>
// E2e is spelled as a word throughout the E2E test project.
// ReSharper disable once InconsistentNaming
public sealed class E2eNetworkShareServerFixture : E2eCopiedWorkspaceServerFixture
{
    protected override string? PlaceOf(string temporary)
    {
        if (!OperatingSystem.IsWindows() || Path.GetPathRoot(temporary) is not [var drive, ':', '\\']) return null;

        var share = $@"\\localhost\{drive}$\{temporary[3..]}";
        return Directory.Exists(share) ? share : null;
    }
}

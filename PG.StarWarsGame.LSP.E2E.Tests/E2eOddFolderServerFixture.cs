// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>
///     The copy below a folder whose name holds what an address reads as its own: <see cref="FolderName" />.
/// </summary>
// E2e is spelled as a word throughout the E2E test project.
// ReSharper disable once InconsistentNaming
public sealed class E2eOddFolderServerFixture : E2eCopiedWorkspaceServerFixture
{
    /// <summary>
    ///     <c>#</c> starts an address's fragment, a space and <c>+</c> are encoded by some writers and
    ///     not by others, and <c>%41</c> is the letter A to whoever decodes a name twice.
    /// </summary>
    public const string FolderName = "#wip %41 a+b";

    protected override string PlaceOf(string temporary)
    {
        return Path.Combine(temporary, FolderName);
    }
}

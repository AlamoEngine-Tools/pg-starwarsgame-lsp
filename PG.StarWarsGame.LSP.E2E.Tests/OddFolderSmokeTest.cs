// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>A mod below a folder named with <c>#</c>, a space, <c>+</c> and <c>%41</c>.</summary>
/// <remarks>
///     The server keeps an address unencoded and hands it to the protocol. Read as an address again,
///     <c>#</c> starts a fragment: the problems of a file would be published on its folder, and a
///     definition would lead nowhere.
/// </remarks>
[Trait("Category", "E2E")]
public sealed class OddFolderSmokeTest(E2eOddFolderServerFixture fixture)
    : CopiedWorkspaceSmokeTest(fixture), IClassFixture<E2eOddFolderServerFixture>;

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.E2E.Tests;

/// <summary>A mod opened from a network share.</summary>
/// <remarks>
///     The address of a file on a share names the server before the path, <c>file://server/share/...</c>.
///     The question whether an XML file is one of the project's asked for an address without a server, so
///     no XML file on a share was read.
/// </remarks>
[Trait("Category", "E2E")]
public sealed class NetworkShareSmokeTest(E2eNetworkShareServerFixture fixture)
    : CopiedWorkspaceSmokeTest(fixture), IClassFixture<E2eNetworkShareServerFixture>;

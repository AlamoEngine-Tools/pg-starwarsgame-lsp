// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Project;

namespace PG.StarWarsGame.LSP.Server.Project;

/// <summary>
///     The game of the project the server last loaded, FoC until one has loaded.
/// </summary>
/// <remarks>
///     The reload service is resolved on first use, not taken in the constructor: it reaches the
///     workspace indexer, which reaches the XML diagnostics publisher that reads this.
/// </remarks>
public sealed class ProjectTargetGameSource(Func<IModProjectReloadService> reloadService) : ITargetGameSource
{
    public TargetGame Game => reloadService().Game;
}

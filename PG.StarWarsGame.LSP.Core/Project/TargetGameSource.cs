// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Project;

/// <summary>
///     The game the server's project targets, read each time it is needed: a project reload can change
///     it.
/// </summary>
public interface ITargetGameSource
{
    TargetGame Game { get; }
}

/// <summary>A target game that never changes.</summary>
public sealed record FixedTargetGame(TargetGame Game) : ITargetGameSource;

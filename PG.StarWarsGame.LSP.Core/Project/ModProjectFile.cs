// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Project;

public sealed record ModProjectFile(
    string Name,
    ModinfoData? Modinfo,
    DirectoryMap Directories,
    IReadOnlyList<ProjectReference> ProjectReferences,
    TargetGame Game,
    LocalisationProjectSettings? Localisation = null,
    IconProjectSettings? Icons = null)
{
    /// <summary>
    ///     The <c>ContentHasher</c> hash of the text this was read from, or null for one built in
    ///     memory. The loader sets it from the one read it makes, so a later comparison is against the
    ///     text that was loaded and not against a second read a write could have slipped in front of.
    /// </summary>
    public long? TextHash { get; init; }
}
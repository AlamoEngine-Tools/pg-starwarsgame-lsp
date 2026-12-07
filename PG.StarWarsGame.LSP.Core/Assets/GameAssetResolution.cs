// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using JetBrains.Annotations;
using PG.StarWarsGame.LSP.Core.Messages;

namespace PG.StarWarsGame.LSP.Core.Assets;

/// <summary>Which layer of the virtual filesystem supplied an asset.</summary>
public enum GameAssetTier
{
    /// <summary>A loose file under one of the workspace's own asset roots.</summary>
    Workspace,

    /// <summary>A loose file under the configured expansion (Forces of Corruption) directory.</summary>
    ExpansionLoose,

    /// <summary>A loose file under the configured base game (Empire at War) directory.</summary>
    BaseGameLoose,

    /// <summary>An entry inside one of the MEG archives the game loads.</summary>
    Archive,

    /// <summary>
    ///     A file the shipped game holds, known from the baseline's listing alone: no install is configured,
    ///     so the name exists and its bytes are nowhere to read (#498).
    /// </summary>
    Shipped,

    /// <summary>
    ///     An icon a mega texture packs, an entry of its <c>.mtd</c> rather than a file: the workspace's own
    ///     mega texture, else the game's (#498). Its bytes are the icon cut from the atlas, as PNG.
    /// </summary>
    MegaTexture
}

/// <summary>Where an asset was found.</summary>
/// <param name="ResolvedPath">
///     The absolute file path, or the archive-relative entry path for <see cref="GameAssetTier.Archive" />.
/// </param>
[PublicAPI]
public sealed record GameAssetLocation(
    string RequestedPath,
    string ResolvedPath,
    GameAssetTier Tier)
{
    /// <summary>
    ///     Whether the location is a file on disk: the workspace's or a game folder's. An archive entry, a
    ///     name the shipped game lists and an icon of a mega texture are not.
    /// </summary>
    public bool IsFile =>
        Tier is GameAssetTier.Workspace or GameAssetTier.ExpansionLoose or GameAssetTier.BaseGameLoose;
}

/// <summary>
///     Which tiers this workspace can currently resolve from.
/// </summary>
/// <remarks>
///     Reported rather than inferred so the preview can explain a miss. "This model is not in your
///     mod and you have not told the extension where the game is" is actionable; "model not found"
///     is not.
/// </remarks>
public sealed record GameAssetTiers(
    int WorkspaceRootCount,
    bool HasBaseGamePath,
    bool HasExpansionPath,
    int ArchiveCount)
{
    /// <summary>Whether anything shipped with the game could be found at all.</summary>
    public bool CanResolveShippedAssets => HasBaseGamePath || HasExpansionPath;

    /// <summary>A sentence naming what is missing, for the preview to show verbatim.</summary>
    public string Explain(IMessageCatalog messages)
    {
        if (!CanResolveShippedAssets)
            return messages.Format("AssetTiers_WorkspaceOnly");

        var where = (HasBaseGamePath, HasExpansionPath) switch
        {
            (true, true) => messages.Format("AssetTiers_BaseGameAndExpansion"),
            (true, false) => messages.Format("AssetTiers_BaseGame"),
            _ => messages.Format("AssetTiers_Expansion")
        };

        return messages.Format("AssetTiers_Resolving", where, ArchiveCount);
    }
}

/// <summary>
///     Reads the MEG archives the game loads, from the projects and the configured game directories.
/// </summary>
/// <remarks>
///     A seam rather than a direct dependency so the resolver's precedence rules can be tested without
///     building real archives, and so a workspace with no game directory configured pays nothing.
/// </remarks>
public interface IMegArchiveSet
{
    int ArchiveCount { get; }

    /// <summary>The bytes of <paramref name="normalizedPath" />, or null when no archive holds it.</summary>
    byte[]? TryRead(string normalizedPath);

    /// <summary>
    ///     Whether an archive holds <paramref name="normalizedPath" />, without reading the entry: existence
    ///     is asked far more often than bytes.
    /// </summary>
    bool Contains(string normalizedPath)
    {
        return TryRead(normalizedPath) is not null;
    }

    /// <summary>
    ///     Has the archives read again before the next answer: one of them changed on disk, was
    ///     added or was removed.
    /// </summary>
    void Invalidate()
    {
    }
}

/// <summary>The archive tier for a workspace with no game directory configured.</summary>
public sealed class EmptyArchives : IMegArchiveSet
{
    public static readonly EmptyArchives Instance = new();

    public int ArchiveCount => 0;

    public byte[]? TryRead(string normalizedPath)
    {
        return null;
    }

    public bool Contains(string normalizedPath)
    {
        return false;
    }
}

/// <summary>
///     The single source of truth for an asset name (#498): whether it exists, where it resolves, from which
///     tier, and what its bytes are. Nothing answers those past it - <c>AssetLookupBypassTest</c> holds
///     the code to that, and <c>AssetResolutionAgreementTest</c> holds the resolver to everything the
///     project's asset listing names.
/// </summary>
public interface IGameAssetResolver
{
    /// <summary>Which tiers are available, and why one is not.</summary>
    GameAssetTiers Tiers { get; }

    /// <summary>Where <paramref name="gameRelativePath" /> resolves, exactly as written, or null when nowhere.</summary>
    GameAssetLocation? Locate(string gameRelativePath);

    /// <summary>
    ///     Where the texture <paramref name="gameRelativePath" /> names resolves by the game's texture lookup,
    ///     or null when nowhere: each of <see cref="GameTextureName.Candidates" /> in turn, through every tier.
    /// </summary>
    /// <remarks>
    ///     Candidate outer, tier inner, as measured in the game (FoC x64, 2024 release, #420): the texture
    ///     loader opens the name as written through the game's ordinary file open - mod folders, then loose
    ///     files, then archives - and only when that fails everywhere does it open the <c>.dds</c>, the same
    ///     way. So a base game's <c>.tga</c> is what a <c>.tga</c> name opens, not a mod's <c>.dds</c>. The
    ///     per-tier order of one open is <see cref="Locate" />'s.
    /// </remarks>
    GameAssetLocation? LocateTexture(string gameRelativePath)
    {
        foreach (var candidate in GameTextureName.Candidates(gameRelativePath))
            if (Locate(candidate) is { } found)
                return found;

        return null;
    }

    /// <summary>
    ///     Where the model <paramref name="name" /> names resolves by the game's model lookup, or null when
    ///     nowhere: each of <see cref="GameModelName.Candidates" /> in turn, under
    ///     <see cref="GameModelName.Directory" />, through every tier.
    /// </summary>
    /// <remarks>
    ///     Candidate outer, tier inner, as with a texture: the model loader opens the path as written through
    ///     the game's ordinary file open, and only when that fails opens the stem's <c>.alo</c>. The order
    ///     of one open is <see cref="Locate" />'s.
    /// </remarks>
    GameAssetLocation? LocateModel(string name)
    {
        foreach (var candidate in GameModelName.Candidates(name))
            if (Locate(GameModelName.PathOf(candidate)) is { } found)
                return found;

        return null;
    }

    /// <summary>
    ///     The game-relative path of the file the model <paramref name="name" /> loads
    ///     (<see cref="LocateModel" />), or the name's own path when it loads nothing: what a caller reads
    ///     a model's bytes from.
    /// </summary>
    string ModelPath(string name)
    {
        return LocateModel(name)?.RequestedPath ?? GameModelName.PathOf(name);
    }

    /// <summary>
    ///     Where the icon <paramref name="name" /> resolves: an entry of the workspace's mega texture, else
    ///     the game's, matched by name without regard to case; null when no mega texture packs it.
    /// </summary>
    /// <remarks>
    ///     Asked only by lookups that name an icon - an XML icon reference, the Mod Browser's list of
    ///     textures, the texture viewer. Whether the texture lookup that loads a MODEL's textures reaches a
    ///     mega texture is not measured, so <see cref="LocateTexture" /> does not ask it.
    /// </remarks>
    GameAssetLocation? LocateIcon(string name)
    {
        // A resolver with no mega texture to read: a stand-in in a test.
        return null;
    }

    /// <summary>
    ///     The names the project lists and the rules a reference is matched by, answered from memory: what the
    ///     XML checks, hover and completion ask (#498). See <see cref="AssetNameTable" />.
    /// </summary>
    AssetNameTable Names => AssetNameTable.Empty;

    /// <summary>
    ///     The icons the project's mega textures and icon sources supply, or null when none are available
    ///     (#498). Built on first use and cached; the mega texture tier reads the same lookup.
    /// </summary>
    Task<IIconLookup?> IconsAsync(CancellationToken ct)
    {
        // A resolver with no icons to read: a stand-in in a test.
        return Task.FromResult<IIconLookup?>(null);
    }

    /// <summary>
    ///     The paths the archive at <paramref name="archivePath" /> holds, as it spells them: what a changed
    ///     archive may have changed (#498). None for a file that is no archive or cannot be read.
    /// </summary>
    IEnumerable<string> EntriesOf(string archivePath)
    {
        // A resolver with no archives to read: a stand-in in a test.
        return [];
    }

    /// <summary>The bytes of <paramref name="gameRelativePath" />, or null when it resolves nowhere.</summary>
    byte[]? Read(string gameRelativePath);

    /// <summary>
    ///     The bytes at a location <see cref="Locate" /> returned, without resolving the path a second
    ///     time. Null when it can no longer be read.
    /// </summary>
    byte[]? Read(GameAssetLocation location)
    {
        return Read(location.RequestedPath);
    }
}
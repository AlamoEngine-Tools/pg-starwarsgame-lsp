// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Persistence;

/// <summary>
///     Where a sidecar file lives. Returns null when there is no project to hold one, which is not
///     an error: the store then keeps its value for the session.
/// </summary>
public interface ISidecarLocator
{
    string? TryLocate(string fileName);
}

/// <summary>
///     How a load ended. Every outcome yields a value to work with; after <see cref="RefusedNewer" /> and
///     <see cref="KeptUnreadable" /> it is the default, and nothing is written over the file.
/// </summary>
public enum SidecarStatus
{
    /// <summary>Read at the current version, nothing to do.</summary>
    Loaded,

    /// <summary>Read at an older version and brought forward; the file has been rewritten.</summary>
    Migrated,

    /// <summary>Nothing is stored yet: no project, no file, or an empty one. The value is the default.</summary>
    Defaulted,

    /// <summary>
    ///     The file is NEWER than this build understands. It is not read, and it is not written
    ///     either - see <see cref="SidecarStore{T}.TrySave" />.
    /// </summary>
    RefusedNewer,

    /// <summary>
    ///     The file is there and cannot be read: not JSON, another document, a version nothing can
    ///     place, a shape the document does not have. It is kept as it is - the value is the default, and
    ///     every save is refused until the file reads again. See <see cref="SidecarStore{T}.TrySave" />.
    /// </summary>
    KeptUnreadable
}

/// <summary>The outcome of a load: always a value, plus what happened to get it.</summary>
/// <param name="Value">The document, or the default when nothing was read.</param>
/// <param name="Status">How the load ended.</param>
/// <param name="Message">
///     What the reader is told when the file was refused or kept. User-facing, and one of two texts: the
///     detail is in the log.
/// </param>
/// <param name="UserNotices">What each migration that ran wants the user told, in the order they ran.</param>
public sealed record SidecarLoad<T>(
    T Value,
    SidecarStatus Status,
    string? Message,
    IReadOnlyList<string> UserNotices);
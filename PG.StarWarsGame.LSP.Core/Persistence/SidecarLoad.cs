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

/// <summary>How a load ended. Every outcome except <see cref="RefusedNewer" /> yields a usable value.</summary>
public enum SidecarStatus
{
    /// <summary>Read at the current version, nothing to do.</summary>
    Loaded,

    /// <summary>Read at an older version and brought forward; the file has been rewritten.</summary>
    Migrated,

    /// <summary>Nothing readable was there. The value is the default, and the file is left alone.</summary>
    Defaulted,

    /// <summary>
    ///     The file is NEWER than this build understands. It is not read, and it is not written
    ///     either - see <see cref="SidecarStore{T}.TrySave" />.
    /// </summary>
    RefusedNewer
}

/// <summary>The outcome of a load: always a value, plus what happened to get it.</summary>
/// <param name="Value">The document, or the default when nothing readable was found.</param>
/// <param name="Status">How the load ended.</param>
/// <param name="Message">Why, when the outcome was not a plain success. User-facing.</param>
/// <param name="UserNotices">What each migration that ran wants the user told, in the order they ran.</param>
public sealed record SidecarLoad<T>(
    T Value,
    SidecarStatus Status,
    string? Message,
    IReadOnlyList<string> UserNotices);
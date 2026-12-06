// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Server;

/// <summary>
///     Where the user state lives (#505): the directory whose <c>.aetswg/settings/</c> holds it.
///     <para>
///         The person's home, unless <see cref="OverrideVariable" /> names another directory. The UI
///         tests set it to each spec's own folder: they run every spec on one machine, and sharing the
///         real home made one spec's saved state the next one's starting state - and wrote test values
///         into the developer's own home, where the next real start took them for the developer's.
///     </para>
/// </summary>
public static class UserHome
{
    /// <summary>The environment variable that names another home. Unset, or blank, in every real install.</summary>
    public const string OverrideVariable = "AETSWG_USER_HOME";

    /// <summary>The directory the user state is kept under.</summary>
    /// <param name="environment">Reads an environment variable; <see cref="Environment.GetEnvironmentVariable(string)" />.</param>
    /// <param name="personsHome">The person's home directory.</param>
    public static string Directory(Func<string, string?> environment, Func<string> personsHome)
    {
        return environment(OverrideVariable) is { } named && !string.IsNullOrWhiteSpace(named)
            ? named
            : personsHome();
    }

    /// <summary>The directory the user state is kept under, as this process finds it.</summary>
    public static string Directory()
    {
        return Directory(Environment.GetEnvironmentVariable,
            () => Environment.GetFolderPath(Environment.SpecialFolder.UserProfile));
    }
}
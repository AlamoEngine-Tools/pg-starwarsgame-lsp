// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Util;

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
        return Directory(Environment.GetEnvironmentVariable, PersonsHome);
    }

    /// <summary>
    ///     The folder of a cache every server on the machine shares - the downloaded baseline, icon pack and
    ///     schema - under <c>.aetswg/</c> in the person's home.
    /// </summary>
    /// <remarks>
    ///     It ignores <see cref="OverrideVariable" /> on purpose. That keeps each test's user state apart; a
    ///     download is the same for every test, and each would fetch it again into a folder deleted after
    ///     the run.
    /// </remarks>
    public static string SharedCache(string name, Func<string> personsHome)
    {
        return Path.Combine(personsHome(), ".aetswg", name);
    }

    /// <summary>The folder of a shared cache, as this process finds it; see <see cref="SharedCache(string, Func{string})" />.</summary>
    public static string SharedCache(string name)
    {
        return SharedCache(name, PersonsHome);
    }

    /// <summary>The person's home directory, whatever a test names in <see cref="OverrideVariable" />.</summary>
    public static string PersonsHome()
    {
        return Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
    }
}
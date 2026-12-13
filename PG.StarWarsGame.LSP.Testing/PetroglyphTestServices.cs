// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.DependencyInjection;
using PG.StarWarsGame.LSP.Assets.Hashing;

namespace PG.StarWarsGame.LSP.Testing;

/// <summary>
///     What a test container needs before the Petroglyph <c>Support*</c> extensions are useful.
/// </summary>
public static class PetroglyphTestServices
{
    /// <summary>
    ///     Registers the hashing the DAT, MTD and MEG readers all resolve for their CRC-32, the way
    ///     <c>ServerConfigurator</c> does for the real server: see
    ///     <see cref="PetroglyphHashing.AddPetroglyphHashing" />.
    /// </summary>
    public static IServiceCollection SupportPetroglyphHashing(this IServiceCollection services)
    {
        return services.AddPetroglyphHashing();
    }
}
// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Globalization;

namespace PG.StarWarsGame.LSP.Testing;

/// <summary>
///     Runs the rest of a test as on a machine set to another language, where numbers are written in that
///     language's format: <c>de-DE</c> takes a comma for the decimal point, <c>sv-SE</c> writes a minus as
///     U+2212, <c>th-TH</c> counts years in the Buddhist era. The game's files are written in none of them.
/// </summary>
public sealed class MachineCulture : IDisposable
{
    private readonly CultureInfo _previous = CultureInfo.CurrentCulture;

    private MachineCulture(string name)
    {
        CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo(name);
    }

    public void Dispose()
    {
        CultureInfo.CurrentCulture = _previous;
    }

    public static MachineCulture Use(string name)
    {
        return new MachineCulture(name);
    }
}
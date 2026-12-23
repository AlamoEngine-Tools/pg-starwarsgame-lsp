// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Reflection;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Core.Tests.Util;

/// <summary>What the build writes into every assembly of this repository, read from a built one.</summary>
public sealed class AssemblyMetadataTest
{
    // The sign was encoded twice in the build properties: every assembly's copyright line read
    // "Copyright", a capital A with a circumflex, the sign, and the year. It is written (c) now.
    [Fact]
    public void TheCopyrightLineOfABuiltAssembly_IsWrittenInAscii()
    {
        var line = typeof(DocumentUris).Assembly.GetCustomAttribute<AssemblyCopyrightAttribute>()?.Copyright;

        Assert.NotNull(line);
        Assert.StartsWith("Copyright (c) ", line);
        Assert.All(line, character => Assert.InRange(character, ' ', '~'));
    }
}

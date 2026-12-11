// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Diagnostics;

namespace PG.StarWarsGame.LSP.Core.Tests.Diagnostics;

public sealed class DiagnosticLevelExtensionsTest
{
    [Theory]
    [InlineData(DiagnosticLevel.Error, DiagnosticSeverity.Error)]
    [InlineData(DiagnosticLevel.Warning, DiagnosticSeverity.Warning)]
    [InlineData(DiagnosticLevel.Information, DiagnosticSeverity.Information)]
    [InlineData(DiagnosticLevel.Hint, DiagnosticSeverity.Hint)]
    public void ToLsp_KnownSeverity_ReturnsMappedValue(DiagnosticLevel input, DiagnosticSeverity expected)
    {
        Assert.Equal(expected, input.ToLsp());
    }

    [Fact]
    public void ToLsp_UnknownSeverity_Throws()
    {
        Assert.Throws<ArgumentOutOfRangeException>(() => ((DiagnosticLevel)99).ToLsp());
    }
}
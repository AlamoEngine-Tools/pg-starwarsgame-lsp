// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using OmniSharp.Extensions.LanguageServer.Protocol.Models;

namespace PG.StarWarsGame.LSP.Core.Diagnostics;

public static class DiagnosticLevelExtensions
{
    public static DiagnosticSeverity ToLsp(this DiagnosticLevel severity)
    {
        return severity switch
        {
            DiagnosticLevel.Error => DiagnosticSeverity.Error,
            DiagnosticLevel.Warning => DiagnosticSeverity.Warning,
            DiagnosticLevel.Information => DiagnosticSeverity.Information,
            DiagnosticLevel.Hint => DiagnosticSeverity.Hint,
            _ => throw new ArgumentOutOfRangeException(nameof(severity), severity, null)
        };
    }
}
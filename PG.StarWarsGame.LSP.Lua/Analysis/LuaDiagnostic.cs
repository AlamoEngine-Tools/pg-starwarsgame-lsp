// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Loretta.CodeAnalysis;
using PG.StarWarsGame.LSP.Core;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using LspDiagnostic = OmniSharp.Extensions.LanguageServer.Protocol.Models.Diagnostic;
using LspDiagnosticCode = OmniSharp.Extensions.LanguageServer.Protocol.Models.DiagnosticCode;
using LspPosition = OmniSharp.Extensions.LanguageServer.Protocol.Models.Position;
using LspRange = OmniSharp.Extensions.LanguageServer.Protocol.Models.Range;

namespace PG.StarWarsGame.LSP.Lua.Analysis;

/// <summary>A Lua finding as the editor shows it: its id as the code, the id's level, the place, our name as the source.</summary>
internal static class LuaDiagnostic
{
    public static LspDiagnostic At(DiagnosticId id, LspRange range, string message)
    {
        return new LspDiagnostic
        {
            Code = new LspDiagnosticCode(id.ToString()),
            Severity = id.DeclaredLevel.ToLsp(),
            Message = message,
            Range = range,
            Source = AppProperties.LspServerId
        };
    }

    public static LspDiagnostic At(DiagnosticId id, Location location, string message)
    {
        return At(id, RangeOf(location), message);
    }

    /// <summary>The place in the script a location covers.</summary>
    private static LspRange RangeOf(Location location)
    {
        var span = location.GetLineSpan();
        return new LspRange(
            new LspPosition(span.StartLinePosition.Line, span.StartLinePosition.Character),
            new LspPosition(span.EndLinePosition.Line, span.EndLinePosition.Character));
    }
}
// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Globalization;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Story.Dialog.Handlers;

/// <summary>A numeric or switch argument of a dialog command, against what the game reads from it.</summary>
/// <remarks>
///     Measured in the game (FoC x64, 2024 release): a number argument is read with <c>atoi</c>, so any
///     word is accepted and a word that is no number reads as its leading digits, or 0. A switch is on
///     when the lowest byte of that number is not zero.
/// </remarks>
public sealed class DialogArgValueHandler : IDialogDiagnosticsHandler
{
    /// <inheritdoc />
    public DiagnosticId DefaultId => DiagnosticIds.DialogArgValue;

    public IEnumerable<DialogDiagnostic> Handle(DialogCommandFact fact, GameIndex index)
    {
        if (fact.Def?.Params is null) yield break;

        foreach (var param in fact.Def.Params)
        {
            if (param.Position >= fact.Command.Args.Count) continue;

            var arg = fact.Command.Args[param.Position];
            var read = StoryDialogParser.Atoi(arg.Text);
            var plain = int.TryParse(arg.Text, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out _);
            var message = param.ValueType switch
            {
                XmlValueType.Boolean when arg.Text is not ("1" or "0")
                    => new CatalogueText("DialogArgValue_NotSwitch", arg.Text, fact.Command.Name,
                        (read & 0xFF) != 0 ? 1 : 0),
                XmlValueType.UInt or XmlValueType.Int when !plain
                    => new CatalogueText("DialogArgValue_ReadsAs", arg.Text, fact.Command.Name, read),
                XmlValueType.UInt when read < 0
                    => new CatalogueText("DialogArgValue_NotNonNegative", arg.Text, fact.Command.Name,
                        param.Position + 1),
                _ => null
            };

            if (message is not null)
                yield return new DialogDiagnostic(message, arg.Line, arg.Column, arg.Column + arg.Text.Length);
        }
    }
}

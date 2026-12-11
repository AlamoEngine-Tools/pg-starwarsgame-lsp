// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Story.Dialog.Handlers;

/// <summary>
///     Outgoing-reference validation: localisation keys and object references (speech events,
///     movies, SFX events) against the symbol index.
/// </summary>
/// <remarks>
///     A script names these as XML and Lua do and resolves them against the same index, so a missing
///     one is the same finding under the same id and in the same words: the localisation key check's,
///     and <see cref="ReferenceResolutionEvaluator" />'s for an object, its declared type included.
/// </remarks>
public sealed class DialogArgReferenceHandler : IDialogDiagnosticsHandler
{
    /// <inheritdoc />
    public DiagnosticId DefaultId => DiagnosticIds.UnresolvedReference;

    public IEnumerable<DialogDiagnostic> Handle(DialogCommandFact fact, GameIndex index)
    {
        if (fact.Def?.Params is null) yield break;

        foreach (var param in fact.Def.Params)
        {
            if (param.Position >= fact.Command.Args.Count) continue;
            var arg = fact.Command.Args[param.Position];

            (CatalogueText Message, DiagnosticId Id)? finding = null;
            if (param.ReferenceKind == ReferenceKind.LocalisationKey)
            {
                if (!index.Localisation.ContainsKey(arg.Text))
                    finding = (new CatalogueText("LocalisationKeyHandlerBase_LocalisationKeyWasNotFound", arg.Text),
                        DiagnosticIds.LocalisationKeyExistence);
            }
            else if (param.ReferenceKind == ReferenceKind.XmlObject && param.ObjectType is not null)
            {
                var type = param.ObjectType.TypeName;
                finding = ReferenceResolutionEvaluator.EvaluateByType(arg.Text, type, index.Resolve(arg.Text, type),
                    index.IndexedTypeNames);
            }

            if (finding is { } f)
                yield return new DialogDiagnostic(f.Message, arg.Line, arg.Column, arg.Column + arg.Text.Length,
                    f.Id);
        }
    }
}

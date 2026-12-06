// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;

namespace PG.StarWarsGame.LSP.Xml.Completion.Providers;

/// <summary>
///     The members a tag naming schema-fixed enum members accepts, narrowed to its value groups and
///     ranked by them (#503). The same rules <see cref="Validation.Handlers.DynamicEnumValueHandler" /> checks.
/// </summary>
public sealed class EnumTokenCompletionProvider : IXmlCompletionProvider
{
    public bool CanHandle(XmlTagDefinition tag)
    {
        return EnumTokens.Applies(tag);
    }

    public IReadOnlyList<ValueProposal> GetProposals(XmlTagDefinition tag, string partialValue, GameIndex index)
    {
        return EnumTokens.Accepted(tag)
            .Where(v => v.Name.StartsWith(partialValue, StringComparison.OrdinalIgnoreCase))
            .Select(v => new ValueProposal { Label = v.Name, Detail = v.Description.GetValueOrDefault("en") })
            .ToList();
    }
}
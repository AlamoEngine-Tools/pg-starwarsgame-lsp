// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     <c>Ship_Class</c>: a member of <c>ShipClassType</c>, which the schema fixes. Every shipped value
///     is one, in some letter case.
/// </summary>
public sealed class ShipClassTypeHandler : NamedEnumValueHandlerBase
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.ShipClassType;

    protected override XmlValueType TargetType => XmlValueType.ShipClassType;
}

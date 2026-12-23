// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Xml.Validation.Handlers;

namespace PG.StarWarsGame.LSP.Xml.Tests.Validation.Handlers;

public sealed class FloatVector3ListHandlerTest
{
    private static readonly FloatVector3ListHandler Sut = new();

    private static readonly XmlTagDefinition Tag =
        XmlHandlerTestFixtures.MakeTag("Way_Points", XmlValueType.FloatVector3List);

    [Theory]
    [InlineData("1.0 2.0 3.0")]
    [InlineData("1.0 2.0 3.0 4.0 5.0 6.0")]
    [InlineData("0.0, 1.0, 2.0")]
    public void Valid_float3_list_values_return_no_diagnostics(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx).ToList();
        Assert.Empty(results);
    }

    [Theory]
    [InlineData("")]
    [InlineData("1.0 2.0")]
    [InlineData("1.0 2.0 3.0 4.0")]
    [InlineData("abc def ghi")]
    public void Invalid_float3_list_values_return_error(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx).ToList();
        var d = Assert.Single(results);
        Assert.Equal(DiagnosticLevel.Error, d.Severity);
    }

    [Theory]
    [InlineData("1.0, 2.0, 3.0,")]
    [InlineData("1.0 2.0 3.0 4.0 5.0 6.0 ")]
    public void Trailing_separator_is_tolerated(string value)
    {
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx).ToList();
        Assert.Empty(results);
    }

    /// <summary>The message says what to write, and names no type of the schema.</summary>
    [Theory]
    [InlineData("", "'' is not valid for <Way_Points>. Expected groups of 3 numbers.")]
    [InlineData("1.0 2.0", "'1.0 2.0' is not valid for <Way_Points>. Expected groups of 3 numbers.")]
    [InlineData("abc def ghi", "'abc def ghi' is not valid for <Way_Points>. Expected numbers separated by spaces.")]
    public void An_invalid_value_is_told_what_to_write(string value, string message)
    {
        var d = Assert.Single(Sut.Handle(XmlHandlerTestFixtures.MakeFact(Tag, value), XmlHandlerTestFixtures.EmptyCtx));
        Assert.Equal(message, d.Message);
    }

    [Fact]
    public void Non_float3_list_tag_returns_no_diagnostics()
    {
        var floatTag = XmlHandlerTestFixtures.MakeTag("Speed", XmlValueType.Float);
        var results = Sut.Handle(XmlHandlerTestFixtures.MakeFact(floatTag, "abc"), XmlHandlerTestFixtures.EmptyCtx)
            .ToList();
        Assert.Empty(results);
    }
}
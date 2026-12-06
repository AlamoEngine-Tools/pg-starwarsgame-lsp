// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Reflection;
using System.Text.RegularExpressions;
using PG.StarWarsGame.LSP.Server.Persistence;

namespace PG.StarWarsGame.LSP.Server.Tests.Protocol;

/// <summary>
///     Each data object has a C# class and a TypeScript counterpart under the same <c>_type</c>, the way
///     Eclipse Scout pairs a backend DoEntity with a frontend BaseDoEntity (#505). The two are written by
///     hand on either side of the wire, so this holds them to each other: the same type names, and for
///     each type the same top-level fields.
/// </summary>
public sealed partial class DataObjectMappingTest
{
    private static readonly string ClientFile = Path.Combine(FindRepoRoot(),
        "PG.StarWarsGame.LSP.Client.VSCode", "aet-eaw-edit", "src", "protocol", "dataObjects.ts");

    [GeneratedRegex("""^\s+\w+:\s*"([a-z]+\.[A-Za-z]+)",?\s*$""", RegexOptions.Multiline)]
    private static partial Regex TypeNameEntry();

    [GeneratedRegex(@"^\s+(\w+)\??:", RegexOptions.Multiline)]
    private static partial Regex Field();

    [Fact]
    public void EveryDataObject_IsDeclaredOnBothSides()
    {
        var client = TypeNameEntry().Matches(TypesBlock()).Select(m => m.Groups[1].Value).Order().ToList();
        var server = ViewDataObjects.All.Select(r => r.TypeName).Order().ToList();

        Assert.Equal(server, client);
    }

    [Theory]
    [MemberData(nameof(DataObjects))]
    public void DataObject_HasTheSameFieldsOnBothSides(string typeName)
    {
        var clrType = ViewDataObjects.All.Single(r => r.TypeName == typeName).ClrType!;
        var server = clrType.GetProperties(BindingFlags.Public | BindingFlags.Instance)
            .Select(p => char.ToLowerInvariant(p.Name[0]) + p.Name[1..])
            .Order().ToList();

        var client = Field().Matches(InterfaceBody(clrType.Name + "Do"))
            .Select(m => m.Groups[1].Value).Order().ToList();

        Assert.Equal(server, client);
    }

    public static TheoryData<string> DataObjects()
    {
        return [.. ViewDataObjects.All.Select(r => r.TypeName)];
    }

    private static string TypesBlock()
    {
        var text = File.ReadAllText(ClientFile);
        var start = text.IndexOf("DATA_OBJECT_TYPES = {", StringComparison.Ordinal);
        Assert.True(start >= 0, "dataObjects.ts no longer declares DATA_OBJECT_TYPES.");
        return text[start..text.IndexOf("} as const", start, StringComparison.Ordinal)];
    }

    /// <summary>
    ///     The top-level fields of one interface: the lines indented by exactly one level, so a nested
    ///     object literal type's own fields are not counted as the interface's.
    /// </summary>
    private static string InterfaceBody(string name)
    {
        var text = File.ReadAllText(ClientFile).Replace("\r\n", "\n");
        var start = text.IndexOf($"export interface {name} extends DoEntity {{", StringComparison.Ordinal);
        Assert.True(start >= 0, $"dataObjects.ts has no interface {name} extending DoEntity.");
        var end = text.IndexOf("\n}", start, StringComparison.Ordinal);
        return string.Join('\n', text[start..end].Split('\n')
            .Where(line => line.StartsWith("    ", StringComparison.Ordinal)
                           && !line.StartsWith("     ", StringComparison.Ordinal)));
    }

    private static string FindRepoRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "PG.StarWarsGame.LSP.slnx")))
            dir = dir.Parent;
        return dir?.FullName
               ?? throw new InvalidOperationException("No solution above the test binaries.");
    }
}
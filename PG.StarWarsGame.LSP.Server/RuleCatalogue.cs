// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Reflection;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using JetBrains.Annotations;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Messages;

namespace PG.StarWarsGame.LSP.Server;

/// <summary>One diagnostic rule as the catalogue lists it. The texts are Markdown.</summary>
/// <param name="Id">The rule's id, as a suppression names it.</param>
/// <param name="Name">The name of the rule's declaration.</param>
/// <param name="ShortDescription">The summary's first sentence.</param>
/// <param name="FullDescription">The summary and the remarks, a paragraph each.</param>
/// <param name="Level">The level the rule is reported at by default; null for a retired rule.</param>
/// <param name="Retired">Whether the rule is reported nowhere any more.</param>
/// <param name="Group">The group the rule belongs to.</param>
[PublicAPI]
public sealed record RuleEntry(
    string Id,
    string Name,
    string ShortDescription,
    string FullDescription,
    string? Level,
    bool Retired,
    RuleGroup Group);

/// <summary>A group of rules: its id as a suppression names it, its name and what it covers.</summary>
[PublicAPI]
public sealed record RuleGroup(string Id, string Name, string Description);

/// <summary>
///     Every diagnostic rule the server knows, for the documentation site (#464): the server run with
///     <c>--list-rules</c> writes it as JSON to standard output and exits.
///     <para>
///         The texts are the doc comments of <see cref="DiagnosticIds" />, which the Core project
///         builds into its documentation file and this project embeds. They are English, as the
///         comments are; so are the group texts beside them, whatever locale the editor runs in.
///     </para>
/// </summary>
public static partial class RuleCatalogue
{
    public const string Argument = "--list-rules";

    /// <summary>The embedded documentation file's name; see the project file.</summary>
    private const string DocumentationResource = "PG.StarWarsGame.LSP.Core.xml";

    private static readonly JsonSerializerOptions s_json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        WriteIndented = true,
        // Read by a generator from a file, never put into a page as it is: a quote stays a quote.
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping
    };

    /// <summary>The rules, ordered by id; the group texts are <paramref name="messages" />'s.</summary>
    public static IReadOnlyList<RuleEntry> Read(IMessageCatalog messages)
    {
        var comments = Comments();
        var groups = Enum.GetValues<DiagnosticGroup>().ToDictionary(
            g => (int)g,
            g => new RuleGroup(
                new DiagnosticId(g, 0).ToString()[..^"-0000".Length],
                DiagnosticGroups.NameOf(g, messages),
                DiagnosticGroups.DescriptionOf(g, messages)));

        return typeof(DiagnosticIds)
            .GetFields(BindingFlags.Public | BindingFlags.Static)
            .Where(f => f.FieldType == typeof(DiagnosticId))
            .Select(f =>
            {
                var id = (DiagnosticId)f.GetValue(null)!;
                var comment = comments[$"F:{typeof(DiagnosticIds).FullName}.{f.Name}"];
                var summary = Markdown(comment.Element("summary"));
                var remarks = Markdown(comment.Element("remarks"));
                return new RuleEntry(
                    id.ToString(),
                    f.Name,
                    FirstSentence(summary),
                    remarks.Length == 0 ? summary : $"{summary}\n\n{remarks}",
                    id.DefaultLevel?.ToString().ToLowerInvariant(),
                    DiagnosticIds.IsRetired(id),
                    groups[id.Group]);
            })
            .OrderBy(r => r.Id, StringComparer.Ordinal)
            .ToList();
    }

    /// <summary>Writes the catalogue as one JSON object, its <c>rules</c> in the order of their ids.</summary>
    public static void Write(Stream output, IMessageCatalog messages)
    {
        JsonSerializer.Serialize(output, new { Rules = Read(messages) }, s_json);
    }

    /// <summary>A text's first sentence: up to the first full stop that ends one.</summary>
    public static string FirstSentence(string text)
    {
        var paragraph = text.Split("\n\n")[0];
        var end = SentenceEndRegex().Match(paragraph);
        return end.Success ? paragraph[..(end.Index + 1)] : paragraph;
    }

    private static IReadOnlyDictionary<string, XElement> Comments()
    {
        using var stream = typeof(RuleCatalogue).Assembly.GetManifestResourceStream(DocumentationResource)
                           ?? throw new InvalidOperationException($"{DocumentationResource} is not embedded.");
        return XDocument.Load(stream, LoadOptions.PreserveWhitespace)
            .Descendants("member")
            .ToDictionary(m => (string)m.Attribute("name")!, StringComparer.Ordinal);
    }

    /// <summary>A doc comment's element as Markdown: code in backticks, a blank line between paragraphs.</summary>
    private static string Markdown(XElement? element)
    {
        if (element is null) return "";

        var text = new StringBuilder();
        Append(element);
        return string.Join("\n\n", text.ToString().Split('\f')
            .Select(p => WhitespaceRegex().Replace(p, " ").Trim())
            .Where(p => p.Length > 0));

        // A form feed stands for a paragraph's edge until the line breaks of the source are folded.
        void Append(XElement parent)
        {
            foreach (var node in parent.Nodes())
                switch (node)
                {
                    case XText plain:
                        text.Append(plain.Value);
                        break;
                    case XElement { Name.LocalName: "para" } paragraph:
                        text.Append('\f');
                        Append(paragraph);
                        text.Append('\f');
                        break;
                    case XElement { Name.LocalName: "c" } code:
                        text.Append('`').Append(code.Value).Append('`');
                        break;
                    case XElement { Name.LocalName: "see" } see when (string?)see.Attribute("cref") is { } cref:
                        text.Append('`').Append(NameOf(cref)).Append('`');
                        break;
                    // A tag nobody rendered would lose its text on the site without a word.
                    case XElement other:
                        throw new InvalidOperationException($"A rule's doc comment uses <{other.Name.LocalName}>.");
                }
        }
    }

    /// <summary>What a reference says to a reader: a rule by its id, a group by its id, anything else by its name.</summary>
    private static string NameOf(string cref)
    {
        var name = cref[(cref.LastIndexOf('.') + 1)..];
        if (cref.StartsWith($"F:{typeof(DiagnosticIds).FullName}.", StringComparison.Ordinal))
            return ((DiagnosticId)typeof(DiagnosticIds).GetField(name)!.GetValue(null)!).ToString();
        if (cref.StartsWith($"F:{typeof(DiagnosticGroup).FullName}.", StringComparison.Ordinal))
            return new DiagnosticId(Enum.Parse<DiagnosticGroup>(name), 0).ToString()[..^"-0000".Length];
        return name;
    }

    [GeneratedRegex(@"\.(?=\s|$)")]
    private static partial Regex SentenceEndRegex();

    [GeneratedRegex(@"\s+")]
    private static partial Regex WhitespaceRegex();
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Persistence;
using PG.StarWarsGame.LSP.Server.Persistence;

namespace PG.StarWarsGame.LSP.Server.ModBrowser.Pages;

/// <summary>
///     The default layouts of the preview pages (#347), each a document embedded in the server
///     (<c>ModBrowser/Pages/Layouts/&lt;name&gt;.json</c>).
///     <para>
///         A default is the object a person's saved layout is - <c>aetswg.TileLayout</c>, with its type
///         and its version - so a layout arranged in the panel becomes a default by copying its entry
///         out of the user state, and the steps that bring a saved layout forward bring a default
///         forward too.
///     </para>
///     <para>
///         A document this build cannot place is a bug in the build, not a fact about a person's
///         file: it is refused where it is read, saying what is wrong with it, and never drawn half.
///     </para>
/// </summary>
public static class DefaultTileLayouts
{
    private const string TypeName = "aetswg.TileLayout";
    private const string TypeField = "_type";
    private const string VersionField = "_typeVersion";
    private const string ResourcePrefix = "PreviewPageLayouts.";

    // Strict: a member no layout has is a misspelt one, and would otherwise be dropped without a word.
    private static readonly JsonSerializerOptions s_json = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow
    };

    private static readonly IMessageCatalog s_messages = new KeysForTheMaintainers();

    private static readonly ConcurrentDictionary<string, TileLayout> s_layouts = new(StringComparer.Ordinal);

    /// <summary>The default layout named <paramref name="name" />, read once from its embedded document.</summary>
    /// <exception cref="InvalidOperationException">No such document, or one this build cannot place.</exception>
    public static TileLayout Of(string name)
    {
        return s_layouts.GetOrAdd(name, static n =>
            Read(n, Document(n) ?? throw Refused(n, "is not embedded in the server"), UserStateDocument.Inventory));
    }

    /// <summary>The text of the embedded document named <paramref name="name" />; null for none.</summary>
    public static string? Document(string name)
    {
        using var stream = typeof(DefaultTileLayouts).Assembly.GetManifestResourceStream(
            ResourcePrefix + name + ".json");
        if (stream is null) return null;

        using var reader = new StreamReader(stream);
        return reader.ReadToEnd();
    }

    /// <summary>
    ///     The layout the document <paramref name="json" /> holds, brought to the version this build
    ///     writes by <paramref name="inventory" />'s steps.
    /// </summary>
    /// <param name="name">What the document is called, for a refusal to name it.</param>
    /// <param name="json">The document's text.</param>
    /// <param name="inventory">The layout's registration and the steps of its history.</param>
    /// <exception cref="InvalidOperationException">
    ///     The text is no JSON object, declares another type or no version, is newer than this build,
    ///     or holds a member no layout has.
    /// </exception>
    public static TileLayout Read(string name, string json, MigrationInventory inventory)
    {
        JsonNode? document;
        try
        {
            document = JsonNode.Parse(json);
        }
        catch (JsonException ex)
        {
            throw Refused(name, $"is not JSON: {ex.Message}");
        }

        if (document is not JsonObject envelope) throw Refused(name, "is not a JSON object");

        // A document holding some other object is not a layout at an odd version.
        var declaredType = envelope[TypeField] is JsonValue type && type.TryGetValue<string>(out var typeName)
            ? typeName
            : null;
        if (!string.Equals(declaredType, TypeName, StringComparison.Ordinal))
            throw Refused(name, $"holds '{declaredType}', not '{TypeName}'");
        // An object with no version is one no step can place.
        if (envelope[VersionField] is null) throw Refused(name, $"declares no {VersionField}");

        var migration = TypeMigrator.Run(document, TypeName, inventory, s_messages);
        if (migration.Document is not JsonObject migrated)
            throw Refused(name, $"could not be read: {migration.Failure}");

        migrated.Remove(TypeField);
        migrated.Remove(VersionField);
        try
        {
            return migrated.Deserialize<TileLayout>(s_json) ?? throw Refused(name, "is empty");
        }
        catch (JsonException ex)
        {
            throw Refused(name, $"is no layout: {ex.Message}");
        }
    }

    // l10n-exempt: a default this build cannot read is a bug in the build - read by the maintainers,
    // never by an author.
    private static InvalidOperationException Refused(string name, string why)
    {
        // ReSharper disable once LocalizableElement - a bug in the build, read by the maintainers
        return new InvalidOperationException($"The default layout '{name}' {why}.");
    }

    /// <summary>
    ///     What the steps word a refusal through. No reader's catalogue: a default that cannot be read
    ///     is a build that does not start, so the text's key and what it would hold are handed back as
    ///     they are, for the maintainers.
    /// </summary>
    private sealed class KeysForTheMaintainers : IMessageCatalog
    {
        public string Format(string key, params object?[] args)
        {
            return args.Length == 0 ? key : $"{key}: {string.Join(", ", args)}";
        }
    }
}
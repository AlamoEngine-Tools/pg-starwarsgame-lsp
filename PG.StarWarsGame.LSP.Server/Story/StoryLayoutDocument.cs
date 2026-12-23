// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.Json.Nodes;
using JetBrains.Annotations;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Persistence;

namespace PG.StarWarsGame.LSP.Server.Story;

/// <summary>
///     What <c>.aetswg/story-layout.json</c> is, as a versioned document.
/// </summary>
/// <remarks>
///     Version 1 is also where the layout stopped naming nodes by file name and event name. A base
///     name cannot tell two threads apart, is computed by the WEBVIEW rather than by the model, and
///     cannot be re-derived by anything on the server - so the server could not answer "where does
///     this event sit" for an event it was holding.
///     <para>
///         An entry now carries one key: the thread's project-relative path and the event name,
///         folded the way the engine folds and hashed TOGETHER. Whole rather than half, because a
///         key beside an event name in the clear would leak the half that was not hashed while
///         looking as though it did not. The graph buckets are hashed by the same rule. See
///         <see cref="DocumentKey.Composite" />.
///     </para>
///     <para>
///         Version 2 adds the corners an author sets on an edge, per graph beside its positions. An
///         edge is named by its two ends' keys and its kind, hashed together by the same rule, so the
///         file still names no thread and no event.
///     </para>
/// </remarks>
public static class StoryLayoutDocument
{
    public const string TypeName = "aetswg.StoryLayout";

    public static readonly TypeVersion Version = TypeVersion.Of("aetswg", 2);

    public static readonly DocumentShapePin Shape = new(
        TypeName, Version, "017dfe7211e6d0b2a4c6fba3107d19d2991d163aa99b4ab0a4e46e49c2f09703");

    /// <summary>
    ///     The document's type and its steps, given a way to resolve the base names version zero
    ///     used. The resolver is passed in because it needs the workspace, which a document type has
    ///     no business holding.
    /// </summary>
    public static MigrationInventory InventoryUsing(
        Func<string, string, Guid?> nodeKeyForBaseName, Func<string, Guid> graphKey)
    {
        return new MigrationInventory(
            [new TypeRegistration(TypeName, Version)],
            [new NameNodesByKey(nodeKeyForBaseName, graphKey), new MakeRoomForWaypoints()]);
    }

    /// <summary>
    ///     One node's position. Which node it is - the thread and the event together - is the key,
    ///     hashed whole; nothing beside it names either part.
    /// </summary>
    public sealed record Entry
    {
        public Guid Key { get; init; }
        public double X { get; init; }
        public double Y { get; init; }
    }

    /// <summary>
    ///     The graphs, keyed by the campaign and faction hashed together - the same rule the entries
    ///     use, so no part of any identity is left in the clear beside a hash of the rest.
    /// </summary>
    [PublicAPI]
    public sealed record Payload
    {
        public Dictionary<string, List<Entry>> Graphs { get; init; } = new(StringComparer.OrdinalIgnoreCase);

        /// <summary>The corners set on a graph's edges, keyed by the graph as <see cref="Graphs" /> is.</summary>
        public Dictionary<string, List<EdgeWaypoints>> Waypoints { get; init; } =
            new(StringComparer.OrdinalIgnoreCase);
    }

    /// <summary>
    ///     One edge's corners, in the order the edge passes them. Which edge it is - its two ends and
    ///     its kind together - is the key, hashed whole.
    /// </summary>
    public sealed record EdgeWaypoints
    {
        public Guid Key { get; init; }
        public List<Point> Points { get; init; } = [];
    }

    /// <summary>A point on the canvas, in the coordinates node positions use.</summary>
    public sealed record Point
    {
        public double X { get; init; }
        public double Y { get; init; }
    }

    /// <summary>
    ///     Version 1 held positions only. Nothing in it changes; the file gains an empty place for the
    ///     corners, so every version-2 file has one.
    /// </summary>
    private sealed class MakeRoomForWaypoints : ITypeMigration
    {
        // The interface member returns the outer constant it is named after; hiding it is the point.
        // ReSharper disable once MemberHidesStaticFromOuterClass
        public string TypeName => StoryLayoutDocument.TypeName;
        public TypeVersion To => Version;

        // Nothing for the user to do: every position is kept as it was.
        public CatalogueText? UserNotice => null;

        public JsonNode Migrate(JsonNode document)
        {
            if (document is JsonObject root && root["waypoints"] is not JsonObject)
                root["waypoints"] = new JsonObject();
            return document;
        }
    }

    /// <summary>
    ///     Version zero was <c>{ "campaign/faction": [ { file, eventName, x, y } ] }</c> - a bare
    ///     map with no envelope, naming threads by file name. This gives it a root object to carry
    ///     one and swaps every file name for the thread's key.
    /// </summary>
    private sealed class NameNodesByKey(
        Func<string, string, Guid?> nodeKeyForBaseName,
        Func<string, Guid> graphKey) : ITypeMigration
    {
        private int _dropped;

        // The interface member returns the outer constant it is named after; hiding it is the point.
        // ReSharper disable once MemberHidesStaticFromOuterClass
        public string TypeName => StoryLayoutDocument.TypeName;
        public TypeVersion To => TypeVersion.Of("aetswg", 1);
        public bool AdoptsUnversioned => true;

        /// <summary>
        ///     Written by <see cref="Migrate" /> and read after it, because how many positions could
        ///     not be matched is only known once the file has been walked. The store runs one
        ///     migration instance per load, so there is no state to leak between them.
        /// </summary>
        public CatalogueText? UserNotice => _dropped == 0
            ? null
            : new CatalogueText("StoryLayout_DroppedPositions", _dropped);

        public JsonNode Migrate(JsonNode document)
        {
            var graphs = new JsonObject();
            if (document is not JsonObject buckets) return new JsonObject { ["graphs"] = graphs };

            foreach (var (bucket, value) in buckets)
            {
                if (value is not JsonArray entries) continue;

                var kept = new JsonArray();
                foreach (var entry in entries)
                {
                    if (entry is not JsonObject fields) continue;

                    var file = (string?)fields["file"];
                    var eventName = (string?)fields["eventName"] ?? string.Empty;
                    // No base name, or one that names no thread or several: dropped rather than
                    // guessed. Guessing would move somebody's nodes onto the wrong graph.
                    if (file is null || nodeKeyForBaseName(file, eventName) is not { } key)
                    {
                        _dropped++;
                        continue;
                    }

                    kept.Add(new JsonObject
                    {
                        ["key"] = key.ToString(),
                        ["x"] = (double?)fields["x"] ?? 0,
                        ["y"] = (double?)fields["y"] ?? 0
                    });
                }

                // The bucket was "campaign/faction", or the campaign alone in the oldest files.
                // Either way it is hashed as the composite it always was - the caller knows which
                // shape it is looking at.
                graphs[graphKey(bucket).ToString()] = kept;
            }

            return new JsonObject { ["graphs"] = graphs };
        }
    }
}
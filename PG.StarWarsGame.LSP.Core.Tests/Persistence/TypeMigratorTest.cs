// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.Json.Nodes;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Persistence;

namespace PG.StarWarsGame.LSP.Core.Tests.Persistence;

/// <summary>
///     The tree migrator: every typed object in a document migrates on its own type's steps, all
///     steps run in one global order, and each step is one pass over the whole tree.
/// </summary>
public sealed class TypeMigratorTest
{
    private const string Doc = "aetswg.Doc";
    private const string OtherDoc = "aetswg.OtherDoc";
    private const string Entry = "aetswg.Entry";

    private static readonly ResxMessageCatalog Messages = ResxMessageCatalog.Server("en");

    private static TypeVersion V(string raw)
    {
        Assert.True(TypeVersion.TryParse(raw, out var version));
        return version;
    }

    private static MigrationInventory Inventory(
        IEnumerable<(string Type, string Current)> types,
        IEnumerable<ITypeMigration> steps,
        IEnumerable<VersionDependency>? dependencies = null)
    {
        return new MigrationInventory(
            types.Select(t => new TypeRegistration(t.Type, V(t.Current))), steps, dependencies);
    }

    private static JsonObject Typed(string type, string version, string text = "")
    {
        return new JsonObject { ["_type"] = type, ["_typeVersion"] = version, ["text"] = text };
    }

    private static JsonObject DocWith(string type, string version, params JsonObject[] entries)
    {
        var doc = Typed(type, version);
        doc["entries"] = new JsonArray(entries.Cast<JsonNode?>().ToArray());
        return doc;
    }

    private static IEnumerable<JsonObject> Entries(JsonNode document)
    {
        return document["entries"]!.AsArray().Select(n => n!.AsObject());
    }

    /// <summary>A step that appends its marker to the object's text, and logs where it ran.</summary>
    private static Step Append(string type, string to, string marker, List<string>? log = null,
        CatalogueText? notice = null, bool adopts = false)
    {
        return new Step(type, V(to), node =>
        {
            log?.Add(marker);
            node["text"] = (string?)node["text"] + marker;
            return node;
        }, notice, adopts);
    }

    // ── UC-1 / UC-2: nested objects at their own versions ─────────────────────

    [Fact]
    public void NestedObjectsAtMixedVersions_AllEndAtTheirTypesCurrentVersion()
    {
        var document = DocWith(Doc, "aetswg-1.0.0",
            Typed(Entry, "aetswg-1.0.0"), Typed(Entry, "aetswg-2.0.0"));
        var inventory = Inventory([(Doc, "aetswg-1.0.0"), (Entry, "aetswg-3.0.0")],
            [Append(Entry, "aetswg-2.0.0", "a"), Append(Entry, "aetswg-3.0.0", "b")]);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        Assert.Equal(TypeMigrationOutcome.Migrated, result.Outcome);
        var entries = Entries(result.Document!).ToList();
        Assert.Equal(["ab", "b"], entries.Select(e => (string?)e["text"]));
        Assert.All(entries, e => Assert.Equal("aetswg-3.0.0", (string?)e["_typeVersion"]));
    }

    // An inner migration needs no outer one: the document's own version does not move.
    [Fact]
    public void NestedStep_LeavesTheOuterObjectsVersionAlone()
    {
        var document = DocWith(Doc, "aetswg-1.0.0", Typed(Entry, "aetswg-1.0.0"));
        var inventory = Inventory([(Doc, "aetswg-1.0.0"), (Entry, "aetswg-2.0.0")],
            [Append(Entry, "aetswg-2.0.0", "a")]);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        Assert.Equal("aetswg-1.0.0", (string?)result.Document!["_typeVersion"]);
        Assert.Equal("", (string?)result.Document!["text"]);
    }

    // ...and vice versa: an outer migration leaves its nested objects at their own versions.
    [Fact]
    public void OuterStep_LeavesTheNestedObjectsVersionAlone()
    {
        var document = DocWith(Doc, "aetswg-1.0.0", Typed(Entry, "aetswg-1.0.0"));
        var inventory = Inventory([(Doc, "aetswg-2.0.0"), (Entry, "aetswg-1.0.0")],
            [Append(Doc, "aetswg-2.0.0", "d")]);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        Assert.Equal("aetswg-2.0.0", (string?)result.Document!["_typeVersion"]);
        var entry = Assert.Single(Entries(result.Document!));
        Assert.Equal("aetswg-1.0.0", (string?)entry["_typeVersion"]);
        Assert.Equal("", (string?)entry["text"]);
    }

    [Fact]
    public void SharedNestedType_MigratesInTwoDocumentTypesThroughOneStep()
    {
        var inventory = Inventory([(Doc, "aetswg-1.0.0"), (OtherDoc, "aetswg-1.0.0"), (Entry, "aetswg-2.0.0")],
            [Append(Entry, "aetswg-2.0.0", "a")]);

        var first = TypeMigrator.Run(DocWith(Doc, "aetswg-1.0.0", Typed(Entry, "aetswg-1.0.0")), Doc,
            inventory, Messages);
        var second = TypeMigrator.Run(DocWith(OtherDoc, "aetswg-1.0.0", Typed(Entry, "aetswg-1.0.0")),
            OtherDoc, inventory, Messages);

        Assert.Equal("a", (string?)Assert.Single(Entries(first.Document!))["text"]);
        Assert.Equal("a", (string?)Assert.Single(Entries(second.Document!))["text"]);
    }

    // ── FR-4: no step at a version is not a gap ──────────────────────────────

    [Fact]
    public void ObjectAtAVersionWithNoStep_WaitsForItsTypesNextStep()
    {
        var document = DocWith(Doc, "aetswg-1.0.0", Typed(Entry, "aetswg-1.1.0"));
        var inventory = Inventory([(Doc, "aetswg-1.0.0"), (Entry, "aetswg-2.0.0")],
            [Append(Entry, "aetswg-1.0.0", "old"), Append(Entry, "aetswg-2.0.0", "new")]);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        var entry = Assert.Single(Entries(result.Document!));
        Assert.Equal("new", (string?)entry["text"]);
        Assert.Equal("aetswg-2.0.0", (string?)entry["_typeVersion"]);
    }

    // The outermost object is one typed object like any other (FR-1): no gap fails it either.
    [Fact]
    public void RootAtAVersionWithNoStep_WaitsForItsTypesNextStep()
    {
        var document = Typed(Doc, "aetswg-1.1.0");
        var inventory = Inventory([(Doc, "aetswg-3.0.0")], [Append(Doc, "aetswg-3.0.0", "d")]);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        Assert.Equal(TypeMigrationOutcome.Migrated, result.Outcome);
        Assert.Equal("d", (string?)result.Document!["text"]);
        Assert.Equal("aetswg-3.0.0", (string?)result.Document!["_typeVersion"]);
    }

    [Fact]
    public void NothingBehind_IsUnchanged()
    {
        var document = DocWith(Doc, "aetswg-1.0.0", Typed(Entry, "aetswg-2.0.0"));
        var inventory = Inventory([(Doc, "aetswg-1.0.0"), (Entry, "aetswg-2.0.0")],
            [Append(Entry, "aetswg-2.0.0", "a")]);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        Assert.Equal(TypeMigrationOutcome.Unchanged, result.Outcome);
        Assert.Equal("", (string?)Assert.Single(Entries(result.Document!))["text"]);
    }

    // ── FR-2 / FR-3: one global order, one pass a step ───────────────────────

    [Fact]
    public void StepsWithinANamespace_RunInVersionOrderWhateverTheRegistrationOrder()
    {
        var log = new List<string>();
        var document = Typed(Doc, "aetswg-1.0.0");
        var inventory = Inventory([(Doc, "aetswg-3.0.0")],
            [Append(Doc, "aetswg-3.0.0", "3", log), Append(Doc, "aetswg-2.0.0", "2", log)]);

        TypeMigrator.Run(document, Doc, inventory, Messages);

        Assert.Equal(["2", "3"], log);
    }

    [Fact]
    public void StepsInTwoNamespaces_RunInTheirDeclaredDependencyOrder()
    {
        const string beta = "beta.Entry";
        var log = new List<string>();
        var document = DocWith(Doc, "aetswg-1.0.0", Typed(beta, "beta-0.1.0"));
        // Without the dependency the order would fall back to the namespace names, aetswg first.
        var inventory = Inventory([(Doc, "aetswg-2.0.0"), (beta, "beta-1.0.0")],
            [Append(Doc, "aetswg-2.0.0", "aetswg", log), Append(beta, "beta-1.0.0", "beta", log)],
            [new VersionDependency(V("aetswg-2.0.0"), V("beta-1.0.0"))]);

        TypeMigrator.Run(document, Doc, inventory, Messages);

        Assert.Equal(["beta", "aetswg"], log);
    }

    [Fact]
    public void OnePass_MigratesAnObjectBeforeItsChildren()
    {
        var log = new List<string>();
        var document = DocWith(Doc, "aetswg-1.0.0", Typed(Entry, "aetswg-1.0.0"));
        var inventory = Inventory([(Doc, "aetswg-2.0.0"), (Entry, "aetswg-2.0.0")],
            [Append(Entry, "aetswg-2.0.0", "entry", log), Append(Doc, "aetswg-2.0.0", "doc", log)]);

        TypeMigrator.Run(document, Doc, inventory, Messages);

        Assert.Equal(["doc", "entry"], log);
    }

    // A child a parent's step creates is part of the tree the same pass and every later pass sees.
    [Fact]
    public void ChildCreatedByAParentsStep_IsMigratedByItsOwnTypesLaterSteps()
    {
        var document = Typed(Doc, "aetswg-1.0.0");
        var addChild = new Step(Doc, V("aetswg-2.0.0"), node =>
        {
            node["entries"] = new JsonArray(Typed(Entry, "aetswg-1.0.0"));
            return node;
        });
        var inventory = Inventory([(Doc, "aetswg-2.0.0"), (Entry, "aetswg-3.0.0")],
            [addChild, Append(Entry, "aetswg-3.0.0", "a")]);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        var entry = Assert.Single(Entries(result.Document!));
        Assert.Equal("a", (string?)entry["text"]);
        Assert.Equal("aetswg-3.0.0", (string?)entry["_typeVersion"]);
    }

    [Fact]
    public void StepThatReplacesANestedObject_PutsTheReplacementInItsPlace()
    {
        var document = DocWith(Doc, "aetswg-1.0.0", Typed(Entry, "aetswg-1.0.0", "old"));
        var replace = new Step(Entry, V("aetswg-2.0.0"), _ => Typed(Entry, "aetswg-1.0.0", "new"));
        var inventory = Inventory([(Doc, "aetswg-1.0.0"), (Entry, "aetswg-2.0.0")], [replace]);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        var entry = Assert.Single(Entries(result.Document!));
        Assert.Equal("new", (string?)entry["text"]);
        // FR-5: the migrator sets the version, whatever the step left there.
        Assert.Equal("aetswg-2.0.0", (string?)entry["_typeVersion"]);
    }

    // A step that applies to fifty objects still has one thing to tell the user.
    [Fact]
    public void StepAppliedToManyObjects_ReportsItsNoticeOnce()
    {
        var document = DocWith(Doc, "aetswg-1.0.0",
            Typed(Entry, "aetswg-1.0.0"), Typed(Entry, "aetswg-1.0.0"), Typed(Entry, "aetswg-1.0.0"));
        var inventory = Inventory([(Doc, "aetswg-1.0.0"), (Entry, "aetswg-2.0.0")],
            [Append(Entry, "aetswg-2.0.0", "a", notice: new CatalogueText("StoryLayout_DroppedPositions", 3))]);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        Assert.Equal(Messages.Format("StoryLayout_DroppedPositions", 3), Assert.Single(result.Notices));
    }

    // ── unversioned objects ──────────────────────────────────────────────────

    // A root with no envelope at all is typed by its caller; only a step that adopts unversioned
    // objects reads it, and every later step follows from the version that step set.
    [Fact]
    public void UnversionedRoot_IsReadByTheAdoptingStepThenTheRest()
    {
        var document = new JsonObject { ["text"] = "legacy" };
        var inventory = Inventory([(Doc, "aetswg-2.0.0")],
            [Append(Doc, "aetswg-1.0.0", "-typed", adopts: true), Append(Doc, "aetswg-2.0.0", "-moved")]);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        Assert.Equal("legacy-typed-moved", (string?)result.Document!["text"]);
        Assert.Equal("aetswg-2.0.0", (string?)result.Document!["_typeVersion"]);
    }

    // What a reader asks before it adopts a file with no envelope at all.
    [Fact]
    public void Inventory_SaysWhichTypesAreStillInTheirInitialTyping()
    {
        var inventory = Inventory([(Doc, "aetswg-2.0.0"), (Entry, "aetswg-2.0.0")],
            [Append(Doc, "aetswg-1.0.0", "-typed", adopts: true), Append(Entry, "aetswg-2.0.0", "a")]);

        Assert.True(inventory.AdoptsUnversioned(Doc));
        Assert.False(inventory.AdoptsUnversioned(Entry));
    }

    [Fact]
    public void RootThatIsAnArray_IsWrappedByTheAdoptingStep()
    {
        JsonNode document = new JsonArray("a", "b");
        var wrap = new Step(Doc, V("aetswg-1.0.0"),
            node => new JsonObject { ["entries"] = node.DeepClone() }, adopts: true);
        var inventory = Inventory([(Doc, "aetswg-1.0.0")], [wrap]);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        var root = Assert.IsType<JsonObject>(result.Document);
        Assert.Equal(["a", "b"], root["entries"]!.AsArray().Select(n => (string?)n));
        Assert.Equal("aetswg-1.0.0", (string?)root["_typeVersion"]);
    }

    // No identity, no adopting step: nothing can say which shape it holds, so no step reads it.
    [Fact]
    public void UnversionedObjectWithNoAdoptingStep_IsLeftAlone()
    {
        var entry = new JsonObject { ["_type"] = Entry, ["text"] = "" };
        var document = DocWith(Doc, "aetswg-1.0.0", entry);
        var inventory = Inventory([(Doc, "aetswg-1.0.0"), (Entry, "aetswg-2.0.0")],
            [Append(Entry, "aetswg-2.0.0", "a")]);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        var migrated = Assert.Single(Entries(result.Document!));
        Assert.Equal("", (string?)migrated["text"]);
        Assert.False(migrated.ContainsKey("_typeVersion"));
    }

    // ── C-2 and damage ───────────────────────────────────────────────────────

    [Fact]
    public void NestedObjectNewerThanThisBuild_RefusesTheDocumentUntouched()
    {
        var document = DocWith(Doc, "aetswg-1.0.0",
            Typed(Entry, "aetswg-1.0.0"), Typed(Entry, "aetswg-9.0.0"));
        var before = document.ToJsonString();
        var inventory = Inventory([(Doc, "aetswg-1.0.0"), (Entry, "aetswg-2.0.0")],
            [Append(Entry, "aetswg-2.0.0", "a")]);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        Assert.Equal(TypeMigrationOutcome.RefusedNewer, result.Outcome);
        Assert.Null(result.Document);
        Assert.Contains("9.0.0", result.Failure);
        Assert.Equal(before, document.ToJsonString());
    }

    // A type this build has never heard of is one a newer build wrote.
    [Fact]
    public void NestedObjectOfAnUnknownType_RefusesTheDocument()
    {
        var document = DocWith(Doc, "aetswg-1.0.0", Typed("aetswg.FromTheFuture", "aetswg-1.0.0"));
        var inventory = Inventory([(Doc, "aetswg-1.0.0")], []);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        Assert.Equal(TypeMigrationOutcome.RefusedNewer, result.Outcome);
        Assert.Contains("aetswg.FromTheFuture", result.Failure);
    }

    [Fact]
    public void NestedObjectWithAnUnreadableVersion_FailsTheDocument()
    {
        var document = DocWith(Doc, "aetswg-1.0.0", Typed(Entry, "banana"));
        var inventory = Inventory([(Doc, "aetswg-1.0.0"), (Entry, "aetswg-1.0.0")], []);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        Assert.Equal(TypeMigrationOutcome.Failed, result.Outcome);
        Assert.Contains("banana", result.Failure);
    }

    // The project file's own check reads a version with spaces around it, so the migrator does too:
    // a file that loaded before keeps loading.
    [Fact]
    public void VersionWithSpacesAround_IsReadAsThatVersion()
    {
        var document = Typed(Doc, " aetswg-1.0.0 ");
        var inventory = Inventory([(Doc, "aetswg-2.0.0")], [Append(Doc, "aetswg-2.0.0", "moved")]);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        Assert.Equal(TypeMigrationOutcome.Migrated, result.Outcome);
        Assert.Equal("moved", (string?)result.Document!["text"]);
    }

    [Fact]
    public void NestedObjectInAForeignNamespace_FailsTheDocument()
    {
        var document = DocWith(Doc, "aetswg-1.0.0", Typed(Entry, "scout-1.0.0"));
        var inventory = Inventory([(Doc, "aetswg-1.0.0"), (Entry, "aetswg-1.0.0")], []);

        var result = TypeMigrator.Run(document, Doc, inventory, Messages);

        Assert.Equal(TypeMigrationOutcome.Failed, result.Outcome);
        Assert.Contains("scout-1.0.0", result.Failure);
    }

    // ── registration mistakes fail at startup, not on a user's file ──────────

    [Fact]
    public void OneClrTypeUnderTwoTypeNames_IsRefusedAtRegistration()
    {
        Assert.Throws<InvalidOperationException>(() => new MigrationInventory(
        [
            new TypeRegistration(Doc, V("aetswg-1.0.0"), typeof(JsonObject)),
            new TypeRegistration(OtherDoc, V("aetswg-1.0.0"), typeof(JsonObject))
        ], []));
    }

    [Fact]
    public void StepPastItsTypesCurrentVersion_IsRefusedAtRegistration()
    {
        Assert.Throws<InvalidOperationException>(() =>
            Inventory([(Entry, "aetswg-1.0.0")], [Append(Entry, "aetswg-2.0.0", "a")]));
    }

    [Fact]
    public void TwoStepsForOneTypeAtOneVersion_AreRefusedAtRegistration()
    {
        Assert.Throws<InvalidOperationException>(() =>
            Inventory([(Entry, "aetswg-2.0.0")],
                [Append(Entry, "aetswg-2.0.0", "a"), Append(Entry, "aetswg-2.0.0", "b")]));
    }

    [Fact]
    public void TwoAdoptingStepsForOneType_AreRefusedAtRegistration()
    {
        Assert.Throws<InvalidOperationException>(() =>
            Inventory([(Entry, "aetswg-2.0.0")],
                [Append(Entry, "aetswg-1.0.0", "a", adopts: true), Append(Entry, "aetswg-2.0.0", "b", adopts: true)]));
    }

    [Fact]
    public void CyclicDependencies_AreRefusedAtRegistration()
    {
        Assert.Throws<InvalidOperationException>(() =>
            Inventory([(Doc, "aetswg-1.0.0"), ("beta.Entry", "beta-1.0.0")],
                [Append(Doc, "aetswg-1.0.0", "a"), Append("beta.Entry", "beta-1.0.0", "b")],
                [
                    new VersionDependency(V("aetswg-1.0.0"), V("beta-1.0.0")),
                    new VersionDependency(V("beta-1.0.0"), V("aetswg-1.0.0"))
                ]));
    }

    /// <summary>A step declared inline, so each test states the history it exercises.</summary>
    private sealed class Step(
        string typeName,
        TypeVersion to,
        Func<JsonNode, JsonNode> migrate,
        CatalogueText? userNotice = null,
        bool adopts = false) : ITypeMigration
    {
        public string TypeName { get; } = typeName;
        public TypeVersion To { get; } = to;
        public bool AdoptsUnversioned { get; } = adopts;
        public CatalogueText? UserNotice { get; } = userNotice;

        public JsonNode Migrate(JsonNode node)
        {
            return migrate(node);
        }
    }
}
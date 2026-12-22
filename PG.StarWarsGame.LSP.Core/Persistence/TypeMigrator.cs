// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Diagnostics.CodeAnalysis;
using System.Text.Json.Nodes;
using PG.StarWarsGame.LSP.Core.Messages;

namespace PG.StarWarsGame.LSP.Core.Persistence;

/// <summary>
///     One step of a typed object's history: every object of <see cref="TypeName" /> below
///     <see cref="To" /> is rewritten into the shape at <see cref="To" />.
///     <para>
///         Eclipse Scout's structure migration handler, deliberately. A step names only the version it
///         writes, so it applies to every older object of its type wherever that object sits in a
///         document - the outermost object or one nested in a list - and a version with no step of
///         its own is not a gap: an object there waits for its type's next step.
///     </para>
///     <para>
///         Steps run over the RAW tree, so a superseded shape never has to stay alive as a class. A
///         step's literals are strings, never today's type constants: the name it matches is the
///         name the file carries, whatever the type is called now.
///     </para>
/// </summary>
public interface ITypeMigration
{
    /// <summary>The <c>_type</c> this step migrates.</summary>
    string TypeName { get; }

    /// <summary>The version this step writes. The migrator stamps it on every object the step ran on.</summary>
    TypeVersion To { get; }

    /// <summary>
    ///     Whether this step reads an object that carries no <c>_typeVersion</c>: the initial typing of
    ///     a type, at most one per type.
    ///     <para>
    ///         An object with no version is not an object at the oldest version waiting to be
    ///         migrated. It is read as one only while this step exists, because this step is precisely
    ///         what an unversioned object is for. Once it retires, an object with no version is one no
    ///         step can place, and it is left as it is.
    ///     </para>
    /// </summary>
    bool AdoptsUnversioned => false;

    /// <summary>
    ///     What to tell the user when this step runs on a file they own, or null when the change
    ///     needs nothing from them. Reported once per document, however many objects the step ran on.
    /// </summary>
    CatalogueText? UserNotice { get; }

    /// <summary>
    ///     Rewrites one object and returns it, or what replaces it. Takes a <see cref="JsonNode" />
    ///     because an outermost object with no version need not be an object at all: a document that
    ///     was a bare collection is given its shape by its adopting step.
    /// </summary>
    JsonNode Migrate(JsonNode node);
}

/// <summary>A typed object this build knows, the version it writes, and the class it is read into.</summary>
/// <param name="TypeName">The object's <c>_type</c>, e.g. <c>aetswg.StoryLayout</c>.</param>
/// <param name="Current">The version this build reads and writes.</param>
/// <param name="ClrType">
///     The class it is read into, when one exists. Writing stamps every instance of it with
///     <paramref name="TypeName" /> and <paramref name="Current" />, and a shape signature that meets it
///     nested inside another type records it by its type name only.
/// </param>
public sealed record TypeRegistration(string TypeName, TypeVersion Current, Type? ClrType = null);

/// <summary>
///     Orders two versions of different namespaces: every step at <see cref="DependsOn" /> runs before
///     any step at <see cref="Version" />.
/// </summary>
public sealed record VersionDependency(TypeVersion Version, TypeVersion DependsOn);

/// <summary>
///     Every typed object this build knows and every step of their history, in the one global order
///     the steps run in.
///     <para>
///         A mistake in the registration is a bug in the build, not a fact about a user's file, so it
///         is refused here, at startup, rather than when a document happens to need the step.
///     </para>
/// </summary>
public sealed class MigrationInventory
{
    private readonly HashSet<string> _adopting;
    private readonly Dictionary<Type, TypeRegistration> _byClrType;
    private readonly Dictionary<string, TypeVersion> _current;
    private readonly Dictionary<TypeVersion, Dictionary<string, ITypeMigration>> _stepsAt;
    private readonly HashSet<string> _typesWithSteps;

    public MigrationInventory(
        IEnumerable<TypeRegistration> types,
        IEnumerable<ITypeMigration> steps,
        IEnumerable<VersionDependency>? dependencies = null)
    {
        _current = new Dictionary<string, TypeVersion>(StringComparer.Ordinal);
        _byClrType = [];
        foreach (var type in types)
        {
            if (!_current.TryAdd(type.TypeName, type.Current))
                throw new InvalidOperationException($"Type '{type.TypeName}' is registered twice.");
            if (type.ClrType is { } clr && !_byClrType.TryAdd(clr, type))
                throw new InvalidOperationException(
                    $"Class '{clr.Name}' is registered as both '{_byClrType[clr].TypeName}' and '{type.TypeName}'.");
        }

        _stepsAt = [];
        _adopting = new HashSet<string>(StringComparer.Ordinal);
        _typesWithSteps = new HashSet<string>(StringComparer.Ordinal);
        foreach (var step in steps)
        {
            // Scout's validateDataObjectTypeVersion: a step past the version its type writes would
            // stamp a version nothing in this build reads.
            if (_current.TryGetValue(step.TypeName, out var current)
                && string.Equals(current.Namespace, step.To.Namespace, StringComparison.Ordinal)
                && step.To.CompareTo(current) > 0)
                throw new InvalidOperationException(
                    $"Step for '{step.TypeName}' writes {step.To}, past the {current} its type writes.");

            if (!_stepsAt.TryGetValue(step.To, out var atVersion))
                _stepsAt[step.To] = atVersion = new Dictionary<string, ITypeMigration>(StringComparer.Ordinal);
            if (!atVersion.TryAdd(step.TypeName, step))
                throw new InvalidOperationException($"Two steps for '{step.TypeName}' write {step.To}.");

            if (step.AdoptsUnversioned && !_adopting.Add(step.TypeName))
                throw new InvalidOperationException($"Two steps for '{step.TypeName}' adopt unversioned objects.");

            _typesWithSteps.Add(step.TypeName);
        }

        Order = GlobalOrder(_stepsAt.Keys, dependencies ?? []);
    }

    /// <summary>Every version that has a step, in the order the steps run.</summary>
    public IReadOnlyList<TypeVersion> Order { get; }

    /// <summary>The version this build writes for <paramref name="typeName" />, if it knows the type.</summary>
    public bool TryGetCurrent(string typeName, out TypeVersion current)
    {
        return _current.TryGetValue(typeName, out current);
    }

    /// <summary>The registration of the class <paramref name="clrType" />, if it is a typed object's class.</summary>
    public bool TryGetRegistration(Type clrType, [NotNullWhen(true)] out TypeRegistration? registration)
    {
        return _byClrType.TryGetValue(clrType, out registration);
    }

    /// <summary>
    ///     Whether this build can place an object of <paramref name="typeName" />: a type it writes,
    ///     or an old name a step still migrates.
    /// </summary>
    public bool Knows(string typeName)
    {
        return _current.ContainsKey(typeName) || _typesWithSteps.Contains(typeName);
    }

    /// <summary>
    ///     Whether <paramref name="typeName" /> is still in its initial typing - a step exists that reads
    ///     an object carrying no version. A document whose outermost object has none is read only then.
    /// </summary>
    public bool AdoptsUnversioned(string typeName)
    {
        return _adopting.Contains(typeName);
    }

    /// <summary>The step that writes <paramref name="version" /> for <paramref name="typeName" />, if any.</summary>
    public ITypeMigration? StepAt(TypeVersion version, string typeName)
    {
        return _stepsAt.TryGetValue(version, out var atVersion) && atVersion.TryGetValue(typeName, out var step)
            ? step
            : null;
    }

    /// <summary>
    ///     Ascending within a namespace; across namespaces as the dependencies say, and by namespace
    ///     name where nothing does, so the order never depends on the order of registration.
    /// </summary>
    private static List<TypeVersion> GlobalOrder(
        IEnumerable<TypeVersion> stepVersions, IEnumerable<VersionDependency> dependencies)
    {
        var nodes = new SortedSet<TypeVersion>(stepVersions);
        var dependencyList = dependencies.ToList();
        foreach (var dependency in dependencyList)
        {
            nodes.Add(dependency.Version);
            nodes.Add(dependency.DependsOn);
        }

        var before = nodes.ToDictionary(v => v, _ => new HashSet<TypeVersion>());
        foreach (var chain in nodes.GroupBy(v => v.Namespace, StringComparer.Ordinal))
        {
            var ascending = chain.ToList(); // the set is ordered, namespace first
            for (var i = 1; i < ascending.Count; i++)
                before[ascending[i]].Add(ascending[i - 1]);
        }

        foreach (var dependency in dependencyList)
            before[dependency.Version].Add(dependency.DependsOn);

        var order = new List<TypeVersion>(nodes.Count);
        var ready = new SortedSet<TypeVersion>(nodes.Where(v => before[v].Count == 0));
        while (ready.Count > 0)
        {
            var next = ready.Min;
            ready.Remove(next);
            order.Add(next);
            foreach (var (version, predecessors) in before)
                if (predecessors.Remove(next) && predecessors.Count == 0)
                    ready.Add(version);
        }

        if (order.Count != nodes.Count)
            throw new InvalidOperationException(
                "The version dependencies form a cycle: "
                + string.Join(", ", nodes.Except(order)) + ".");

        return order;
    }
}

/// <summary>How a run over a document ended.</summary>
public enum TypeMigrationOutcome
{
    /// <summary>Every typed object was already current.</summary>
    Unchanged,

    /// <summary>At least one step ran.</summary>
    Migrated,

    /// <summary>
    ///     A typed object is newer than this build knows, or of a type it has never heard of. The
    ///     document is not read and must not be written.
    /// </summary>
    RefusedNewer,

    /// <summary>A typed object carries a version that cannot be placed. Nothing was changed.</summary>
    Failed
}

/// <summary>What running the steps over a document produced.</summary>
/// <param name="Document">The document, migrated in place or replaced; null when refused or failed.</param>
/// <param name="Outcome">How the run ended.</param>
/// <param name="Failure">
///     Why, when <paramref name="Document" /> is null: the type and version involved, in English for the
///     log. What the reader is told is the caller's.
/// </param>
/// <param name="Notices">What each step that ran wants the user told, once each, in the order they ran.</param>
public sealed record TypeMigrationResult(
    JsonNode? Document,
    TypeMigrationOutcome Outcome,
    string? Failure,
    IReadOnlyList<string> Notices);

/// <summary>
///     Brings every typed object in a document to its current version.
///     <para>
///         Any object may carry <c>_type</c> and <c>_typeVersion</c>; the outermost one is one case
///         of this, typed by the caller when its file predates its envelope. Steps run in the
///         inventory's global order, each one pass over the whole tree, an object before its
///         children. An inner migration needs no outer one and an outer one moves no inner version.
///     </para>
///     <para>
///         The document is checked whole before anything changes: one object newer than this build,
///         or one carrying a version nothing can place, refuses the document untouched.
///     </para>
/// </summary>
public static class TypeMigrator
{
    private const string TypeField = "_type";
    private const string VersionField = "_typeVersion";

    public static TypeMigrationResult Run(
        JsonNode document, string rootTypeName, MigrationInventory inventory, IMessageCatalog messages)
    {
        if (Check(document, rootTypeName, inventory) is { } refusal) return refusal;

        var notices = new List<string>();
        var changed = false;
        foreach (var version in inventory.Order)
        {
            var applied = new List<ITypeMigration>();
            document = Visit(document, rootTypeName, version, inventory, applied);
            changed |= applied.Count > 0;

            foreach (var step in applied)
                if (step.UserNotice is { } notice)
                    notices.Add(messages.Format(notice));
        }

        return new TypeMigrationResult(
            document, changed ? TypeMigrationOutcome.Migrated : TypeMigrationOutcome.Unchanged, null, notices);
    }

    // ── the check before anything changes ────────────────────────────────────
    //
    // A refusal says why in English, for the log: which object, which type, which version. What the
    // reader is told is the caller's, and is one of two things - the file cannot be read, or it was
    // written by a newer version.

    private static TypeMigrationResult? Check(
        JsonNode document, string rootTypeName, MigrationInventory inventory)
    {
        foreach (var (node, typeName) in TypedObjects(document, rootTypeName))
        {
            if (!inventory.Knows(typeName))
                return Refused(TypeMigrationOutcome.RefusedNewer,
                    $"the type '{typeName}' is unknown to this build");

            if (!TryReadVersion(node, out var raw, out var version))
                return Refused(TypeMigrationOutcome.Failed,
                    $"an object of type '{typeName}' declares the version '{raw}', which is none");

            if (version is not { } declared || !inventory.TryGetCurrent(typeName, out var current)) continue;

            if (!string.Equals(declared.Namespace, current.Namespace, StringComparison.Ordinal))
                return Refused(TypeMigrationOutcome.Failed,
                    $"an object of type '{typeName}' declares the version '{declared}', which is no version of '{current.Namespace}'");

            if (declared.CompareTo(current) > 0)
                return Refused(TypeMigrationOutcome.RefusedNewer,
                    $"an object of type '{typeName}' is version {declared.Version}, and this build writes {current.Version}");
        }

        return null;

        static TypeMigrationResult Refused(TypeMigrationOutcome outcome, string why)
        {
            return new TypeMigrationResult(null, outcome, why, []);
        }
    }

    /// <summary>Every typed object in the tree with its type; the outermost one is typed by the caller.</summary>
    private static IEnumerable<(JsonNode Node, string TypeName)> TypedObjects(JsonNode root, string rootTypeName)
    {
        yield return (root, rootTypeName);

        var pending = new Stack<JsonNode>(Children(root));
        while (pending.Count > 0)
        {
            var node = pending.Pop();
            if (node is JsonObject obj && TypeOf(obj) is { } typeName) yield return (obj, typeName);
            foreach (var child in Children(node)) pending.Push(child);
        }
    }

    // ── one pass ─────────────────────────────────────────────────────────────

    private static JsonNode Visit(
        JsonNode node, string? typeName, TypeVersion version, MigrationInventory inventory,
        List<ITypeMigration> applied)
    {
        if (typeName is not null
            && inventory.StepAt(version, typeName) is { } step
            && Applies(node, step))
        {
            var migrated = step.Migrate(node);
            // A replacement taken from inside the old object still belongs to it.
            if (!ReferenceEquals(migrated, node) && migrated.Parent is not null) migrated = migrated.DeepClone();
            if (migrated is JsonObject stamped) stamped[VersionField] = step.To.ToString();
            if (!applied.Contains(step)) applied.Add(step);
            node = migrated;
        }

        switch (node)
        {
            case JsonObject obj:
                foreach (var (key, child) in obj.ToList())
                {
                    if (child is null) continue;
                    var visited = Visit(child, TypeOf(child), version, inventory, applied);
                    if (!ReferenceEquals(visited, child)) obj[key] = visited;
                }

                break;
            case JsonArray array:
                for (var i = 0; i < array.Count; i++)
                {
                    if (array[i] is not { } child) continue;
                    var visited = Visit(child, TypeOf(child), version, inventory, applied);
                    if (!ReferenceEquals(visited, child)) array[i] = visited;
                }

                break;
        }

        return node;
    }

    /// <summary>
    ///     A step applies to an object of its type that carries no version, if the step adopts one, or
    ///     a version of the step's namespace below the step.
    /// </summary>
    private static bool Applies(JsonNode node, ITypeMigration step)
    {
        if (!TryReadVersion(node, out _, out var version)) return false;
        if (version is not { } declared) return step.AdoptsUnversioned;

        return string.Equals(declared.Namespace, step.To.Namespace, StringComparison.Ordinal)
               && declared.CompareTo(step.To) < 0;
    }

    // ── reading the identity ─────────────────────────────────────────────────

    private static string? TypeOf(JsonNode node)
    {
        return node is JsonObject obj && obj[TypeField] is JsonValue value && value.TryGetValue<string>(out var name)
            ? name
            : null;
    }

    /// <summary>False when a version is there and cannot be read; true with null when there is none.</summary>
    private static bool TryReadVersion(JsonNode node, out string? raw, out TypeVersion? version)
    {
        raw = null;
        version = null;
        if (node is not JsonObject obj || !obj.TryGetPropertyValue(VersionField, out var field) || field is null)
            return true;

        raw = field.ToJsonString();
        if (field is not JsonValue value || !value.TryGetValue<string>(out var text)) return false;

        raw = text;
        // Trimmed as the project file's own check trims it, so a file that loaded before still loads.
        if (!TypeVersion.TryParse(text.Trim(), out var parsed)) return false;

        version = parsed;
        return true;
    }

    private static IEnumerable<JsonNode> Children(JsonNode node)
    {
        return node switch
        {
            JsonObject obj => obj.Select(p => p.Value).OfType<JsonNode>(),
            JsonArray array => array.OfType<JsonNode>(),
            _ => []
        };
    }
}

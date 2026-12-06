// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization.Metadata;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Core.Persistence;

/// <summary>
///     How every sidecar is written: camelCase and indented, matching the files already on disk.
///     Non-generic on purpose - one instance for all documents rather than one per closed
///     <see cref="SidecarStore{T}" />.
/// </summary>
internal static class SidecarJson
{
    /// <summary>
    ///     The options for one inventory's documents: every instance of a registered class is written
    ///     with its <c>_type</c> and <c>_typeVersion</c> first, so a nested object keeps the identity
    ///     the next read places it by. Reading ignores the two fields; the migrator has used them by then.
    /// </summary>
    public static JsonSerializerOptions For(MigrationInventory inventory)
    {
        var resolver = new DefaultJsonTypeInfoResolver();
        resolver.Modifiers.Add(typeInfo => Stamp(typeInfo, inventory));
        return new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            WriteIndented = true,
            TypeInfoResolver = resolver
        };
    }

    private static void Stamp(JsonTypeInfo typeInfo, MigrationInventory inventory)
    {
        if (typeInfo.Kind != JsonTypeInfoKind.Object
            || !inventory.TryGetRegistration(typeInfo.Type, out var registration))
            return;

        var typeName = registration.TypeName;
        var version = registration.Current.ToString();
        var typeField = typeInfo.CreateJsonPropertyInfo(typeof(string), "_type");
        typeField.Get = _ => typeName;
        var versionField = typeInfo.CreateJsonPropertyInfo(typeof(string), "_typeVersion");
        versionField.Get = _ => version;

        typeInfo.Properties.Insert(0, typeField);
        typeInfo.Properties.Insert(1, versionField);
    }
}

/// <summary>
///     A versioned JSON document under the project's <c>.aetswg/</c> directory: read through its
///     type migrations, written back with its envelope, cached in memory, and degrading to
///     memory-only when there is no project to hold a file.
///     <para>
///         Every sidecar hand-rolled its own copy of "cache it, degrade without a .pgproj, treat a
///         corrupt file as defaults". This owns that once, and adds the part none of them had: a
///         document that says which revision of its own shape it holds.
///     </para>
/// </summary>
/// <typeparam name="T">
///     The document. Serializes to a JSON OBJECT - the envelope fields sit beside its properties, so
///     a payload that is naturally a list needs a wrapper with the list under a named property.
/// </typeparam>
public sealed class SidecarStore<T> where T : class
{
    private const string TypeField = "_type";
    private const string VersionField = "_typeVersion";

    private readonly Func<T> _createDefault;
    private readonly ICrossProcessLock _crossProcessLock;
    private readonly TypeVersion _current;
    private readonly IFileHelper _fileHelper;
    private readonly string _fileName;
    private readonly object _gate = new();
    private readonly MigrationInventory _inventory;
    private readonly JsonSerializerOptions _json;
    private readonly ISidecarLocator _locator;
    private readonly ILogger _logger;
    private readonly IMessageCatalog _messages;
    private readonly string _typeName;

    private SidecarLoad<T>? _cache;

    /// <summary>Set when a load refused a newer file. Blocks every write for the session - see TrySave.</summary>
    private bool _writesBlocked;

    /// <summary>
    ///     A store for the document <paramref name="typeName" />. The inventory registers it and every
    ///     typed object it holds, with their steps.
    ///     <para>
    ///         The lock serializes <see cref="Update" /> with every other process that writes the same
    ///         file; leave it out for a file only one process writes.
    ///     </para>
    /// </summary>
    public SidecarStore(
        string fileName,
        string typeName,
        MigrationInventory inventory,
        ISidecarLocator locator,
        IFileHelper fileHelper,
        ILogger logger,
        Func<T> createDefault,
        IMessageCatalog messages,
        ICrossProcessLock? crossProcessLock = null)
    {
        if (!inventory.TryGetCurrent(typeName, out var current))
            throw new InvalidOperationException($"The inventory for '{fileName}' does not register '{typeName}'.");

        _messages = messages;
        _fileName = fileName;
        _typeName = typeName;
        _current = current;
        _inventory = inventory;
        _json = SidecarJson.For(inventory);
        _locator = locator;
        _fileHelper = fileHelper;
        _logger = logger;
        _createDefault = createDefault;
        _crossProcessLock = crossProcessLock ?? new NullCrossProcessLock();
    }

    /// <summary>Reads the document, migrating it forward if it is behind. Never throws.</summary>
    public SidecarLoad<T> Load()
    {
        lock (_gate)
        {
            return _cache ??= ReadLocked();
        }
    }

    /// <summary>
    ///     Reads the document again, for a file another process may have written since. Without a
    ///     project there is no file, and the session's value stands.
    /// </summary>
    public SidecarLoad<T> Reload()
    {
        lock (_gate)
        {
            var path = _locator.TryLocate(_fileName);
            if (path is null) return _cache ??= ReadLocked();

            // Under the lock the writers hold: outside it a read can meet the file mid-replace.
            using (_crossProcessLock.Acquire(path))
            {
                return _cache = ReadLocked();
            }
        }
    }

    /// <summary>
    ///     Applies <paramref name="update" /> to the document as the file holds it NOW, and writes the
    ///     result - the re-read and the write under one cross-process lock named for the file.
    ///     <para>
    ///         For a file several processes write: an update applied to what this process read at
    ///         startup would drop whatever another one wrote since. Refused, like
    ///         <see cref="TrySave" />, while a newer file is on disk.
    ///     </para>
    /// </summary>
    public bool Update(Func<T, T> update, out string? error)
    {
        lock (_gate)
        {
            var path = _locator.TryLocate(_fileName);
            if (path is null) return SaveLocked(update((_cache ??= ReadLocked()).Value), out error);

            using (_crossProcessLock.Acquire(path))
            {
                _cache = ReadLocked();
                return SaveLocked(update(_cache.Value), out error);
            }
        }
    }

    /// <summary>
    ///     Writes the document, stamped with its type and current version.
    ///     <para>
    ///         Refuses while a newer file is on disk. That refusal is the other half of refusing to
    ///         READ one: without it an older build reads a newer file, fails, falls back to
    ///         defaults, and saves those defaults over it - the one path in this design that
    ///         destroys data rather than declining to touch it.
    ///     </para>
    /// </summary>
    public bool TrySave(T value, out string? error)
    {
        lock (_gate)
        {
            return SaveLocked(value, out error);
        }
    }

    private bool SaveLocked(T value, out string? error)
    {
        if (_writesBlocked)
        {
            error = _messages.Format("Sidecar_WasWrittenByNewerVersion", _fileName);
            return false;
        }

        _cache = new SidecarLoad<T>(value, SidecarStatus.Loaded, null, []);

        var path = _locator.TryLocate(_fileName);
        if (path is null) return Ok(out error); // no project: the session keeps it, disk never sees it

        try
        {
            WriteLocked(path, value, _current);
            return Ok(out error);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not persist '{File}' - the change stays in memory", _fileName);
            error = _messages.Format("Sidecar_CouldNotWrite", _fileName, ex.Message);
            return false;
        }

        static bool Ok(out string? error)
        {
            error = null;
            return true;
        }
    }

    private SidecarLoad<T> ReadLocked()
    {
        var path = _locator.TryLocate(_fileName);
        if (path is null || !_fileHelper.FileSystem.File.Exists(path)) return Defaulted(null);

        JsonNode document;
        try
        {
            document = JsonNode.Parse(_fileHelper.FileSystem.File.ReadAllText(path))
                       ?? throw new JsonException("empty");
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "'{File}' is unreadable - continuing with defaults", _fileName);
            return Defaulted(_messages.Format("Sidecar_CouldNotBeReadWas", _fileName));
        }

        // A document that is not an object carries no envelope and cannot: both sidecars that
        // exist today are bare collections. It is version zero, and its first migration is what
        // gives it a shape that can hold one.
        var envelope = document as JsonObject;

        // A file holding some OTHER document is not this one at an odd version. Reading it anyway
        // would silently adopt whatever fields happened to match.
        var declaredType = (string?)envelope?[TypeField];
        if (declaredType is not null && !string.Equals(declaredType, _typeName, StringComparison.Ordinal))
            return Defaulted(_messages.Format("Sidecar_HoldsNotDefaultsAreUse", _fileName, declaredType, _typeName));

        var rawVersion = (string?)envelope?[VersionField];
        if (rawVersion is null)
        {
            // A document carrying no identity is NOT a document at version zero waiting to be
            // migrated. It is read as one only during the INITIAL typing of this document - the
            // window in which an adopting step exists, because that step is precisely what an
            // unversioned file is for. Once that step retires, a file with no identity
            // is one we cannot place, and adopting it would mean guessing which shape it holds.
            if (!_inventory.AdoptsUnversioned(_typeName))
                return Defaulted(
                    _messages.Format("Sidecar_DeclaresNoSoThereNo", _fileName, TypeField, VersionField));
        }
        else if (!TypeVersion.TryParse(rawVersion, out var version))
        {
            return Defaulted(_messages.Format("Sidecar_DeclaresUnreadableVersionDefaultsAre", _fileName, rawVersion));
        }
        else if (!string.Equals(version.Namespace, _current.Namespace, StringComparison.Ordinal))
        {
            return Defaulted(
                _messages.Format("Sidecar_DeclaresVersionWhichNotVersion", _fileName, version, _current.Namespace));
        }
        else if (version.CompareTo(_current) > 0)
        {
            // Enforced upgrading: a document from the future cannot be migrated backwards, and
            // guessing at it would be a downgrade dressed up as a read.
            return RefusedNewer(
                _messages.Format("Sidecar_VersionWhichThisVersionAet", _fileName, version.Version, _current.Version));
        }

        // Run whatever the outermost version says: an object nested in a current document can still
        // be behind its own type, and one newer than this build refuses the document all the same.
        var migration = TypeMigrator.Run(document, _typeName, _inventory, _messages);
        if (migration.Outcome == TypeMigrationOutcome.RefusedNewer)
            return RefusedNewer(_messages.Format("Sidecar_HoldsNewerObject", _fileName, migration.Failure));
        if (migration.Outcome == TypeMigrationOutcome.Failed)
            return Defaulted(_messages.Format("Sidecar_CouldNotBeBroughtForward", _fileName, migration.Failure));

        document = migration.Document!;

        // Whatever it started as, a migrated document has to end up as an object: that is what
        // carries the envelope and what T deserializes from.
        if (document is not JsonObject migrated)
            return Defaulted(
                _messages.Format("Sidecar_NotJSONObjectNoMigration", _fileName));

        T? value;
        try
        {
            migrated.Remove(TypeField);
            migrated.Remove(VersionField);
            value = migrated.Deserialize<T>(_json);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "'{File}' does not match {Type} - continuing with defaults", _fileName, typeof(T));
            return Defaulted(_messages.Format("Sidecar_DoesNotMatchShapeDefaults", _fileName, _typeName));
        }

        if (value is null) return Defaulted(_messages.Format("Sidecar_EmptyDefaultsAreUse", _fileName));
        if (migration.Outcome == TypeMigrationOutcome.Unchanged)
            return new SidecarLoad<T>(value, SidecarStatus.Loaded, null, []);

        // Migrated: persist the new shape now, so the next read is a plain load and the steps do
        // not have to keep working for a version nobody writes any more.
        try
        {
            WriteLocked(path, value, _current);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Migrated '{File}' could not be written back", _fileName);
        }

        return new SidecarLoad<T>(value, SidecarStatus.Migrated, null, migration.Notices);
    }

    private void WriteLocked(string path, T value, TypeVersion version)
    {
        var fs = _fileHelper.FileSystem;
        var node = JsonSerializer.SerializeToNode(value, _json)?.AsObject()
                   ?? throw new JsonException($"{typeof(T).Name} did not serialize to a JSON object");

        // Envelope first, so a person opening the file reads what it is before what it holds.
        var stamped = new JsonObject { [TypeField] = _typeName, [VersionField] = version.ToString() };
        foreach (var property in node.ToList())
        {
            node.Remove(property.Key);
            stamped[property.Key] = property.Value;
        }

        var directory = fs.Path.GetDirectoryName(path);
        if (!string.IsNullOrEmpty(directory)) fs.Directory.CreateDirectory(directory);

        // Written through a temp file, as the index cache is: a half-written sidecar reads as
        // damage, and damage means defaults, which is how a layout would be lost to a crash.
        var temp = path + ".tmp";
        fs.File.WriteAllText(temp, stamped.ToJsonString(_json));
        // Replaced in one move: a delete first left an instant with no file, which a reader took for
        // "nothing stored yet".
        fs.File.Move(temp, path, true);
    }

    /// <summary>Refuses a file this build is too old for, and blocks every write - see TrySave.</summary>
    private SidecarLoad<T> RefusedNewer(string message)
    {
        _writesBlocked = true;
        return new SidecarLoad<T>(_createDefault(), SidecarStatus.RefusedNewer, message, []);
    }

    private SidecarLoad<T> Defaulted(string? message)
    {
        return new SidecarLoad<T>(_createDefault(), SidecarStatus.Defaulted, message, []);
    }
}
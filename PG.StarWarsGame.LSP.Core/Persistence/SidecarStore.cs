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
///     <para>
///         A file that is there and cannot be read is never written over: not one from a newer
///         build, and not one that is damaged. These files hold suppressions, settings and layouts,
///         some shared through version control, and a merge that left a conflict marker in one was
///         answered by the next save with defaults and the one new entry.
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
    private readonly Lock _gate = new();
    private readonly MigrationInventory _inventory;
    private readonly JsonSerializerOptions _json;
    private readonly ISidecarLocator _locator;
    private readonly ILogger _logger;
    private readonly IMessageCatalog _messages;
    private readonly Action<string>? _tell;
    private readonly string _typeName;

    private SidecarLoad<T>? _cache;

    /// <summary>
    ///     What a save is answered with while the file on disk is one this build does not write over: set
    ///     by the read that refused or kept it, and cleared by the next read that finds it readable.
    /// </summary>
    private string? _refusal;

    /// <summary>The file as the read that refused or kept it found it, to see that it changed since.</summary>
    private (DateTime Written, long Length)? _refusedAs;

    /// <summary>What <see cref="_tell" /> was last given, so a state is told once and not at every read.</summary>
    private string? _told;

    /// <summary>
    ///     A store for the document <paramref name="typeName" />. The inventory registers it and every
    ///     typed object it holds, with their steps.
    ///     <para>
    ///         The lock serializes <see cref="Update" /> with every other process that writes the same
    ///         file; leave it out for a file only one process writes.
    ///     </para>
    ///     <para>
    ///         <paramref name="tell" /> is given what the reader has to know when the file is kept or
    ///         refused, once for each such state. For a store whose owner drops a refused save without
    ///         a word: the change is gone with the session, and nothing else would say why.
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
        ICrossProcessLock? crossProcessLock = null,
        Action<string>? tell = null)
    {
        if (!inventory.TryGetCurrent(typeName, out var current))
            throw new InvalidOperationException($"The inventory for '{fileName}' does not register '{typeName}'.");

        _messages = messages;
        _tell = tell;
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

    /// <summary>
    ///     Reads the document, migrating it forward if it is behind. Never throws.
    ///     <para>
    ///         Read once and held, except while the file is one this build does not write over: then it is
    ///         read again as soon as it changed, so a repaired file counts without a restart. Only then,
    ///         because a store is asked for every document that is published. A file that changed and still
    ///         cannot be read leaves the session the value it has.
    ///     </para>
    /// </summary>
    public SidecarLoad<T> Load()
    {
        lock (_gate)
        {
            if (_cache is null) return _cache = ReadUnderTheLock();
            if (_refusal is null || FileStamp() == _refusedAs) return _cache;

            var load = ReadUnderTheLock();
            return _cache = _refusal is null ? load : load with { Value = _cache.Value };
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
    ///         <see cref="TrySave" />, while the file on disk is newer than this build or cannot be read.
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
                // Refused before the update runs: there is no document to apply it to.
                if (_refusal is not null)
                {
                    error = _refusal;
                    return false;
                }

                return SaveLocked(update(_cache.Value), out error);
            }
        }
    }

    /// <summary>
    ///     Writes the document, stamped with its type and current version.
    ///     <para>
    ///         Refuses while a file is on disk that the last read could not use: one from a newer
    ///         build, or one that cannot be read. That refusal is the other half of not READING it:
    ///         without it the read fails, falls back to defaults, and the save puts those defaults
    ///         over the file - the one path in this design that destroys data rather than declining to
    ///         touch it. A file that reads again is written again, once <see cref="Load" /> has read it: a
    ///         value made before that was made without the file.
    ///     </para>
    /// </summary>
    public bool TrySave(T value, out string? error)
    {
        lock (_gate)
        {
            // A save with no read before it still has to know what is on disk.
            _cache ??= ReadUnderTheLock();

            var path = _locator.TryLocate(_fileName);
            if (path is null) return SaveLocked(value, out error);

            // Under the lock the other writers hold, like every write of this file.
            using (_crossProcessLock.Acquire(path))
            {
                return SaveLocked(value, out error);
            }
        }
    }

    private bool SaveLocked(T value, out string? error)
    {
        if (_refusal is not null)
        {
            error = _refusal;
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

    /// <summary>
    ///     A first read, under the lock the writers hold: it can bring the file forward and write it
    ///     back, and outside the lock it can meet the file while another process replaces it.
    /// </summary>
    private SidecarLoad<T> ReadUnderTheLock()
    {
        var path = _locator.TryLocate(_fileName);
        if (path is null) return ReadLocked();

        using (_crossProcessLock.Acquire(path))
        {
            return ReadLocked();
        }
    }

    private SidecarLoad<T> ReadLocked()
    {
        _refusal = null;
        // Taken before the read: a file written in between then differs from it and is read once more.
        var stamp = FileStamp();
        var load = ReadFileLocked();
        _refusedAs = stamp;
        // A file that reads again is told about anew, should it stop reading once more.
        if (_refusal is null) _told = null;
        return load;
    }

    /// <summary>When the file was written and how long it is. Null when there is none to ask.</summary>
    private (DateTime Written, long Length)? FileStamp()
    {
        var path = _locator.TryLocate(_fileName);
        if (path is null) return null;

        try
        {
            var file = _fileHelper.FileSystem.FileInfo.New(path);
            return file.Exists ? (file.LastWriteTimeUtc, file.Length) : null;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    private SidecarLoad<T> ReadFileLocked()
    {
        var path = _locator.TryLocate(_fileName);
        if (path is null || !_fileHelper.FileSystem.File.Exists(path)) return Defaulted();

        JsonNode document;
        try
        {
            var text = _fileHelper.FileSystem.File.ReadAllText(path);
            // An empty file holds nothing to keep: it is where the document will be written.
            if (string.IsNullOrWhiteSpace(text)) return Defaulted();

            document = JsonNode.Parse(text) ?? throw new JsonException("The file holds the JSON value null.");
        }
        catch (Exception ex)
        {
            return KeptUnreadable("it could not be read as JSON", ex);
        }

        // A document that is not an object carries no envelope and cannot: both sidecars that
        // exist today are bare collections. It is version zero, and its first migration is what
        // gives it a shape that can hold one.
        var envelope = document as JsonObject;

        // A file holding some OTHER document is not this one at an odd version. Reading it anyway
        // would silently adopt whatever fields happened to match.
        var declaredType = (string?)envelope?[TypeField];
        if (declaredType is not null && !string.Equals(declaredType, _typeName, StringComparison.Ordinal))
            return KeptUnreadable($"it holds '{declaredType}', not '{_typeName}'");

        var rawVersion = (string?)envelope?[VersionField];
        if (rawVersion is null)
        {
            // A document carrying no identity is NOT a document at version zero waiting to be
            // migrated. It is read as one only during the INITIAL typing of this document - the
            // window in which an adopting step exists, because that step is precisely what an
            // unversioned file is for. Once that step retires, a file with no identity
            // is one we cannot place, and adopting it would mean guessing which shape it holds.
            if (!_inventory.AdoptsUnversioned(_typeName))
                return KeptUnreadable(
                    $"it declares no '{TypeField}' or '{VersionField}', so there is no telling which shape it holds");
        }
        else if (!TypeVersion.TryParse(rawVersion, out var version))
        {
            return KeptUnreadable($"it declares the version '{rawVersion}', which is none");
        }
        else if (!string.Equals(version.Namespace, _current.Namespace, StringComparison.Ordinal))
        {
            return KeptUnreadable(
                $"it declares the version '{version}', which is no version of '{_current.Namespace}'");
        }
        else if (version.CompareTo(_current) > 0)
        {
            // Enforced upgrading: a document from the future cannot be migrated backwards, and
            // guessing at it would be a downgrade dressed up as a read.
            return RefusedNewer($"it is version {version.Version}, and this build writes {_current.Version}");
        }

        // Run whatever the outermost version says: an object nested in a current document can still
        // be behind its own type, and one newer than this build refuses the document all the same.
        var migration = TypeMigrator.Run(document, _typeName, _inventory, _messages);
        if (migration.Outcome == TypeMigrationOutcome.RefusedNewer)
            return RefusedNewer(migration.Failure ?? "an object in it is newer than this build");
        if (migration.Outcome == TypeMigrationOutcome.Failed)
            return KeptUnreadable(migration.Failure ?? "it could not be brought forward");

        document = migration.Document!;

        // Whatever it started as, a migrated document has to end up as an object: that is what
        // carries the envelope and what T deserializes from.
        if (document is not JsonObject migrated)
            return KeptUnreadable("it is no JSON object, and no step made it one");

        T? value;
        try
        {
            migrated.Remove(TypeField);
            migrated.Remove(VersionField);
            value = migrated.Deserialize<T>(_json);
        }
        catch (Exception ex)
        {
            return KeptUnreadable($"it does not have the shape of '{_typeName}'", ex);
        }

        if (value is null) return KeptUnreadable("it holds no document");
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
        var node = JsonSerializer.SerializeToNode(value, _json)?.AsObject()
                   ?? throw new JsonException($"{typeof(T).Name} did not serialize to a JSON object");

        // Envelope first, so a person opening the file reads what it is before what it holds.
        var stamped = new JsonObject { [TypeField] = _typeName, [VersionField] = version.ToString() };
        foreach (var property in node.ToList())
        {
            node.Remove(property.Key);
            stamped[property.Key] = property.Value;
        }

        // Through the one atomic writer: a temp file of this write's own, moved over the target in
        // one step. A half-written sidecar would read as damage, and two servers that both wrote
        // to one "<name>.tmp" met there.
        AtomicFile.WriteAllText(_fileHelper.FileSystem, path, stamped.ToJsonString(_json));
    }

    /// <summary>
    ///     Refuses a file this build is too old for, and every save while it is there - see TrySave. The
    ///     reader is told the one thing that helps; <paramref name="detail" /> is the log's.
    /// </summary>
    private SidecarLoad<T> RefusedNewer(string detail)
    {
        _logger.LogWarning("'{File}' was written by a newer version and is left untouched: {Detail}", _fileName,
            detail);
        _refusal = _messages.Format("Sidecar_WasWrittenByNewerVersion", _fileName);
        Tell(_refusal);
        return new SidecarLoad<T>(_createDefault(), SidecarStatus.RefusedNewer, _refusal, []);
    }

    /// <summary>
    ///     Keeps a file that is there and cannot be read, and refuses every save while it is - see
    ///     TrySave. The reader is told that it is kept; <paramref name="detail" /> is the log's.
    /// </summary>
    private SidecarLoad<T> KeptUnreadable(string detail, Exception? cause = null)
    {
        _logger.LogWarning(cause, "'{File}' cannot be read and is kept as it is: {Detail}", _fileName, detail);
        _refusal = _messages.Format("Sidecar_CannotBeReadIsKept", _fileName);
        Tell(_refusal);
        return new SidecarLoad<T>(_createDefault(), SidecarStatus.KeptUnreadable, _refusal, []);
    }

    // Once for each state the file is found in: a store is read many times in a session.
    private void Tell(string message)
    {
        if (string.Equals(_told, message, StringComparison.Ordinal)) return;
        _told = message;
        _tell?.Invoke(message);
    }

    /// <summary>Nothing is stored yet: the default, and a save writes the file.</summary>
    private SidecarLoad<T> Defaulted()
    {
        return new SidecarLoad<T>(_createDefault(), SidecarStatus.Defaulted, null, []);
    }
}

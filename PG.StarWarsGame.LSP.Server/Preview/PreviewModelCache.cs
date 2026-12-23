// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Concurrent;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using PG.StarWarsGame.LSP.Core.Caching;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Server.Project;

namespace PG.StarWarsGame.LSP.Server.Preview;

/// <summary>One clip offered to a conversion: the name it was asked for by, and its file's bytes.</summary>
public sealed record PreviewClipSource(string Name, byte[] Bytes);

/// <summary>How a clip offered to a conversion fared, when that is worth saying.</summary>
public static class PreviewClipNoteKind
{
    /// <summary>Baked in, across a skeleton that differs from the one it was authored against.</summary>
    public const string DiffersButPlays = "differs";

    /// <summary>Left out: it drives a bone the model does not have.</summary>
    public const string CannotPlay = "cannot-play";

    /// <summary>Left out: the file is not a readable animation.</summary>
    public const string Unreadable = "unreadable";
}

/// <summary>
///     What a conversion had to say about one clip. Kept beside the converted model, without the
///     model's name - one entry answers for every model of the same bytes - so the same thing is
///     said again when the entry is served from the cache.
/// </summary>
/// <param name="Clip">The clip, by the name it was asked for.</param>
/// <param name="Kind">One of <see cref="PreviewClipNoteKind" />.</param>
/// <param name="Reason">The reader's or the pairing's own words.</param>
public sealed record PreviewClipNote(string Clip, string Kind, string Reason);

/// <summary>What a conversion produced: the GLB, the clips baked into it, and what it said of the rest.</summary>
public sealed record PreviewModelConversion(
    byte[] Glb,
    IReadOnlyList<string> Animations,
    IReadOnlyList<PreviewClipNote> Notes);

/// <summary>Turns a model's bytes and the clips offered with it into a GLB.</summary>
public delegate PreviewModelConversion PreviewModelConverter(byte[] model, IReadOnlyList<PreviewClipSource> clips);

/// <summary>What is known of one offered clip against one model before anything is converted.</summary>
/// <param name="Plays">Whether the conversion bakes the clip into the model.</param>
/// <param name="WhyNot">What to say of a clip that is not baked. Null for one that is.</param>
public sealed record PreviewClipVerdict(bool Plays, PreviewClipNote? WhyNot);

/// <summary>
///     Judges each offered clip against a model, in the order offered, by the rule the converter
///     itself keeps or drops a clip by.
/// </summary>
public delegate IReadOnlyList<PreviewClipVerdict> PreviewClipJudge(byte[] model,
    IReadOnlyList<PreviewClipSource> clips);

/// <summary>A converted model, in the preview cache or - with no project to hold one - in memory.</summary>
public sealed class PreviewCachedModel
{
    private readonly Func<Stream> _open;

    internal PreviewCachedModel(string key, IReadOnlyList<string> animations, IReadOnlyList<PreviewClipNote> notes,
        long length, string? file, Func<Stream> open)
    {
        Key = key;
        Animations = animations;
        Notes = notes;
        Length = length;
        File = file;
        _open = open;
    }

    /// <summary>The content key: the same for every model and clip set that converts to this GLB.</summary>
    public string Key { get; }

    /// <summary>The clips baked in, by the name the GLB exposes.</summary>
    public IReadOnlyList<string> Animations { get; }

    /// <summary>What the conversion said about the clips offered, for the log.</summary>
    public IReadOnlyList<PreviewClipNote> Notes { get; }

    /// <summary>The GLB's size in bytes.</summary>
    public long Length { get; }

    /// <summary>The cache entry's file, or null when the model is held in memory.</summary>
    public string? File { get; }

    /// <summary>
    ///     The GLB, as a stream of exactly <see cref="Length" /> bytes the caller disposes. For an
    ///     entry on disk it reads the file's payload section, so the GLB is never held whole.
    /// </summary>
    public Stream OpenPayload()
    {
        return _open();
    }

    /// <summary>The same entry, saying these notes as well: what this request offered that is not in it.</summary>
    internal PreviewCachedModel With(IReadOnlyList<PreviewClipNote> more)
    {
        return more.Count == 0
            ? this
            : new PreviewCachedModel(Key, Animations, [.. Notes, .. more], Length, File, _open);
    }

    /// <summary>The GLB's bytes, for a caller that wants them whole.</summary>
    public byte[] ReadBytes()
    {
        using var payload = OpenPayload();
        var bytes = new byte[Length];
        payload.ReadExactly(bytes);
        return bytes;
    }
}

/// <summary>Converted models, kept for the next request.</summary>
public interface IPreviewModelCache
{
    /// <summary>
    ///     The converted model for <paramref name="modelPath" /> and the clips offered with it,
    ///     converting on a miss. Null when the model resolves nowhere.
    /// </summary>
    /// <param name="modelPath">The model's game-relative path.</param>
    /// <param name="clips">
    ///     Each clip offered, by the name it was asked for and its game-relative path, in request
    ///     order. One that resolves nowhere is left out.
    /// </param>
    /// <param name="convert">Runs on a miss. What it throws reaches the caller and nothing is kept.</param>
    /// <param name="judge">
    ///     Says which of the offered clips the conversion would bake. Only those are converted with
    ///     and only those are part of the entry's key, so two requests that offer different clips
    ///     and bake the same ones share an entry.
    /// </param>
    /// <param name="have">
    ///     The key of the copy the caller already holds, if it holds one. Where the model still has
    ///     that key, the caller will not open the payload, and none is prepared for it.
    /// </param>
    PreviewCachedModel? GetOrConvert(string modelPath, IReadOnlyList<(string Name, string Path)> clips,
        PreviewModelConverter convert, PreviewClipJudge judge, string? have = null);

    /// <summary>
    ///     Empties the cache folder - the entries, and whatever else was left in it - and returns how
    ///     many entries were removed. A file that cannot be removed is left and logged.
    /// </summary>
    int Clear();

    /// <summary>
    ///     Removes the entries nothing can ask for any more - one made by another converter version,
    ///     and one made from a file that has changed since, is gone, or is no longer the file its
    ///     path resolves to - and returns how many went. No model is read to say so.
    /// </summary>
    int Prune(CancellationToken ct = default);
}

/// <summary>Where the preview cache of the open project lives.</summary>
public interface IPreviewCacheLocation
{
    /// <summary>The cache directory, or null when the workspace has no project to hold one.</summary>
    string? Directory { get; }

    /// <summary>
    ///     Lists the cache folder in the project's <c>.aetswg/.gitignore</c>. Asked for before the
    ///     first write, so a project whose index snapshot is current - and whose ignore file is
    ///     therefore never revisited by the indexer - still has the folder ignored.
    /// </summary>
    void EnsureIgnored();
}

/// <summary>The root project's <c>.aetswg/preview/</c>.</summary>
public sealed class ProjectPreviewCacheLocation(
    IModProjectReloadService projects,
    IProjectIndexCache indexCache) : IPreviewCacheLocation
{
    public string? Directory => RootProject() is { } pgproj
        ? ProjectIndexLocator.GetAetswgDirectory(pgproj) + "/" + PreviewModelCache.DirectoryName
        : null;

    public void EnsureIgnored()
    {
        if (RootProject() is { } pgproj)
            indexCache.EnsureGitHygiene(pgproj);
    }

    private string? RootProject()
    {
        return projects.LastWorkspaceConfig?.Layers
            .OrderByDescending(l => l.Rank)
            .FirstOrDefault()?.ProjectPath;
    }
}

// ReSharper disable InconsistentlySynchronizedField - the table of what entries answer for is a
// concurrent dictionary and the JSON options are read-only: the lock below orders a judgement and a
// removal of one entry, it guards neither field.

/// <summary>
///     The preview cache on disk: one file per entry, <c>.aetswg/preview/&lt;key&gt;.aetpm</c> under the
///     root project, kept across sessions for as long as the files it was made from stand.
/// </summary>
/// <remarks>
///     <para>
///         <strong>Keyed by content.</strong> The key is the converter's version, the model's bytes
///         and, in request order, the name and bytes of each offered clip THAT PLAYS on the model -
///         the clips baked into the GLB, never one that was offered and dropped. A unit offers a
///         hardpoint's model the hull's clips and the background build offers it its own; where
///         none plays, both find one entry. What a model is CALLED is not
///         part of it, so byte-identical models under different file names are one entry - 153 of
///         514 models in one measured mod. A clip's name is part of it because the GLB exposes the
///         clip under that name.
///     </para>
///     <para>
///         <strong>A file is hashed once.</strong> <see cref="IPreviewAssetFingerprints" /> answers
///         for a loose file it has already hashed, so a request for an unchanged model costs a
///         file-system query, not a read - MEASURED: 35 ms to read and 8 ms to hash a 149 MB model,
///         against 0.1 ms for the query - and forgets a file the watcher reports, whatever its
///         timestamps say. An archive entry has no write time to ask for; its bytes are read and
///         hashed on every request.
///     </para>
///     <para>
///         <strong>One file, written once.</strong> The clip names, the conversion's notes and the
///         GLB are sections of one file (<see cref="PreviewCacheEntryFormat" />), moved into place
///         whole. A file that is not a whole entry of the format this server writes is a miss, and
///         is converted again and written over - never an error.
///     </para>
///     <para>
///         <strong>Nothing is held in memory but the hash table.</strong> A hit reads the entry's
///         header and metadata; the GLB stays in the file until it is streamed out. With no project
///         there is no file: the GLB goes to the request that asked, and what is remembered is its
///         key, clips and notes - enough to answer "unchanged" without converting again.
///     </para>
///     <para>
///         <strong>An entry says what it was made from.</strong> The key is the content, so a model
///         saved again is another entry, and the entry of its old bytes one nothing asks for any
///         more; a new converter version leaves every entry behind at once. MEASURED on a large mod:
///         15,253 entries and 21,104 MB over five projects, half of them the whole generation of an
///         older converter version. So an entry records its converter version and, for the model
///         and each clip baked into it, the loose file it was read from
///         (<see cref="PreviewAssetOrigin" />), and <see cref="Prune" /> removes the entries whose
///         version is another or whose files no longer stand. A twin of the same bytes finds the
///         entry and writes none of its own, so the entry is the twin's as well: each further set
///         of files that finds an entry is written into a small file beside it
///         (<see cref="SharedExtension" />), and the entry goes only when none of the sets it
///         answers for stands. An archive's entry has no stamp to go by, so
///         an entry made from one stays until the cache is cleared. MEASURED on a copy of one of
///         those folders: what 839 entries (1,688 MB) say they were made from is read, and all of them
///         removed, in 0.3 to 0.5 s over two runs.
///     </para>
/// </remarks>
public sealed class PreviewModelCache(
    IPreviewAssetFingerprints fingerprints,
    IFileHelper fileHelper,
    IPreviewCacheLocation cacheLocation,
    ILogger<PreviewModelCache> logger,
    int converterVersion = PreviewModelCache.ConverterVersion) : IPreviewModelCache
{
    /// <summary>
    ///     Part of every key. Raised whenever the same input would convert to a different GLB: a
    ///     change to the model or animation readers, to the exporter, or to which clips are kept.
    /// </summary>
    public const int ConverterVersion = 4;

    /// <summary>The cache directory's name under <c>.aetswg/</c>.</summary>
    public const string DirectoryName = "preview";

    /// <summary>
    ///     The extension of the file beside an entry that names the further files the entry answers
    ///     for: the ones that found it converted already. An entry only one set of files ever asked
    ///     for has none.
    /// </summary>
    public const string SharedExtension = ".aetpo";

    /// <summary>How many conversions with no project to keep them in are remembered at once.</summary>
    public const int UnkeptLimit = 256;

    private static readonly JsonSerializerOptions MetadataJson = new(JsonSerializerDefaults.Web);

    /// <summary>Conversions under way, so two requests for one key wait for the same one.</summary>
    private readonly ConcurrentDictionary<string, Conversion> _converting = new(StringComparer.Ordinal);

    /// <summary>
    ///     What each conversion with no project to keep it in came to, by key: the clips, the notes
    ///     and the length, never the GLB. Enough to tell a caller that its copy still stands without
    ///     converting the model again to say so. Small - one line per model served this session.
    /// </summary>
    /// <remarks>
    ///     At most <see cref="UnkeptLimit" /> of them, the oldest forgotten first. A caller that
    ///     still holds a forgotten one has it converted once more, which remembers it again.
    /// </remarks>
    private readonly Dictionary<string, (IReadOnlyList<string> Animations,
        IReadOnlyList<PreviewClipNote> Notes, long Length)> _unkept = new(StringComparer.Ordinal);

    /// <summary>The keys of <see cref="_unkept" />, oldest first. Both are read and written under its lock.</summary>
    private readonly Queue<string> _unkeptOrder = new();

    /// <summary>
    ///     What the judge said of each model and clip, by the hashes of their bytes: whether the
    ///     clip plays, and the kind and reason of the note when it does not. Asked once per pair and
    ///     session; a changed file has another hash. Small - a flag and a sentence per pair served.
    /// </summary>
    private readonly ConcurrentDictionary<(string Model, string Clip), (bool Plays, string? Kind, string? Reason)>
        _verdicts = new();

    /// <summary>The cache directories already made sure of in the ignore file, this session.</summary>
    private readonly ConcurrentDictionary<string, bool> _ignored = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>
    ///     What each entry answers for, by the path this class names the entry by: read once per
    ///     session and entry, so a later <see cref="Prune" /> asks the file system about the sources
    ///     and opens no entry. Small - a version and a few paths per entry.
    /// </summary>
    private readonly ConcurrentDictionary<string, Made> _made = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>
    ///     Held while one entry is judged and removed, and while a request writes down that an entry
    ///     it found is its files' too: an entry that only those files still stand for does not go in
    ///     between.
    /// </summary>
    private readonly Lock _pruning = new();

    public PreviewCachedModel? GetOrConvert(string modelPath, IReadOnlyList<(string Name, string Path)> clips,
        PreviewModelConverter convert, PreviewClipJudge judge, string? have = null)
    {
        var model = fingerprints.Identify(modelPath);
        if (model is null)
            return null;

        var named = new List<(string Name, PreviewAssetIdentity Source)>();
        foreach (var (name, path) in clips)
            if (fingerprints.Identify(path) is { } clip)
                named.Add((name, clip));

        // Only what is baked is what the GLB is. A unit offers a hardpoint's model the hull's
        // clips and the background build offers it its own; where none of either plays on it,
        // both mean the same GLB and must find the same entry.
        var dropped = new List<PreviewClipNote>();
        var offered = Playing(model, named, judge, dropped);

        var key = KeyOf(model, offered);
        var directory = cacheLocation.Directory;

        // No project, so nowhere to keep it: converted for this request and handed over - unless
        // the caller holds this very model already. It will not open the payload then, so none is
        // made; one asked for after all is converted at that moment.
        if (directory is null)
        {
            if (have == key)
            {
                (IReadOnlyList<string> Animations, IReadOnlyList<PreviewClipNote> Notes, long Length) known;
                bool remembered;
                lock (_unkept)
                {
                    remembered = _unkept.TryGetValue(key, out known);
                }

                if (remembered)
                    return new PreviewCachedModel(key, known.Animations, known.Notes, known.Length, null,
                        () => new MemoryStream(Convert(model, offered, convert).Glb, false)).With(dropped);
            }

            var conversion = Convert(model, offered, convert);
            lock (_unkept)
            {
                if (!_unkept.ContainsKey(key))
                {
                    _unkeptOrder.Enqueue(key);
                    while (_unkeptOrder.Count > UnkeptLimit)
                        _unkept.Remove(_unkeptOrder.Dequeue());
                }

                _unkept[key] = (conversion.Animations, conversion.Notes, conversion.Glb.LongLength);
            }

            return InMemory(key, conversion).With(dropped);
        }

        var from = FromOf(model, offered);
        if (Kept(directory, key, from) is { } kept)
            return kept.With(dropped);

        var pending = _converting.GetOrAdd(key,
            _ => new Conversion(() =>
                Kept(directory, key, from) ?? ConvertAndKeep(directory, key, model, offered, from, convert)));
        try
        {
            return pending.Wait().With(dropped);
        }
        finally
        {
            _converting.TryRemove(new KeyValuePair<string, Conversion>(key, pending));
        }
    }

    /// <summary>
    ///     The offered clips that play on the model, in the order offered; the notes of the ones
    ///     that do not go into <paramref name="dropped" />. The judge is asked once per model and
    ///     clip - reading the model for it - and its answer kept by their hashes.
    /// </summary>
    private List<(string Name, PreviewAssetIdentity Source)> Playing(PreviewAssetIdentity model,
        List<(string Name, PreviewAssetIdentity Source)> offered, PreviewClipJudge judge,
        List<PreviewClipNote> dropped)
    {
        if (offered.Count == 0)
            return offered;

        var unjudged = offered.Where(c => !_verdicts.ContainsKey((model.Hash, c.Source.Hash))).ToList();
        if (unjudged.Count > 0)
        {
            var modelBytes = model.Bytes() ??
                             throw new IOException($"'{model.Location.ResolvedPath}' can no longer be read.");

            var sources = new List<PreviewClipSource>();
            var hashes = new List<string>();
            foreach (var (name, source) in unjudged)
                if (source.Bytes() is { } bytes)
                {
                    sources.Add(new PreviewClipSource(name, bytes));
                    hashes.Add(source.Hash);
                }

            var verdicts = judge(modelBytes, sources);
            for (var i = 0; i < hashes.Count && i < verdicts.Count; i++)
                _verdicts[(model.Hash, hashes[i])] =
                    (verdicts[i].Plays, verdicts[i].WhyNot?.Kind, verdicts[i].WhyNot?.Reason);
        }

        var playing = new List<(string Name, PreviewAssetIdentity Source)>();
        foreach (var clip in offered)
        {
            // No verdict: it could not be read just now, which is a clip that resolves nowhere.
            if (!_verdicts.TryGetValue((model.Hash, clip.Source.Hash), out var verdict))
                continue;

            if (verdict.Plays)
                playing.Add(clip);
            else if (verdict.Kind is not null)
                dropped.Add(new PreviewClipNote(clip.Name, verdict.Kind, verdict.Reason ?? string.Empty));
        }

        return playing;
    }

    public int Clear()
    {
        var fs = fileHelper.FileSystem;
        var directory = cacheLocation.Directory;
        if (directory is null || !fs.Directory.Exists(directory))
            return 0;

        var removed = 0;
        foreach (var file in fs.Directory.GetFiles(directory))
            try
            {
                fs.File.Delete(file);
                if (file.EndsWith(PreviewCacheEntryFormat.Extension, StringComparison.OrdinalIgnoreCase))
                    removed++;
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                // Being read for a preview right now. It is valid where it stands, and goes with the
                // next clear.
                logger.LogWarning(e, "Could not remove '{File}' from the preview cache", file);
            }

        _made.Clear();
        return removed;
    }

    public int Prune(CancellationToken ct = default)
    {
        var fs = fileHelper.FileSystem;
        var directory = cacheLocation.Directory;
        if (directory is null || !fs.Directory.Exists(directory))
            return 0;

        var removed = 0;
        var kept = 0;
        foreach (var file in fs.Directory.GetFiles(directory, "*" + PreviewCacheEntryFormat.Extension))
        {
            if (ct.IsCancellationRequested)
                break;

            var key = fs.Path.GetFileNameWithoutExtension(file);
            var entry = EntryPath(directory, key);
            lock (_pruning)
            {
                // Being converted right now: the file under this key is about to be written over.
                if (_converting.ContainsKey(key) || !Stale(entry))
                {
                    kept++;
                    continue;
                }

                try
                {
                    fs.File.Delete(file);
                    fs.File.Delete(SharedPath(entry));
                    _made.TryRemove(entry, out _);
                    removed++;
                }
                catch (Exception e) when (e is IOException or UnauthorizedAccessException)
                {
                    // Being read for a preview right now; it goes with the next prune.
                    if (logger.IsEnabled(LogLevel.Debug))
                        logger.LogDebug(e, "Could not remove '{File}' from the preview cache", file);
                }
            }
        }

        // What stood beside an entry that is gone, by this prune or by another program.
        foreach (var beside in fs.Directory.GetFiles(directory, "*" + SharedExtension))
            try
            {
                if (!fs.File.Exists(beside[..^SharedExtension.Length] + PreviewCacheEntryFormat.Extension))
                    fs.File.Delete(beside);
            }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException)
            {
                if (logger.IsEnabled(LogLevel.Debug))
                    logger.LogDebug(e, "Could not remove '{File}' from the preview cache", beside);
            }

        if (removed > 0)
            logger.LogInformation(
                "Preview cache at '{Path}': {Removed} entries of files that changed or are gone removed, {Kept} kept",
                directory, removed, kept);
        return removed;
    }

    /// <summary>
    ///     Whether nothing can ask for this entry any more: it is no whole entry, another converter
    ///     version made it, it does not say what it was made from, or of every set of files it
    ///     answers for one no longer stands. An entry that cannot be opened just now is not stale.
    /// </summary>
    private bool Stale(string entry)
    {
        if (MadeOf(entry) is not { } made)
            return false;

        return made.Converter != converterVersion
               || made.Own is null
               || !(made.Own.All(fingerprints.Stands) || made.Shared.Any(set => set.All(fingerprints.Stands)));
    }

    /// <summary>
    ///     What an entry answers for: what it says itself and what the file beside it adds. Null
    ///     when it cannot be opened just now.
    /// </summary>
    private Made? MadeOf(string entry)
    {
        if (_made.TryGetValue(entry, out var known))
            return known;

        try
        {
            using var file = OpenEntry(entry);
            return _made[entry] = ReadMetadata(file) is { } read
                ? new Made(read.Metadata.Converter, read.Metadata.Origins, ReadShared(SharedPath(entry)))
                : Made.Nothing;
        }
        catch (JsonException)
        {
            return _made[entry] = Made.Nothing;
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            return null;
        }
    }

    /// <summary>The sets of files the file beside an entry names. None when there is no such file, or none that reads.</summary>
    private IReadOnlyList<IReadOnlyList<PreviewAssetOrigin>> ReadShared(string path)
    {
        var fs = fileHelper.FileSystem;
        try
        {
            if (!fs.File.Exists(path))
                return [];

            var sets = JsonSerializer.Deserialize<List<List<PreviewAssetOrigin?>?>>(fs.File.ReadAllBytes(path),
                MetadataJson);
            return
            [
                .. (sets ?? []).Where(set => set is not null && set.All(origin => origin is not null))
                .Select(set => (IReadOnlyList<PreviewAssetOrigin>)[.. set!.OfType<PreviewAssetOrigin>()])
            ];
        }
        catch (Exception e) when (e is JsonException or IOException or UnauthorizedAccessException)
        {
            return [];
        }
    }

    /// <summary>
    ///     The entry for a key, when there is one, written down as answering for these files too.
    /// </summary>
    private PreviewCachedModel? Kept(string directory, string key, IReadOnlyList<PreviewAssetOrigin> from)
    {
        var entry = EntryPath(directory, key);
        if (_made.TryGetValue(entry, out var known) && known.Knows(from))
            return TryLoad(directory, key);

        // Under the prune's lock: an entry that only THESE files still stand for must not go between
        // being found here and being written down as theirs.
        lock (_pruning)
        {
            var kept = TryLoad(directory, key);
            if (kept is not null)
                Share(entry, from);
            return kept;
        }
    }

    /// <summary>Writes down that an entry answers for these files too, unless it says so already.</summary>
    private void Share(string entry, IReadOnlyList<PreviewAssetOrigin> from)
    {
        if (MadeOf(entry) is not { Own: not null } made || made.Knows(from))
            return;

        // The same files under an older stamp are replaced: one set per set of paths.
        IReadOnlyList<IReadOnlyList<PreviewAssetOrigin>> shared =
            [.. made.Shared.Where(set => !SamePaths(set, from)), from];
        try
        {
            AtomicFile.WriteAllText(fileHelper.FileSystem, SharedPath(entry),
                JsonSerializer.Serialize(shared, MetadataJson));
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // Known for this session all the same. A later one that finds the entry gone converts
            // these files once more.
            if (logger.IsEnabled(LogLevel.Debug))
                logger.LogDebug(e, "Could not write '{File}' in the preview cache", SharedPath(entry));
        }

        _made[entry] = made with { Shared = shared };
    }

    /// <summary>The loose files a request reads its model and its baked clips from. An archive's entry names none.</summary>
    private static IReadOnlyList<PreviewAssetOrigin> FromOf(PreviewAssetIdentity model,
        List<(string Name, PreviewAssetIdentity Source)> offered)
    {
        return [.. offered.Select(clip => clip.Source.Origin).Prepend(model.Origin).OfType<PreviewAssetOrigin>()];
    }

    private static bool SamePaths(IReadOnlyList<PreviewAssetOrigin> one, IReadOnlyList<PreviewAssetOrigin> other)
    {
        return one.Select(origin => origin.Path)
            .SequenceEqual(other.Select(origin => origin.Path), StringComparer.OrdinalIgnoreCase);
    }

    private static string SharedPath(string entry)
    {
        return entry[..^PreviewCacheEntryFormat.Extension.Length] + SharedExtension;
    }

    /// <summary>The entry on disk for a key, or null when there is none that can be served whole.</summary>
    private PreviewCachedModel? TryLoad(string directory, string key)
    {
        var fs = fileHelper.FileSystem;
        var path = EntryPath(directory, key);
        if (!fs.File.Exists(path))
            return null;

        try
        {
            using var file = OpenEntry(path);
            if (ReadMetadata(file) is not { } read)
                return null;

            var (metadata, payloadAt) = read;
            return new PreviewCachedModel(key, metadata.Animations!, metadata.Notes!, payloadAt.Length, path,
                () => new SectionStream(OpenEntry(path), payloadAt.Offset, payloadAt.Length));
        }
        catch (Exception e) when (e is JsonException or IOException or UnauthorizedAccessException)
        {
            // Converted again and written over rather than served in part.
            if (logger.IsEnabled(LogLevel.Debug))
                logger.LogDebug(e, "Preview cache entry {Key} is unreadable; converting again", key);
            return null;
        }
    }

    /// <summary>The metadata of an open entry and where its payload is, or null when it is no whole entry.</summary>
    private static (EntryMetadata Metadata, PreviewCacheSection Payload)? ReadMetadata(Stream file)
    {
        var layout = PreviewCacheEntryFormat.TryReadLayout(file, file.Length);
        if (layout?.Section(PreviewCacheEntryFormat.MetadataSection) is not { } metadataAt
            || layout.Section(PreviewCacheEntryFormat.PayloadSection) is not { } payloadAt)
            return null;

        var raw = new byte[metadataAt.Length];
        file.Position = metadataAt.Offset;
        file.ReadExactly(raw);

        var metadata = JsonSerializer.Deserialize<EntryMetadata>(raw, MetadataJson);
        return metadata?.Animations is null || metadata.Notes is null ? null : (metadata, payloadAt);
    }

    private PreviewCachedModel ConvertAndKeep(string directory, string key, PreviewAssetIdentity model,
        List<(string Name, PreviewAssetIdentity Source)> offered, IReadOnlyList<PreviewAssetOrigin> from,
        PreviewModelConverter convert)
    {
        var fs = fileHelper.FileSystem;
        var conversion = Convert(model, offered, convert);
        var path = EntryPath(directory, key);

        try
        {
            EnsureIgnored(directory);

            // With the loose files it was read from, the model's and each baked clip's.
            var metadata = JsonSerializer.SerializeToUtf8Bytes(
                new EntryMetadata(conversion.Animations, conversion.Notes, converterVersion, from), MetadataJson);

            AtomicFile.Write(fs, path, stream => PreviewCacheEntryFormat.Write(stream,
            [
                (PreviewCacheEntryFormat.MetadataSection, metadata),
                (PreviewCacheEntryFormat.PayloadSection, conversion.Glb)
            ]));
            _made[path] = new Made(converterVersion, from, []);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // The cache is an accelerator: a conversion that cannot be kept is still an answer.
            logger.LogWarning(e, "Could not keep the converted model {Key} in the preview cache at '{Path}'", key,
                path);
            return InMemory(key, conversion);
        }

        // Read back through the same door a later request uses, so what is handed out now is
        // what the file holds.
        return TryLoad(directory, key) ?? InMemory(key, conversion);
    }

    private static PreviewCachedModel InMemory(string key, PreviewModelConversion conversion)
    {
        return new PreviewCachedModel(key, conversion.Animations, conversion.Notes, conversion.Glb.LongLength, null,
            () => new MemoryStream(conversion.Glb, false));
    }

    private static PreviewModelConversion Convert(PreviewAssetIdentity model,
        List<(string Name, PreviewAssetIdentity Source)> offered, PreviewModelConverter convert)
    {
        var modelBytes = model.Bytes() ??
                         throw new IOException($"'{model.Location.ResolvedPath}' can no longer be read.");

        var clips = new List<PreviewClipSource>();
        foreach (var (name, source) in offered)
            if (source.Bytes() is { } bytes)
                clips.Add(new PreviewClipSource(name, bytes));

        return convert(modelBytes, clips);
    }

    private string KeyOf(PreviewAssetIdentity model, List<(string Name, PreviewAssetIdentity Source)> offered)
    {
        var text = new StringBuilder();
        text.Append('v').Append(converterVersion).Append('\n').Append(model.Hash).Append('\n');
        foreach (var (name, source) in offered)
            text.Append(name).Append('\t').Append(source.Hash).Append('\n');

        return PreviewAssetFingerprints.HashOf(Encoding.UTF8.GetBytes(text.ToString()));
    }

    /// <summary>Has the cache folder listed in the ignore file, once per directory and session.</summary>
    private void EnsureIgnored(string directory)
    {
        if (!_ignored.TryAdd(directory, true))
            return;

        try
        {
            cacheLocation.EnsureIgnored();
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException)
        {
            // Tried again in the next session; the entry is written either way.
            logger.LogWarning(e, "Could not list the preview cache in the ignore file beside '{Path}'", directory);
        }
    }

    /// <summary>
    ///     Opens an entry to read without pinning it: while its payload is streamed to a client the
    ///     clear command still removes it, and the model converted again afterwards is written
    ///     under the same name. The reader keeps the entry it opened, whole.
    /// </summary>
    /// <remarks>
    ///     MEASURED on Windows: moving a file OVER an entry that is open is refused even so, with
    ///     access denied. Only a second process converting the same model at the same moment does that;
    ///     its conversion is then served from memory, which <see cref="ConvertAndKeep" /> already
    ///     does for an entry it cannot write.
    /// </remarks>
    private Stream OpenEntry(string path)
    {
        return fileHelper.FileSystem.File.Open(path, FileMode.Open, FileAccess.Read,
            FileShare.Read | FileShare.Delete);
    }

    private static string EntryPath(string directory, string key)
    {
        return directory + "/" + key + PreviewCacheEntryFormat.Extension;
    }

    /// <summary>The metadata section of an entry.</summary>
    /// <param name="Animations">The clips baked in, by the name the GLB exposes.</param>
    /// <param name="Notes">What the conversion said about the clips offered.</param>
    /// <param name="Converter">The converter version that made it. Null in an entry written before it was recorded.</param>
    /// <param name="Origins">
    ///     The loose files it was made from. Null in an entry written before they were recorded, empty
    ///     for one made from an archive's entries alone.
    /// </param>
    private sealed record EntryMetadata(
        IReadOnlyList<string>? Animations,
        IReadOnlyList<PreviewClipNote>? Notes,
        int? Converter = null,
        IReadOnlyList<PreviewAssetOrigin>? Origins = null);

    /// <summary>What an entry answers for.</summary>
    /// <param name="Converter">The converter version that made it; null when the entry does not say.</param>
    /// <param name="Own">The files it was converted from; null when the entry does not say.</param>
    /// <param name="Shared">The further sets of files that found it converted already.</param>
    private sealed record Made(
        int? Converter,
        IReadOnlyList<PreviewAssetOrigin>? Own,
        IReadOnlyList<IReadOnlyList<PreviewAssetOrigin>> Shared)
    {
        /// <summary>A file that is no whole entry answers for nothing.</summary>
        public static Made Nothing { get; } = new(null, null, []);

        public bool Knows(IReadOnlyList<PreviewAssetOrigin> from)
        {
            return (Own is not null && Own.SequenceEqual(from)) || Shared.Any(set => set.SequenceEqual(from));
        }
    }

    /// <summary>
    ///     One conversion under way, run by the first thread to ask and waited for by the rest.
    /// </summary>
    /// <remarks>
    ///     A WAITER LENDS ITS PRIORITY. The background build converts on a thread below normal
    ///     priority, and a request that finds its model in that thread's hands would otherwise wait
    ///     behind everything else the machine is doing. While anyone of a higher priority waits,
    ///     the converting thread runs at that priority; it takes its own back when the conversion
    ///     is done. Both happen under one gate, so a waiter arriving as the conversion ends cannot
    ///     raise a thread that has already moved on to its next model.
    /// </remarks>
    private sealed class Conversion
    {
        private readonly Lock _gate = new();
        private readonly Lazy<PreviewCachedModel> _result;
        private bool _done;
        private Thread? _owner;

        /// <summary>The highest priority that asked before the conversion had a thread.</summary>
        private ThreadPriority _wanted = ThreadPriority.Lowest;

        public Conversion(Func<PreviewCachedModel> convert)
        {
            _result = new Lazy<PreviewCachedModel>(() =>
            {
                var owner = Thread.CurrentThread;
                ThreadPriority own;
                lock (_gate)
                {
                    _owner = owner;
                    own = owner.Priority;
                    if (_wanted > own)
                        owner.Priority = _wanted;
                }

                try
                {
                    return convert();
                }
                finally
                {
                    lock (_gate)
                    {
                        _done = true;
                        if (owner.Priority != own)
                            owner.Priority = own;
                        _owner = null;
                    }
                }
            });
        }

        /// <summary>The converted model, converting on this thread if none has started.</summary>
        public PreviewCachedModel Wait()
        {
            var mine = Thread.CurrentThread.Priority;
            lock (_gate)
            {
                if (!_done)
                {
                    if (_owner is null)
                        _wanted = mine > _wanted ? mine : _wanted;
                    else if (_owner != Thread.CurrentThread && mine > _owner.Priority)
                        _owner.Priority = mine;
                }
            }

            return _result.Value;
        }
    }

    /// <summary>One section of a file as a read-only stream of its own, which closes the file with it.</summary>
    private sealed class SectionStream : Stream
    {
        private readonly Stream _file;
        private long _left;

        public SectionStream(Stream file, long offset, long length)
        {
            _file = file;
            _file.Position = offset;
            _left = length;
            Length = length;
        }

        public override bool CanRead => true;
        public override bool CanSeek => false;
        public override bool CanWrite => false;
        public override long Length { get; }

        public override long Position
        {
            get => Length - _left;
            set => throw new NotSupportedException();
        }

        public override int Read(byte[] buffer, int offset, int count)
        {
            return Read(buffer.AsSpan(offset, count));
        }

        public override int Read(Span<byte> buffer)
        {
            if (_left == 0)
                return 0;

            var read = _file.Read(buffer[..(int)Math.Min(buffer.Length, _left)]);
            _left -= read;
            return read;
        }

        public override async ValueTask<int> ReadAsync(Memory<byte> buffer,
            CancellationToken cancellationToken = default)
        {
            if (_left == 0)
                return 0;

            var read = await _file.ReadAsync(buffer[..(int)Math.Min(buffer.Length, _left)], cancellationToken);
            _left -= read;
            return read;
        }

        public override void Flush()
        {
        }

        public override long Seek(long offset, SeekOrigin origin)
        {
            throw new NotSupportedException();
        }

        public override void SetLength(long value)
        {
            throw new NotSupportedException();
        }

        public override void Write(byte[] buffer, int offset, int count)
        {
            throw new NotSupportedException();
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
                _file.Dispose();

            base.Dispose(disposing);
        }
    }
}

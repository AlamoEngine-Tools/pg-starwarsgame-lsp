// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.Commons.Hashing;
using PG.StarWarsGame.LSP.Core.Messages;

namespace PG.StarWarsGame.LSP.Localisation.Rows;

/// <summary>
///     Turns key-addressed translation edits into the positional commands the document editor
///     applies.
///     <para>
///         This exists so that exactly one layer knows about row positions. A file is a sequence of
///         lines, so writing one back unchanged is inherently positional - that is what
///         <see cref="LocalisationDocumentEditor" /> does, and it must not be duplicated or
///         reworked. Everything above this line addresses translations the way the user thinks of
///         them: by key.
///     </para>
///     <para>
///         Pure and static: no IO, no state between calls, so the addressing rules are testable on
///         their own.
///     </para>
/// </summary>
public static class KeyedCommandTranslator
{
    /// <summary>
    ///     Translates a whole batch, or fails without producing anything.
    ///     <para>
    ///         Keys resolve against the document <em>as of all preceding commands</em>, matching how
    ///         a positional batch already composes: adding an entry and then filling it in is a
    ///         normal thing to stage, and the second command has to see the first.
    ///     </para>
    ///     <para>
    ///         A blank key is a row the game can never look up. Credits files use blank rows as
    ///         spacers; a lookup table has no such concept, so one is refused outright rather than
    ///         written and reported as a problem afterwards.
    ///     </para>
    /// </summary>
    public static KeyedTranslationResult Translate(
        LocDocument document, IReadOnlyList<LocKeyedCommandDto> commands,
        ICrc32HashingService hashing, IMessageCatalog messages)
    {
        // The working key list mirrors what the document will look like as each command lands. Only
        // the keys are tracked, because position is the only thing that has to be derived.
        var keys = document.Rows.Select(row => row.Key).ToList();
        var translated = new List<LocEditCommandDto>(commands.Count);

        for (var i = 0; i < commands.Count; i++)
        {
            var command = commands[i];

            switch (command.Kind)
            {
                case "setValue":
                {
                    if (Resolve(keys, command.Key, messages, out var index, out var error, out var detail))
                        translated.Add(new LocEditCommandDto(
                            "setCell", index, Language: command.Language, Value: command.Value));
                    else
                        return KeyedTranslationResult.Fail(i, error, detail);
                    break;
                }

                case "addEntry":
                {
                    var key = command.Key ?? string.Empty;
                    if (string.IsNullOrWhiteSpace(key))
                        return KeyedTranslationResult.Fail(i, messages.Format("LocKeyed_BlankKey"));

                    if (Collides(keys, key, hashing))
                        return KeyedTranslationResult.Fail(i,
                            messages.Format("LocKeyed_AlreadyThisFileOnlyOne", key));

                    translated.Add(new LocEditCommandDto(
                        "insertRow", keys.Count, Key: key, Values: command.Values));
                    keys.Add(key);
                    break;
                }

                case "deleteEntry":
                {
                    if (!Resolve(keys, command.Key, messages, out var index, out var error, out var detail))
                        return KeyedTranslationResult.Fail(i, error, detail);

                    translated.Add(new LocEditCommandDto("deleteRow", index));
                    keys.RemoveAt(index);
                    break;
                }

                case "renameKey":
                {
                    if (!Resolve(keys, command.Key, messages, out var index, out var error, out var detail))
                        return KeyedTranslationResult.Fail(i, error, detail);

                    var newKey = command.NewKey ?? string.Empty;
                    if (string.IsNullOrWhiteSpace(newKey))
                        return KeyedTranslationResult.Fail(i, messages.Format("LocKeyed_BlankKey"));

                    // Excluding the row being renamed, so changing only a key's casing is allowed.
                    if (Collides(keys, newKey, hashing, index))
                        return KeyedTranslationResult.Fail(i,
                            messages.Format("LocKeyed_AlreadyThisFileOnlyOne", newKey));

                    translated.Add(new LocEditCommandDto("setKey", index, Key: newKey));
                    keys[index] = newKey;
                    break;
                }

                // Nothing to resolve - it applies to every row at once.
                case "addLanguage":
                    translated.Add(new LocEditCommandDto("addLanguage", Language: command.Language));
                    break;

                default:
                    return KeyedTranslationResult.Fail(i, messages.Format("Change_CouldNotBeApplied"),
                        $"'{command.Kind}' is no command of a translation file");
            }
        }

        return KeyedTranslationResult.Ok(translated, keys);
    }

    /// <summary>
    ///     Finds the single row carrying a key.
    ///     <para>
    ///         Matching is exact. A duplicate key is invalid but loadable - the batch validator
    ///         reports it rather than refusing the file - so an ambiguous address is refused by name
    ///         instead of silently taking the first match and editing a row the user was not looking
    ///         at.
    ///     </para>
    ///     <para>
    ///         A change without a key is one the grid cannot have built: its text is the general one,
    ///         and <paramref name="detail" /> is what the log gets.
    ///     </para>
    /// </summary>
    private static bool Resolve(List<string> keys, string? key, IMessageCatalog messages, out int index,
        out string error, out string? detail)
    {
        index = -1;
        error = string.Empty;
        detail = null;

        if (string.IsNullOrEmpty(key))
        {
            error = messages.Format("Change_CouldNotBeApplied");
            detail = "a change names no key";
            return false;
        }

        var found = -1;
        for (var i = 0; i < keys.Count; i++)
        {
            if (!string.Equals(keys[i], key, StringComparison.Ordinal)) continue;

            if (found >= 0)
            {
                error = messages.Format("LocKeyed_KeyOnTwoRows", key, found + 1, i + 1);
                return false;
            }

            found = i;
        }

        if (found < 0)
        {
            error = messages.Format("LocKeyed_NotThisFileReloadBefore", key);
            return false;
        }

        index = found;
        return true;
    }

    /// <summary>
    ///     Whether a name would land on an entry the file already has.
    /// </summary>
    /// <remarks>
    ///     Decided by the engine's own identity for an entry - the CRC32 of the key's ASCII bytes -
    ///     rather than by comparing strings. This used to compare case-insensitively and refuse a
    ///     differently-cased key outright, on the belief that the game reads one row per key however
    ///     it is spelled. It does not: that hash is case-sensitive, so both rows are read, and
    ///     refusing the edit blocked something the engine handles perfectly well. Case-only
    ///     differences are now reported by <see cref="TranslationKeyInspector" /> as a warning
    ///     instead of being made impossible here.
    /// </remarks>
    private static bool Collides(
        List<string> keys, string key, ICrc32HashingService hashing, int ignoreIndex = -1)
    {
        var checksum = TranslationKeyInspector.ChecksumOf(key, hashing);

        for (var i = 0; i < keys.Count; i++)
            if (i != ignoreIndex && TranslationKeyInspector.ChecksumOf(keys[i], hashing) == checksum)
                return true;

        return false;
    }
}
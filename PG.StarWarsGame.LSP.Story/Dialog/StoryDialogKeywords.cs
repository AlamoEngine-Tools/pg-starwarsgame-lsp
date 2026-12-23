// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Story.Dialog;

/// <summary>What a dialog keyword reads after itself, as the game's parser does.</summary>
public enum StoryDialogArgKind
{
    /// <summary>Nothing.</summary>
    None = 0,

    /// <summary>One word, read with <c>atoi</c>.</summary>
    Int = 1,

    /// <summary>One word, read as a floating-point number. No keyword uses it.</summary>
    // ReSharper disable once UnusedMember.Global - the engine's argument kinds, kept whole as numbered.
    Float = 2,

    /// <summary>One word, kept as written.</summary>
    String = 3,

    /// <summary>Three words read with <c>atoi</c>, and a fourth whenever any word follows.</summary>
    Colour = 4
}

/// <summary>A keyword of the game's dialog script reader.</summary>
public sealed record StoryDialogKeyword(string Name, StoryDialogArgKind Kind)
{
    /// <summary>How many words the keyword always reads; a colour may read one more.</summary>
    public int RequiredArgs => Kind switch
    {
        StoryDialogArgKind.None => 0,
        StoryDialogArgKind.Colour => 3,
        _ => 1
    };
}

/// <summary>
///     The keywords of the game's story dialog reader, with what each reads after itself.
/// </summary>
/// <remarks>
///     Measured in the game (FoC x64, 2024 release): the table at <c>0x140a2a1d0</c>, 21 entries of a
///     32-byte name and an argument kind, searched in order by the parser at <c>0x14047eac0</c> after
///     upper-casing the word. An engine fact rather than a schema one, because the parser's reading of
///     the script depends on it; the schema's <c>StoryDialogCommand</c> enum describes the same commands
///     and a test holds the two together.
/// </remarks>
public static class StoryDialogKeywords
{
    /// <summary>The chapter header keyword: <c>[CHAPTER</c>, one word, followed by the chapter number.</summary>
    public const string ChapterHeader = "[CHAPTER";

    /// <summary>Every keyword, in the game's table order; the chapter header is the last.</summary>
    public static readonly IReadOnlyList<StoryDialogKeyword> All =
    [
        new("SFX", StoryDialogArgKind.String),
        new("MUSIC", StoryDialogArgKind.String),
        new("DIALOG", StoryDialogArgKind.String),
        new("MOVIE", StoryDialogArgKind.String),
        new("MOVIE_ONCE", StoryDialogArgKind.String),
        new("ANIM", StoryDialogArgKind.Int),
        new("IMAGE", StoryDialogArgKind.String),
        new("TEXT", StoryDialogArgKind.String),
        new("EXTRA_TEXT", StoryDialogArgKind.None),
        new("TITLE", StoryDialogArgKind.String),
        new("CLEARTEXT", StoryDialogArgKind.None),
        new("TEXTCOLOR", StoryDialogArgKind.Colour),
        new("NEWLINE", StoryDialogArgKind.Int),
        new("WAIT", StoryDialogArgKind.Int),
        new("PAUSE", StoryDialogArgKind.Int),
        new("LOADCINEMATIC", StoryDialogArgKind.String),
        new("CLEARIMAGE", StoryDialogArgKind.None),
        new("HIDECINEMATIC", StoryDialogArgKind.Int),
        new("STOPMOVIE", StoryDialogArgKind.None),
        new("WAIT_SPEECH", StoryDialogArgKind.None),
        new(ChapterHeader, StoryDialogArgKind.Int)
    ];

    private static readonly Dictionary<string, StoryDialogKeyword> ByName =
        All.ToDictionary(k => k.Name, StringComparer.Ordinal);

    /// <summary>The keyword a word names, or null. The game upper-cases the word first (ASCII only).</summary>
    public static StoryDialogKeyword? Find(string word)
    {
        return ByName.GetValueOrDefault(Upper(word));
    }

    /// <summary>The word as the game's <c>_strupr</c> leaves it: ASCII letters upper-cased, the rest kept.</summary>
    private static string Upper(string word)
    {
        return string.Create(word.Length, word, static (span, w) =>
        {
            for (var i = 0; i < w.Length; i++)
                span[i] = w[i] is >= 'a' and <= 'z' ? (char)(w[i] - 32) : w[i];
        });
    }
}

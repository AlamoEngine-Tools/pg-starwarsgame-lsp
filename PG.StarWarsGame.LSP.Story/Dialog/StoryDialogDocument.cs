// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Messages;

namespace PG.StarWarsGame.LSP.Story.Dialog;

/// <summary>A word of the script as the game splits it, with its 0-based source position.</summary>
public sealed record StoryDialogToken(string Text, int Line, int Column);

/// <summary>
///     One command and the words the game reads as its arguments, wherever they stand.
///     <see cref="Name" /> is the game's keyword, upper-cased; <see cref="RawName" /> is the word as
///     written, for messages and ranges.
/// </summary>
public sealed record StoryDialogCommand(
    string Name,
    string RawName,
    int Line,
    int Column,
    IReadOnlyList<StoryDialogToken> Args);

/// <summary>A <c>[CHAPTER n]</c> section and the commands the game adds to it.</summary>
public sealed record StoryDialogChapter(int Index, int HeaderLine, IReadOnlyList<StoryDialogCommand> Commands);

/// <summary>What the game makes of a part of the script that the author likely did not mean.</summary>
public enum StoryDialogProblemKind
{
    /// <summary>A word starting with <c>[</c> that is no keyword: the game drops the whole script.</summary>
    NotAChapterHeader,

    /// <summary>Any other word that is no keyword: the game drops the whole script.</summary>
    UnknownCommand,

    /// <summary>A command before the first chapter header: the game adds it to no chapter.</summary>
    CommandBeforeChapter,

    /// <summary>An argument the game reads from a later line than its command.</summary>
    ArgumentOnLaterLine,

    /// <summary>An argument the file ends before.</summary>
    ArgumentMissing,

    /// <summary>A chapter number that is not a plain integer, read as <c>atoi</c> reads it.</summary>
    ChapterNumberRead,

    /// <summary>A chapter defined again whose other definition is the one the game plays.</summary>
    ChapterNeverPlayed,

    /// <summary>A line the game skips as part of the comment before it.</summary>
    CommentSwallowsLine
}

/// <summary>A problem found while reading the script as the game does (0-based positions, one line).</summary>
public sealed record StoryDialogParseProblem(
    StoryDialogProblemKind Kind,
    int Line,
    int Column,
    int EndColumn,
    CatalogueText Message);

/// <summary>The parsed shape of a story-dialog .txt script.</summary>
public sealed record StoryDialogDocument(
    IReadOnlyList<StoryDialogChapter> Chapters,
    IReadOnlyList<StoryDialogParseProblem> Problems)
{
    public static readonly StoryDialogDocument Empty = new([], []);

    public bool HasChapter(int index)
    {
        return Chapters.Any(c => c.Index == index);
    }
}

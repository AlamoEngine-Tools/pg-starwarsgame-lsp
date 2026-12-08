// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.RegularExpressions;
using PG.StarWarsGame.LSP.Core.Messages;

namespace PG.StarWarsGame.LSP.Story.Dialog;

/// <summary>
///     Reads a story-dialog .txt script as the game does: one stream of words, not lines.
/// </summary>
/// <remarks>
///     <para>
///         Measured in the game (FoC x64, 2024 release, parser at <c>0x14047eac0</c>): the script is split
///         into words with the C library's <c>strtok</c>, at space, tab, CR, LF and <c>]</c>. A word is
///         upper-cased and looked up in <see cref="StoryDialogKeywords" />; the words its arguments need
///         come next, wherever they stand, on its line or a later one. A word starting with <c>#</c> where
///         a keyword is expected starts a comment, and the game skips to the end of the line with a second
///         <c>strtok</c> at CR and LF only. When the comment's word itself ended at the line break, that
///         skip takes the whole next line.
///     </para>
///     <para>
///         A word that is no keyword makes the game stop and drop the whole script, silently. This parser
///         reports it and reads on from the next line, so the rest of the script is still checked. A duplicate chapter number
///         keeps both chapters; playback takes the chapter at list position n when its number is n, and
///         the last one numbered n otherwise.
///     </para>
/// </remarks>
public static partial class StoryDialogParser
{
    private const string KeywordDelimiters = " \n\t\r]";
    private const string ArgumentDelimiters = " \r\n\t]";
    private const string LineDelimiters = "\n\r";

    [GeneratedRegex(@"^[+-]?[0-9]+$")]
    private static partial Regex PlainInteger();

    public static StoryDialogDocument Parse(string text)
    {
        var words = new WordReader(text);
        var chapters = new List<(int Index, StoryDialogToken Header, List<StoryDialogCommand> Commands)>();
        var problems = new List<StoryDialogParseProblem>();
        List<StoryDialogCommand>? current = null;
        StoryDialogCommand? previous = null;

        while (words.Next(KeywordDelimiters) is { } word)
        {
            if (word.Text[0] == '#')
            {
                SkipComment(words, word, problems);
                continue;
            }

            var keyword = StoryDialogKeywords.Find(word.Text);
            if (keyword is null)
            {
                // The game stops here. Reading on from the next line keeps the rest of the script checked
                // without reporting every word of a line already known to be wrong.
                problems.Add(Problem(Unknown(word, previous), word));
                words.SkipRestOfLine();
                continue;
            }

            if (keyword.Name == StoryDialogKeywords.ChapterHeader)
            {
                var number = words.Next(ArgumentDelimiters);
                if (number is null)
                {
                    problems.Add(Problem(StoryDialogProblemKind.ArgumentMissing, word,
                        new CatalogueText("StoryDialog_ArgumentMissing", word.Text)));
                    break;
                }

                if (number.Line > word.Line)
                    problems.Add(Problem(StoryDialogProblemKind.ArgumentOnLaterLine, word,
                        new CatalogueText("StoryDialog_ArgumentOnLaterLine", word.Text, number.Text, number.Line + 1)));
                else if (!PlainInteger().IsMatch(number.Text))
                    problems.Add(Problem(StoryDialogProblemKind.ChapterNumberRead, number,
                        new CatalogueText("StoryDialog_ChapterNumberRead", number.Text, Atoi(number.Text))));

                current = [];
                chapters.Add((Atoi(number.Text), word, current));
                previous = null;
                continue;
            }

            var args = new List<StoryDialogToken>();
            var complete = true;
            for (var i = 0; i < keyword.RequiredArgs; i++)
            {
                if (words.Next(ArgumentDelimiters) is not { } arg)
                {
                    complete = false;
                    break;
                }

                args.Add(arg);
            }

            // A colour's fourth value is read whenever any word follows, on any line.
            if (complete && keyword.Kind == StoryDialogArgKind.Colour && words.Next(ArgumentDelimiters) is { } alpha)
                args.Add(alpha);

            var command = new StoryDialogCommand(keyword.Name, word.Text, word.Line, word.Column, args);
            if (!complete)
                problems.Add(Problem(StoryDialogProblemKind.ArgumentMissing, word,
                    new CatalogueText("StoryDialog_ArgumentMissing", word.Text)));
            else if (args.FirstOrDefault(a => a.Line > word.Line) is { } later)
                problems.Add(Problem(StoryDialogProblemKind.ArgumentOnLaterLine, word,
                    new CatalogueText("StoryDialog_ArgumentOnLaterLine", word.Text, later.Text, later.Line + 1)));

            if (current is null)
                problems.Add(Problem(StoryDialogProblemKind.CommandBeforeChapter, word,
                    new CatalogueText("StoryDialog_BeforeFirstChapter", word.Text)));
            else
                current.Add(command);

            previous = command;
            if (!complete) break;
        }

        problems.AddRange(NeverPlayed(chapters));
        return new StoryDialogDocument(
            chapters.Select(c => new StoryDialogChapter(c.Index, c.Header.Line, c.Commands)).ToList(),
            problems);
    }

    // The skip reads to the next CR or LF; when the comment's word ended at one, it reads the next line.
    private static void SkipComment(WordReader words, StoryDialogToken comment, List<StoryDialogParseProblem> problems)
    {
        if (words.Next(LineDelimiters) is not { } skipped || skipped.Line == comment.Line) return;

        var content = skipped.Text.TrimStart(' ', '\t');
        if (content.Length == 0 || content[0] == '#') return;

        var column = skipped.Column + (skipped.Text.Length - content.Length);
        var end = skipped.Column + skipped.Text.TrimEnd(' ', '\t').Length;
        problems.Add(new StoryDialogParseProblem(StoryDialogProblemKind.CommentSwallowsLine, skipped.Line, column,
            end, new CatalogueText("StoryDialog_CommentSwallowsLine", comment.Line + 1)));
    }

    private static (StoryDialogProblemKind, CatalogueText) Unknown(StoryDialogToken word, StoryDialogCommand? previous)
    {
        if (word.Text[0] == '[')
            return (StoryDialogProblemKind.NotAChapterHeader,
                new CatalogueText("StoryDialog_NotAChapterHeader", word.Text));

        // A word after a command's arguments on the same line is an argument too many, read as a command.
        if (previous is not null && previous.Line == word.Line)
            return (StoryDialogProblemKind.UnknownCommand,
                new CatalogueText("StoryDialog_UnknownAfterArguments", word.Text, previous.RawName));

        return (StoryDialogProblemKind.UnknownCommand, new CatalogueText("StoryDialog_UnknownCommand", word.Text));
    }

    // Playback takes the chapter at list position n when it is numbered n, else the last one numbered n.
    private static IEnumerable<StoryDialogParseProblem> NeverPlayed(
        List<(int Index, StoryDialogToken Header, List<StoryDialogCommand> Commands)> chapters)
    {
        foreach (var group in chapters.Select((c, position) => (c, position)).GroupBy(x => x.c.Index)
                     .Where(g => g.Count() > 1))
        {
            var n = group.Key;
            var played = n >= 0 && n < chapters.Count && chapters[n].Index == n ? n : group.Last().position;
            foreach (var (chapter, position) in group)
            {
                if (position == played) continue;
                yield return Problem(StoryDialogProblemKind.ChapterNeverPlayed, chapter.Header,
                    new CatalogueText("StoryDialog_ChapterNeverPlayed", n, chapters[played].Header.Line + 1));
            }
        }
    }

    private static StoryDialogParseProblem Problem((StoryDialogProblemKind Kind, CatalogueText Message) found,
        StoryDialogToken at)
    {
        return Problem(found.Kind, at, found.Message);
    }

    private static StoryDialogParseProblem Problem(StoryDialogProblemKind kind, StoryDialogToken at,
        CatalogueText message)
    {
        return new StoryDialogParseProblem(kind, at.Line, at.Column, at.Column + at.Text.Length, message);
    }

    /// <summary>The number the C library's <c>atoi</c> reads from <paramref name="word" />: a sign, then digits.</summary>
    public static int Atoi(string word)
    {
        var i = 0;
        while (i < word.Length && word[i] is ' ' or '\t' or '\n' or '\v' or '\f' or '\r') i++;
        var negative = false;
        if (i < word.Length && word[i] is '+' or '-') negative = word[i++] == '-';
        long value = 0;
        while (i < word.Length && word[i] is >= '0' and <= '9')
        {
            value = Math.Min(value * 10 + (word[i++] - '0'), (long)int.MaxValue + 1);
        }

        value = negative ? -value : value;
        return (int)Math.Clamp(value, int.MinValue, int.MaxValue);
    }

    /// <summary>The C library's <c>strtok</c> over the script, keeping where each word starts.</summary>
    private sealed class WordReader(string text)
    {
        private readonly List<int> _lineStarts = LineStarts(text);
        private int _pos;

        public StoryDialogToken? Next(string delimiters)
        {
            while (_pos < text.Length && delimiters.Contains(text[_pos])) _pos++;
            if (_pos >= text.Length) return null;

            var start = _pos;
            while (_pos < text.Length && !delimiters.Contains(text[_pos])) _pos++;
            var word = text[start.._pos];
            if (_pos < text.Length) _pos++; // strtok ends the word on its delimiter and resumes after it

            var line = _lineStarts.BinarySearch(start);
            if (line < 0) line = ~line - 1;
            return new StoryDialogToken(word, line, start - _lineStarts[line]);
        }

        /// <summary>Moves past the end of the current line, unless the last word already ended there.</summary>
        public void SkipRestOfLine()
        {
            if (_pos > 0 && text[_pos - 1] is '\n' or '\r') return;
            while (_pos < text.Length && text[_pos] != '\n') _pos++;
        }

        private static List<int> LineStarts(string text)
        {
            var starts = new List<int> { 0 };
            for (var i = 0; i < text.Length; i++)
                if (text[i] == '\n')
                    starts.Add(i + 1);
            return starts;
        }
    }
}
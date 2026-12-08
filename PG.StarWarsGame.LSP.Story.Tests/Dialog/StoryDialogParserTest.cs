// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Story.Dialog;

namespace PG.StarWarsGame.LSP.Story.Tests.Dialog;

/// <summary>
///     The script as the game reads it (FoC x64, measured): one stream of words split at space, tab, CR,
///     LF and ']', keywords in any letter case, arguments taken from the words that follow wherever they
///     stand, and a '#' word skipping to the end of its line with a second strtok.
/// </summary>
public sealed class StoryDialogParserTest
{
    private static StoryDialogDocument Parse(string text)
    {
        return StoryDialogParser.Parse(text);
    }

    private static string Text(StoryDialogParseProblem problem)
    {
        return ResxMessageCatalog.Server("en").Format(problem.Message);
    }

    [Fact]
    public void Parse_VanillaShapedFile_YieldsChaptersAndCommands()
    {
        var doc = Parse("""
                        [CHAPTER 0]

                        # Initial dialog box display
                        TITLE TEXT_STORY_TRANSMISSION_17
                        TEXTCOLOR 255 255 255 255
                        TEXT TEXT_STORY_TANI_00

                        WAIT 100

                        [CHAPTER 1]
                        SFX Button_Press
                        """);

        Assert.Empty(doc.Problems);
        Assert.Equal(2, doc.Chapters.Count);

        var chapter0 = doc.Chapters[0];
        Assert.Equal(0, chapter0.Index);
        Assert.Equal(0, chapter0.HeaderLine);
        Assert.Equal(["TITLE", "TEXTCOLOR", "TEXT", "WAIT"], chapter0.Commands.Select(c => c.Name));
        Assert.Equal(["255", "255", "255", "255"], chapter0.Commands[1].Args.Select(a => a.Text));

        var sfx = Assert.Single(doc.Chapters[1].Commands);
        Assert.Equal(["Button_Press"], sfx.Args.Select(a => a.Text));
    }

    // The game has no two-word command: WAIT reads SPEECH as its argument, and atoi makes it 0.
    [Fact]
    public void Parse_WaitSpeechInTwoWords_IsWaitWithTheArgumentSpeech()
    {
        var cmd = Assert.Single(Parse("[CHAPTER 0]\nWAIT SPEECH").Chapters[0].Commands);

        Assert.Equal("WAIT", cmd.Name);
        Assert.Equal(["SPEECH"], cmd.Args.Select(a => a.Text));
    }

    [Fact]
    public void Parse_WaitSpeechInOneWord_IsTheCommandWithoutArguments()
    {
        var cmd = Assert.Single(Parse("[CHAPTER 0]\nWAIT_SPEECH").Chapters[0].Commands);

        Assert.Equal("WAIT_SPEECH", cmd.Name);
        Assert.Empty(cmd.Args);
    }

    [Fact]
    public void Parse_CommandsAndArgs_CarryTheirPositions()
    {
        var cmd = Assert.Single(Parse("[CHAPTER 0]\n  TEXT TEXT_KEY_A").Chapters[0].Commands);

        Assert.Equal(1, cmd.Line);
        Assert.Equal(2, cmd.Column);
        var arg = Assert.Single(cmd.Args);
        Assert.Equal(1, arg.Line);
        Assert.Equal("  TEXT ".Length, arg.Column);
    }

    [Fact]
    public void Parse_Keywords_MatchInAnyLetterCase()
    {
        var doc = Parse("[chapter 2]\ntext TEXT_KEY\nWait_Speech");

        Assert.Equal(2, doc.Chapters[0].Index);
        Assert.Equal(["TEXT", "WAIT_SPEECH"], doc.Chapters[0].Commands.Select(c => c.Name));
        Assert.Equal("text", doc.Chapters[0].Commands[0].RawName);
    }

    // ']' only ends a word: the header needs none, and spaces before the number or the bracket are fine.
    [Theory]
    [InlineData("[CHAPTER 3")]
    [InlineData("[CHAPTER   3   ]")]
    [InlineData("[CHAPTER\t3]")]
    public void Parse_ChapterHeader_IsTheKeywordAndTheNextWord(string header)
    {
        var doc = Parse(header + "\nWAIT 1");

        Assert.Empty(doc.Problems);
        Assert.Equal(3, Assert.Single(doc.Chapters).Index);
    }

    [Theory]
    [InlineData("[ CHAPTER 0]", "[")]
    [InlineData("[CHAPTER0]", "[CHAPTER0")]
    [InlineData("[FOO]", "[FOO")]
    public void Parse_ABracketWordThatIsNoKeyword_DropsTheScript(string header, string word)
    {
        var problem = Assert.Single(Parse(header + "\n").Problems);

        Assert.Equal(StoryDialogProblemKind.NotAChapterHeader, problem.Kind);
        Assert.Equal(0, problem.Line);
        Assert.Equal(word.Length, problem.EndColumn - problem.Column);
        Assert.Contains($"'{word}'", Text(problem));
        Assert.Contains("drops the whole script", Text(problem));
    }

    [Theory]
    [InlineData("[CHAPTER x]", 0)]
    [InlineData("[CHAPTER 3x]", 3)]
    public void Parse_AChapterNumberThatIsNoPlainInteger_ReadsAsAtoiReadsIt(string header, int index)
    {
        var doc = Parse(header + "\nWAIT 1");

        Assert.Equal(index, Assert.Single(doc.Chapters).Index);
        var problem = Assert.Single(doc.Problems);
        Assert.Equal(StoryDialogProblemKind.ChapterNumberRead, problem.Kind);
        Assert.Contains($"chapter {index}", Text(problem));
    }

    [Fact]
    public void Parse_AnUnknownCommand_DropsTheScript_AndReadingGoesOn()
    {
        var doc = Parse("[CHAPTER 0]\nTEXTCOLOR255 255 255 176\nWAIT 1");

        var problem = Assert.Single(doc.Problems, p => p.Kind == StoryDialogProblemKind.UnknownCommand);
        Assert.Contains("'TEXTCOLOR255'", Text(problem));
        Assert.Contains("WAIT", doc.Chapters[0].Commands.Select(c => c.Name));
    }

    // A word too many is the next command to the game.
    [Fact]
    public void Parse_AWordAfterTheArguments_IsReadAsACommand()
    {
        var problem = Assert.Single(Parse("[CHAPTER 0]\nWAIT 100 200").Problems);

        Assert.Equal(StoryDialogProblemKind.UnknownCommand, problem.Kind);
        Assert.Contains("'200'", Text(problem));
        Assert.Contains("WAIT", Text(problem));
        Assert.Equal("[CHAPTER 0]\nWAIT 100 ".Length - "[CHAPTER 0]\n".Length, problem.Column);
    }

    // A missing argument is the next word, on any line - here the next command.
    [Fact]
    public void Parse_AnArgumentOnALaterLine_IsTakenFromThere()
    {
        var doc = Parse("[CHAPTER 0]\nTEXT\nWAIT 100");

        var text = doc.Chapters[0].Commands[0];
        Assert.Equal(["WAIT"], text.Args.Select(a => a.Text));
        Assert.Contains(doc.Problems, p => p.Kind == StoryDialogProblemKind.ArgumentOnLaterLine && p.Line == 1);
        Assert.Contains(doc.Problems, p => p.Kind == StoryDialogProblemKind.UnknownCommand && p.Line == 2);
    }

    [Fact]
    public void Parse_TextColour_TakesAFourthNumberWheneverAWordFollows()
    {
        var doc = Parse("[CHAPTER 0]\nTEXTCOLOR 255 255 255\nWAIT 5");

        Assert.Equal(["255", "255", "255", "WAIT"], doc.Chapters[0].Commands[0].Args.Select(a => a.Text));
        Assert.Contains(doc.Problems, p => p.Kind == StoryDialogProblemKind.ArgumentOnLaterLine);
    }

    [Fact]
    public void Parse_TextColour_WithThreeNumbersAtTheEndOfTheFile_IsComplete()
    {
        var doc = Parse("[CHAPTER 0]\nTEXTCOLOR 255 255 255");

        Assert.Empty(doc.Problems);
        Assert.Equal(3, doc.Chapters[0].Commands[0].Args.Count);
    }

    [Fact]
    public void Parse_AnArgumentTheFileEndsBefore_IsMissing()
    {
        var problem = Assert.Single(Parse("[CHAPTER 0]\nTEXT").Problems);

        Assert.Equal(StoryDialogProblemKind.ArgumentMissing, problem.Kind);
        Assert.Equal(1, problem.Line);
    }

    [Fact]
    public void Parse_CommandBeforeFirstChapter_IsAProblem()
    {
        var doc = Parse("TEXT TEXT_KEY\n[CHAPTER 0]");

        var problem = Assert.Single(doc.Problems);
        Assert.Equal(StoryDialogProblemKind.CommandBeforeChapter, problem.Kind);
        Assert.Equal(0, problem.Line);
        Assert.Empty(doc.Chapters.SelectMany(c => c.Commands));
    }

    // Playback takes the chapter at list position n when it is numbered n, else the last one numbered n.
    [Fact]
    public void Parse_ADuplicateChapter_KeepsBoth_AndTheOneAtItsOwnPositionPlays()
    {
        var doc = Parse("[CHAPTER 0]\nWAIT 1\n[CHAPTER 0]\nWAIT 2");

        Assert.Equal(2, doc.Chapters.Count);
        var problem = Assert.Single(doc.Problems);
        Assert.Equal(StoryDialogProblemKind.ChapterNeverPlayed, problem.Kind);
        Assert.Equal(2, problem.Line);
        Assert.Contains("line 1", Text(problem));
    }

    [Fact]
    public void Parse_ADuplicateChapterNotAtItsOwnPosition_PlaysTheLastOne()
    {
        var doc = Parse("[CHAPTER 5]\nWAIT 1\n[CHAPTER 5]\nWAIT 2");

        var problem = Assert.Single(doc.Problems);
        Assert.Equal(0, problem.Line);
        Assert.Contains("line 3", Text(problem));
    }

    [Fact]
    public void Parse_CommentWithASecondWord_SkipsOnlyItsLine()
    {
        var doc = Parse("[CHAPTER 0]\n\n# a comment TEXT NOT_A_COMMAND\n   \nSFX S");

        Assert.Empty(doc.Problems);
        Assert.Equal(["SFX"], doc.Chapters[0].Commands.Select(c => c.Name));
    }

    [Fact]
    public void Parse_ATrailingComment_IsSkipped()
    {
        var doc = Parse("[CHAPTER 0]\nWAIT 100 # note\nSFX S");

        Assert.Empty(doc.Problems);
        Assert.Equal(["WAIT", "SFX"], doc.Chapters[0].Commands.Select(c => c.Name));
    }

    // The skip reads to the next CR or LF after skipping any first: a one-word comment takes the next line.
    [Theory]
    [InlineData("#note\n")]
    [InlineData("#\n")]
    [InlineData("#note \n")]
    [InlineData("#note\r\n\r\n")]
    public void Parse_AOneWordComment_SkipsTheNextLine(string comment)
    {
        var doc = Parse("[CHAPTER 0]\n" + comment + "SFX S\nWAIT 1");

        Assert.Equal(["WAIT"], doc.Chapters[0].Commands.Select(c => c.Name));
        var problem = Assert.Single(doc.Problems);
        Assert.Equal(StoryDialogProblemKind.CommentSwallowsLine, problem.Kind);
        Assert.Contains("line 2", Text(problem));
        Assert.Equal("SFX S".Length, problem.EndColumn - problem.Column);
    }

    [Fact]
    public void Parse_AOneWordCommentBeforeAnotherComment_IsNothingToReport()
    {
        var doc = Parse("[CHAPTER 0]\n#####\n# heading\nSFX S");

        Assert.Empty(doc.Problems);
        Assert.Equal(["SFX"], doc.Chapters[0].Commands.Select(c => c.Name));
    }

    [Fact]
    public void Parse_AHashInArgumentPosition_IsTheArgument()
    {
        var cmd = Assert.Single(Parse("[CHAPTER 0]\nTEXT #KEY").Chapters[0].Commands);

        Assert.Equal(["#KEY"], cmd.Args.Select(a => a.Text));
    }

    [Fact]
    public void HasChapter_ReflectsDefinedIndices()
    {
        var doc = Parse("[CHAPTER 0]\n[CHAPTER 2]");

        Assert.True(doc.HasChapter(0));
        Assert.False(doc.HasChapter(1));
        Assert.True(doc.HasChapter(2));
    }

    [Fact]
    public void Parse_CarriageReturns_DoNotLeakIntoWords()
    {
        var cmd = Assert.Single(Parse("[CHAPTER 0]\r\nTEXT TEXT_KEY\r\n").Chapters[0].Commands);

        Assert.Equal("TEXT", cmd.Name);
        Assert.Equal("TEXT_KEY", cmd.Args[0].Text);
    }

    [Theory]
    [InlineData("12", 12)]
    [InlineData("-3", -3)]
    [InlineData("+7x", 7)]
    [InlineData("SPEECH", 0)]
    [InlineData("99999999999", int.MaxValue)]
    public void Atoi_ReadsASignAndDigits(string word, int value)
    {
        Assert.Equal(value, StoryDialogParser.Atoi(word));
    }
}

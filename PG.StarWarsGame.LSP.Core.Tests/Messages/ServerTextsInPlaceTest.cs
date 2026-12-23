// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.RegularExpressions;

namespace PG.StarWarsGame.LSP.Core.Tests.Messages;

/// <summary>
///     The server's texts come from <c>ServerMessages.resx</c>, so a text written in place at a sink
///     a reader sees is one no translation reaches and no text rule checks. This finds them: a
///     diagnostic's or an action's message, title or reason set from a literal, a notification shown
///     from one, a refusal returned or thrown with one, a progress stage reported with one, a sentence
///     returned or handed to a constructor. A single word counts at a property and a progress stage,
///     where a status such as <c>Ready</c> is written.
/// </summary>
/// <remarks>
///     Text that is file CONTENT rather than interface - written into a project file a person may
///     later read, where a locale would make the file differ between machines - is marked with a
///     <c>// file content, not UI</c> comment on the line before, and passes. So does text only the log
///     receives, marked <c>// l10n-exempt: &lt;why&gt;</c>. An exception's message is the developer's and
///     is not checked.
/// </remarks>
public sealed partial class ServerTextsInPlaceTest
{
    private const string FileContentMarker = "// file content, not UI";
    private const string ExemptMarker = "// l10n-exempt:";

    /// <summary>A literal with words, as a C# regular or interpolated string starts it.</summary>
    private const string Literal = """\$?"[^"\n]*[A-Za-z]{2,}[ :][A-Za-z]""";

    /// <summary>A sentence: words with a space between them, which a URI or a key never has.</summary>
    private const string Sentence = """\$?"[^"\n]*[A-Za-z]{2,} [A-Za-z]""";

    /// <summary>One capitalised word, alone or leading a value: <c>"Ready"</c>, <c>"Dependency - "</c>.</summary>
    private const string Word = @"\$?""[A-Z][a-z]+(\.\.\.|: | - )?""";

    private const string Property =
        @"\b(Message|Title|Reason|Error|FixTitle|Tooltip|Label)\s*[:=]\s*(" + Literal + "|" + Word + ")";

    private const string Notification = @"\.Show(Error|Warning|Info|Information)\(\s*" + Literal;
    private const string Result = @"new XmlDiagnosticResult\([^,;]+,\s*" + Literal;
    private const string Refusal = @"\b(Fail|Failed|Failure|Refused)\(\s*(null,\s*)?" + Literal;
    private const string Thrown = @"throw new (LuaDebugAdapterException|ModProjectLoadException)\(\s*" + Literal;
    private const string Progress = @"\.Report\(\s*(" + Literal + "|" + Word + ")";
    private const string Returned = @"\breturn\s+" + Sentence;

    /// <summary>A sentence handed to a constructor after its first argument, an exception's excepted.</summary>
    private const string Constructed = @"\bnew\s+(?!\w*Exception\b)[A-Z]\w*\((?:[^;()]|\([^;()]*\))*?,\s*" + Literal;

    private const string Sink = Property + "|" + Notification + "|" + Result + "|" + Refusal + "|" + Thrown + "|" +
                                Progress + "|" + Returned + "|" + Constructed;

    [GeneratedRegex(Sink)]
    private static partial Regex TextAtSink();

    private static string RepositoryRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !dir.EnumerateFiles("*.slnx").Any())
            dir = dir.Parent;
        return dir?.FullName ?? throw new InvalidOperationException("No solution above the test binaries.");
    }

    private static IEnumerable<string> ServerSources(string root)
    {
        return Directory.EnumerateDirectories(root, "PG.StarWarsGame.LSP.*")
            .Where(d => !d.EndsWith(".Tests") && !d.Contains("Client") && !d.Contains("BaselineBuilder"))
            .SelectMany(d => Directory.EnumerateFiles(d, "*.cs", SearchOption.AllDirectories))
            .Where(f => !f.Contains($"{Path.DirectorySeparatorChar}obj{Path.DirectorySeparatorChar}")
                        && !f.Contains($"{Path.DirectorySeparatorChar}bin{Path.DirectorySeparatorChar}"));
    }

    /// <summary>Each text at a sink in one file, as <c>file:line code</c>, unless it is marked exempt.</summary>
    private static IEnumerable<string> TextsInPlace(string root, string file)
    {
        var text = File.ReadAllText(file);
        var lines = text.Split('\n');
        return TextAtSink().Matches(text)
            .Select(match => text[..match.Index].Count(c => c == '\n'))
            .Where(line => !lines[line].TrimStart().StartsWith("//", StringComparison.Ordinal))
            .Where(line => line == 0 || !(lines[line - 1].Contains(FileContentMarker, StringComparison.Ordinal)
                                          || lines[line - 1].Contains(ExemptMarker, StringComparison.Ordinal)))
            .Select(line => $"{Path.GetRelativePath(root, file)}:{line + 1} {lines[line].Trim()}");
    }

    [Fact]
    public void NoTextAReaderSeesIsWrittenInPlace()
    {
        var root = RepositoryRoot();
        Assert.Empty(ServerSources(root).SelectMany(file => TextsInPlace(root, file)));
    }
}
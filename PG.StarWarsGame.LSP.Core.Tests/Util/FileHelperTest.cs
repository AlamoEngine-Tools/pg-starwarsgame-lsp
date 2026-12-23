// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using OmniSharp.Extensions.LanguageServer.Protocol;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Core.Tests.Util;

public sealed class FileHelperTest
{
    private static IFileHelper Build()
    {
        return new FileHelper(new MockFileSystem());
    }

    // ── PathToFileUri ─────────────────────────────────────────────────────────

    [Fact]
    public void PathToFileUri_WindowsBackslash_UnifiesSeparatorsAndKeepsCase()
    {
        var sut = Build();
        Assert.Equal("file:///C:/game/data/file.xml", sut.PathToFileUri(@"C:\game\data\file.xml"));
    }

    [Fact]
    // The case in the value is the file's real name, and it is the only copy of it we have: a
    // lowercased URI cannot be opened on a case-sensitive filesystem. Sameness is decided by
    // DocumentUris, not by flattening the data.
    public void PathToFileUri_WindowsForwardSlash_KeepsTheNameAsGiven()
    {
        var sut = Build();
        Assert.Equal("file:///C:/game/DATA/File.XML", sut.PathToFileUri("C:/game/DATA/File.XML"));
    }

    [Fact]
    public void PathToFileUri_UnixAbsolutePath_ReturnsFileUri()
    {
        var sut = Build();
        Assert.Equal("file:///home/user/file.xml", sut.PathToFileUri("/home/user/file.xml"));
    }

    [Fact]
    public void PathToFileUri_AlreadyLowercase_IsIdempotent()
    {
        var sut = Build();
        var input = "c:/game/file.xml";
        Assert.Equal("file:///c:/game/file.xml", sut.PathToFileUri(input));
    }

    // ── NormalizeUri ──────────────────────────────────────────────────────────

    [Fact]
    public void NormalizeUri_FileTripleSlashMixedCase_KeepsTheCase()
    {
        var sut = Build();
        Assert.Equal("file:///C:/game/File.xml", sut.NormalizeUri("file:///C:/game/File.xml"));
    }

    // ...and two spellings of one file are still one document, because that is now the comparer's
    // job rather than a property of the string.
    [Fact]
    public void NormalizeUri_DifferingOnlyInCase_AreTheSameDocument()
    {
        var sut = Build();

        Assert.True(DocumentUris.Same(
            sut.NormalizeUri("file:///C:/game/File.xml"), sut.NormalizeUri("file:///c:/GAME/file.XML")));
        Assert.NotEqual(
            sut.NormalizeUri("file:///C:/game/File.xml"), sut.NormalizeUri("file:///c:/GAME/file.XML"));
    }

    [Fact]
    public void NormalizeUri_AlreadyCanonical_IsIdempotent()
    {
        var sut = Build();
        Assert.Equal("file:///c:/game/file.xml", sut.NormalizeUri("file:///c:/game/file.xml"));
    }

    [Fact]
    public void NormalizeUri_BareWindowsPath_ConvertsToFileUri()
    {
        var sut = Build();
        Assert.Equal("file:///c:/game/file.xml", sut.NormalizeUri("c:/game/file.xml"));
    }

    [Fact]
    public void NormalizeUri_UnixFileUri_IsUnchanged()
    {
        var sut = Build();
        Assert.Equal("file:///home/user/file.xml", sut.NormalizeUri("file:///home/user/file.xml"));
    }

    [Fact]
    public void NormalizeUri_FileDoubleSlash_NormalizesToTripleSlash()
    {
        // Some tools emit file:// (double-slash) without the authority; we normalise it
        // to the canonical file:/// (triple-slash) form.
        var sut = Build();
        Assert.Equal("file:///c:/game/file.xml", sut.NormalizeUri("file://c:/game/file.xml"));
    }

    [Fact]
    public void NormalizeUri_ShortTestUri_PreservesRelativeForm()
    {
        var sut = Build();
        Assert.Equal("file:///test.xml", sut.NormalizeUri("file:///test.xml"));
    }

    [Fact]
    public void NormalizeUri_PercentEncodedDriveLetter_DecodesBeforeNormalising()
    {
        // VS Code on Windows sometimes sends file:///c%3A/... (colon percent-encoded).
        // NormalizeUri must decode it so index lookups match filesystem-derived URIs.
        var sut = Build();
        Assert.Equal("file:///c:/game/file.xml", sut.NormalizeUri("file:///c%3A/game/file.xml"));
    }

    [Fact]
    public void NormalizeUri_PercentEncodedSpacesInPath_DecodesBeforeNormalising()
    {
        var sut = Build();
        Assert.Equal(
            "file:///c:/Program Files (x86)/Steam/game.xml",
            sut.NormalizeUri("file:///c%3A/Program%20Files%20%28x86%29/Steam/game.xml"));
    }

    // ── UrisEqual ─────────────────────────────────────────────────────────────

    [Fact]
    public void UrisEqual_SameUriDifferentCase_ReturnsTrue()
    {
        var sut = Build();
        Assert.True(sut.UrisEqual("file:///C:/Game/File.xml", "file:///c:/game/file.xml"));
    }

    [Fact]
    public void UrisEqual_PathVsUri_ReturnsTrue()
    {
        var sut = Build();
        Assert.True(sut.UrisEqual(@"C:\game\file.xml", "file:///c:/game/file.xml"));
    }

    [Fact]
    public void UrisEqual_DifferentFiles_ReturnsFalse()
    {
        var sut = Build();
        Assert.False(sut.UrisEqual("file:///c:/a.xml", "file:///c:/b.xml"));
    }

    [Fact]
    public void UrisEqual_SameUriSameCase_ReturnsTrue()
    {
        var sut = Build();
        Assert.True(sut.UrisEqual("file:///c:/game/file.xml", "file:///c:/game/file.xml"));
    }

    // ── FileUriToPath ─────────────────────────────────────────────────────────

    [Fact]
    public void FileUriToPath_WindowsFileUri_ReturnsLocalPath()
    {
        var sut = Build();
        var result = sut.FileUriToPath("file:///c:/game/data/file.xml");
        Assert.Equal(@"c:\game\data\file.xml", result, StringComparer.OrdinalIgnoreCase);
    }

    [Fact]
    public void FileUriToPath_MixedCaseFileUri_NormalizesAndReturnsPath()
    {
        var sut = Build();
        var result = sut.FileUriToPath("file:///C:/Game/File.xml");
        Assert.Equal(@"c:\game\file.xml", result, StringComparer.OrdinalIgnoreCase);
    }

    [Fact]
    public void FileUriToPath_NonFileUri_ReturnsNull()
    {
        var sut = Build();
        Assert.Null(sut.FileUriToPath("https://example.com/file.xml"));
    }

    [Fact]
    public void FileUriToPath_EmptyString_ReturnsNull()
    {
        var sut = Build();
        Assert.Null(sut.FileUriToPath(""));
    }

    // ── a name an address reads as its own ───────────────────────────────────
    // %, # and ? are an escape, a fragment and a query to whoever reads an address. A folder can be
    // named with all three, so the address keeps them encoded and every reader sees the same file.
    // Measured end to end before: a mod below a folder named #wip had its problems published on an
    // address cut at the #.

    [Theory]
    [InlineData(@"C:\Mods\#wip\a.xml", "file:///C:/Mods/%23wip/a.xml")]
    [InlineData(@"C:\Mods\100%\a.xml", "file:///C:/Mods/100%25/a.xml")]
    [InlineData(@"C:\Mods\a%41.xml", "file:///C:/Mods/a%2541.xml")]
    [InlineData("/home/u/what?/a.xml", "file:///home/u/what%3F/a.xml")]
    [InlineData(@"C:\My Mods\a+b (1)\a.xml", "file:///C:/My Mods/a+b (1)/a.xml")]
    public void PathToFileUri_KeepsAnEscapeAFragmentAndAQueryEncoded_AndNothingElse(string path, string expected)
    {
        Assert.Equal(expected, Build().PathToFileUri(path));
    }

    [Theory]
    [InlineData(@"C:\Mods\#wip\a.xml")]
    [InlineData(@"C:\Mods\100%\a.xml")]
    [InlineData(@"C:\Mods\a%41.xml")]
    [InlineData(@"C:\Mods\a%2541.xml")]
    [InlineData(@"C:\My Mods\a+b (1)\a.xml")]
    [InlineData(@"\\server\share\Mods\#wip\a.xml")]
    public void NormalizeUri_OfAnAddressItMade_IsThatAddress(string path)
    {
        var sut = Build();
        var once = sut.PathToFileUri(path);

        Assert.Equal(once, sut.NormalizeUri(once));
        Assert.Equal(once, sut.NormalizeUri(sut.NormalizeUri(once)));
        Assert.Equal(once, sut.NormalizeUri(path));
    }

    // What the editor sends for a file and what the server makes from its path are one address.
    [Theory]
    [InlineData("file:///c%3A/Mods/%23wip/a.xml", @"c:\Mods\#wip\a.xml")]
    [InlineData("file:///c%3A/Mods/100%25/a.xml", @"c:\Mods\100%\a.xml")]
    [InlineData("file:///c%3A/Mods/a%2541.xml", @"c:\Mods\a%41.xml")]
    [InlineData("file:///c%3A/My%20Mods/a%2Bb%20%281%29/a.xml", @"c:\My Mods\a+b (1)\a.xml")]
    public void NormalizeUri_OfWhatTheEditorSends_IsTheAddressOfThePath(string fromEditor, string path)
    {
        var sut = Build();

        Assert.Equal(sut.PathToFileUri(path), sut.NormalizeUri(fromEditor));
    }

    // An address written before the three were kept encoded still names its file.
    [Fact]
    public void NormalizeUri_OfAnAddressWithABareHash_EncodesIt()
    {
        Assert.Equal("file:///c:/Mods/%23wip/a.xml", Build().NormalizeUri("file:///c:/Mods/#wip/a.xml"));
    }

    // The property every exit to the protocol rests on: read as an address, ours is the file it names.
    [Theory]
    [InlineData(@"c:\Mods\#wip\a.xml")]
    [InlineData(@"c:\Mods\100%\a.xml")]
    [InlineData(@"c:\Mods\a%41.xml")]
    [InlineData(@"c:\My Mods\a+b (1)\a.xml")]
    [InlineData(@"c:\Mods\plain\a.xml")]
    public void TheProtocol_ReadsAnAddressOfOurs_AsTheFileItNames(string path)
    {
        Assert.SkipUnless(OperatingSystem.IsWindows(), "Drive paths are Windows paths.");
        var sut = Build();

        var read = DocumentUri.From(sut.PathToFileUri(path));

        Assert.Equal(path, read.GetFileSystemPath(), true);
        Assert.Equal(DocumentUri.FromFileSystemPath(path).ToString(), read.ToString(), true);
        Assert.Equal(sut.PathToFileUri(path), sut.NormalizeUri(read.ToString()), true);
    }

    [Theory]
    [InlineData(@"C:\Mods\#wip\a.xml")]
    [InlineData(@"C:\Mods\100%\a%41.xml")]
    [InlineData(@"C:\My Mods\a+b (1)\a.xml")]
    public void FileUriToPath_OfAnAddressItMade_IsThePath(string path)
    {
        Assert.SkipUnless(OperatingSystem.IsWindows(), "Drive paths are Windows paths.");
        var sut = Build();

        Assert.Equal(path, sut.FileUriToPath(sut.PathToFileUri(path)));
    }

    // ── a network share ──────────────────────────────────────────────────────
    // \\server\share is file://server/share, as the editor writes it. Both slashes of the share
    // are what tells it from a folder named server at the root.

    [Theory]
    [InlineData(@"\\server\share\Mods\a.xml")]
    [InlineData("//server/share/Mods/a.xml")]
    public void PathToFileUri_OfAShare_KeepsItsServer(string path)
    {
        Assert.Equal("file://server/share/Mods/a.xml", Build().PathToFileUri(path));
    }

    [Theory]
    [InlineData("file://server/share/Mods/a.xml")]
    [InlineData("file:////server/share/Mods/a.xml")]
    [InlineData("FILE://server/share/Mods/a.xml")]
    public void NormalizeUri_OfAShare_KeepsItsServer(string uri)
    {
        Assert.Equal("file://server/share/Mods/a.xml", Build().NormalizeUri(uri));
    }

    [Fact]
    public void FileUriToPath_OfAShare_IsThePathOfTheShare()
    {
        Assert.SkipUnless(OperatingSystem.IsWindows(), "A share is written with backslashes on Windows.");

        Assert.Equal(@"\\server\share\Mods\a.xml", Build().FileUriToPath("file://server/share/Mods/a.xml"));
    }

    [Fact]
    public void AShareAndAFolderOfItsServersNameAtTheRoot_AreTwoDocuments()
    {
        var sut = Build();

        Assert.False(sut.UrisEqual("//server/share/a.xml", "/server/share/a.xml"));
    }
}
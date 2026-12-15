// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.IO.Abstractions.TestingHelpers;
using Microsoft.Extensions.Logging.Abstractions;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Core.Workspace;
using PG.StarWarsGame.LSP.Server.Story;
using PG.StarWarsGame.LSP.Story.Model;
using PG.StarWarsGame.LSP.Story.Writer;

namespace PG.StarWarsGame.LSP.Server.Tests.Story;

public sealed class WorkingTextSetTest
{
    private const string Uri = "file:///ws/data/xml/story_a.xml";

    /// <summary>
    ///     A document is one document however its address is spelled, as the game sees one file: an edit
    ///     made under one spelling is the text read under the other, and the batch writes the file once.
    /// </summary>
    [Fact]
    public void ADocumentUnderTwoSpellings_IsOneDocument()
    {
        var host = new FakeGameWorkspaceHost();
        host.AddOrUpdate(Uri, "<Story/>", 1);
        var set = new WorkingTextSet(new DocumentTextSource(host, new FileHelper(new MockFileSystem()),
            NullLogger<DocumentTextSource>.Instance));

        set.Apply(Uri, [new StoryTextEdit(new StorySourceRange(0, 0, 0, 0), "<!-- A -->")]);
        set.Apply("file:///ws/Data/XML/Story_A.xml",
            [new StoryTextEdit(new StorySourceRange(0, 0, 0, 0), "<!-- B -->")]);

        var changed = Assert.Single(set.Changed());
        Assert.Equal("<!-- B --><!-- A --><Story/>", changed.Current);
    }
}
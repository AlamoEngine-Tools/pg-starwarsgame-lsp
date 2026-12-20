// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.RegularExpressions;
using OmniSharp.Extensions.LanguageServer.Protocol.Document;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;

namespace PG.StarWarsGame.LSP.E2E.Tests.Protocol;

/// <summary>XML-37's project: a list with comments in it, and definitions written in several shapes.</summary>
public sealed class XmlRenameFixture : ProtocolWorkspaceFixture
{
    protected override string Workspace => @"C:\temp\aet-test-XML-rename";
    protected override string SetupTest => "XML-37";
}

/// <summary>
///     A rename leaves the file as an author renaming by hand would: every live name changed, every comment
///     as it was, the definition included - however its name is written and whatever case the rename
///     starts from.
/// </summary>
[Trait("Category", "E2E")]
public sealed class XmlRenameProtocolTest(XmlRenameFixture fixture) : IClassFixture<XmlRenameFixture>
{
    /// <param name="line">Text that is on the line of the reference the rename starts from, and on no other.</param>
    /// <param name="from">The name renamed, in any case: the rename starts on its last occurrence on that line.</param>
    /// <param name="to">The new name.</param>
    [Theory]
    [InlineData("\t\t\tProbe_Cruiser", "Probe_Cruiser", "Heavy_Cruiser")]
    [InlineData("probe_cruiser", "probe_cruiser", "Heavy_Cruiser")]
    [InlineData("probe_cruiser", "Probe_Frigate", "Heavy_Frigate")]
    public async Task XML_37_ARename_ChangesTheNamesAndNoComment(string line, string from, string to)
    {
        var document = await ProtocolDocument.OpenAsync(fixture,
            ProtocolDocument.Find(fixture.Root!, @"Data\XML\Probe_Units.xml"));
        try
        {
            var at = Array.FindIndex(document.Lines, l => l.Contains(line, StringComparison.Ordinal));
            var column = document.Lines[at].LastIndexOf(from, StringComparison.OrdinalIgnoreCase);
            var edit = await fixture.Client.RequestRename(new RenameParams
            {
                TextDocument = new TextDocumentIdentifier { Uri = document.Uri },
                Position = new Position(at, column + 1),
                NewName = to
            }, TestContext.Current.CancellationToken);

            var edits = edit?.Changes is { } changes
                ? changes.SelectMany(c => c.Value)
                : edit!.DocumentChanges!.SelectMany(c => c.TextDocumentEdit!.Edits);
            var byHand = Regex.Replace(document.Text, $@"<!--.*?-->|\b{from}\b",
                m => m.Value.StartsWith("<!--", StringComparison.Ordinal) ? m.Value : to,
                RegexOptions.Singleline | RegexOptions.IgnoreCase);
            Assert.Equal(byHand, ProtocolDocument.Apply(document.Text, edits));
        }
        finally
        {
            document.Close();
        }
    }
}
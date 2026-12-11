// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Collections.Immutable;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Localisation;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Story.Dialog;
using PG.StarWarsGame.LSP.Story.Dialog.Handlers;

namespace PG.StarWarsGame.LSP.Story.Tests.Dialog;

public sealed class DialogValidationTest
{
    private const string Uri = "file:///dialog_test.txt";

    private static readonly ISchemaProvider Schema = new SchemaProviderBuilder().WithEnums(new EnumDefinition
    {
        Name = "StoryDialogCommand",
        Values =
        [
            Command("TEXT", parameters: Param(0, XmlValueType.NameReference, ReferenceKind.LocalisationKey)),
            Command("TEXTCOLOR", parameters:
            [
                Param(0, XmlValueType.UInt), Param(1, XmlValueType.UInt),
                Param(2, XmlValueType.UInt), Param(3, XmlValueType.UInt)
            ]),
            Command("DIALOG", parameters: Param(0, XmlValueType.NameReference, ReferenceKind.XmlObject, "SpeechEvent")),
            Command("WAIT", parameters: Param(0, XmlValueType.UInt)),
            Command("PAUSE", parameters: Param(0, XmlValueType.Boolean)),
            Command("WAIT_SPEECH"),
            Command("CLEARTEXT", true)
        ]
    }).Build();

    // ── Fixture: a hand-built StoryDialogCommand schema slice ────────────────

    private static EnumValueDefinition Command(string name, bool untested = false,
        params ParamDefinition[] parameters)
    {
        return new EnumValueDefinition
        {
            Name = name,
            Notes = untested ? [new SchemaNote(SchemaNoteKind.Untested, new Dictionary<string, string>())] : [],
            Params = parameters.Length > 0 ? parameters : null
        };
    }

    private static ParamDefinition Param(int position, XmlValueType type,
        ReferenceKind referenceKind = ReferenceKind.None, string? objectType = null)
    {
        return new ParamDefinition
        {
            Position = position,
            ValueType = type,
            ReferenceKind = referenceKind,
            ObjectType = objectType is null ? null : new GameObjectTypeDefinition { TypeName = objectType }
        };
    }

    private static IReadOnlyList<DialogDiagnostic> Validate(string text, GameIndex? index = null)
    {
        var doc = StoryDialogParser.Parse("[CHAPTER 0]\n" + text);
        var facts = new DialogFactProducer(Schema).Produce(doc, Uri);
        var registry = new DialogDiagnosticsHandlerRegistry(
        [
            new DialogArgValueHandler(),
            new UntestedDialogCommandHandler(),
            new DialogArgReferenceHandler()
        ]);
        return doc.Problems.Select(DialogDiagnosticsPublisher.ToDiagnostic)
            .Concat(facts.SelectMany(f => registry.Dispatch(f, index ?? GameIndex.Empty))).ToList();
    }

    private static GameIndex IndexWith(string[] localisationKeys, params GameSymbol[] symbols)
    {
        var defs = symbols
            .GroupBy(s => s.Id, StringComparer.OrdinalIgnoreCase)
            .ToImmutableDictionary(g => g.Key, g => g.ToImmutableArray(), StringComparer.OrdinalIgnoreCase);
        return GameIndex.Empty with
        {
            WorkspaceDefinitions = defs,
            Localisation = new StubLocalisationIndex(localisationKeys)
        };
    }

    private static GameSymbol Symbol(string id, string typeName)
    {
        return new GameSymbol(id, GameSymbolKind.XmlObject, typeName, new FileOrigin("file:///x.xml", 0, null), null);
    }

    // ── Unknown command ──────────────────────────────────────────────────────

    private static string Text(DialogDiagnostic diagnostic)
    {
        return ResxMessageCatalog.Server("en").Format(diagnostic.Message);
    }

    [Fact]
    public void UnknownCommand_IsAnErrorThatDropsTheScript()
    {
        // Real vanilla typo: "TEXTCOLOR255 255 255 176" in Dialog_tutorial_07.txt.
        var diag = Assert.Single(Validate("TEXTCOLOR255 255 255 176"));

        Assert.Equal(DiagnosticIds.DialogUnknownCommand, diag.Id);
        Assert.Equal(DiagnosticLevel.Error, diag.Severity);
        Assert.Contains("TEXTCOLOR255", Text(diag));
        Assert.Contains("drops the whole script", Text(diag));
        Assert.Equal(1, diag.Line);
        Assert.Equal(0, diag.Column);
        Assert.Equal("TEXTCOLOR255".Length, diag.EndColumn);
    }

    [Fact]
    public void KnownCommand_WithValidArgs_ProducesNothing()
    {
        Assert.Empty(Validate("TEXTCOLOR 255 255 255 176\nWAIT 100"));
    }

    [Fact]
    public void ABracketWordThatIsNoKeyword_IsAParseError()
    {
        var diag = Assert.Single(StoryDialogParser.Parse("[ CHAPTER 0]").Problems
            .Select(DialogDiagnosticsPublisher.ToDiagnostic));

        Assert.Equal(DiagnosticIds.DialogParseError, diag.Id);
        Assert.Equal(DiagnosticLevel.Error, diag.Severity);
    }

    // ── Arity ────────────────────────────────────────────────────────────────

    // The game takes the next word wherever it is; the word after that is then read as a command.
    [Fact]
    public void AnArgumentFromALaterLine_IsAWarning_AndTheNextWordAnUnknownCommand()
    {
        var diags = Validate("TEXTCOLOR 255 255 176\nWAIT 100");

        var arity = Assert.Single(diags, d => d.Id == DiagnosticIds.DialogCommandArity);
        Assert.Equal(DiagnosticLevel.Warning, arity.Severity);
        Assert.Contains("'WAIT'", Text(arity));
        Assert.Contains(diags, d => d.Id == DiagnosticIds.DialogUnknownCommand && d.Line == 2);
    }

    [Fact]
    public void AnArgumentTheFileEndsBefore_IsAnError()
    {
        var diag = Assert.Single(Validate("TEXT"));

        Assert.Equal(DiagnosticIds.DialogCommandArity, diag.Id);
        Assert.Equal(DiagnosticLevel.Error, diag.Severity);
    }

    [Fact]
    public void AWordTooMany_IsReadAsACommand()
    {
        var diag = Assert.Single(Validate("WAIT 500 extra"));

        Assert.Equal(DiagnosticIds.DialogUnknownCommand, diag.Id);
        Assert.Contains("WAIT", Text(diag));
        Assert.Equal("WAIT 500 ".Length, diag.Column);
        Assert.Equal("WAIT 500 extra".Length, diag.EndColumn);
    }

    // ── Argument values: what atoi reads ─────────────────────────────────────

    [Fact]
    public void ANumberThatIsNoNumber_IsAWarningNamingWhatTheGameReads()
    {
        var diag = Assert.Single(Validate("WAIT soon"));

        Assert.Equal(DiagnosticIds.DialogArgValue, diag.Id);
        Assert.Equal(DiagnosticLevel.Warning, diag.Severity);
        Assert.Contains("'soon'", Text(diag));
        Assert.Contains("as 0", Text(diag));
        Assert.Equal("WAIT ".Length, diag.Column);
        Assert.Equal("WAIT soon".Length, diag.EndColumn);
    }

    // The shipped scripts' "WAIT SPEECH": WAIT with the argument 0, which does not wait.
    [Fact]
    public void WaitSpeechInTwoWords_ReadsAsWaitZero()
    {
        var diag = Assert.Single(Validate("WAIT SPEECH"));

        Assert.Contains("'SPEECH'", Text(diag));
        Assert.Contains("as 0", Text(diag));
    }

    [Fact]
    public void NegativeUIntArgument_IsReported()
    {
        Assert.Single(Validate("WAIT -5"));
    }

    [Theory]
    [InlineData("PAUSE 1")]
    [InlineData("PAUSE 0")]
    public void PauseWithZeroOrOne_ProducesNothing(string line)
    {
        Assert.Empty(Validate(line));
    }

    // A switch is on when the lowest byte of the number is not zero.
    [Theory]
    [InlineData("PAUSE 2", "as 1")]
    [InlineData("PAUSE 256", "as 0")]
    [InlineData("PAUSE yes", "as 0")]
    public void PauseWithOtherValue_NamesWhatTheGameReads(string line, string reads)
    {
        var diag = Assert.Single(Validate(line));

        Assert.Equal(DiagnosticLevel.Warning, diag.Severity);
        Assert.Contains(reads, Text(diag));
    }

    // ── Untested commands ────────────────────────────────────────────────────

    [Fact]
    public void UntestedCommand_ProducesWarning()
    {
        var diag = Assert.Single(Validate("CLEARTEXT"));
        Assert.Equal(DiagnosticLevel.Warning, diag.Severity);
        Assert.Contains("untested", ResxMessageCatalog.Server("en").Format(diag.Message),
            StringComparison.OrdinalIgnoreCase);
    }

    // ── References ───────────────────────────────────────────────────────────

    // A dialog script names its texts, speech events, movies and sound events as XML and Lua do, so a
    // name that is missing there is the same finding, under the same id and in the same words.

    [Fact]
    public void LocalisationKeyArgument_Missing_IsTheXmlSidesFinding()
    {
        var diags = Validate("TEXT TEXT_MISSING", IndexWith(["TEXT_PRESENT"]));

        var diag = Assert.Single(diags);
        Assert.Equal(DiagnosticIds.LocalisationKeyExistence, diag.Id);
        Assert.Equal(DiagnosticLevel.Warning, diag.Severity);
        Assert.Equal(ResxMessageCatalog.Server("en").Format("LocalisationKeyHandlerBase_LocalisationKeyWasNotFound",
            "TEXT_MISSING"), ResxMessageCatalog.Server("en").Format(diag.Message));
    }

    [Fact]
    public void LocalisationKeyArgument_Present_ProducesNothing()
    {
        Assert.Empty(Validate("TEXT TEXT_PRESENT", IndexWith(["TEXT_PRESENT"])));
    }

    [Fact]
    public void ObjectReferenceArgument_Unresolved_IsAnUnresolvedReference()
    {
        var diags = Validate("DIALOG TAR_MISSING", IndexWith([]));

        var diag = Assert.Single(diags);
        Assert.Equal(DiagnosticIds.UnresolvedReference, diag.Id);
        Assert.Equal(DiagnosticLevel.Error, diag.Severity);
        Assert.Contains("TAR_MISSING", ResxMessageCatalog.Server("en").Format(diag.Message));
    }

    // The command declares the type; a sound event where a speech event belongs is no speech event.
    [Fact]
    public void ObjectReferenceArgument_OfAnotherType_IsATypeMismatch()
    {
        var index = IndexWith([], Symbol("TAR_EVENT_00", "SFXEvent"), Symbol("TAR_SPEECH", "SpeechEvent"));

        var diag = Assert.Single(Validate("DIALOG TAR_EVENT_00", index));

        Assert.Equal(DiagnosticIds.TypeMismatch, diag.Id);
        Assert.Contains("SpeechEvent", ResxMessageCatalog.Server("en").Format(diag.Message));
        Assert.Contains("SFXEvent", ResxMessageCatalog.Server("en").Format(diag.Message));
    }

    // With no speech event indexed at all, the tool cannot say the name is missing.
    [Fact]
    public void ObjectReferenceArgument_OfATypeNothingIndexes_IsNotJudged()
    {
        var index = IndexWith([], Symbol("SOME_SOUND", "SFXEvent"));

        var diag = Assert.Single(Validate("DIALOG TAR_MISSING", index));

        Assert.Equal(DiagnosticIds.ReferenceTypeNotIndexed, diag.Id);
        Assert.Equal(DiagnosticLevel.Information, diag.Severity);
    }

    // Two objects may share a name across types; the one of the declared type is the one meant.
    [Fact]
    public void ObjectReferenceArgument_SharingANameWithAnotherType_ResolvesTheDeclaredType()
    {
        var index = IndexWith([], Symbol("TAR_EVENT_00", "SFXEvent"), Symbol("TAR_EVENT_00", "SpeechEvent"));

        Assert.Empty(Validate("DIALOG TAR_EVENT_00", index));
    }

    [Fact]
    public void ObjectReferenceArgument_Resolved_ProducesNothing()
    {
        var index = IndexWith([], Symbol("TAR_EVENT_00", "SpeechEvent"));

        Assert.Empty(Validate("DIALOG TAR_EVENT_00", index));
    }
}

file sealed class StubLocalisationIndex(IEnumerable<string> keys) : ILocalisationIndex
{
    private readonly HashSet<string> _keys = new(keys, StringComparer.OrdinalIgnoreCase);

    public bool ContainsKey(string key)
    {
        return _keys.Contains(key);
    }

    public IEnumerable<string> Keys => _keys;

    public string? GetValue(string key)
    {
        return null;
    }
}
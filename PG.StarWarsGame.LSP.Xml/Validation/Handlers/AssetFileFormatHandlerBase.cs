// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Assets;
using PG.StarWarsGame.LSP.Core.Diagnostics;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation.Handlers;

/// <summary>
///     Reports an asset name whose extension is none of the file types its kind allows
///     (<see cref="AssetKindRule.AllowedExtensions" />). Each name of a list is checked on its own and
///     marked where it stands, split as the existence check splits it (<see cref="AssetValueNames" />),
///     so a list's trailing comma or unused-slot filler is no name.
/// </summary>
public abstract class AssetFileFormatHandlerBase : XmlDiagnosticsHandler<XmlTagValueFact>
{
    protected abstract ReferenceKind TargetKind { get; }

    /// <summary>The catalogue key of the message, formatted with <see cref="Arguments" />.</summary>
    protected abstract string MessageKey { get; }

    /// <summary>What the message is formatted with: the name and the tag, unless a kind says more.</summary>
    protected virtual object[] Arguments(string name, string tag)
    {
        return [name, tag];
    }

    private IReadOnlyList<string> AllowedExtensions =>
        (AssetKindRules.For(TargetKind) ?? throw new InvalidOperationException($"{TargetKind} names no asset kind."))
        .AllowedExtensions;

    protected sealed override IEnumerable<XmlDiagnosticResult> Handle(XmlTagValueFact fact, DiagnosticsContext ctx)
    {
        if (fact.Tag.ReferenceKind != TargetKind)
            return [];

        // The game reads only an animation override's base name and never loads its .alo;
        // AnimationOverrideHandler owns the tag.
        if (AnimationOverrideTags.IsOverride(fact.Tag.Tag))
            return [];

        var results = new List<XmlDiagnosticResult>();
        foreach (var (name, offset, length) in AssetValueNames.Of(fact.RawValue, fact.Tag.ValueType))
            if (!AllowedExtensions.Any(e => name.EndsWith(e, StringComparison.OrdinalIgnoreCase)))
                results.Add(AssetValueNames.AtItem(
                    new XmlDiagnosticResult(ctx.Messages.Format(MessageKey, Arguments(name, fact.Tag.Tag))),
                    fact, offset, length));

        return results;
    }
}

/// <summary>An audio name that is no <c>.wav</c> or <c>.mp3</c>.</summary>
public sealed class AudioFileFormatHandler : AssetFileFormatHandlerBase
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.AudioFileFormat;

    protected override ReferenceKind TargetKind => ReferenceKind.AudioFile;
    protected override string MessageKey => "AudioFileFormat_IsNotAValidAudio";
}

/// <summary>A map name that is no <c>.ted</c>.</summary>
public sealed class MapFileFormatHandler : AssetFileFormatHandlerBase
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.MapFileFormat;

    protected override ReferenceKind TargetKind => ReferenceKind.MapFile;
    protected override string MessageKey => "MapFileFormat_IsNotAValidMap";
}

/// <summary>
///     A model name that is no <c>.alo</c>. The game opens it as written and then the <c>.alo</c> of its stem
///     (<see cref="GameModelName" />), so the message names that file; a warning, since what the name says
///     is not what is loaded.
/// </summary>
public sealed class ModelFileFormatHandler : AssetFileFormatHandlerBase
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.ModelFileFormat;

    protected override ReferenceKind TargetKind => ReferenceKind.ModelFile;
    protected override string MessageKey => "ModelFileFormat_LoadsTheAloOfItsStem";

    protected override object[] Arguments(string name, string tag)
    {
        return [name, tag, GameModelName.Fallback(name)];
    }
}

/// <summary>
///     A texture name that is none of the formats the game's texture lookup records - DDS, TGA and PNG
///     (#420).
/// </summary>
public sealed class TextureFileFormatHandler : AssetFileFormatHandlerBase
{
    /// <inheritdoc />
    public override DiagnosticId? DefaultId => DiagnosticIds.TextureFileFormat;

    protected override ReferenceKind TargetKind => ReferenceKind.TextureFile;
    protected override string MessageKey => "TextureFileFormat_IsNotAValidTexture";
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Assets;

/// <summary>
///     How the game turns the model name an XML tag holds into the file it opens.
/// </summary>
/// <remarks>
///     <para>
///         Measured in the game (FoC x64, 2024 release): a game object's model tag is prefixed with
///         <c>Data\Art\Models\</c> and handed to the model loader. The loader first asks its cache by the
///         name's STEM - the part after the last separator up to its first <c>.</c>, lowercased. On a miss
///         it opens the path exactly as written; when that fails it opens a folder, the stem and
///         <c>.ALO</c>. When that fails too, no model is loaded and nothing is reported.
///         <see cref="Candidates" /> is that rule.
///     </para>
///     <para>
///         The folder of the second open is the folder of the last model the loader opened, not the folder
///         the name was written with. That it is <c>Data\Art\Models\</c> for an XML model is inferred - every
///         model an object names is opened there - so the second candidate is looked up there.
///     </para>
///     <para>
///         Why it matters: the shipped XML names five models with no extension, such as <c>NI_EWOK</c> and
///         <c>p_explosion_small00_dud</c> in <c>Land_Model_Name</c>. Looked up as written they were reported
///         missing and of the wrong file type, while the game opens their <c>.alo</c>.
///     </para>
/// </remarks>
public static class GameModelName
{
    /// <summary>The extension the game falls back to when the name as written does not exist.</summary>
    public const string FallbackExtension = ".alo";

    /// <summary>The game-relative directory a model tag's name is opened in.</summary>
    public const string Directory = "Data/Art/Models/";

    /// <summary>
    ///     The names the game opens for <paramref name="named" />, in order: the name as written, then - unless
    ///     that is the same file - its stem with <c>.alo</c> appended.
    /// </summary>
    public static IReadOnlyList<string> Candidates(string named)
    {
        var fallback = Fallback(named);
        return string.Equals(fallback, named, StringComparison.OrdinalIgnoreCase) ? [named] : [named, fallback];
    }

    /// <summary>
    ///     The game-relative path a model name is opened at: its file name under <see cref="Directory" />.
    ///     A URI or a path written in front of the name is dropped, whichever separator it uses.
    /// </summary>
    public static string PathOf(string named)
    {
        var name = named.Trim();
        var cut = name.LastIndexOfAny(['/', '\\']);
        return Directory + (cut < 0 ? name : name[(cut + 1)..]);
    }

    /// <summary>The stem of <paramref name="named" /> with <c>.alo</c>: what the second open looks for.</summary>
    public static string Fallback(string named)
    {
        var name = named.Trim();
        var start = name.LastIndexOfAny(['/', '\\']) + 1;
        var dot = name.IndexOf('.', start);
        return (dot < 0 ? name[start..] : name[start..dot]) + FallbackExtension;
    }
}

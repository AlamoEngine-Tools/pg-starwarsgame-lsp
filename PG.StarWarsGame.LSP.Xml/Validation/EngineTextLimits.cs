// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text;
using PG.StarWarsGame.LSP.Core.Schema;

namespace PG.StarWarsGame.LSP.Xml.Validation;

/// <summary>
///     Fixed buffer sizes the engine copies XML text into, measured on the 64-bit build the game
///     ships with (2024 release).
/// </summary>
/// <remarks>
///     <para>
///         Each was read from the comparison immediately before an unbounded <c>strcpy</c>, not from
///         a struct definition - the instruction is the specification. Each check is exclusive
///         (<c>size() &lt; limit</c>), and each is an <c>assert</c>: present in the debug build it
///         was read on and compiled out of the build players run.
///     </para>
///     <para>
///         These are engine facts, so they live beside the diagnostic that reports them rather than
///         in the schema: they are true of every tag regardless of what the schema says a tag holds.
///         The server describes the game as shipped and has no engine build to choose between, so
///         each is one value, the shipped build's. Of the limits reported, only the value buffer
///         differs from the 2018 build, which had 8,192 bytes.
///     </para>
///     <para>
///         Measured and not reported: a single token of an
///         <see cref="XmlValueType.AbilityModMultiplier" />, <see cref="XmlValueType.AbilityModFlag" />
///         or <see cref="XmlValueType.CombatModType" /> value gets 128 bytes, a token of an
///         <see cref="XmlValueType.AbilitySfxMap" /> 256, and the whole value of an ability-type
///         reference 128. Each is an enum member or a sound event's name, and an object name is
///         capped at <see cref="ObjectName" />, so a token that long names nothing, and the rule
///         for an unknown name says more than a length would. A <c>CombatModType</c> value is the
///         exception: nothing checks it yet.
///     </para>
///     <para>
///         A tag's NAME has a buffer of its own, 256 bytes, which no rule reports: a name that long
///         resolves to no tag at all, so the unknown-tag rule reaches it first and says something more
///         useful.
///     </para>
/// </remarks>
public static class EngineTextLimits
{
    /// <summary>
    ///     A tag's value, copied into a fixed buffer when the engine maps it. Read from the
    ///     comparison that guards the copy.
    /// </summary>
    /// <remarks>
    ///     Applies only to the value types listed in <see cref="CopiedToBuffer" /> - see
    ///     <see cref="ValueIsCopiedToBuffer" />. The 2018 build's buffer was <c>0x2000</c>; a value
    ///     between the two loads in the shipped game.
    /// </remarks>
    public const int TagValue = 0x10000;

    /// <summary>
    ///     An object's name, copied and uppercased by the engine when it hashes the name.
    /// </summary>
    public const int ObjectName = 128;

    /// <summary>
    ///     The fraction of a limit at which it is worth warning, before anything is wrong.
    /// </summary>
    /// <remarks>
    ///     These limits are reached by ACCUMULATION - another hardpoint, another planet, a rename
    ///     from <c>HP01</c> to something readable. By the time the limit is crossed the change that
    ///     crossed it is rarely the change that caused it, so the useful moment to say something is
    ///     while there is still room to act.
    /// </remarks>
    public const double WarnAtFraction = 0.9;

    /// <summary>
    ///     The engine type codes whose case in the engine's tag-value mapper copies the value into
    ///     the value buffer, and which the <see cref="TagValue" /> limit therefore binds.
    /// </summary>
    /// <remarks>
    ///     <para>
    ///         The engine's tag-value mapper is one switch on the type code, so the copy belongs to
    ///         individual CASES and not to the function. Mapping every guarded copy to its case gives
    ///         these codes, every one of them a composite; the codes without it are the scalars and
    ///         single references, read straight out of the node and never copied.
    ///     </para>
    ///     <para>
    ///         Re-read on the 2024 build, the set is the 2018 one plus two new composite codes,
    ///         <c>0x53</c> and <c>0x55</c>. Neither is an <see cref="XmlValueType" />, so no tag the
    ///         schema describes can carry one, and they are left out rather than invented.
    ///     </para>
    ///     <para>
    ///         Kept as CODES rather than as <see cref="XmlValueType" /> names on purpose.
    ///         <c>(int)XmlValueType</c> is the engine type code, so this is the measurement itself
    ///         rather than a transcription of it.
    ///     </para>
    /// </remarks>
    private static readonly HashSet<int> CopiedToBuffer =
    [
        0x0f, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x18, 0x19,
        0x1a, 0x1b, 0x1e, 0x22, 0x23, 0x24, 0x25, 0x26, 0x28, 0x29,
        0x2a, 0x2b, 0x2d, 0x2e, 0x2f, 0x30, 0x31, 0x34, 0x35, 0x36,
        0x37, 0x3b, 0x3c, 0x3d, 0x3e, 0x3f, 0x40, 0x41, 0x42, 0x44,
        0x45, 0x46, 0x47, 0x48, 0x4c, 0x4d, 0x4e, 0x4f, 0x51, 0x52
    ];

    /// <summary>
    ///     Whether a value of this type is copied into the fixed buffer, and so whether
    ///     <see cref="TagValue" /> applies to it at all.
    /// </summary>
    public static bool ValueIsCopiedToBuffer(XmlValueType type)
    {
        return CopiedToBuffer.Contains((int)type);
    }

    /// <summary>Bytes, as the engine counts them - not characters. UTF-8, matching how the files are read.</summary>
    public static int ByteCount(string text)
    {
        return Encoding.UTF8.GetByteCount(text);
    }

    /// <summary>
    ///     How many characters have to come off the end before the engine will take this text.
    /// </summary>
    /// <remarks>
    ///     Not the byte overage relabelled. The engine counts bytes, but an author deletes
    ///     CHARACTERS, and a multi-byte one takes several bytes with it - 809 bytes over is 270
    ///     characters when the text is three-byte, and telling someone to remove 809 would have them
    ///     delete three times what they need to.
    /// </remarks>
    public static int CharactersToRemove(string text, int limit)
    {
        var mustShed = ByteCount(text) - (limit - 1);
        if (mustShed <= 0) return 0;

        var runes = text.EnumerateRunes().ToArray();
        var shed = 0;
        var characters = 0;
        for (var i = runes.Length - 1; i >= 0 && shed < mustShed; i--)
        {
            shed += runes[i].Utf8SequenceLength;
            // A rune outside the BMP is two chars in the file, and deleting it removes both.
            characters += runes[i].Utf16SequenceLength;
        }

        return characters;
    }

    /// <summary>
    ///     How many more plain characters fit. Exact for the ASCII that names and lists are made of,
    ///     which is the only thing anyone adds to a value that is already near the limit.
    /// </summary>
    public static int CharactersLeft(string text, int limit)
    {
        return Math.Max(0, limit - 1 - ByteCount(text));
    }
}
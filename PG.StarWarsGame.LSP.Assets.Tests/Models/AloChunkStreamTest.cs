// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Buffers.Binary;
using PG.StarWarsGame.LSP.Assets.Models;

namespace PG.StarWarsGame.LSP.Assets.Tests.Models;

/// <summary>
///     The walk over an ALO file's chunks refuses a header that runs past its parent, and refuses it as
///     the format error every reader's caller turns into a message.
/// </summary>
public sealed class AloChunkStreamTest
{
    /// <summary>One chunk header declaring <paramref name="rawLength" />, followed by <paramref name="bodyBytes" /> zeros.</summary>
    private static byte[] Chunk(uint type, uint rawLength, int bodyBytes)
    {
        var buffer = new byte[AloChunkStream.HeaderSize + bodyBytes];
        BinaryPrimitives.WriteUInt32LittleEndian(buffer, type);
        BinaryPrimitives.WriteUInt32LittleEndian(buffer.AsSpan(4), rawLength);
        return buffer;
    }

    [Fact]
    public void Children_AChunkThatFillsItsParent_IsRead()
    {
        var buffer = Chunk(0x200, 16, 16);

        var chunk = Assert.Single(AloChunkStream.Children(buffer, 0, buffer.Length));

        Assert.Equal((0x200u, 8, 16, false), (chunk.Type, chunk.BodyStart, chunk.BodyLength, chunk.IsContainer));
    }

    [Fact]
    public void Children_AChunkOneByteLongerThanItsParent_IsAFormatError()
    {
        var buffer = Chunk(0x200, 17, 16);

        Assert.Throws<AloFormatException>(() => AloChunkStream.Children(buffer, 0, buffer.Length));
    }

    // A length this large, added to where the body starts, is past what an int holds. The sum came out
    // negative, passed for "within the parent", and the next read failed with a range error instead
    // of the format error.
    [Theory]
    [InlineData(0x7FFFFFF8u)]
    [InlineData(0x7FFFFFFFu)]
    [InlineData(0xFFFFFFFFu)]
    public void Children_AChunkThatDeclaresNearlyTwoGigabytes_IsAFormatError(uint declared)
    {
        var buffer = Chunk(0x200, declared, 16);

        var error = Assert.Throws<AloFormatException>(() => AloChunkStream.Children(buffer, 0, buffer.Length));

        Assert.Contains("16 remain", error.Message);
    }

    [Fact]
    public void Children_ASecondChunkThatDeclaresNearlyTwoGigabytes_IsAFormatErrorToo()
    {
        byte[] buffer = [.. Chunk(0x200, 4, 4), .. Chunk(0x201, 0x7FFFFFF8, 4)];

        Assert.Throws<AloFormatException>(() => AloChunkStream.Children(buffer, 0, buffer.Length));
    }

    [Fact]
    public void MiniChildren_AMiniChunkLongerThanItsParent_IsAFormatError()
    {
        byte[] buffer = [0x01, 0xFF, 0, 0];

        Assert.Throws<AloFormatException>(() => AloChunkStream.MiniChildren(buffer, 0, buffer.Length));
    }
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text;
using Microsoft.Extensions.DependencyInjection;
using PG.Commons.Hashing;
using PG.StarWarsGame.LSP.Assets.Hashing;

namespace PG.StarWarsGame.LSP.Assets.Tests.Hashing;

/// <summary>
///     PG.Commons 5 leaves the registration of its CRC-32 service to the host. The DAT and MEG
///     builders, the vendored engine and the server's own key checks all resolve it, so the host's
///     registration has to answer exactly what the library's own implementation answered.
/// </summary>
public sealed class PetroglyphHashingTest
{
    // The check value of CRC-32: the checksum of the ASCII digits 1 to 9.
    private static readonly Crc32 Check = new(0xCBF43926u);
    private static readonly byte[] Digits = Encoding.ASCII.GetBytes("123456789");

    private static ICrc32HashingService Service()
    {
        return new ServiceCollection()
            .AddPetroglyphHashing()
            .BuildServiceProvider()
            .GetRequiredService<ICrc32HashingService>();
    }

    [Fact]
    public void GetCrc32_Bytes_IsTheStandardCrc32()
    {
        Assert.Equal(Check, Service().GetCrc32(Digits.AsSpan()));
    }

    [Fact]
    public void GetCrc32_Stream_IsTheStandardCrc32()
    {
        using var stream = new MemoryStream(Digits);

        Assert.Equal(Check, Service().GetCrc32(stream));
    }

    [Fact]
    public void GetCrc32_Text_HashesTheEncodedBytes()
    {
        var service = Service();

        Assert.Equal(Check, service.GetCrc32("123456789", Encoding.ASCII));
        Assert.Equal(Check, service.GetCrc32("123456789".AsSpan(), Encoding.ASCII));
        Assert.Equal(
            service.GetCrc32(Encoding.Unicode.GetBytes("Tatooine").AsSpan()),
            service.GetCrc32("Tatooine", Encoding.Unicode));
    }

    [Fact]
    public void GetCrc32_EmptyInput_IsZero()
    {
        var service = Service();

        Assert.Equal(new Crc32(0u), service.GetCrc32(ReadOnlySpan<byte>.Empty));
        Assert.Equal(new Crc32(0u), service.GetCrc32(string.Empty, Encoding.ASCII));
    }

    [Fact]
    public void GetCrc32Upper_HashesTheUpperCasedText()
    {
        var service = Service();
        var upper = service.GetCrc32("STAR_DESTROYER", Encoding.ASCII);

        Assert.Equal(upper, service.GetCrc32Upper("Star_Destroyer".AsSpan(), Encoding.ASCII));
        Assert.NotEqual(upper, service.GetCrc32("Star_Destroyer", Encoding.ASCII));
    }

    [Fact]
    public void GetCrc32Upper_TextLongerThanAStackBuffer_IsHashedWhole()
    {
        var service = Service();

        Assert.Equal(
            service.GetCrc32(new string('A', 4000), Encoding.ASCII),
            service.GetCrc32Upper(new string('a', 4000).AsSpan(), Encoding.ASCII));
    }

    // A host that registers twice, or after a library that brings its own, keeps one service.
    [Fact]
    public void AddPetroglyphHashing_Twice_KeepsOneRegistration()
    {
        var services = new ServiceCollection().AddPetroglyphHashing().AddPetroglyphHashing();

        Assert.Single(services, descriptor => descriptor.ServiceType == typeof(ICrc32HashingService));
    }
}
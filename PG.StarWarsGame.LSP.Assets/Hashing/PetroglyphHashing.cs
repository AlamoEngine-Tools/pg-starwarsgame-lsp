// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Buffers;
using System.Text;
using AnakinRaW.CommonUtilities.Hashing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using PG.Commons.Hashing;

namespace PG.StarWarsGame.LSP.Assets.Hashing;

/// <summary>
///     What a host registers before the Petroglyph <c>Support*</c> extensions are useful.
/// </summary>
public static class PetroglyphHashing
{
    /// <summary>
    ///     Registers the hashing the Petroglyph libraries resolve: the DAT and MEG builders, the
    ///     MTD reader, the vendored engine and the server's own key checks all ask for
    ///     <see cref="ICrc32HashingService" />.
    ///     <para>
    ///         Since PG.Commons 5 the library registers none of it and keeps its own CRC-32
    ///         implementation internal: the host supplies the service. <see cref="IHashingService" />
    ///         is registered beside it for the libraries that still resolve that one.
    ///     </para>
    ///     <para>
    ///         TryAdd, never Add: <see cref="HashingService" />'s constructor walks every
    ///         <c>IHashAlgorithmProvider</c> it can see and rejects a duplicate key, so a second
    ///         registration throws at resolution; and a library that brings its own CRC-32 service
    ///         keeps it.
    ///     </para>
    /// </summary>
    public static IServiceCollection AddPetroglyphHashing(this IServiceCollection services)
    {
        services.TryAddSingleton<IHashingService>(sp => new HashingService(sp));
        services.TryAddSingleton<ICrc32HashingService, Crc32HashingService>();
        return services;
    }

    /// <summary>
    ///     The standard CRC-32 over the encoded bytes, which is what PG.Commons' own implementation
    ///     computes: its provider is <see cref="System.IO.Hashing.Crc32" /> and its checksum reads
    ///     the four bytes little-endian, the unsigned value taken here directly.
    /// </summary>
    private sealed class Crc32HashingService : ICrc32HashingService
    {
        public Crc32 GetCrc32(string value, Encoding encoding)
        {
            ArgumentNullException.ThrowIfNull(value);
            return GetCrc32(value.AsSpan(), encoding);
        }

        public Crc32 GetCrc32(ReadOnlySpan<byte> data)
        {
            return new Crc32(System.IO.Hashing.Crc32.HashToUInt32(data));
        }

        public Crc32 GetCrc32(Stream data)
        {
            ArgumentNullException.ThrowIfNull(data);
            var crc = new System.IO.Hashing.Crc32();
            crc.Append(data);
            return new Crc32(crc.GetCurrentHashAsUInt32());
        }

        public Crc32 GetCrc32(ReadOnlySpan<char> value, Encoding encoding)
        {
            ArgumentNullException.ThrowIfNull(encoding);
            var bytes = ArrayPool<byte>.Shared.Rent(encoding.GetMaxByteCount(value.Length));
            try
            {
                var count = encoding.GetBytes(value, bytes);
                return GetCrc32(bytes.AsSpan(0, count));
            }
            finally
            {
                ArrayPool<byte>.Shared.Return(bytes);
            }
        }

        public Crc32 GetCrc32Upper(ReadOnlySpan<char> value, Encoding encoding)
        {
            var upper = ArrayPool<char>.Shared.Rent(value.Length);
            try
            {
                var count = value.ToUpperInvariant(upper);
                return GetCrc32(upper.AsSpan(0, count), encoding);
            }
            finally
            {
                ArrayPool<char>.Shared.Return(upper);
            }
        }
    }
}
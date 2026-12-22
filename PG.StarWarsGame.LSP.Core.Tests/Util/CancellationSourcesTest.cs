// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Core.Tests.Util;

public sealed class CancellationSourcesTest
{
    [Fact]
    public void CancelUnlessDisposed_ALiveSource_IsCancelled()
    {
        using var source = new CancellationTokenSource();

        Assert.True(source.CancelUnlessDisposed());
        Assert.True(source.IsCancellationRequested);
    }

    // The parse that owns a source disposes it as it ends. A newer edit of the same document cancels the
    // source it finds registered, and finds it a moment too late now and then.
    [Fact]
    public void CancelUnlessDisposed_ADisposedSource_DoesNotThrow()
    {
        var source = new CancellationTokenSource();
        source.Dispose();

        Assert.False(source.CancelUnlessDisposed());
    }
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Util;

public static class CancellationSources
{
    /// <summary>
    ///     Cancels a source that its owner may dispose at any moment.
    /// </summary>
    /// <remarks>
    ///     The parse of a document owns its source and disposes it as it ends. A newer edit of the same
    ///     document cancels the source it finds registered, and found a moment too late that source is
    ///     disposed: a plain <c>Cancel</c> then throws into the handler of the edit, for a parse that
    ///     had nothing left to cancel.
    /// </remarks>
    /// <returns>Whether it was cancelled: false when it was already disposed.</returns>
    public static bool CancelUnlessDisposed(this CancellationTokenSource source)
    {
        try
        {
            source.Cancel();
            return true;
        }
        catch (ObjectDisposedException)
        {
            return false;
        }
    }
}

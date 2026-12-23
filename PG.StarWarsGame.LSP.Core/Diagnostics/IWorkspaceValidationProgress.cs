// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Diagnostics;

/// <summary>
///     Shows a validation of the whole workspace to the reader while it runs in the background.
/// </summary>
/// <remarks>
///     The command that starts one answers as soon as it has started, so without this nothing says
///     that it runs: measured at 11 s on the base game and 83 s on a large mod.
/// </remarks>
public interface IWorkspaceValidationProgress
{
    /// <summary>Starts showing a validation of <paramref name="documents" /> documents.</summary>
    IWorkspaceValidationRun Begin(int documents);
}

/// <summary>One validation being shown. Disposed when it ends, however it ends.</summary>
public interface IWorkspaceValidationRun : IDisposable
{
    /// <summary>Says how many documents are done.</summary>
    void Report(int done);
}

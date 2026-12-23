// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Server.Startup;

/// <summary>
///     Fires the client signals sent once the workspace is indexed: when the startup pipeline has
///     finished and the gate is open, and again after each project reload. The
///     <c>$/workspaceScanComplete</c> notification and a code-lens refresh, so reference counts
///     requested meanwhile are recomputed against the populated index.
/// </summary>
public interface IStartupNotifier
{
    void NotifyScanComplete();
}
// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Core.Rename;

/// <summary>
///     A rename that would leave one of its names behind, or write over something else. Nothing is
///     changed; the message says which name is missing where, and the editor shows it.
/// </summary>
public sealed class RenameRefusedException(string message) : InvalidOperationException(message);
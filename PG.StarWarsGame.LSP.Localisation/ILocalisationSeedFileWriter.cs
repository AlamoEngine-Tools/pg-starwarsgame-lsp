// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.Localisation.Data;

namespace PG.StarWarsGame.LSP.Localisation;

public interface ILocalisationSeedFileWriter
{
    // Serializes db in the given format and writes it to the conventional file name for that
    // format under targetDir (creating the directory if needed). Returns the written path, or
    // null for a format that is no text format (caller should warn) - does not check for an
    // existing file at the target path; callers decide overwrite policy themselves.
    Task<string?> WriteAsync(
        IKeyedTranslationDatabase db, LocalisationFormat format, string targetDir, CancellationToken ct);
}
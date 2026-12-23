// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.Localisation.Data;
using PG.StarWarsGame.LSP.Core.Workspace;

namespace PG.StarWarsGame.LSP.Localisation;

// One project layer and its own translation database, before it is flattened into the merged
// first-match-wins index. The database holds the configured language only, which is what the
// index reads: a file's inherited text, which the grid and the DAT export need in every language,
// reads the layers' files again (the server's InheritedLocalisationText) and takes only the layer
// from here.
public sealed record LocalisationLayerEntry(ProjectLayer Layer, IKeyedTranslationDatabase Database);
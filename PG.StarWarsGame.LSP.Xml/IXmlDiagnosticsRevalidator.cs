// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

namespace PG.StarWarsGame.LSP.Xml;

public interface IXmlDiagnosticsRevalidator
{
    // ReSharper disable once UnusedParameter.Global - an async member takes its cancellation, used or not.
    Task RevalidateDocumentAsync(string uri, CancellationToken ct);
}
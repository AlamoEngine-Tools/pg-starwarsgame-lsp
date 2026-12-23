// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.Logging;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using PG.StarWarsGame.LSP.Core.Messages;

namespace PG.StarWarsGame.LSP.Server.Editing;

/// <summary>Reads a batch's commands as one editor's own.</summary>
public static class EditBatchCommands
{
    /// <summary>
    ///     The commands as <typeparamref name="TCommand" />s, in order. Commands that are not of that
    ///     shape are a fault of the tool: the answer is the one general text, and the log has the reason.
    /// </summary>
    /// <returns>Null when they were read; otherwise the text that says the change was not applied.</returns>
    public static string? Read<TCommand>(
        JArray? commands, IMessageCatalog messages, ILogger logger, out IReadOnlyList<TCommand> read)
    {
        read = [];
        if (commands is null) return null;

        try
        {
            read = commands.ToObject<List<TCommand>>() ?? [];
            return null;
        }
        catch (JsonException ex)
        {
            logger.LogWarning(ex, "The staged changes could not be read as {Command}", typeof(TCommand).Name);
            return messages.Format("Change_CouldNotBeApplied");
        }
    }
}
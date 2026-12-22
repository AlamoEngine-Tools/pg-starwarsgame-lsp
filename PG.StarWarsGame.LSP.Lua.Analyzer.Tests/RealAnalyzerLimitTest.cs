// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using OmniSharp.Extensions.LanguageServer.Protocol;
using OmniSharp.Extensions.LanguageServer.Protocol.Models;
using PG.StarWarsGame.LSP.Core.Util;

namespace PG.StarWarsGame.LSP.Lua.Analyzer.Tests;

/// <summary>
///     The limit on running analyzers, with the real analyzer: one script more than the limit stops a
///     process, and the script it belonged to is answered again when it is asked about.
/// </summary>
/// <remarks>
///     Local only, see <see cref="VanillaScriptStack" />. It counts the analyzer processes on the
///     machine, so an editor that starts or stops one of its own while this runs fails it.
/// </remarks>
public sealed class RealAnalyzerLimitTest
{
    private static readonly string[] s_scripts =
        ["Gameobject/Interdictor.lua", "Gameobject/Darthvader.lua", "Gameobject/Fleetcommander.lua"];

    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(30);

    [Fact]
    public async Task AScriptWhoseAnalyzerWasStopped_IsAnsweredAgain_AndNoMoreThanTheLimitRun()
    {
        VanillaScriptStack.Prerequisites();
        var before = VanillaScriptStack.Analyzers();
        await using var stack = VanillaScriptStack.CreateFor("eaw", 2, s_scripts);
        var files = stack.FileHelper;
        var reported = new HashSet<string>(DocumentUris.Comparer);
        stack.Analyzer.DiagnosticsPublished += p =>
        {
            lock (reported)
            {
                reported.Add(files.NormalizeUri(p.Uri.ToString()));
            }
        };

        foreach (var script in s_scripts)
        {
            var uri = stack.UriOf(script);
            stack.Analyzer.DidOpen(uri, await File.ReadAllTextAsync(stack.FileHelper.FileUriToPath(uri)!,
                TestContext.Current.CancellationToken), 1);
            await VanillaScriptStack.UntilAsync(() =>
            {
                lock (reported)
                {
                    return reported.Contains(uri);
                }
            }, Patience);
        }

        await VanillaScriptStack.UntilAsync(() => Mine() == 2, Patience);
        Assert.Equal(2, Mine());

        // The first script's analyzer was the one stopped. Its outline is asked for all the same.
        var symbols = await new LuaDocumentSymbolHandler(stack.Analyzer).Handle(new DocumentSymbolParams
        {
            TextDocument = new TextDocumentIdentifier(DocumentUri.From(stack.UriOf(s_scripts[0])))
        }, TestContext.Current.CancellationToken);

        var names = (symbols ?? []).Select(s => s.DocumentSymbol?.Name ?? s.SymbolInformation?.Name).OfType<string>();
        Assert.Contains("Definitions", names);
        await VanillaScriptStack.UntilAsync(() => Mine() == 2, Patience);
        Assert.Equal(2, Mine());
        return;

        int Mine()
        {
            return VanillaScriptStack.Analyzers().Except(before).Count();
        }
    }
}

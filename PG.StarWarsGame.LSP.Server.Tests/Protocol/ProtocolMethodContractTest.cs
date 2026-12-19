// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.Text.RegularExpressions;
using OmniSharp.Extensions.JsonRpc;
using PG.StarWarsGame.LSP.Server.Encyclopedia;

namespace PG.StarWarsGame.LSP.Server.Tests.Protocol;

/// <summary>
///     The custom <c>aet/*</c> endpoints, checked from both ends.
/// </summary>
/// <remarks>
///     <para>
///         The method name is the thinnest part of the whole contract and the least protected. A DTO
///         that drifts shows up as an undefined field; a method name that drifts shows up as nothing
///         at all - the request goes out, no handler matches, and the panel is simply empty. Nothing
///         in either language fails to compile.
///     </para>
///     <para>
///         This covers the surfaces <c>PreviewWireShapeTest</c> and <c>StoryWireKindTest</c> do not:
///         encyclopedia, localisation and workspace have no enums worth walking, but all three are
///         reached by name. Rather than mirror each DTO field by hand, this guards the handle every
///         one of them hangs from.
///     </para>
/// </remarks>
public sealed partial class ProtocolMethodContractTest
{
    /// <summary>
    ///     The client's declarations, <c>src/protocol</c>: the map of every request, and the method
    ///     names several call sites share as constants.
    /// </summary>
    private const string DeclarationFolder = "protocol/";

    /// <summary>
    ///     Method names the client builds at run time rather than writing out.
    /// </summary>
    /// <remarks>
    ///     <c>storyGraphSession.ts</c> composes the simulator's verbs:
    ///     <c>"aet/storySim" + method.charAt(0).toUpperCase() + method.slice(1)</c>. So the simulator's
    ///     server endpoints are called without any of their names appearing in the client, and the
    ///     prefix appears without being a method. A literal-only comparison reports every one of
    ///     those as drift in one direction or the other, which is why the prefix is declared here
    ///     instead.
    /// </remarks>
    private static readonly string[] ClientDynamicPrefixes = ["aet/storySim"];

    /// <summary>
    ///     Endpoints the server serves that no client code path reaches, and why that is allowed.
    /// </summary>
    /// <remarks>
    ///     Empty since <c>aet/getStoryDiagnostics</c> went: the move to staged editing had left it
    ///     served and uncalled, and it was the only entry. An endpoint is listed here with the reason
    ///     it is kept rather than left to fail the test - listed, so it cannot quietly become three.
    /// </remarks>
    // ReSharper disable once CollectionNeverUpdated.Local - empty on purpose; see the remarks.
    private static readonly HashSet<string> ServerMethodsNoClientCalls =
        new(StringComparer.Ordinal);

    /// <summary>Story commands the server carries out that no client sends yet.</summary>
    private static readonly HashSet<string> StoryCommandsNoClientSends = new(StringComparer.Ordinal)
    {
        // Plot files and manifests managed from the story graph: the client's half is #554.
        "createThread", "deleteThread", "setThreadState", "attachLuaScript",
        "addPlotManifest", "removePlotManifest"
    };

    /// <summary>A request the client makes has somewhere to land.</summary>
    [Fact]
    public void EveryMethodTheClientCalls_IsDeclaredByTheServer()
    {
        var server = ServerMethods();

        var undeliverable = ClientMethods()
            .Where(m => !server.Contains(m) && !IsDynamicPrefix(m, server))
            .OrderBy(m => m, StringComparer.Ordinal)
            .ToList();

        Assert.True(undeliverable.Count == 0,
            $"Client calls no server handler answers: {string.Join(", ", undeliverable)}. The request "
            + "goes out and nothing replies, so the feature is silently dead. Either the server "
            + "method was renamed, or the name is built at run time and belongs in "
            + "ClientDynamicPrefixes.");
    }

    /// <summary>An endpoint the server serves is reachable from the client, or known not to be.</summary>
    [Fact]
    public void EveryServerMethod_IsReachedByTheClientOrDeclaredUnused()
    {
        var client = ClientCallers();

        var unreached = ServerMethods()
            .Where(m => !client.Contains(m)
                        && !ClientDynamicPrefixes.Any(p => m.StartsWith(p, StringComparison.Ordinal))
                        && !ServerMethodsNoClientCalls.Contains(m))
            .OrderBy(m => m, StringComparer.Ordinal)
            .ToList();

        Assert.True(unreached.Count == 0,
            $"Server endpoint(s) nothing in the client calls: {string.Join(", ", unreached)}. Either "
            + "the client's call site was renamed and the feature is broken, or the endpoint is dead "
            + "and belongs in ServerMethodsNoClientCalls with the reason it is kept.");
    }

    /// <summary>The client's map of requests declares a method; it does not call it.</summary>
    /// <remarks>
    ///     <c>protocol/requests.ts</c> names every request with its params and its result, the
    ///     simulator's included. Read as a caller it would reach every endpoint by itself, and an
    ///     endpoint whose last call site went would pass. The simulator's methods are the proof it is
    ///     not: the map spells each one out, and no caller does, because the panel builds the name.
    /// </remarks>
    [Fact]
    public void TheRequestMap_IsADeclaration_NotACaller()
    {
        Assert.Contains("aet/storySimStart", ClientMethods());
        Assert.DoesNotContain("aet/storySimStart", ClientCallers());
    }

    /// <summary>A method name declared as a constant is called where the constant is used, nowhere else.</summary>
    /// <remarks>
    ///     The constants sit in the files beside the map. Read as callers, they would keep an endpoint
    ///     passing after its last call site went, as the map would.
    /// </remarks>
    [Theory]
    [InlineData("request(GET_THING, { id });", true)]
    [InlineData("request(\"aet/getThing\", { id });", true)]
    [InlineData("request(GET_THING_ELSE, { id });", false)]
    [InlineData("", false)]
    public void AMethodNameConstant_IsADeclaration_AndItsUseACall(string page, bool called)
    {
        var callers = CallersIn([
            new ClientFile("protocol/thing.ts", "export const GET_THING = \"aet/getThing\";"),
            new ClientFile("page.ts", "import {\n    GET_THING,\n} from \"./protocol/thing\";\n" + page)
        ]);

        Assert.Equal(called ? ["aet/getThing"] : [], callers);
    }

    /// <summary>
    ///     The source scan sees everything the attributes declare.
    /// </summary>
    /// <remarks>
    ///     The server names a method three ways - a <c>[Method]</c> attribute (most of them), a
    ///     <c>const string</c> on <c>IPgprojMigrationPrompt</c>, and two <c>SendNotification</c> calls
    ///     in <c>ServerConfigurator</c>. Reflection alone would miss the last three, so the sets above
    ///     come from a source scan. This checks that scan against the one authoritative source there
    ///     is, so a scan that quietly stopped matching would fail here rather than passing everything.
    /// </remarks>
    [Fact]
    public void TheSourceScan_FindsEveryMethodTheAttributesDeclare()
    {
        var scanned = ServerMethods();

        var declared = typeof(GetEncyclopediaEntryParams).Assembly.GetTypes()
            .SelectMany(t => t.GetCustomAttributes(typeof(MethodAttribute), false).Cast<MethodAttribute>())
            .Select(a => a.Method)
            .Where(m => m.StartsWith("aet/", StringComparison.Ordinal))
            .ToHashSet(StringComparer.Ordinal);

        Assert.NotEmpty(declared);

        var missed = declared.Where(m => !scanned.Contains(m)).OrderBy(m => m, StringComparer.Ordinal).ToList();
        Assert.True(missed.Count == 0,
            $"The source scan missed method(s) a [Method] attribute declares: "
            + $"{string.Join(", ", missed)}. The scan's regex no longer matches how they are written.");
    }

    /// <summary>A story command the server carries out is sent by the client, or named as waiting for it.</summary>
    /// <remarks>
    ///     Every story edit travels through one method, so the method names above say nothing about a
    ///     command whose last sender went. The list is exact: a command the client starts to send
    ///     leaves it.
    /// </remarks>
    [Fact]
    public void EveryStoryCommand_IsSentByTheClientOrNamedAsWaiting()
    {
        var executor = File.ReadAllText(Path.Combine(
            RepositoryFiles.Root, "PG.StarWarsGame.LSP.Server", "Story", "StoryCommandExecutor.cs"));
        var dispatch = CommandDispatch().Match(executor);
        Assert.True(dispatch.Success, "StoryCommandExecutor no longer dispatches on request.Kind in one switch.");
        var kinds = Word().Matches(dispatch.Value).Select(m => m.Groups["word"].Value)
            .ToHashSet(StringComparer.Ordinal);
        Assert.Contains("createEvent", kinds);

        var sent = ClientFiles().Where(f => !f.IsDeclaration)
            .SelectMany(f => Word().Matches(f.Text)).Select(m => m.Groups["word"].Value)
            .ToHashSet(StringComparer.Ordinal);

        Assert.Equal(StoryCommandsNoClientSends.Order(StringComparer.Ordinal),
            kinds.Where(k => !sent.Contains(k)).Order(StringComparer.Ordinal));
    }

    /// <summary>A declared dynamic prefix still stands for real endpoints.</summary>
    /// <remarks>
    ///     A prefix exempts every server method beneath it, so one left behind after its endpoints
    ///     were renamed would hide their disappearance rather than report it.
    /// </remarks>
    [Fact]
    public void EveryDynamicPrefix_StillCoversServerMethods()
    {
        var server = ServerMethods();

        foreach (var prefix in ClientDynamicPrefixes)
            Assert.True(
                server.Any(m => m.Length > prefix.Length && m.StartsWith(prefix, StringComparison.Ordinal)),
                $"'{prefix}' is declared as a dynamic prefix but no server method starts with it. "
                + "Drop it, or correct it to whatever the endpoints are called now.");
    }

    // ── reading both sides ───────────────────────────────────────────────────

    /// <summary>Every <c>aet/*</c> name the server project spells, however it is declared.</summary>
    private static HashSet<string> ServerMethods()
    {
        var root = Path.Combine(RepositoryFiles.Root, "PG.StarWarsGame.LSP.Server");
        var methods = NamesIn(Sources(root, "*.cs").Select(f => f.Text));

        Assert.NotEmpty(methods);
        return methods;
    }

    /// <summary>
    ///     Every <c>aet/*</c> name the shipped client spells.
    /// </summary>
    /// <remarks>
    ///     Test files are excluded: <c>lspGateway.test.ts</c> drives the transport with stand-ins
    ///     (<c>aet/x</c>, <c>aet/anything</c>) that are deliberately not endpoints, and reading them
    ///     as calls would make this test fail on code that is doing the right thing.
    /// </remarks>
    private static HashSet<string> ClientMethods()
    {
        var methods = NamesIn(ClientFiles().Select(f => f.Text));

        Assert.NotEmpty(methods);
        return methods;
    }

    /// <summary>
    ///     Every <c>aet/*</c> name a call site of the shipped client spells, itself or through a
    ///     constant: the same scan without the declarations, which list a method whether anything calls
    ///     it or not.
    /// </summary>
    private static HashSet<string> ClientCallers()
    {
        var methods = CallersIn([.. ClientFiles()]);

        Assert.NotEmpty(methods);
        return methods;
    }

    private static HashSet<string> CallersIn(IReadOnlyList<ClientFile> files)
    {
        var constants = files.Where(f => f.IsDeclaration)
            .SelectMany(f => NameConstant().Matches(f.Text))
            .ToDictionary(m => m.Groups["constant"].Value, m => m.Groups["method"].Value, StringComparer.Ordinal);

        // An import brings a constant in; only what follows can use it.
        var bodies = files.Where(f => !f.IsDeclaration).Select(f => Import().Replace(f.Text, "")).ToList();
        var found = NamesIn(bodies);
        found.UnionWith(bodies.SelectMany(b => Identifier().Matches(b))
            .Select(word => constants.GetValueOrDefault(word.Value))
            .OfType<string>());
        return found;
    }

    private static HashSet<string> NamesIn(IEnumerable<string> texts)
    {
        return texts.SelectMany(t => MethodName().Matches(t)).Select(m => m.Groups["method"].Value)
            .ToHashSet(StringComparer.Ordinal);
    }

    private static IEnumerable<ClientFile> ClientFiles()
    {
        return Sources(RepositoryFiles.ClientSources, "*.ts", "*.tsx")
            .Where(f => !Path.GetFileName(f.Path).Contains(".test.", StringComparison.Ordinal));
    }

    private static IEnumerable<ClientFile> Sources(string root, params string[] patterns)
    {
        Assert.True(Directory.Exists(root), $"Source root not found: {root}");

        return patterns
            .SelectMany(p => Directory.EnumerateFiles(root, p, SearchOption.AllDirectories))
            .Select(f => new ClientFile(Path.GetRelativePath(root, f).Replace('\\', '/'), File.ReadAllText(f)));
    }

    private static bool IsDynamicPrefix(string method, HashSet<string> server)
    {
        // The prefix itself is not a method; it is the literal the client concatenates onto. It is
        // legitimate only while real endpoints sit beneath it.
        return ClientDynamicPrefixes.Contains(method, StringComparer.Ordinal)
               && server.Any(m => m.Length > method.Length
                                  && m.StartsWith(method, StringComparison.Ordinal));
    }

    // Either quote: the client is formatted by Prettier, whose default is double quotes.
    [GeneratedRegex("""["'](?<method>aet/[A-Za-z]+)["']""")]
    private static partial Regex MethodName();

    [GeneratedRegex("""export const (?<constant>\w+)\s*=\s*["'](?<method>aet/[A-Za-z]+)["']""")]
    private static partial Regex NameConstant();

    [GeneratedRegex(@"^import\b[^;]*;", RegexOptions.Multiline)]
    private static partial Regex Import();

    [GeneratedRegex(@"\b[A-Z][A-Z0-9_]*\b")]
    private static partial Regex Identifier();

    [GeneratedRegex(@"request\.Kind switch.*?_ =>", RegexOptions.Singleline)]
    private static partial Regex CommandDispatch();

    [GeneratedRegex("""["'](?<word>[A-Za-z]+)["']""")]
    private static partial Regex Word();

    /// <summary>A source file: its path beneath the scanned folder, with forward slashes, and its text.</summary>
    private sealed record ClientFile(string Path, string Text)
    {
        public bool IsDeclaration => Path.StartsWith(DeclarationFolder, StringComparison.Ordinal);
    }
}
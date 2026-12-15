// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using Microsoft.Extensions.DependencyInjection;
using OmniSharp.Extensions.LanguageServer.Protocol.Server;
using OmniSharp.Extensions.LanguageServer.Protocol.Server.WorkDone;
using OmniSharp.Extensions.LanguageServer.Server;

namespace PG.StarWarsGame.LSP.Server.Tests;

/// <summary>
///     The services <see cref="ServerConfigurator" /> registers, against the list recorded in
///     <c>ServerRegistrations.txt</c>. A changed registration shows there as a changed line.
/// </summary>
/// <remarks>
///     Each service type lists its registrations in their order, since the order decides which one a
///     single request gets and in which order a list of them runs. The order between service types
///     decides nothing and is not compared, so registrations can move between methods freely. A
///     factory is named by what it builds. The framework's own services (<c>Microsoft.*</c>) are left
///     out, so updating a package does not change the list. <c>AET_GOLDEN_RECORD=1</c> records it again.
/// </remarks>
public sealed class ServerRegistrationsTest
{
    private static readonly string Recorded =
        Path.Combine(RepositoryFiles.Root, "PG.StarWarsGame.LSP.Server.Tests", "ServerRegistrations.txt");

    [Fact]
    public void TheRegisteredServices_AreTheRecordedOnes()
    {
        var options = new LanguageServerOptions();
        ServerConfigurator.Apply(options);
        var actual = Describe(options.Services);

        if (Environment.GetEnvironmentVariable("AET_GOLDEN_RECORD") == "1")
            File.WriteAllText(Recorded, actual);

        Assert.Equal(File.ReadAllText(Recorded).ReplaceLineEndings("\n"), actual);
    }

    private static string Describe(IServiceCollection services)
    {
        var descriptors = services.ToList();
        IServiceCollection withHost = new ServiceCollection();
        foreach (var descriptor in descriptors) withHost.Add(descriptor);
        withHost.AddSingleton<ILanguageServerFacade>(_ => null!);
        withHost.AddSingleton<IServerWorkDoneManager>(_ => null!);
        using var provider = withHost.BuildServiceProvider();

        var lines = new List<string>();
        foreach (var group in descriptors.GroupBy(d => (d.ServiceType, d.ServiceKey))
                     .Where(g => !Name(g.Key.ServiceType).StartsWith("Microsoft.", StringComparison.Ordinal))
                     .OrderBy(g => Name(g.Key.ServiceType) + " " + g.Key.ServiceKey, StringComparer.Ordinal))
        {
            var (serviceType, key) = group.Key;
            lines.Add(key is null ? Name(serviceType) : $"{Name(serviceType)} [{key}]");
            var built = Built(provider, serviceType, key, group.Count());
            lines.AddRange(group.Select((d, i) => $"    {d.Lifetime} {Implementation(d, built, i)}"));
        }

        return string.Join("\n", lines) + "\n";
    }

    /// <summary>What each registration of a closed, unkeyed service builds, in their order; empty otherwise.</summary>
    private static IReadOnlyList<object?> Built(IServiceProvider provider, Type serviceType, object? key, int count)
    {
        if (key is not null || serviceType.IsGenericTypeDefinition) return [];
        var all = provider.GetServices(serviceType).ToList();
        return all.Count == count ? all : [];
    }

    private static string Implementation(ServiceDescriptor d, IReadOnlyList<object?> built, int index)
    {
        var type = d.IsKeyedService ? d.KeyedImplementationType : d.ImplementationType;
        if (type is not null) return Name(type);

        var instance = d.IsKeyedService ? d.KeyedImplementationInstance : d.ImplementationInstance;
        if (instance is not null) return "instance " + Name(instance.GetType());

        return index < built.Count
            ? "factory " + (built[index] is { } made ? Name(made.GetType()) : "null")
            : "factory";
    }

    private static string Name(Type type)
    {
        if (!type.IsGenericType) return type.FullName ?? type.Name;
        var definition = type.GetGenericTypeDefinition().FullName!;
        var arity = definition.IndexOf('`');
        return (arity < 0 ? definition : definition[..arity]) + "<" +
               string.Join(",", type.GetGenericArguments().Select(a => a.IsGenericParameter ? "" : Name(a))) + ">";
    }
}

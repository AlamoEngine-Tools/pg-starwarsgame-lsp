// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Schema;
using PG.StarWarsGame.LSP.Core.Symbols;
using PG.StarWarsGame.LSP.Core.Util;
using PG.StarWarsGame.LSP.Story.Model;

namespace PG.StarWarsGame.LSP.Story.Graph;

/// <summary>What a story's events name besides each other and the game's objects.</summary>
public enum StoryNameKind
{
    Flag,
    Notification,
    AiTrigger
}

/// <summary>One event's use of a name.</summary>
/// <param name="Event">The event.</param>
/// <param name="Writes">
///     Whether the event's reward sets the name - a flag, an AI trigger - rather than its trigger
///     reading it or listening for it.
/// </param>
public sealed record StoryNameUse(StoryNode Event, bool Writes);

/// <summary>A flag, a notification or an AI trigger of a story, with every event that uses it.</summary>
/// <param name="Kind">What it is.</param>
/// <param name="Name">The name as the story first writes it.</param>
/// <param name="Uses">The events that use it, in document order; one that reads and sets it is there twice.</param>
public sealed record StoryName(StoryNameKind Kind, string Name, IReadOnlyList<StoryNameUse> Uses)
{
    /// <summary>The scripts of the story one of whose states emits a notification; none for any other name.</summary>
    public IReadOnlyList<string> EmittedBy { get; init; } = [];

    /// <summary>
    ///     Whether the story itself gives the name a meaning: a flag one of its events sets, a
    ///     notification one of its scripts emits. An AI trigger is read outside the story, so
    ///     setting it is all there is to resolve.
    /// </summary>
    public bool Resolves => Kind switch
    {
        StoryNameKind.Flag => Uses.Any(u => u.Writes),
        StoryNameKind.Notification => EmittedBy.Count > 0,
        _ => true
    };
}

/// <summary>A name an event's prerequisites hold, with the events of its thread that have it.</summary>
/// <param name="Name">The name as the prerequisite writes it.</param>
/// <param name="Events">The events it names; none for a name no event of the thread has.</param>
public sealed record StoryPrerequisite(string Name, IReadOnlyList<StoryNode> Events);

/// <summary>A game object an event's parameter names.</summary>
/// <param name="Name">The object's name as written.</param>
/// <param name="ReferenceType">What the schema says the parameter references.</param>
public sealed record StoryObjectName(string Name, string ReferenceType);

/// <summary>
///     What the events of one story name (#497): its flags, notifications and AI triggers, and for
///     an event what it waits for, what waits for it and the objects it names. Which parameter
///     names what is the schema's - the <c>referenceType</c> of the event and reward enums' params.
/// </summary>
/// <remarks>
///     Names are one whatever their case, as the graph compares them. A prerequisite is looked up
///     in the event's own thread, which is where the game looks (see <see cref="StoryGraphBuilder" />).
/// </remarks>
public sealed class StoryNames
{
    private static readonly StringComparer s_names = StringComparer.OrdinalIgnoreCase;

    private readonly Dictionary<string, StoryNode> _events = new(StringComparer.Ordinal);
    private readonly Dictionary<string, List<StoryNode>> _byThread = new(DocumentUris.Comparer);
    private readonly Dictionary<StoryNameKind, List<StoryName>> _names = [];
    private readonly Dictionary<(string, int), string> _eventParams;
    private readonly Dictionary<(string, int), string> _rewardParams;

    private StoryNames(StoryGraph graph, IReadOnlyList<LuaStoryMachine> machines, ISchemaProvider schema)
    {
        _eventParams = StoryReferenceTypes.BuildParamMap(schema.GetEnum("StoryEventType"));
        _rewardParams = StoryReferenceTypes.BuildParamMap(schema.GetEnum("StoryRewardType"));

        foreach (var node in graph.Nodes.Where(n => n is { Kind: StoryNodeKind.Event, Event: not null }))
        {
            _events[node.Id] = node;
            if (node.ThreadUri is not { } thread) continue;
            if (!_byThread.TryGetValue(thread, out var ofThread)) _byThread[thread] = ofThread = [];
            ofThread.Add(node);
        }

        var emitters = machines
            .SelectMany(machine => machine.States
                .SelectMany(state => new[] { state.OnEnter, state.OnUpdate, state.OnExit })
                .SelectMany(phase => phase.Emissions)
                .Select(emission => (emission.Id, machine.ScriptUri)))
            .ToLookup(e => e.Id, e => e.ScriptUri, s_names);

        foreach (var kind in Enum.GetValues<StoryNameKind>())
            _names[kind] =
            [
                .. _events.Values
                    .SelectMany(node =>
                        Named(node, kind).Select(use => (use.Name, Use: new StoryNameUse(node, use.Writes))))
                    .GroupBy(use => use.Name, s_names)
                    .Select(uses => new StoryName(kind, uses.First().Name, [.. uses.Select(u => u.Use)])
                    {
                        EmittedBy = kind == StoryNameKind.Notification
                            ? [.. emitters[uses.Key].Distinct(DocumentUris.Comparer)]
                            : []
                    })
            ];
    }

    /// <param name="graph">The story's graph, every thread's events in document order.</param>
    /// <param name="machines">The scripts the story's plots attach, as state machines.</param>
    /// <param name="schema">The schema whose story enums say what a parameter references.</param>
    public static StoryNames Of(StoryGraph graph, IReadOnlyList<LuaStoryMachine> machines, ISchemaProvider schema)
    {
        return new StoryNames(graph, machines, schema);
    }

    /// <summary>Every name of a kind, in the order the story first writes each.</summary>
    public IReadOnlyList<StoryName> All(StoryNameKind kind)
    {
        return _names[kind];
    }

    /// <summary>The name of a kind, whatever its case; null when no event of the story writes it.</summary>
    public StoryName? Find(StoryNameKind kind, string name)
    {
        return _names[kind].FirstOrDefault(n => s_names.Equals(n.Name, name));
    }

    /// <summary>The names of a kind an event uses, each once per way it uses it.</summary>
    public IReadOnlyList<(StoryName Name, bool Writes)> NamedBy(StoryNode storyEvent, StoryNameKind kind)
    {
        return
        [
            .. Named(storyEvent, kind)
                .DistinctBy(use => (use.Name.ToUpperInvariant(), use.Writes))
                .Select(use => (Find(kind, use.Name)!, use.Writes))
        ];
    }

    /// <summary>A thread's events, in document order; none for a thread the story does not hold.</summary>
    public IReadOnlyList<StoryNode> EventsOf(string threadUri)
    {
        return _byThread.GetValueOrDefault(threadUri) ?? [];
    }

    /// <summary>The event with a graph node id; null for a virtual node and for no node at all.</summary>
    public StoryNode? Event(string nodeId)
    {
        return _events.GetValueOrDefault(nodeId);
    }

    /// <summary>
    ///     The names an event's prerequisites hold, each once in the order written, resolved in the
    ///     event's own thread as the game resolves them.
    /// </summary>
    public IReadOnlyList<StoryPrerequisite> WaitsFor(StoryNode storyEvent)
    {
        var thread = EventsOf(storyEvent.ThreadUri ?? "");
        return
        [
            .. Prerequisites(storyEvent)
                .Distinct(s_names)
                .Select(name => new StoryPrerequisite(name, [.. thread.Where(e => s_names.Equals(e.Label, name))]))
        ];
    }

    /// <summary>The events of an event's thread whose prerequisites name it, in document order.</summary>
    public IReadOnlyList<StoryNode> WaitedBy(StoryNode storyEvent)
    {
        return
        [
            .. EventsOf(storyEvent.ThreadUri ?? "")
                .Where(e => Prerequisites(e).Contains(storyEvent.Label, s_names))
        ];
    }

    /// <summary>The game objects an event's parameters name, in the order written, each once.</summary>
    public IReadOnlyList<StoryObjectName> Objects(StoryNode storyEvent)
    {
        return
        [
            .. References(storyEvent)
                .Where(reference => !StoryReferenceTypes.IsStoryScoped(reference.Type))
                .SelectMany(reference => StoryReferenceTypes.SplitList(reference.Value)
                    .Select(name => new StoryObjectName(name, reference.Type)))
                .DistinctBy(o => (o.Name.ToUpperInvariant(), o.ReferenceType))
        ];
    }

    private static IEnumerable<string> Prerequisites(StoryNode storyEvent)
    {
        return storyEvent.Event!.PrereqGroups.SelectMany(group => group.Tokens).Select(token => token.Text);
    }

    // What one event writes of a kind, in the order written: its trigger's parameters read, its
    // reward's set.
    private IEnumerable<(string Name, bool Writes)> Named(StoryNode storyEvent, StoryNameKind kind)
    {
        var type = kind switch
        {
            StoryNameKind.Flag => StoryReferenceTypes.Flag,
            StoryNameKind.Notification => StoryReferenceTypes.Notification,
            _ => StoryReferenceTypes.AiTrigger
        };
        return References(storyEvent)
            .Where(reference => reference.Type == type)
            .SelectMany(reference => StoryReferenceTypes.SplitList(reference.Value)
                .Select(name => (name, reference.Reward)));
    }

    // Every parameter of an event the schema says references something, trigger side first.
    private IEnumerable<(string Type, string Value, bool Reward)> References(StoryNode storyEvent)
    {
        var read = storyEvent.Event!;
        return Side(read.EventType, read.EventParams, _eventParams, false)
            .Concat(Side(read.RewardType, read.RewardParams, _rewardParams, true));

        static IEnumerable<(string, string, bool)> Side(string? typeName, IReadOnlyList<StoryParamSlot> slots,
            Dictionary<(string, int), string> types, bool reward)
        {
            if (typeName is null) yield break;

            foreach (var slot in slots.OrderBy(s => s.Position))
                if (slot.RawValue.Length > 0 &&
                    types.TryGetValue((typeName.ToUpperInvariant(), slot.Position), out var type))
                    yield return (type, slot.RawValue, reward);
        }
    }
}

// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using OmniSharp.Extensions.JsonRpc;
using PG.StarWarsGame.LSP.Core.Configuration;
using PG.StarWarsGame.LSP.Core.Messages;
using PG.StarWarsGame.LSP.Story.Sim;

namespace PG.StarWarsGame.LSP.Server.Story;

/// <summary>
///     Every simulator request: refused while the simulator setting is off, otherwise one call of the
///     simulation service for the session the request names.
/// </summary>
public sealed class StorySimHandler<TParams>(
    IStorySimulationService sim,
    ILspConfigurationProvider config,
    IMessageCatalog messages)
    : IJsonRpcRequestHandler<TParams, StorySimStateResult>
    where TParams : IStorySimRequest
{
    public Task<StorySimStateResult> Handle(TParams request, CancellationToken ct)
    {
        if (StorySimFeature.Rejection(config, messages) is { } rejection)
            return Task.FromResult(new StorySimStateResult(null, rejection));
        var (state, error) = Run(new StorySimKey(request.Campaign, request.Faction, request.Scope), request);
        return Task.FromResult(new StorySimStateResult(state, error));
    }

    private (StorySimStateDto? State, string? Error) Run(StorySimKey key, TParams request)
    {
        return request switch
        {
            StorySimStartParams r => sim.Start(key, new StorySimOptions(r.AssumeMediaCompletes ?? true)),
            StorySimStopParams => sim.Stop(key),
            StorySimGetStateParams r => sim.GetState(key, r.SinceSeq),
            StorySimSatisfyTriggerParams r => sim.SatisfyTrigger(key, r.NodeId, r.SinceSeq),
            StorySimSetFlagParams r => sim.SetFlag(key, r.Flag, r.Value, r.SinceSeq),
            StorySimAdvanceClockParams r => sim.AdvanceClock(key, r.Seconds, r.SinceSeq),
            StorySimRuleOutParams r => sim.RuleOut(key, r.NodeId, r.RuledOut, r.SinceSeq),
            StorySimLuaNotifyParams r => sim.LuaNotify(key, r.Id, r.SinceSeq),
            StorySimTickParams r => sim.Tick(key, r.Count, r.SinceSeq),
            StorySimRunToDecisionParams r => sim.RunToDecision(key, r.SinceSeq),
            StorySimSeekParams r => sim.Seek(key, r.Tick),
            StorySimWorldParams r => sim.ApplyWorldChange(key, r.Change, r.SinceSeq),
            StorySimBreakpointsParams r => sim.SetBreakpoints(key, r.NodeIds, r.OnConditionalGates),
            StorySimOptionsParams r => sim.SetOptions(key, new StorySimOptions(r.AssumeMediaCompletes)),
            StorySimResolveBattleParams r => sim.ResolveBattle(key, r.Battle, r.Won, r.SinceSeq, r.Flags),
            StorySimRetryBattleParams r => sim.RetryBattle(key, r.Battle),
            _ => throw new ArgumentOutOfRangeException(nameof(request), typeof(TParams).Name,
                "A simulator request without a call")
        };
    }
}
// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using PG.StarWarsGame.LSP.Core.Diagnostics;

namespace PG.StarWarsGame.LSP.Xml.Tests.Fakes;

/// <summary>Records what a workspace validation shows: each run's begin, its reports and its end, in order.</summary>
internal sealed class RecordingValidationProgress : IWorkspaceValidationProgress
{
    private readonly List<string> _events = [];

    /// <summary>"begin N", "done N" and "end", in the order they came, over every run.</summary>
    public IReadOnlyList<string> Events
    {
        get
        {
            lock (_events)
            {
                return [.. _events];
            }
        }
    }

    public IWorkspaceValidationRun Begin(int documents)
    {
        Add($"begin {documents}");
        return new Run(this);
    }

    private void Add(string line)
    {
        lock (_events)
        {
            _events.Add(line);
        }
    }

    private sealed class Run(RecordingValidationProgress owner) : IWorkspaceValidationRun
    {
        public void Report(int done)
        {
            owner.Add($"done {done}");
        }

        public void Dispose()
        {
            owner.Add("end");
        }
    }
}

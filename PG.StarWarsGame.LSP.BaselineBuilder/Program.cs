// Copyright (c) Alamo Engine Tools and contributors. All rights reserved.
// Licensed under the MIT license. See LICENSE file in the project root for details.

using System.CommandLine;
using PG.StarWarsGame.LSP.BaselineBuilder;

// ── Shared options ────────────────────────────────────────────────────────────

// Both verbs name a game folder the same way, and each folder can come from the environment, so one
// run configuration serves every machine.
const string eawPathVariable = "AET_EAW_PATH";
const string focPathVariable = "AET_FOC_PATH";

var eawOption = new Option<DirectoryInfo?>("--eaw", "-e")
{
    Description = $"EaW game data directory (GameData), the base asset layer; {eawPathVariable} if omitted",
    DefaultValueFactory = _ => BaselineBuild.FromEnvironment(eawPathVariable)
};
var outputOption = new Option<FileInfo?>("--output", "-o")
{
    Description = "Output .aet file path (the repository's baseline/<game>/ file if omitted)"
};
var schemaOption = new Option<DirectoryInfo?>("--schema", "-s")
{
    Description = "Path to schema/eaw/ directory (auto-detected from the binary location if omitted)"
};

// ── eaw verb ──────────────────────────────────────────────────────────────────

var eawCommand = new Command("eaw",
    "Build an Empire at War baseline. " +
    "Full EaW engine support is not implemented - game-object and SFX projection runs in FoC mode against the EaW path.")
{
    eawOption, outputOption, schemaOption
};
eawCommand.SetAction((parseResult, _) =>
{
    var eawPath = BaselineBuild.Folder(parseResult.GetValue(eawOption), "--eaw", eawPathVariable);
    var output = BaselineBuild.Output(parseResult.GetValue(outputOption), "eaw");
    var schema = parseResult.GetValue(schemaOption)?.FullName ?? BaselineBuild.FindInRepository("schema", "eaw");
    return eawPath is null || output is null
        ? Task.FromResult(1)
        : BaselineBuild.RunAsync(eawPath, null, output, schema);
});

// ── foc verb ──────────────────────────────────────────────────────────────────

var focOption = new Option<DirectoryInfo?>("--foc", "-f")
{
    Description = $"FoC game data directory (corruption); {focPathVariable} if omitted",
    DefaultValueFactory = _ => BaselineBuild.FromEnvironment(focPathVariable)
};

var focCommand = new Command("foc",
    "Build a Forces of Corruption baseline. EaW assets are loaded first; FoC assets override them.")
{
    eawOption, focOption, outputOption, schemaOption
};
focCommand.SetAction((parseResult, _) =>
{
    var eawPath = BaselineBuild.Folder(parseResult.GetValue(eawOption), "--eaw", eawPathVariable);
    var focPath = BaselineBuild.Folder(parseResult.GetValue(focOption), "--foc", focPathVariable);
    var output = BaselineBuild.Output(parseResult.GetValue(outputOption), "foc");
    var schema = parseResult.GetValue(schemaOption)?.FullName ?? BaselineBuild.FindInRepository("schema", "eaw");
    return eawPath is null || focPath is null || output is null
        ? Task.FromResult(1)
        : BaselineBuild.RunAsync(focPath, eawPath, output, schema);
});

// ── Root command ──────────────────────────────────────────────────────────────

var rootCommand = new RootCommand("PG Star Wars Game LSP Baseline Builder")
{
    eawCommand, focCommand
};
return await rootCommand.Parse(args).InvokeAsync();

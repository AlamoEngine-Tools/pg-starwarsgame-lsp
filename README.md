# Alamo Engine Tools - Empire at War Edit

A Visual Studio Code extension for modding **Star Wars: Empire at War** and **Forces of
Corruption**. It checks and completes the game's XML and Lua, lists everything a mod and the game
contain, and previews models, campaigns, and texts.

Preview release: not every feature is complete, and behaviour may change between versions.

Everything else is in the [documentation](https://aet-sweaw-modding.readthedocs.io/eaw-edit/).

## Installation

Visual Studio Code 1.107 or later, on Windows 11 (x64).

1. Install **Empire at War Edit** from the
   [Marketplace](https://marketplace.visualstudio.com/items?itemName=AlamoEngineTools.aet-eaw-edit),
   or the `.vsix` from the
   [releases](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/releases) with
   **Extensions: Install from VSIX...**.
2. Open the mod's folder and accept the offer to create a project file.

Building from source: [CONTRIBUTING.md](CONTRIBUTING.md).

## Downloads and Telemetry

The extension downloads the XML schema and a baseline of the game's data, and Petroglyph's shader
sources on request. It sends and receives nothing else and collects no telemetry.
[Downloads](https://aet-sweaw-modding.readthedocs.io/eaw-edit/downloads/) lists each source and how
to turn it off.

## Licence and Acknowledgements

[MIT](LICENSE). Third-party components and prior work:
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). No game assets are redistributed.

Thanks to EvilBobTheBob ([@andrewfullard](https://github.com/andrewfullard)) for
[`eaw-lua-debugger`](https://github.com/andrewfullard/eaw-lua-debugger), which documented the
protocol the Lua debugger is built on, and to CppCXY and the
[EmmyLua](https://github.com/EmmyLuaLs/emmylua-analyzer-rust) contributors for the Lua analyzer,
shipped unmodified.

## AI Disclosure

_TL;DR:_

- All parts of the project use AI coding approaches, from test-driven development with AI-written
  tests to fully AI-written code with human review.
- The C# of the language server is a mixture of my own and AI-assisted work (yes,
  I am a big fan of AI keeping the doc comments readable and in sync); the TypeScript of the user
  interface is mostly AI-assisted, in parts even AI-led.
- I review every code change before merge as I would with a human contributor, and I review every
  approach because ultimately it may or may not be a viable way of using AI in my day job, where not using
  AI is less of an option each month.

I started EaWEdit several times, first as a standalone application and later as a language server,
and never had the time to finish it.

I am not a fan of AI. As an active musician I would oppose it, given what happens with AI music and
AI art but my day job led me to it: I work as a software engineer at BSI, the company behind the
Eclipse Scout framework, and for that I need to know where AI can be used sensibly without losing
control of software quality. In that context boilerplate is never the problem, and neither are established
rules (Scout has 25+ years of them!) and almost any model follows them well enough when it is pointed at
existing use cases. The hard part is building new maintainable features, because an AI agent left to
itself takes the most direct, brute-force route. This repository is where I try out how to rein that in,
which I can't always do in a similarly open ended capacity in my day job: Experiments from what a prompt
has to say, how a `CLAUDE.md` is to be structured, how sub-agents are handled sensibly, and so on.

How much an agent wrote differs from part to part. My languages are C#, C, C++, Rust, and Java, not
TypeScript, so the agents do the most in the extension's user interface, whilst I do the fun parts
in the C# LSP backend - everything else is a wild mix that has been iterated on over the course of the project.

# Alamo Engine Tools - Empire at War Edit

Visual Studio Code support for **Star Wars: Empire at War** and **Forces of Corruption** mods.

[Documentation](https://aet-sweaw-modding.readthedocs.io/eaw-edit/) |
[Tutorials](https://aet-sweaw-modding.readthedocs.io/eaw-edit/tutorials/) |
[What's New](https://aet-sweaw-modding.readthedocs.io/eaw-edit/whats-new/) |
[Issues](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues)

> **Preview release.** Not every feature is complete. Behaviour may change between versions.

## Features

- [XML](https://aet-sweaw-modding.readthedocs.io/eaw-edit/xml/): completion, hover, navigation,
  rename, formatting, and diagnostics by the rules of the game's own reader
- [Lua](https://aet-sweaw-modding.readthedocs.io/eaw-edit/lua/): the engine's functions and
  classes, checks for Lua 5.0, and a bundled Lua analyzer
- [Mod Browser](https://aet-sweaw-modding.readthedocs.io/eaw-edit/mod-browser/): the objects,
  assets, scripts, texts, and campaigns of the mod and the game, with their relations, a texture
  viewer, and a sound player
- [Story mode](https://aet-sweaw-modding.readthedocs.io/eaw-edit/story/): campaigns as a graph, with
  experimental editing and simulation
- [Model preview](https://aet-sweaw-modding.readthedocs.io/eaw-edit/model-preview/): models,
  animations, particles, and units assembled from their XML
- [Localisation editor](https://aet-sweaw-modding.readthedocs.io/eaw-edit/localisation/): text and
  credits files as a grid
- [Encyclopedia preview](https://aet-sweaw-modding.readthedocs.io/eaw-edit/encyclopedia/): the
  in-game tooltip card
- [Lua debugger](https://aet-sweaw-modding.readthedocs.io/eaw-edit/lua-debugger/): breakpoints and
  variables in a debug build of the game

## Requirements

- Visual Studio Code 1.107 or later
- Windows 11 (x64)

The language server and the Lua analyzer ship with the extension.

## Installation

1. Install the extension from the Marketplace, or the `.vsix` from the
   [releases](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/releases) with
   **Extensions: Install from VSIX...**.
2. Open the mod's folder.
3. Accept the offer to create a project file (`.pgproj`).
   [Setup](https://aet-sweaw-modding.readthedocs.io/eaw-edit/setup/) describes its keys, several
   projects in one window, and the upgrade from 0.1.x.

## Reference

- [Commands](https://aet-sweaw-modding.readthedocs.io/eaw-edit/commands/)
- [Settings](https://aet-sweaw-modding.readthedocs.io/eaw-edit/settings/)
- [Diagnostics](https://aet-sweaw-modding.readthedocs.io/eaw-edit/diagnostics/) and
  [suppressions](https://aet-sweaw-modding.readthedocs.io/eaw-edit/suppressions/)
- [Troubleshooting](https://aet-sweaw-modding.readthedocs.io/eaw-edit/troubleshooting/)

## Downloads and Telemetry

The extension downloads the XML schema and a baseline of the game's data, and Petroglyph's shader
sources on request. It sends and receives nothing else and collects no telemetry.
[Downloads](https://aet-sweaw-modding.readthedocs.io/eaw-edit/downloads/) lists each source and how
to turn it off.

## Acknowledgements

- **EvilBobTheBob** ([@andrewfullard](https://github.com/andrewfullard)), of Phoenix Rising and
  EaWX, for [`eaw-lua-debugger`](https://github.com/andrewfullard/eaw-lua-debugger), which
  documented the protocol the Lua debugger is built on
- **CppCXY** and the [EmmyLua](https://github.com/EmmyLuaLs/emmylua-analyzer-rust) contributors, for
  the Lua analyzer, shipped unmodified

## Licence

MIT. Third-party components: `ThirdPartyNotices.txt` in the extension's folder. No game assets are
redistributed.

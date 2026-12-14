# Alamo Engine Tools - Empire at War Edit

Visual Studio Code extension and language server for **Star Wars: Empire at War** and **Forces of
Corruption** mod development.

> **Preview release.** Not every feature is complete. Behaviour may change between versions.

- [Documentation](https://aet-sweaw-modding.readthedocs.io/eaw-edit/): installation, features,
  settings, diagnostics, and troubleshooting
- [Marketplace](https://marketplace.visualstudio.com/items?itemName=AlamoEngineTools.aet-eaw-edit)
  and [releases](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/releases)
- [Changelog](PG.StarWarsGame.LSP.Client.VSCode/aet-eaw-edit/CHANGELOG.md)
- [Issues](https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues)

The released extension runs on Windows 11 (x64) and needs Visual Studio Code 1.107 or later.

## Development

Building needs git, the .NET 10 SDK, and Node.js:

```sh
git clone https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp.git PG.StarWarsGame.LSP
cd PG.StarWarsGame.LSP
./setup-workspace.sh            # or: pwsh ./setup-workspace.ps1
dotnet build PG.StarWarsGame.LSP.slnx
```

[CONTRIBUTING.md](CONTRIBUTING.md) covers the sibling repositories, formatting, packaging, and
releases.

## Acknowledgements

- **EvilBobTheBob** ([@andrewfullard](https://github.com/andrewfullard)), of Phoenix Rising and
  EaWX, for [`eaw-lua-debugger`](https://github.com/andrewfullard/eaw-lua-debugger), which
  documented the protocol the Lua debugger is built on
- **CppCXY** and the [EmmyLua](https://github.com/EmmyLuaLs/emmylua-analyzer-rust) contributors, for
  the Lua analyzer, shipped unmodified

## Licence

[MIT](LICENSE). Third-party components and prior work:
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md). Every release carries an SPDX SBOM per artifact.
No game assets are redistributed.

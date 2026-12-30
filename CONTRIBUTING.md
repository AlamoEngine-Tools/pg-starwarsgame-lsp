# Contributing

## Building from source

**git, the .NET 10 SDK and Node.js.** The server builds against sibling repositories listed in `workspace.deps`; the setup script clones them next to this repo.

```
git clone https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp.git PG.StarWarsGame.LSP
cd PG.StarWarsGame.LSP
./setup-workspace.sh            # or: pwsh ./setup-workspace.ps1
dotnet build PG.StarWarsGame.LSP.slnx
```

- **Back in sync** - the same command: fast-forwards this repo and the owned repos (`schema/`, `baseline/`) on their default branch, moves ModVerify and PetroglyphTools to their pinned commits
  - A repo with uncommitted changes or on another branch is left alone and reported
- **State without changes** - `./setup-workspace.sh check`
- **E2E data** - `--groups build,e2e` adds `baseline/`; the game files in `eaw/` and `foc/` are not distributable
- **Cross-repo changes** - a schema or baseline branch named like the LSP branch, only when that repo changes; CI on the pull request builds against it, and against the default branch otherwise
- **Formatting** - Rider's Reformat Code; CI checks C# with JetBrains' command-line cleanup (`dotnet tool restore`, then `dotnet jb cleanupcode` as in `.github/workflows/test.yml`) and TypeScript with Prettier, its defaults (`npm run format` in the extension folder; `npm run lint` checks it, and Rider and VS Code are set to format TypeScript with it)
- **Package** - `pwsh ./scripts/stage-bundled-executables.ps1` puts the server and the pinned Lua analyzer into the extension's `server/` folder, then `npm run package` in the extension folder; an extension run from source also picks up a staged server
  - CI also writes every bundled component into `ThirdPartyNotices.txt` from the two SBOMs (`scripts/third-party-notices.js`) and checks the package against them (`scripts/check-vsix.ps1`); a local package holds the hand-written notices alone
- **External update** - the wanted commit checked out in `../ModVerify` or `../PetroglyphTools`, then `./setup-workspace.sh record` and a commit of `workspace.deps`

## Rules CI Enforces

A pull request that breaks one of these fails its checks. Each rule names the check that holds it.

### Texts a User Reads

Every label, tooltip, message and diagnostic lives in a catalogue, never in the code that shows it:
`package.nls.json` for the manifest, `l10n/bundle.l10n.json` for the extension and its panels,
`PG.StarWarsGame.LSP.Core/Resources/ServerMessages.resx` for the server.

- **In a catalogue** - `npm run lint` fails a manifest or extension text written in place;
  `ServerTextsInPlaceTest` fails a server text written in place, and `ServerMessagesCoverageTest` a
  catalogue entry nothing uses
- **ASCII only** - `-`, `...`, `->` and straight quotes; in code comments too (`npm run lint`)
- **Full stops** - every sentence of a message ends with one; a label, a title and a code lens take
  none
- **Capital after `": "`** - `Damage type: Laser`; before a value or a code literal, `" - "` instead
- **No second person** - a text names the state or the action, never the reader: `Waiting for input`
- **No inner workings** - a text names what the reader sees in the editor, not the parts the
  extension is built from (server, index, layer); the lint records the uses there are and fails a
  new one
- **Log lines and the bug report** stay English and outside the catalogues; a line the lint would
  flag for that carries `// l10n-exempt: <reason>` above it

### Formatting

- **C#** - as Rider's Reformat Code leaves it; CI runs the same engine and fails on any difference
- **TypeScript** - Prettier with its defaults, and ESLint (`npm run lint`)

### Protocol and Packages

- **Both halves of a request** - a server endpoint without a caller in the extension fails
  `ProtocolMethodContractTest`; the two land in one pull request
- **Diagnostic ids are append-only** - an id is a suppression contract in author files and is never
  reused or renumbered
- **Workflows** - an action is named by its commit with its release in a comment, and no job
  downloads a tool with `npx` (`scripts/workflows.test.js`)
- **The package** - no development files, and notices that name every bundled component
  (`scripts/check-vsix.ps1`)

## Commits and Pull Requests

The project board follows linked pull requests, so the links are part of the work.

- **Commit subject** - `type(#issue): short description`, imperative; types `feat`, `fix`, `chore`,
  `docs`, `test`, `refactor`, `perf`, `ci`. One issue per commit where possible
- **Pull request body** - `Closes #n` for every issue it finishes, one keyword per number, and
  `Part of #parent` for partial progress on a parent issue
- **One workstream per pull request** - related sub-issues of one feature together, one commit each
- **Server and extension halves together** - a request and its caller are never split across two
  pull requests

### Releasing

**GitHub Actions, two runs.** Maintainers only.

1. **Prepare Release** - Actions tab, input `version`; branch `release/v<version>` with the version bump, and its pull request
2. **Changelog** - the `## <version>` section of the extension's `CHANGELOG.md`, committed to that branch; the push runs CI
3. **Merge** the pull request into `master`
4. **Release** - Actions tab, on `master`; tests and builds, then waits
5. **Approve** - one approval in the `release` environment publishes everything: GitHub release with the changelog section as notes, tag, Marketplace
   - All or nothing: a draft release first, the Marketplace next, the draft made public last; a failure removes the draft
6. **Board** - the same run, once the release is public: milestone `Release <version>` closed, its open issues moved to the next release milestone or back to Backlog, the label `Reported in <version>` created; it needs the `BOARD_TOKEN` secret

- **Schema first** - the schema version the server is built against must already be released; eaw-schema releases the same way, Prepare Release then Release, and nothing publishes on a merge
- **Nothing automatic** - no step starts the next; the release branch reaches `master` only through the merge

## Issues and the board

**One board, one status per issue.** The project board
[EaWEdit - PG.StarWarsGame.LSP](https://github.com/orgs/AlamoEngine-Tools/projects/4) holds every
open issue. Pull requests are never added to it: a pull request shows through the issues it
links, and `scripts/board-sync.js` archives any pull request item it finds.

- **Status** - where an issue stands: New, In Triage, Backlog, Planned, In Progress, In Review, Done
- **Milestone** - the release that ships it, set from Planned on; an issue without a release has none
- **Type** - Bug, Feature or Task; a Task is a sub-issue of a Feature or a chore of its own
- **Priority and Effort** - set at triage; Effort only on Features and Bugs
- **Labels** - the area, `Reported in x.y.z` for the release a report came from, and
  `Waiting for Feedback` while the reporter has the next move
- **Closing without a fix** - the close reason Not planned or Duplicate
- **Asking for an issue** - a thumbs-up reaction; the issue list sorts by reactions
- **Board setup** - statuses, views, labels and the board README live in `.github/board/`;
  `scripts/board-sync.js` applies them on every push to `master`, and an edit made in the board's
  settings is overwritten

## Documentation

The manual lives in [eaw-doc-pages](https://github.com/AlamoEngine-Tools/eaw-doc-pages), under
`src/content/docs/eaw-edit/`. A change that users notice needs:

- an entry in the extension's `CHANGELOG.md`, in the same commit: a title, one to three sentences,
  and the issue link
- a pull request to eaw-doc-pages when a manual page describes the behaviour

The READMEs change only with a requirement, the installation, a download, or a whole feature area.
Commands, settings, diagnostics, and `.pgproj` keys need no manual text: the site generates those
pages from the release.

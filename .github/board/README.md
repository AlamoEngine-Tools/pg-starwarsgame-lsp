# EaWEdit - what is being worked on

This board tracks the work on EaWEdit, the VS Code extension and language server for Empire at
War and Forces of Corruption modding. Every open issue of the repository is on it; the Milestone
column names the release an issue ships in, and an issue without one is not scheduled.

**Status**

- New: filed, not yet looked at
- In Triage: being assessed - is it a defect, what does the engine do, where does it belong
- Backlog: accepted, not scheduled for a release
- Planned: scheduled for the release in the Milestone column
- In Progress: being built
- In Review: a pull request is ready for review
- Done: closed; a fix is available with the next release

**Priority**

- P0 - Critical: blocks modding, loses data, or the release is pointless without it
- P1 - High: a wrong result the author cannot see, or asked for repeatedly with no workaround
- P2 - Medium: wrong but visible with a workaround, or planned without pressure
- P3 - Low: cosmetic, or nice to have

Priority is a judgment, not a vote count. A thumbs-up reaction on an issue is the way to ask for it; the issue list sorts by reactions.

**Effort**

Relative size on a Fibonacci scale. Only Features and Bugs carry an Effort; a Task is part of a Feature and is counted in its parent. The effort of a milestone is the sum over its Features and Bugs.

- 1: almost no effort required
- 2: low-hanging fruit
- 3: a small, contained change
- 5: a small change with average impact
- 8: a larger, complex change
- 13: a complex change that needs foundational work or is hard to diagnose
- 21: the biggest change possible in a single release cycle
- 34: too much for a single release cycle; divided into at least two

Larger features are parent issues with sub-issues; the progress bar on a parent counts its closed
sub-issues. "Blocked by" on an issue names what has to land first.

**Links**

- Repository: https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp
- Releases: https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/releases
- Bug reports and requests: https://github.com/AlamoEngine-Tools/pg-starwarsgame-lsp/issues

This README is kept in `.github/board/README.md` in the repository; a change made here is overwritten.

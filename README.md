# makefun-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/bohr888/makefun-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/bohr888/makefun-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Entry for [make.fun](https://make.fun)'s **Build the best token launch radar**
bounty: a program that reads a sealed DefiLlama snapshot of 758 protocols
and builds a ranked radar of the ones that have not launched a token yet,
with an implied value for each and a concrete farm plan.

## How it works

`main.ts` (Node 22, standard library only, no network) reads the snapshot,
scores every genuine pre-token protocol, and writes:

- `board.json` — 198 ranked rows (the 40-protocol watchlist fully covered,
  plus 158 early protocols below the $50M floor), each with an implied value
  in dollars and six farm steps
- `data.js` — the board data for the dashboard
- `dashboard/` — a static page: sortable, searchable, filterable board, a
  detail view per protocol (facts, the value maths, farm plan), and a table
  of already-launched protocols as the pricing yardstick
- `screenshots/` — three captures of the dashboard: the board, a protocol
  detail, a filtered view
- `dossier.json` — built with the vendored `makefun-board.ts` library

The value model is the entry's own, computed from the snapshot's figures
alone: **implied value = TVL × category benchmark × growth factor ×
tenure factor**, where the benchmark is the median market-cap/TVL of
launched protocols in the category (shrunk toward the overall median),
growth is the 7-day TVL change, and tenure is how long the protocol has
run with no token. No hardcoded list of names; launched protocols never
enter the board.

## Practice-window result

Two runs on the sealed snapshot produce byte-identical output: 758
protocols read, 40 on the watchlist, 198 rows scored. The board's ranks
run 1–198, implied values fall as rank ascends (top $1,579,377,049 for
Sentora Curator), every farm plan has 6 steps of 20–600 characters, the
dashboard carries no network reference, and the dossier rebuilds byte
for byte.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>

# Development

How Traverse is built and how to work on it.

## Stack

- Vite for the dev server and the production build.
- TypeScript in strict mode.
- Plain DOM and Canvas 2D, no UI framework.
- Vitest with jsdom for tests.
- sharp for generating the app and social icons from SVG.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload at http://localhost:5173 |
| `npm run build` | Type-check, then build a static site into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run the Vitest suite |
| `npm run gen:icons` | Rasterize `public/icon.svg` and `public/og-image.svg` into PNGs |

## Project layout

```
src/
  core/          playback engine, reactive store, audio, shared types, utilities
  algorithms/
    pathfinding/ bfs, dfs, dijkstra, astar, greedy, bidir, maze generators
    sorting/     bubble through radix
  controllers/   path.ts and sort.ts hold the state of each mode; lane.ts plays one
                 algorithm on a board; board.ts is the board itself plus undo history
  render/        drawing: boards, bars, race labels, particles
  learn/         tutorials, quiz logic, growth measurements
  ui/            the pieces of the page: setup, explain, compare, coach card, board input
  url/           shareable-state codec
  main.ts        builds the page, connects the pieces, keyboard, saving and links
  style.css      design tokens (per theme) and all styling
test/            Vitest suites
public/          icons and the PWA manifest source
```

## Architecture

The core idea is to precompute a run, then play it back. Choosing an algorithm or editing the board or array runs it to completion and records its full operation history. A single requestAnimationFrame loop advances a cursor through that history at the chosen speed. From this one mechanism you get variable speed, pause, single step, instant mode (durations set to zero, jump to the end), and a scrubbable timeline (replay from the start to a target index, stamped with a far-past timestamp so the frame renders settled, with no animation or sound).

Each algorithm is a self-describing module: it emits its operations plus a `pseudocode` array and an equal-length `lineNotes` array, and every operation carries a `line` index into that pseudocode (with `lineFrom` and `lineTo` when it runs through several lines). The UI is generic over a `Controller` interface, so both modes share one shell.

A pathfinding run records four kinds of step: `push` (a cell joins the frontier), `improve` (a waiting cell gets a cheaper route), `stale` (an outdated copy is thrown away), and `visit` (a cell is taken out and expanded). `PathLane` replays them to know the exact contents of the queue, stack or heap, outdated copies included, plus costs and parent links at any moment. One timeline step covers a whole visit, or a single recorded step while the Explain panel is open.

The quiz never has its own idea of what is right. Board questions read the next `visit` from the recording, and sorting questions come from the `decide` function each sort provides, which the Explain panel uses as well.

Grid lines, weights and walls are drawn once to off-screen canvases and reused until the board, the size or the theme changes.

## Algorithm notes

Pathfinding:

| Algorithm | Shortest path | Weights | Notes |
|---|---|---|---|
| BFS | Yes (fewest cells) | Ignored | Expanding rings |
| DFS | No | Ignored | Dives deep, backtracks |
| Dijkstra | Yes (lowest cost) | Used | Priority queue on cost |
| A\* | Yes (lowest cost) | Used | Manhattan or Chebyshev heuristic |
| Greedy | No (by design) | Ignored | Heuristic only, can be fooled by walls |
| Bidirectional | Yes (fewest cells) | Ignored | Two level-synchronized frontiers |

Design constraints worth keeping if you extend it: Dijkstra and A\* add cell weights to the cost; the others ignore weights on purpose. A\* stays optimal because its heuristic never overestimates (entering any cell costs at least one). Bidirectional is level-synchronized so its path length always equals BFS. Greedy is intentionally non-optimal.

Ties in the priority queues are always broken the same way: A\* prefers the cell nearer the goal, and otherwise first come, first served. The Explain panel lists the queue in that order, so the order has to be exact.

Sorting emits only five operation kinds: compare, swap, set, pivot, unpivot. Sound plays on swap and set, and only during live playback of a single sort. In a race both sides spend time only on the operations the scoreboard counts, so whoever finishes first really did less work. Any new sort should use the same vocabulary so the player and audio keep working.

A linked board is only looked at until the user edits it: it is not saved over their own board, and undo goes back to theirs. Each tab saves only the parts it changed. Anything from a link or from storage has to be checked before use, and lookups by id go through `byId`, which does not find inherited names such as `constructor`.

Links made by earlier versions must keep opening the same board. `test/live.test.ts` contains two of them.

## Adding an algorithm

- Sorting: copy `src/algorithms/sorting/bubble.ts` as a template (id, name, info, equal-length pseudocode and lineNotes, a `gen(arr)` that mutates a copy and emits operations with valid line indices, and a `decide` that says what a comparison leads to). Register it in `src/algorithms/sorting/index.ts`.
- Pathfinding: copy `src/algorithms/pathfinding/bfs.ts`; use `neighbours` to expand a cell and `finish` to package the run, and describe the steps in `say`. Register it in `src/algorithms/pathfinding/index.ts`.
- Maze: add a generator in `src/algorithms/pathfinding/maze.ts` (deterministic given the passed RNG) and list it in `MAZES` and `MAZE_LIST`.

## Tests

The suite covers:

- `algorithms`, `invariants`, `maze`, `engine`: correctness of every algorithm (pathfinding against a separate brute-force solver), pseudocode lines, and that what the Explain panel lists is what happens next.
- `truth`: reads the sentences on screen and checks every number and claim in them against a separate calculation. If you change any wording, start here.
- `quiz`, `tutorials`: quiz answers match what the algorithm then does, and the facts stated in the tutorials hold on their boards.
- `drawing`: numbers in the cells, the held value in insertion and shell sort, when sound may play, and that scrubbing shows a settled picture.
- `share`, `live`, `reopen`, `restore`: links, damaged and hostile links, links from the first release, undo, live editing, saving, and a second tab.
- `ui`, `panels`, `regressions`, `smoke`, `controllers`: the page driven like a user would, including every bug fixed so far.
- `styles`: the stylesheet only targets classes that exist.

`test/harness.ts` boots the real app in jsdom with a fake clock. jsdom has no layout and no canvas, so check visual changes in a real browser as well.

## Deploying

`npm run build` outputs a static `dist/`. The repository includes a GitHub Actions workflow (`.github/workflows/deploy.yml`) that builds and publishes to GitHub Pages on every push to `main`. It sets the base path to the repository name and an absolute site URL so social previews resolve. The app also runs on any static host with the base path set to `/`.

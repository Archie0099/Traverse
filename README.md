# Traverse

Traverse is an interactive visualizer for pathfinding and sorting algorithms. Pick an algorithm, watch it run step by step, see what it is holding in memory and why it makes each decision, and compare it with the others on the same board or array.

Live demo: https://archie0099.github.io/Traverse/

![Traverse demo](docs/demo.gif)

## Features

- **Pathfinding:** BFS, DFS, Dijkstra, A\*, Greedy Best-First, and Bidirectional search on a grid you can paint with walls and weighted cells, with optional diagonal movement and four maze generators. Once a run has finished, the route updates while you drag the start, the goal, or a wall.
- **Sorting:** eleven algorithms (Bubble, Insertion, Selection, Merge, Quick, Heap, Shell, Cocktail, Comb, Gnome, Radix) on arrays that start out random, nearly sorted, reversed, or with few distinct values.
- **Explain panel:** every step described with its real numbers, the pseudocode lines it runs, and the queue, stack, priority queue, pivot, or merge buffer as it is at that moment. The costs are also shown in the grid cells.
- **Quiz mode:** playback stops at a decision and asks what the algorithm does next. You answer on the board or with two buttons.
- **Compare panel:** every algorithm measured on your current board or array, plus a chart of how each sort grows with the size of the array.
- **Races:** two algorithms side by side on the same board or the same array.
- **Tutorials:** six short guided ones, from how BFS works to when quicksort stops being quick.
- **Controls:** play, pause, step forward and back, a timeline you can drag, adjustable speed, undo and redo, keyboard shortcuts, and optional sound for sorting.
- **Sharing and saving:** a Share button puts the whole board or array into the link. Your last board is also kept in the browser, so it is still there after a reload.
- **Offline:** three color themes, works on phones, and can be installed as an app that runs without a connection after the first visit.

## Getting started

```bash
npm install
npm run dev
```

Then open http://localhost:5173. To make a production build, run `npm run build`, which type-checks the code and writes a static site to `dist/` that you can serve from any host. Everything runs in your browser; there is no backend.

## How it works

Traverse computes a run first and plays it back afterwards. Each algorithm runs to completion and records every decision it makes, for example "this cell joined the queue at cost 7, reached from that one". An animation loop then moves through that recording at the chosen speed. Pausing, stepping back, the timeline, races, and the quiz all come from that one idea, because the state at any moment can be rebuilt by replaying the recording up to that point.

The app is built with Vite and TypeScript. Rendering is plain Canvas 2D with no UI framework.

## Tests

```bash
npm test
```

The Vitest suite checks every pathfinding result against a separate brute-force solver on hundreds of random boards, every sort on every starting order, that the cell shown as next is the one actually taken, that quiz answers match what the algorithm then does, and that the claims made in the tutorials are true. It also drives the whole page in jsdom: painting, undo, resizing, sharing, saving, and the keyboard.

## License

MIT, see [LICENSE](LICENSE).

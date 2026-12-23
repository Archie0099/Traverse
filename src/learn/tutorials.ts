import type { ArrayOrder } from "../core/types";
import { WEIGHT } from "../core/constants";
import { makeRng } from "../core/util/rng";
import { MAZES } from "../algorithms/pathfinding/maze";
import { dirsFor } from "../algorithms/pathfinding/util";

/* ===========================================================================
 * Guided tutorials. Each step drives the visualizer through the Director API
 * (implemented in main.ts) and shows a plain-language explanation. The boards
 * are deterministic, and test/tutorials.test.ts checks that what the text says
 * about them is true.
 * ===========================================================================*/

export interface PathOpts {
  rows: number;
  cols: number;
  start: [number, number];
  end: [number, number];
  walls: boolean[][];
  weights: number[][];
  algo: string;
  /** Second algorithm: shows a race. */
  versus?: string;
  diagonal?: boolean;
}
export interface SortOpts {
  size: number;
  seed: number;
  algoA: string;
  /** Second algorithm: shows a race. */
  versus?: string;
  order?: ArrayOrder;
}

export interface Director {
  show(tab: "explain" | "compare"): void;
  loadPath(opts: PathOpts): void;
  loadSort(opts: SortOpts): void;
  play(): void;
}

export interface TutorialStep {
  text: string;
  run?: (d: Director) => void;
}
export interface Tutorial {
  id: string;
  title: string;
  blurb: string;
  steps: TutorialStep[];
}

/* ----- board builders (fixed 13×21 stage) ----- */
const R = 13;
const C = 21;
const S: [number, number] = [6, 2];
const E: [number, number] = [6, 18];

const ones = (): number[][] => Array.from({ length: R }, () => new Array<number>(C).fill(1));
const noWalls = (): boolean[][] => Array.from({ length: R }, () => new Array<boolean>(C).fill(false));

function weightedBand(): number[][] {
  const w = ones();
  for (let r = 4; r < R; r++) for (let c = 9; c <= 12; c++) w[r][c] = WEIGHT;
  return w;
}

/** A wall with its open side facing the start, so heading straight for the goal walks into a pocket. */
function pocket(): boolean[][] {
  const w = noWalls();
  for (let r = 3; r <= 9; r++) w[r][13] = true;
  for (let c = 9; c <= 13; c++) w[3][c] = w[9][c] = true;
  return w;
}

function scatterWalls(seed: number): boolean[][] {
  const { walls } = MAZES.scatter.generate(R, C, makeRng(seed));
  for (const [r0, c0] of [S, E]) {
    for (const [dr, dc] of [[0, 0], ...dirsFor(true)]) {
      const row = walls[r0 + dr];
      if (row && c0 + dc >= 0 && c0 + dc < C) row[c0 + dc] = false;
    }
  }
  return walls;
}

function board(algo: string, versus?: string, walls = noWalls(), weights = ones()): PathOpts {
  return { rows: R, cols: C, start: S, end: E, walls, weights, algo, versus };
}

export const TUTORIALS: Tutorial[] = [
  {
    id: "bfs101",
    title: "How BFS finds the shortest path",
    blurb: "A queue, a ring of cells, and why the first arrival wins.",
    steps: [
      {
        text: "Breadth-first search keeps a queue of cells waiting their turn (outlined). It takes the one at the front, then adds its new neighbours at the back. The numbers are steps from the start. Watch them grow in even rings.",
        run: (d) => {
          d.show("explain");
          d.loadPath(board("bfs"));
          d.play();
        },
      },
      {
        text: "Because every cell in one ring is explored before the next ring begins, the first time BFS takes the goal from the queue it has used the fewest steps possible. Here there is a pocket in the way, and the route is still the shortest one around it.",
        run: (d) => {
          d.loadPath(board("bfs", undefined, pocket()));
          d.play();
        },
      },
    ],
  },
  {
    id: "astar-vs-dijkstra",
    title: "A* vs Dijkstra: exploring smarter",
    blurb: "Equally cheap routes, with far fewer cells explored.",
    steps: [
      {
        text: "Both searches start from the same place and both guarantee a route of the lowest cost. Dijkstra (A) spreads out in every direction. A* (B) also estimates how far each cell still is from the goal, and tries the promising ones first.",
        run: (d) => {
          d.show("explain");
          d.loadPath(board("dijkstra", "astar", scatterWalls(3)));
          d.play();
        },
      },
      {
        text: "Here is A* on its own. Each number is f: the cost so far plus the estimate still to go. The smallest f always goes next, so cells that lead away from the goal wait, often forever. The priority queue in the Explain panel shows the sums.",
        run: (d) => {
          d.show("explain");
          d.loadPath(board("astar", undefined, scatterWalls(3)));
          d.play();
        },
      },
    ],
  },
  {
    id: "weights",
    title: "Weights change the route",
    blurb: "Fewest steps and lowest cost are not the same thing.",
    steps: [
      {
        text: `The marked cells cost ${WEIGHT} to enter instead of 1, like mud. BFS (A) only counts steps, so it walks straight through. Dijkstra (B) adds up what each step costs. Compare the two routes and their costs when they finish.`,
        run: (d) => {
          d.show("explain");
          d.loadPath(board("bfs", "dijkstra", noWalls(), weightedBand()));
          d.play();
        },
      },
      {
        text: "Now the scoreboard for all six on this same board. Only Dijkstra and A* look at the weights, and only they find the cheapest route. The others are not broken, they are answering a different question.",
        run: (d) => {
          d.show("compare");
          d.loadPath(board("dijkstra", undefined, noWalls(), weightedBand()));
          d.play();
        },
      },
    ],
  },
  {
    id: "greedy-trap",
    title: "Greedy's blind spot",
    blurb: "Fast, until something stands in the way.",
    steps: [
      {
        text: "Greedy best-first always takes the cell that looks closest to the goal and ignores how far it has already walked. On this board it explores far fewer cells than BFS, but look at the detour it settles for.",
        run: (d) => {
          d.show("explain");
          d.loadPath(board("greedy", "bfs", scatterWalls(3)));
          d.play();
        },
      },
      {
        text: "A* fixes this with one extra number. By adding the cost so far to the estimate, it notices when a direct-looking route has become expensive and goes back for a better one. It explores a little more and finds the shortest route.",
        run: (d) => {
          d.show("explain");
          d.loadPath(board("greedy", "astar", scatterWalls(3)));
          d.play();
        },
      },
    ],
  },
  {
    id: "sort-showdown",
    title: "Sorting showdown: Merge vs Bubble",
    blurb: "What n log n against n² looks like.",
    steps: [
      {
        text: "The same 50 values, the same speed. Merge sort (A) sorts small pieces and merges them. Bubble sort (B) swaps neighbours over and over. Each step on screen is one comparison, swap or write, so whoever finishes first needed fewer of them.",
        run: (d) => {
          d.show("explain");
          d.loadSort({ size: 50, seed: 1234, algoA: "merge", versus: "bubble" });
          d.play();
        },
      },
      {
        text: "The chart shows how each sort grows. When the array doubles, bubble sort needs about four times the work, while merge sort needs only a little over twice. Each line on the left scale is ten times the one below it, so the gap is far bigger than it looks.",
        run: (d) => {
          d.show("compare");
          d.loadSort({ size: 50, seed: 1234, algoA: "merge", versus: "bubble" });
        },
      },
    ],
  },
  {
    id: "quick-worst-case",
    title: "When quicksort stops being quick",
    blurb: "The starting order matters more than you think.",
    steps: [
      {
        text: "On shuffled data quicksort (A) needs fewer operations than merge sort (B). Its pivot usually lands somewhere in the middle, so each pass splits the work roughly in half.",
        run: (d) => {
          d.show("explain");
          d.loadSort({ size: 48, seed: 5, algoA: "quick", versus: "merge" });
          d.play();
        },
      },
      {
        text: "Now the same race on a reversed array. This quicksort always picks the last value as its pivot, which here is the smallest or the largest every time. Nothing gets split, and it turns into an n² sort. Merge sort does not care.",
        run: (d) => {
          d.show("explain");
          d.loadSort({ size: 48, seed: 5, algoA: "quick", versus: "merge", order: "reversed" });
          d.play();
        },
      },
    ],
  },
];

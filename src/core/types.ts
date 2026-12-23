/* ===========================================================================
 * Shared contracts. Every algorithm and controller implements these, which is
 * what lets the UI, player, and learning mode stay generic over both modes.
 * ===========================================================================*/

export interface AlgorithmInfo {
  id: string;
  name: string;
  /** Complexity summary, e.g. "Time O(V+E) · Space O(V)". */
  complexity: string;
  tags: string[];
  /** Plain-language one-paragraph description. */
  description: string;
}

/* ----- Readout / legend (UI reads these from the active controller) ------- */

export interface Stat {
  key: string;
  value: string;
}

export interface LegendItem {
  kind: "dot" | "square" | "outline" | "line" | "gradient" | "text";
  /** CSS color, or a CSS gradient string when kind === "gradient". */
  color: string;
  label: string;
}

/* ----- The engine contract a controller fulfils -------------------------- */

export interface Controller {
  /** Total steps in the precomputed run (for the scrubber). */
  readonly total: number;
  /** Current playback cursor. */
  readonly cursor: number;

  /** Bind the drawing context + CSS-pixel viewport, then (re)layout. */
  setViewport(ctx: CanvasRenderingContext2D, cssW: number, cssH: number): void;
  /** Precompute the run if state is dirty. Idempotent. */
  prepare(): void;
  /** One timeline step per recorded decision (true) or per cell / operation (false). */
  setFine(on: boolean): void;
  /** Reset the cursor to the very start, fully settled (no animation/sound). */
  seekStart(): void;
  /** Jump to the end at time t. */
  seekEnd(t: number): void;
  /** True once the cursor has consumed the whole run. */
  isComplete(): boolean;
  /** Advance n steps, stamping animation at time t. `live` enables sound. */
  stepForward(n: number, t: number, live: boolean): void;
  /** Draw the current frame at time t. */
  render(t: number): void;

  /* descriptive surface (info card, learning mode, readout, legend) */
  info(): AlgorithmInfo;
  pseudocode(): string[];
  /** Pseudocode line index active at the current cursor, or -1. */
  activeLine(): number;
  /** First and last line the current step runs through (both equal activeLine for one-liners). */
  activeSpan(): [number, number];
  /** Plain-language narration of the current step. */
  narration(): string;
  /** What the highlighted pseudocode line is for in general, or "" when nothing is highlighted. */
  lineNote(): string;
  stats(): Stat[];
  legend(): LegendItem[];
  hint(): string;
  /** The working memory at the current step: queue, stack, held value, merge buffer... */
  memory(): MemoryView[];
  /** A question about what happens next, or null when there is nothing worth asking here. */
  question(): Question | null;
}

export interface MemoryView {
  title: string;
  /** Which end comes out next, or what the values mean. */
  note: string;
  items: { label: string; value?: string; cell?: Cell; next?: boolean; /** An outdated copy that will be thrown away. */ old?: boolean }[];
  /** How many more items there are beyond the ones listed. */
  more: number;
}

/** A quiz question. Cell questions are answered on the board, the rest with two buttons. */
export type Question =
  | {
      kind: "cell";
      prompt: string;
      isRight(cell: Cell): boolean;
      /** Whether the cell is one the algorithm could take at all. */
      isCandidate(cell: Cell): boolean;
      answer: Cell;
      because: string;
    }
  | { kind: "choice"; prompt: string; options: [string, string]; answer: 0 | 1; because: string };

/* ===========================================================================
 * Pathfinding
 * ===========================================================================*/

export interface Cell {
  r: number;
  c: number;
}

export interface PathProblem {
  rows: number;
  cols: number;
  walls: boolean[][];
  /** Per-cell movement cost, ≥ 1. */
  weights: number[][];
  start: Cell;
  end: Cell;
  /** Allow 8-neighbour (diagonal) movement. */
  diagonal: boolean;
}

/**
 * One recorded decision. The whole run is a list of these, which is what lets the
 * app show the real frontier, costs and pseudocode line at any point in time.
 *
 *   push     a cell joins the frontier
 *   improve  a waiting cell gets a cheaper route
 *   stale    an outdated copy is taken out and ignored
 *   visit    a cell is taken from the frontier and expanded
 */
export interface PathOp {
  t: "push" | "improve" | "stale" | "visit";
  r: number;
  c: number;
  /** Cost (or steps) from the start - from the goal for side 1. */
  g: number;
  /** Estimated distance left, or 0 for searches that do not estimate. */
  h: number;
  /** Pseudocode line this happens on. */
  line: number;
  /** First line of the block this step runs through, when it covers more than one. */
  lineFrom?: number;
  /** The cell being expanded when this one was reached. */
  from?: Cell;
  /** Which search did it (0 = from start, 1 = from goal). Bidirectional only. */
  side?: 0 | 1;
}

/** One expansion event in visit order. */
export interface VisitStep {
  r: number;
  c: number;
  line: number;
  side?: 0 | 1;
}

export interface PathRun {
  ops: PathOp[];
  /** Just the visits, in order. */
  order: VisitStep[];
  /** Final path start→end, empty if none found. */
  path: Cell[];
  found: boolean;
}

export interface Frontier {
  /** What the waiting cells are kept in, in words the pseudocode also uses. */
  name: "Queue" | "Stack" | "Priority queue";
  /** What decides who comes out next: smallest g, h or f = g + h, or the newest. */
  key: "g" | "h" | "f" | "newest";
}

export interface PathfindingAlgorithm {
  id: string;
  name: string;
  info: AlgorithmInfo;
  pseudocode: string[];
  /** Same length as `pseudocode`; plain-language gloss per line for learning mode. */
  lineNotes: string[];
  /** Whether the algorithm respects cell weights (teaching invariant). */
  usesWeights: boolean;
  /** What the returned route is guaranteed to be, so the UI never oversells it. */
  guarantee: "fewest-cells" | "lowest-cost" | "none";
  frontier: Frontier;
  /** One sentence about a recorded step, using its real numbers. */
  say(op: PathOp): string;
  run(p: PathProblem): PathRun;
}

/* ===========================================================================
 * Sorting
 * ===========================================================================*/

export type SortOpType = "cmp" | "swap" | "set" | "pivot" | "unpivot";

export interface SortOp {
  t: SortOpType;
  /** Primary index (or pivot index). */
  i: number;
  /** Secondary index (cmp/swap). */
  j?: number;
  /** Value to write (set). */
  v?: number;
  /** Pseudocode line highlighted for this op. */
  line: number;
  /** First and last line this step runs through, when it covers more than `line` itself. */
  lineFrom?: number;
  lineTo?: number;
  /** Value held outside the array while others shift (insertion and shell sort). */
  held?: number;
  /** Slot left empty by the held value. What the array still stores there is a leftover. */
  hole?: number;
  /** Merge sort only: values waiting in the merge buffer after this op. */
  buffer?: number[];
  /** Radix only: the digit position this pass sorts by (1, 10, 100). */
  digit?: number;
  /** The part of the array being worked on, inclusive. */
  span?: [number, number];
}

/** What a comparison decides. Drives both the narration and quiz mode. */
export interface Decision {
  ask: string;
  options: [string, string];
  /** Index into `options` of what the algorithm does. */
  answer: 0 | 1;
  because: string;
}

/** Ways the starting array can be arranged. */
export type ArrayOrder = "random" | "nearly" | "reversed" | "few";

export interface SortingAlgorithm {
  id: string;
  name: string;
  info: AlgorithmInfo;
  pseudocode: string[];
  lineNotes: string[];
  /** Emit the op stream for a fresh copy of `arr` (mutates the copy). */
  gen(arr: number[]): SortOp[];
  /**
   * What happens after comparing x (at op.i) with y (at op.j, or the held value).
   * Absent for sorts that never compare.
   */
  decide?(op: SortOp, x: number, y: number): Decision;
}

/* ===========================================================================
 * Maze generation
 * ===========================================================================*/

import type { RNG } from "./util/rng";

export interface MazeResult {
  walls: boolean[][];
  weights?: number[][];
}

export interface MazeGenerator {
  id: string;
  name: string;
  generate(rows: number, cols: number, rng: RNG): MazeResult;
}

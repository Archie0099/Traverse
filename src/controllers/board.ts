import type { Cell } from "../core/types";
import { makeGrid } from "../algorithms/pathfinding/util";
import { clamp } from "../core/util/easing";

/** Everything the user can draw: the grid itself plus the two endpoints. */
export interface Board {
  rows: number;
  cols: number;
  walls: boolean[][];
  weights: number[][];
  start: Cell;
  end: Cell;
}

export function emptyBoard(rows: number, cols: number): Board {
  return { rows, cols, walls: makeGrid(rows, cols, () => false), weights: makeGrid(rows, cols, () => 1), ...defaultEnds(rows, cols) };
}

export function defaultEnds(rows: number, cols: number): { start: Cell; end: Cell } {
  const r = Math.floor(rows / 2);
  return { start: { r, c: Math.max(1, Math.round(cols * 0.18)) }, end: { r, c: Math.min(cols - 2, Math.round(cols * 0.82)) } };
}

export function copyBoard(b: Board): Board {
  return {
    rows: b.rows,
    cols: b.cols,
    walls: b.walls.map((row) => row.slice()),
    weights: b.weights.map((row) => row.slice()),
    start: { ...b.start },
    end: { ...b.end },
  };
}

export function hasPaint(b: Board): boolean {
  return b.walls.some((row) => row.includes(true)) || b.weights.some((row) => row.some((w) => w > 1));
}

/** Endpoints of a board moved onto a grid of another size, keeping their relative positions. */
export function scaleEnds(b: Board, rows: number, cols: number): { start: Cell; end: Cell } {
  const fit = (cell: Cell): Cell => ({
    r: clamp(Math.round(((cell.r + 0.5) / b.rows) * rows - 0.5), 0, rows - 1),
    c: clamp(Math.round(((cell.c + 0.5) / b.cols) * cols - 0.5), 0, cols - 1),
  });
  const start = fit(b.start);
  const end = fit(b.end);
  return start.r === end.r && start.c === end.c ? defaultEnds(rows, cols) : { start, end };
}

/** Undo / redo over whole-board snapshots. Boards are small, so this stays simple. */
export class History {
  private past: Board[] = [];
  private future: Board[] = [];

  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }
  /** Remember how the board looked before a change. */
  record(before: Board): void {
    this.past.push(before);
    if (this.past.length > 100) this.past.shift();
    this.future.length = 0;
  }
  undo(now: Board): Board | null {
    const b = this.past.pop();
    if (b) this.future.push(copyBoard(now));
    return b ?? null;
  }
  redo(now: Board): Board | null {
    const b = this.future.pop();
    if (b) this.past.push(copyBoard(now));
    return b ?? null;
  }
}

/** Cells from `a` (exclusive) to `b` (inclusive), moving one row or column at a time so walls never leak. */
export function cellsBetween(a: Cell, b: Cell): Cell[] {
  const out: Cell[] = [];
  const dr = Math.abs(b.r - a.r);
  const dc = Math.abs(b.c - a.c);
  const sr = Math.sign(b.r - a.r);
  const sc = Math.sign(b.c - a.c);
  let { r, c } = a;
  let doneR = 0;
  let doneC = 0;
  while (doneR < dr || doneC < dc) {
    // advance along whichever axis is furthest behind the ideal line
    if (doneC >= dc || (doneR < dr && (doneR + 0.5) * dc < (doneC + 0.5) * dr)) {
      r += sr;
      doneR++;
    } else {
      c += sc;
      doneC++;
    }
    out.push({ r, c });
  }
  return out;
}

import type { Cell, PathOp, PathProblem, PathRun } from "../../core/types";

export type Dir = readonly [number, number];

export const ORTHO: Dir[] = [
  [-1, 0],
  [0, 1],
  [1, 0],
  [0, -1],
];
export const DIAG: Dir[] = [
  [-1, 1],
  [1, 1],
  [1, -1],
  [-1, -1],
];
const ALL: Dir[] = [...ORTHO, ...DIAG];

export function dirsFor(diagonal: boolean): Dir[] {
  return diagonal ? ALL : ORTHO;
}

/** Walkable neighbours of a cell, in the fixed order up, right, down, left (then diagonals). */
export function neighbours(p: PathProblem, at: Cell): Cell[] {
  const out: Cell[] = [];
  for (const [dr, dc] of dirsFor(p.diagonal)) {
    const r = at.r + dr;
    const c = at.c + dc;
    if (r >= 0 && c >= 0 && r < p.rows && c < p.cols && !p.walls[r][c]) out.push({ r, c });
  }
  return out;
}

/**
 * Admissible heuristic for the movement model (entering a cell costs ≥1):
 * Manhattan for 4-neighbour grids, Chebyshev when diagonals are allowed.
 */
export function heuristic(diagonal: boolean, r: number, c: number, e: Cell): number {
  const dr = Math.abs(r - e.r);
  const dc = Math.abs(c - e.c);
  return diagonal ? Math.max(dr, dc) : dr + dc;
}

export function makeGrid<T>(rows: number, cols: number, fill: () => T): T[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, fill));
}

export const same = (a: Cell, b: Cell): boolean => a.r === b.r && a.c === b.c;

/** Package a finished search: derive the visit order and walk the parent links for the route. */
export function finish(p: PathProblem, ops: PathOp[], parent: (Cell | null)[][], found: boolean): PathRun {
  const order = ops.filter((o) => o.t === "visit").map(({ r, c, line, side }) => ({ r, c, line, side }));
  return { ops, order, path: found ? walkBack(parent, p.end, p.start) : [], found };
}

/** Follow parent links from `from` until `to`, returned in travel order (`to` first). */
export function walkBack(parent: (Cell | null)[][], from: Cell, to: Cell): Cell[] {
  const path: Cell[] = [];
  let limit = parent.length * (parent[0]?.length ?? 0) + 1;
  for (let cur: Cell | null = from; cur && limit-- > 0; cur = parent[cur.r][cur.c]) {
    path.push({ r: cur.r, c: cur.c });
    if (same(cur, to)) break;
  }
  return path.reverse();
}

/* ----- wording shared by the step descriptions ----- */

/** "row 4, column 7", counting from 1 like people do. */
export const place = (c: Cell): string => `row ${c.r + 1}, column ${c.c + 1}`;

export const count = (n: number, noun: string): string => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** Where a cell sits relative to the one it was reached from. */
export function side(op: PathOp): string {
  if (!op.from) return "";
  const v = op.r < op.from.r ? "above" : op.r > op.from.r ? "below" : "";
  const h = op.c < op.from.c ? "left" : op.c > op.from.c ? "right" : "";
  if (v && h) return `${v} ${h}`;
  return v || `to the ${h}`;
}

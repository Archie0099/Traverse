import type { Cell, PathOp, PathProblem, PathRun } from "../../core/types";
import { MinHeap } from "../../core/util/heap";
import { finish, heuristic, makeGrid, neighbours, same } from "./util";

interface Node extends Cell {
  g: number;
  h: number;
  /** Order of arrival, so equal priorities come out first-in, first-out. */
  seq: number;
}

/**
 * Dijkstra and A* are the same loop with a different idea of "smallest", so they
 * share it. Dijkstra passes `guided = false`, which makes h zero everywhere.
 *
 * Ties are broken by the lower estimate, then by arrival. For A* that means that of
 * two equally promising cells the one nearer the goal goes first, which avoids
 * sweeping through whole plateaus of equal f. It never affects the route's cost.
 *
 * Both pseudocode listings use the same line layout; see dijkstra.ts and astar.ts.
 */
export function cheapestFirst(p: PathProblem, guided: boolean): PathRun {
  const g = makeGrid(p.rows, p.cols, () => Infinity);
  const done = makeGrid(p.rows, p.cols, () => false);
  const parent = makeGrid<Cell | null>(p.rows, p.cols, () => null);
  const ops: PathOp[] = [];
  const heap = new MinHeap<Node>((a, b) => {
    const d = a.g + a.h - (b.g + b.h);
    return d < 0 || (d === 0 && (a.h < b.h || (a.h === b.h && a.seq < b.seq)));
  });
  const estimate = (c: Cell): number => (guided ? heuristic(p.diagonal, c.r, c.c, p.end) : 0);
  let seq = 0;
  let found = false;

  g[p.start.r][p.start.c] = 0;
  heap.push({ ...p.start, g: 0, h: estimate(p.start), seq: seq++ });
  ops.push({ t: "push", ...p.start, g: 0, h: estimate(p.start), line: 2, lineFrom: 1 });

  for (let cur = heap.pop(); cur; cur = heap.pop()) {
    const at = { r: cur.r, c: cur.c, g: cur.g, h: cur.h };
    if (done[cur.r][cur.c]) {
      ops.push({ t: "stale", ...at, line: 5, lineFrom: 4 });
      continue;
    }
    done[cur.r][cur.c] = true;
    found = same(cur, p.end);
    ops.push({ t: "visit", ...at, line: found ? 7 : 4, lineFrom: found ? 6 : 3 });
    if (found) break;
    for (const n of neighbours(p, cur)) {
      if (done[n.r][n.c]) continue;
      const cost = cur.g + p.weights[n.r][n.c];
      const known = g[n.r][n.c];
      if (cost >= known) continue;
      const h = estimate(n);
      g[n.r][n.c] = cost;
      parent[n.r][n.c] = cur;
      heap.push({ ...n, g: cost, h, seq: seq++ });
      ops.push({ t: known === Infinity ? "push" : "improve", ...n, g: cost, h, line: known === Infinity ? 12 : 11, lineFrom: 8, from: cur });
    }
  }
  return finish(p, ops, parent, found);
}

import type { PathfindingAlgorithm, PathOp, PathProblem, PathRun, Cell } from "../../core/types";
import { count, finish, heuristic, makeGrid, neighbours, place, same, side } from "./util";
import { MinHeap } from "../../core/util/heap";

const pseudocode = [
  "function GreedyBestFirst(start, goal):",
  "  heap ← [start], ordered by h; seen ← {start}",
  "  while heap is not empty:",
  "    cell ← heap.takeSmallest()",
  "    if cell = goal: return path",
  "    for each neighbour n of cell:",
  "      if n is open and not seen:",
  "        seen.add(n); parent[n] ← cell",
  "        heap.add(n) with priority h(n)",
  "  return no path",
];

const lineNotes = [
  "Greedy best-first always heads toward whatever looks closest to the goal.",
  "Put the start in a priority queue ordered by estimated distance to the goal.",
  "Keep going while the queue still holds candidates.",
  "Take the cell whose estimate to the goal is smallest.",
  "If it is the goal, stop. This route may not be the shortest.",
  "Look at each neighbour we could move into.",
  "Skip walls and cells that were already reached.",
  "Keep the first way we reached it. Greedy never reconsiders.",
  "Rank it only by how far away the goal looks, ignoring the cost so far.",
  "If the queue empties first, the goal cannot be reached.",
];

export const greedy: PathfindingAlgorithm = {
  id: "greedy",
  name: "Greedy",
  usesWeights: false,
  guarantee: "none",
  frontier: { name: "Priority queue", key: "h" },
  pseudocode,
  lineNotes,
  info: {
    id: "greedy",
    name: "Greedy Best-First Search",
    complexity: "Time O((V+E) log V) · Space O(V)",
    tags: ["Heuristic", "Ignores weights", "Non-optimal"],
    description:
      "Always expands the cell that looks closest to the goal, so it races toward the target but is not guaranteed to find the shortest path.",
  },
  say(op) {
    if (op.t === "push") {
      return op.from ? `The cell ${side(op)} looks ${count(op.h, "step")} from the goal. It joins the queue.` : `The start looks ${count(op.h, "step")} from the goal.`;
    }
    if (op.line === 4) return `Reached the goal in ${count(op.g, "step")}. Greedy never checked whether a shorter way exists.`;
    return `Take ${place(op)}: at ${count(op.h, "step")} away it looks closest to the goal.`;
  },
  run(p: PathProblem): PathRun {
    const seen = makeGrid(p.rows, p.cols, () => false);
    const parent = makeGrid<Cell | null>(p.rows, p.cols, () => null);
    const ops: PathOp[] = [];
    const heap = new MinHeap<Cell & { g: number; h: number; seq: number }>((a, b) => a.h < b.h || (a.h === b.h && a.seq < b.seq));
    const h = (c: Cell): number => heuristic(p.diagonal, c.r, c.c, p.end);
    let seq = 0;
    let found = false;
    seen[p.start.r][p.start.c] = true;
    heap.push({ ...p.start, g: 0, h: h(p.start), seq: seq++ });
    ops.push({ t: "push", ...p.start, g: 0, h: h(p.start), line: 1 });
    for (let cur = heap.pop(); cur; cur = heap.pop()) {
      found = same(cur, p.end);
      ops.push({ t: "visit", r: cur.r, c: cur.c, g: cur.g, h: cur.h, line: found ? 4 : 3, lineFrom: found ? 3 : 2 });
      if (found) break;
      for (const n of neighbours(p, cur)) {
        if (seen[n.r][n.c]) continue;
        seen[n.r][n.c] = true;
        parent[n.r][n.c] = cur;
        heap.push({ ...n, g: cur.g + 1, h: h(n), seq: seq++ });
        ops.push({ t: "push", ...n, g: cur.g + 1, h: h(n), line: 8, lineFrom: 5, from: cur });
      }
    }
    return finish(p, ops, parent, found);
  },
};

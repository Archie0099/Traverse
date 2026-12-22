import type { PathfindingAlgorithm, PathOp, PathProblem, PathRun, Cell } from "../../core/types";
import { count, finish, makeGrid, neighbours, place, same, side } from "./util";

const pseudocode = [
  "function BFS(start, goal):",
  "  queue ← [start]; seen ← {start}",
  "  while queue is not empty:",
  "    cell ← queue.takeFirst()",
  "    if cell = goal: return path",
  "    for each neighbour n of cell:",
  "      if n is open and not seen:",
  "        seen.add(n); parent[n] ← cell",
  "        queue.addLast(n)",
  "  return no path",
];

const lineNotes = [
  "Breadth-first search explores outward in equal rings.",
  "Put the start in a first-in, first-out queue and mark it seen.",
  "Keep going while the queue still has cells.",
  "Take the cell that has waited longest. It is also the closest to the start.",
  "If it is the goal, the first arrival used the fewest cells.",
  "Look at each neighbouring cell.",
  "Skip walls and cells that have already been queued.",
  "Mark it seen and remember the cell we came from.",
  "Add it to the back of the queue for later.",
  "If the queue empties first, no path exists.",
];

export const bfs: PathfindingAlgorithm = {
  id: "bfs",
  name: "BFS",
  usesWeights: false,
  guarantee: "fewest-cells",
  frontier: { name: "Queue", key: "g" },
  pseudocode,
  lineNotes,
  info: {
    id: "bfs",
    name: "Breadth-First Search",
    complexity: "Time O(V+E) · Space O(V)",
    tags: ["Unweighted shortest", "Ignores weights"],
    description:
      "Explores outward in equal rings, so the first time it reaches the goal it has used the fewest cells.",
  },
  say(op) {
    if (op.t === "push") {
      return op.from
        ? `The cell ${side(op)} is new. It joins the back of the queue, ${count(op.g, "step")} from the start.`
        : "The start goes into the queue. Everything grows from here.";
    }
    if (op.line === 4) return `The goal comes off the queue after ${count(op.g, "step")}. No route can use fewer cells.`;
    return `Take ${place(op)} from the front of the queue. It is ${count(op.g, "step")} from the start.`;
  },
  run(p: PathProblem): PathRun {
    const seen = makeGrid(p.rows, p.cols, () => false);
    const parent = makeGrid<Cell | null>(p.rows, p.cols, () => null);
    const ops: PathOp[] = [];
    const queue = [{ ...p.start, g: 0 }];
    let found = false;
    seen[p.start.r][p.start.c] = true;
    ops.push({ t: "push", ...p.start, g: 0, h: 0, line: 1 });
    for (let head = 0; head < queue.length; head++) {
      const cur = queue[head];
      found = same(cur, p.end);
      ops.push({ t: "visit", r: cur.r, c: cur.c, g: cur.g, h: 0, line: found ? 4 : 3, lineFrom: found ? 3 : 2 });
      if (found) break;
      for (const n of neighbours(p, cur)) {
        if (seen[n.r][n.c]) continue;
        seen[n.r][n.c] = true;
        parent[n.r][n.c] = cur;
        queue.push({ ...n, g: cur.g + 1 });
        ops.push({ t: "push", ...n, g: cur.g + 1, h: 0, line: 8, lineFrom: 5, from: cur });
      }
    }
    return finish(p, ops, parent, found);
  },
};

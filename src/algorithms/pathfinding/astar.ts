import type { PathfindingAlgorithm } from "../../core/types";
import { cheapestFirst } from "./bestfirst";
import { place, side } from "./util";

const pseudocode = [
  "function A*(start, goal):",
  "  g[start] ← 0; all other g ← ∞",
  "  heap ← [start], ordered by f = g + h",
  "  while heap is not empty:",
  "    cell ← heap.takeSmallest()",
  "    if cell already final: skip it",
  "    mark cell final",
  "    if cell = goal: return path",
  "    for each neighbour n of cell:",
  "      ng ← g[cell] + weight(n)",
  "      if ng < g[n]:",
  "        g[n] ← ng; parent[n] ← cell",
  "        heap.add(n) with f = ng + h(n)",
  "  return no path",
];

const lineNotes = [
  "A* is Dijkstra steered toward the goal by an estimate that is never too high.",
  "The start costs nothing to reach. Every other cell is unknown (infinite).",
  "Order the queue by f: cost so far (g) plus estimated distance left (h).",
  "Keep going while the queue still holds candidates.",
  "Take out the cell with the smallest f. On a tie, the one nearer the goal.",
  "It may be an outdated copy. Ignore it if this cell is already final.",
  "Lock this cell in. Nothing cheaper can turn up later.",
  "If it is the goal, this route is guaranteed to be the cheapest.",
  "Look at each neighbour we could move into.",
  "The cost to reach it is our cost plus that cell's weight.",
  "Only change anything if this way is cheaper than the best so far.",
  "Record the cheaper cost and remember we came from this cell.",
  "Add it, ranked by its new cost plus the estimate to the goal.",
  "If the queue empties first, the goal cannot be reached.",
];

export const astar: PathfindingAlgorithm = {
  id: "astar",
  name: "A*",
  usesWeights: true,
  guarantee: "lowest-cost",
  frontier: { name: "Priority queue", key: "f" },
  pseudocode,
  lineNotes,
  info: {
    id: "astar",
    name: "A* Search",
    complexity: "Time O((V+E) log V) · Space O(V)",
    tags: ["Weighted shortest", "Respects weights", "Heuristic-guided"],
    description:
      "Dijkstra guided by an estimate of the distance left, so it explores fewer cells while still returning the lowest-cost route.",
  },
  say(op) {
    const f = `${op.g} so far + ${op.h} estimated = ${op.g + op.h}`;
    if (op.t === "push") return op.from ? `The cell ${side(op)} joins the queue with f = ${f}.` : `The start: ${f}.`;
    if (op.t === "improve") return `Found a cheaper way to the cell ${side(op)}: f drops to ${f}.`;
    if (op.t === "stale") return `An outdated copy of ${place(op)}. A cheaper one was already used, so skip it.`;
    if (op.line === 7) return `The goal has the smallest f of all, ${op.g}. Nothing still waiting could beat it.`;
    return `Take ${place(op)}, the smallest f: ${f}.`;
  },
  run: (p) => cheapestFirst(p, true),
};

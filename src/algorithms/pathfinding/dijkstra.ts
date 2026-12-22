import type { PathfindingAlgorithm } from "../../core/types";
import { cheapestFirst } from "./bestfirst";
import { place, side } from "./util";

const pseudocode = [
  "function Dijkstra(start, goal):",
  "  dist[start] ← 0; all other dist ← ∞",
  "  heap ← [start], ordered by dist",
  "  while heap is not empty:",
  "    cell ← heap.takeSmallest()",
  "    if cell already final: skip it",
  "    mark cell final",
  "    if cell = goal: return path",
  "    for each neighbour n of cell:",
  "      nd ← dist[cell] + weight(n)",
  "      if nd < dist[n]:",
  "        dist[n] ← nd; parent[n] ← cell",
  "        heap.add(n)",
  "  return no path",
];

const lineNotes = [
  "Dijkstra finds the lowest-cost route when steps have different weights.",
  "The start costs nothing to reach. Every other cell is unknown (infinite).",
  "Put the start in a priority queue ordered by cheapest distance so far.",
  "Keep going while the queue still holds candidates.",
  "Take out the cell with the smallest total cost.",
  "It may be an outdated copy. Ignore it if this cell is already final.",
  "Lock this cell in. Nothing cheaper can turn up later.",
  "If it is the goal, this is the cheapest route to it.",
  "Look at each neighbour we could move into.",
  "The cost to reach it is our cost plus that cell's weight.",
  "Only change anything if this way is cheaper than the best so far.",
  "Record the cheaper distance and remember we came from this cell.",
  "Add the neighbour with its new distance for later.",
  "If the queue empties first, the goal cannot be reached.",
];

export const dijkstra: PathfindingAlgorithm = {
  id: "dijkstra",
  name: "Dijkstra",
  usesWeights: true,
  guarantee: "lowest-cost",
  frontier: { name: "Priority queue", key: "g" },
  pseudocode,
  lineNotes,
  info: {
    id: "dijkstra",
    name: "Dijkstra's Algorithm",
    complexity: "Time O((V+E) log V) · Space O(V)",
    tags: ["Weighted shortest", "Respects weights"],
    description:
      "Always expands the cheapest-known cell next, so the first time it finalizes the goal it has the lowest-cost route.",
  },
  say(op) {
    if (op.t === "push") {
      return op.from ? `The cell ${side(op)} can be reached for a total cost of ${op.g}. It starts waiting.` : "The start costs 0 to reach.";
    }
    if (op.t === "improve") return `Found a cheaper way to the cell ${side(op)}: it now costs ${op.g}. Its parent changes too.`;
    if (op.t === "stale") return `An outdated copy of ${place(op)} (cost ${op.g}). A cheaper one was already used, so skip it.`;
    if (op.line === 7) return `The goal has the smallest cost of all, ${op.g}, so no cheaper route can exist.`;
    return `Take the cheapest waiting cell, ${place(op)}. Its cost of ${op.g} is now final.`;
  },
  run: (p) => cheapestFirst(p, false),
};

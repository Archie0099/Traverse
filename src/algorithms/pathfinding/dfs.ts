import type { PathfindingAlgorithm, PathOp, PathProblem, PathRun, Cell } from "../../core/types";
import { count, finish, makeGrid, neighbours, place, same, side } from "./util";

const pseudocode = [
  "function DFS(start, goal):",
  "  stack ← [start]; seen ← {}",
  "  while stack is not empty:",
  "    cell ← stack.takeNewest()",
  "    if cell already seen: skip it",
  "    seen.add(cell)",
  "    if cell = goal: return path",
  "    for each neighbour n of cell:",
  "      if n is open and not seen:",
  "        parent[n] ← cell",
  "        stack.addOnTop(n)",
  "  return no path",
];

const lineNotes = [
  "Depth-first search dives down one branch before backing up.",
  "Put the start on a last-in, first-out stack. Nothing is seen yet.",
  "Keep going while the stack still has cells.",
  "Take the cell that was added most recently, the deepest one waiting.",
  "It may have been reached along another branch already. If so, drop it.",
  "Mark this cell seen so it is never expanded twice.",
  "If it is the goal, stop. DFS found a route, though not necessarily a short one.",
  "Look at each neighbouring cell.",
  "Skip walls and cells already seen.",
  "Remember we came from this cell. The newest copy is taken first, so it owns the link.",
  "Put it on top of the stack, to be explored next.",
  "If the stack empties first, no path exists.",
];

export const dfs: PathfindingAlgorithm = {
  id: "dfs",
  name: "DFS",
  usesWeights: false,
  guarantee: "none",
  frontier: { name: "Stack", key: "newest" },
  pseudocode,
  lineNotes,
  info: {
    id: "dfs",
    name: "Depth-First Search",
    complexity: "Time O(V+E) · Space O(V)",
    tags: ["Unweighted", "Ignores weights", "No shortest guarantee"],
    description:
      "Plunges down one branch as far as it can before backtracking, so the route it finds is rarely the shortest.",
  },
  say(op) {
    if (op.t === "push") {
      return op.from
        ? `The cell ${side(op)} goes on top of the stack, so it comes off before everything already there.`
        : "The start goes on the stack.";
    }
    if (op.t === "stale") return `${cap(place(op))} was already explored along another branch, so this copy is dropped.`;
    if (op.line === 6) return `The goal, ${count(op.g, "step")} along this branch. DFS stops at the first route it finds, however long.`;
    return `Take ${place(op)} from the top of the stack, ${count(op.g, "step")} deep.`;
  },
  run(p: PathProblem): PathRun {
    const seen = makeGrid(p.rows, p.cols, () => false);
    const parent = makeGrid<Cell | null>(p.rows, p.cols, () => null);
    const ops: PathOp[] = [];
    const stack = [{ ...p.start, g: 0 }];
    let found = false;
    ops.push({ t: "push", ...p.start, g: 0, h: 0, line: 1 });
    for (let cur = stack.pop(); cur; cur = stack.pop()) {
      const at = { r: cur.r, c: cur.c, g: cur.g, h: 0 };
      if (seen[cur.r][cur.c]) {
        ops.push({ t: "stale", ...at, line: 4, lineFrom: 3 });
        continue;
      }
      seen[cur.r][cur.c] = true;
      found = same(cur, p.end);
      ops.push({ t: "visit", ...at, line: found ? 6 : 3, lineFrom: found ? 3 : 2 });
      if (found) break;
      // pushed in reverse so the first direction (up) ends on top
      for (const n of neighbours(p, cur).reverse()) {
        if (seen[n.r][n.c]) continue;
        parent[n.r][n.c] = cur;
        stack.push({ ...n, g: cur.g + 1 });
        ops.push({ t: "push", ...n, g: cur.g + 1, h: 0, line: 10, lineFrom: 7, from: cur });
      }
    }
    return finish(p, ops, parent, found);
  },
};

const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);

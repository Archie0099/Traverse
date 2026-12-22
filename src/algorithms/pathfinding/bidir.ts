import type { PathfindingAlgorithm, PathOp, PathProblem, PathRun, Cell } from "../../core/types";
import { count, finish, makeGrid, neighbours, place, same, side, walkBack } from "./util";

const pseudocode = [
  "function Bidirectional(start, goal):",
  "  queueA ← [start]; queueB ← [goal]",
  "  while both queues have cells:",
  "    take turns: side A, then side B",
  "    for each cell in that side's current ring:",
  "      for each neighbour n new to this side:",
  "        parent[n] ← cell; dist[n] ← dist[cell] + 1",
  "        if the other side already reached n: they met",
  "        queue.addLast(n)",
  "    if they met: join the two halves, return path",
  "  return no path",
];

const lineNotes = [
  "Run two breadth-first searches at once, one from each end.",
  "One queue starts at the start, the other at the goal.",
  "Keep going while both sides still have cells to grow from.",
  "The sides alternate, one full ring at a time, so neither gets ahead.",
  "Work through the whole ring before the other side moves.",
  "Look at the neighbours this side has not reached yet.",
  "Remember where it came from and how far it is from this side's end.",
  "A cell both sides know is a place where the searches touch.",
  "Add it to this side's queue. It belongs to the next ring.",
  "Join the halves at the meeting cell with the shortest total.",
  "If either side runs out first, no path connects start and goal.",
];

export const bidir: PathfindingAlgorithm = {
  id: "bidir",
  name: "Bidirectional",
  usesWeights: false,
  guarantee: "fewest-cells",
  frontier: { name: "Queue", key: "g" },
  pseudocode,
  lineNotes,
  info: {
    id: "bidir",
    name: "Bidirectional Search",
    complexity: "Time O(V+E) · Space O(V)",
    tags: ["Unweighted shortest", "Ignores weights"],
    description:
      "Grows two breadth-first frontiers at once, one from the start and one from the goal, and stops when they meet, often touching far fewer cells than a single search.",
  },
  say(op) {
    const home = op.side ? "goal" : "start";
    if (op.t === "push") {
      if (!op.from) return `One search begins at the ${home}.`;
      if (op.line === 7) return `The cell ${side(op)} is already known to the other side. The two searches have met.`;
      return `The cell ${side(op)} is new to the ${home} side, ${count(op.g, "step")} from the ${home}.`;
    }
    return `The ${home} side takes ${place(op)}, ${count(op.g, "step")} from the ${home}.`;
  },
  run(p: PathProblem): PathRun {
    const ends = [p.start, p.end];
    const dist = ends.map(() => makeGrid(p.rows, p.cols, () => Infinity));
    const parent = ends.map(() => makeGrid<Cell | null>(p.rows, p.cols, () => null));
    let rings: Cell[][] = ends.map((e) => [e]);
    const ops: PathOp[] = [];
    if (same(p.start, p.end)) {
      ops.push({ t: "push", ...p.start, g: 0, h: 0, line: 1, side: 0 }, { t: "visit", ...p.start, g: 0, h: 0, line: 9, side: 0 });
      return finish(p, ops, parent[0], true);
    }
    ends.forEach((e, s) => {
      dist[s][e.r][e.c] = 0;
      ops.push({ t: "push", ...e, g: 0, h: 0, line: 1, side: s as 0 | 1 });
    });

    let best = Infinity;
    let meet: Cell | null = null;
    while (!meet && rings[0].length && rings[1].length) {
      for (const s of [0, 1] as const) {
        const next: Cell[] = [];
        for (const cur of rings[s]) {
          const g = dist[s][cur.r][cur.c];
          ops.push({ t: "visit", r: cur.r, c: cur.c, g, h: 0, line: 4, lineFrom: 2, side: s });
          for (const n of neighbours(p, cur)) {
            if (dist[s][n.r][n.c] !== Infinity) continue;
            dist[s][n.r][n.c] = g + 1;
            parent[s][n.r][n.c] = cur;
            next.push(n);
            const total = g + 1 + dist[1 - s][n.r][n.c];
            ops.push({ t: "push", ...n, g: g + 1, h: 0, line: total < Infinity ? 7 : 8, lineFrom: 5, from: cur, side: s });
            if (total < best) {
              best = total;
              meet = n;
            }
          }
        }
        rings = s === 0 ? [next, rings[1]] : [rings[0], next];
        // the ring is complete, so the best meeting point in it is a shortest route
        if (meet) break;
      }
    }

    const run = finish(p, ops, parent[0], false);
    if (!meet) return run;
    const fromStart = walkBack(parent[0], meet, p.start);
    const fromGoal = walkBack(parent[1], meet, p.end).reverse();
    return { ...run, path: fromStart.concat(fromGoal.slice(1)), found: true };
  },
};

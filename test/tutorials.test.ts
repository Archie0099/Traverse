import { describe, it, expect } from "vitest";
import { TUTORIALS, type Director, type PathOpts, type SortOpts } from "../src/learn/tutorials";
import { PATH_BY_ID } from "../src/algorithms/pathfinding";
import { SORT_BY_ID } from "../src/algorithms/sorting";
import { PathLane } from "../src/controllers/lane";
import { countOps } from "../src/controllers/sort";
import { makeArray } from "../src/core/util/arrays";
import { growth } from "../src/learn/growth";

/* The tutorials state facts about their boards. These tests check the facts. */
function scene(id: string, step: number): { path?: PathOpts; sort?: SortOpts } {
  const out: { path?: PathOpts; sort?: SortOpts } = {};
  const d: Director = { show() {}, play() {}, loadPath: (o) => (out.path = o), loadSort: (o) => (out.sort = o) };
  TUTORIALS.find((t) => t.id === id)!.steps[step].run!(d);
  return out;
}
function solve(o: PathOpts, algo: string): PathLane {
  const start = { r: o.start[0], c: o.start[1] };
  const end = { r: o.end[0], c: o.end[1] };
  return new PathLane(PATH_BY_ID[algo], { ...o, start, end, diagonal: false }, false);
}
const work = (o: SortOpts, algo: string): number => {
  const n = countOps(SORT_BY_ID[algo], makeArray(o.size, o.seed, o.order ?? "random"));
  return n.comparisons + n.writes;
};

describe("tutorial claims", () => {
  it("every step loads something that can be solved", () => {
    for (const t of TUTORIALS) {
      t.steps.forEach((_, i) => {
        const { path, sort } = scene(t.id, i);
        expect(path || sort, `${t.id} step ${i + 1}`).toBeTruthy();
        if (path) expect(solve(path, path.algo).run.found, `${t.id} step ${i + 1}`).toBe(true);
      });
    }
  });
  it("A* finds the same cost as Dijkstra with far fewer cells", () => {
    const o = scene("astar-vs-dijkstra", 0).path!;
    expect(solve(o, "astar").cost).toBe(solve(o, "dijkstra").cost);
    expect(solve(o, "astar").totalVisits * 2).toBeLessThan(solve(o, "dijkstra").totalVisits);
  });
  it("weights: BFS walks through, Dijkstra pays less, and only two of six find the cheapest", () => {
    const o = scene("weights", 0).path!;
    const bfs = solve(o, "bfs");
    const dij = solve(o, "dijkstra");
    expect(bfs.run.path.some((c) => o.weights[c.r][c.c] > 1)).toBe(true);
    expect(dij.run.path.some((c) => o.weights[c.r][c.c] > 1)).toBe(false);
    expect(dij.cost).toBeLessThan(bfs.cost);
    expect(dij.steps).toBeGreaterThan(bfs.steps);
    const best = Object.keys(PATH_BY_ID).filter((id) => solve(o, id).cost === dij.cost);
    expect(best.sort()).toEqual(["astar", "dijkstra"]);
  });
  it("greedy explores far less than BFS but takes a detour, and A* sits in between", () => {
    const o = scene("greedy-trap", 0).path!;
    const [g, b, a] = ["greedy", "bfs", "astar"].map((id) => solve(o, id));
    expect(g.totalVisits * 2).toBeLessThan(b.totalVisits);
    expect(g.steps).toBeGreaterThan(b.steps * 1.3);
    expect(a.steps).toBe(b.steps);
    expect(a.totalVisits).toBeGreaterThan(g.totalVisits);
    expect(a.totalVisits).toBeLessThan(b.totalVisits);
  });
  it("merge beats bubble, which quadruples per doubling while merge a little over doubles", () => {
    const o = scene("sort-showdown", 0).sort!;
    expect(work(o, "merge") * 2).toBeLessThan(work(o, "bubble"));
    const by = Object.fromEntries(growth("random").map((l) => [l.id, l.doubling]));
    expect(by.bubble).toBeGreaterThan(3.7);
    expect(by.bubble).toBeLessThan(4.4);
    expect(by.merge).toBeGreaterThan(2);
    expect(by.merge).toBeLessThan(2.7);
  });
  it("quicksort wins on shuffled data and loses badly when reversed", () => {
    const shuffled = scene("quick-worst-case", 0).sort!;
    const reversed = scene("quick-worst-case", 1).sort!;
    expect(work(shuffled, "quick")).toBeLessThan(work(shuffled, "merge"));
    expect(work(reversed, "quick")).toBeGreaterThan(work(reversed, "merge") * 2);
    // "merge sort does not care"
    expect(Math.abs(work(reversed, "merge") / work(shuffled, "merge") - 1)).toBeLessThan(0.2);
  });
});

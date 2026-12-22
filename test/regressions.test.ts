import { describe, it, expect } from "vitest";
import type { Cell, PathProblem } from "../src/core/types";
import { PATH_BY_ID } from "../src/algorithms/pathfinding";
import { SORT_ALGOS } from "../src/algorithms/sorting";
import { dirsFor, makeGrid } from "../src/algorithms/pathfinding/util";
import { MAZES } from "../src/algorithms/pathfinding/maze";
import { makeRng } from "../src/core/util/rng";
import { PathController } from "../src/controllers/path";
import { SortController } from "../src/controllers/sort";

const noctx = null as unknown as CanvasRenderingContext2D;

function scatterBoard(seed: number, diagonal = false): PathProblem {
  const rows = 14;
  const cols = 22;
  const { walls } = MAZES.scatter.generate(rows, cols, makeRng(seed));
  const start = { r: 7, c: 3 };
  const end = { r: 7, c: 18 };
  walls[start.r][start.c] = false;
  walls[end.r][end.c] = false;
  return { rows, cols, walls, weights: makeGrid(rows, cols, () => 1), start, end, diagonal };
}

/** Textbook recursive DFS: the route is simply the call stack at the moment the goal is reached. */
function recursiveDfs(p: PathProblem): Cell[] {
  const seen = makeGrid(p.rows, p.cols, () => false);
  const stack: Cell[] = [];
  const walk = (r: number, c: number): boolean => {
    seen[r][c] = true;
    stack.push({ r, c });
    if (r === p.end.r && c === p.end.c) return true;
    for (const [dr, dc] of dirsFor(p.diagonal)) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nc < 0 || nr >= p.rows || nc >= p.cols || p.walls[nr][nc] || seen[nr][nc]) continue;
      if (walk(nr, nc)) return true;
    }
    stack.pop();
    return false;
  };
  return walk(p.start.r, p.start.c) ? stack : [];
}

describe("DFS", () => {
  it("reports the route it actually walked", () => {
    for (let seed = 1; seed <= 40; seed++) {
      for (const diagonal of [false, true]) {
        const p = scatterBoard(seed, diagonal);
        expect(PATH_BY_ID.dfs.run(p).path, `seed ${seed}`).toEqual(recursiveDfs(p));
      }
    }
  });
});

describe("race", () => {
  it("the track that finishes first on screen is the one declared the winner", () => {
    for (const [seed, size] of [[3, 16], [7, 48], [36, 16]]) {
      for (const a of SORT_ALGOS) {
        for (const b of SORT_ALGOS) {
          if (a.id === b.id) continue;
          const c = new SortController();
          c.loadState(size, seed, a.id, b.id, true);
          c.prepare();
          let first = "";
          while (!c.isComplete()) {
            c.stepForward(1, 0, false);
            const s = c.stats();
            const done = [s[0], s[1]].filter((x) => x.value.includes("done"));
            if (!first && done.length === 1) first = done[0].key.slice(4);
            if (!first && done.length === 2) first = "Tie";
          }
          expect(c.stats()[2].value, `seed ${seed} n=${size} ${a.id} vs ${b.id}`).toMatch(new RegExp(`^${first.replace(/[()]/g, "\\$&")}`));
          expect(c.cursor).toBe(c.total);
        }
      }
    }
  });

  it("does not claim to be racing before it starts", () => {
    const c = new SortController();
    c.loadState(20, 1, "bubble", "merge", true);
    c.prepare();
    expect(c.stats()[2].value).toContain("ready");
  });
});

describe("pathfinding readout", () => {
  const load = (algo: string, walls = makeGrid(9, 15, () => false)): PathController => {
    const c = new PathController();
    c.setViewport(noctx, 640, 480);
    c.loadBoard(9, 15, { r: 4, c: 2 }, { r: 4, c: 12 }, walls, makeGrid(9, 15, () => 1), algo, false);
    c.prepare();
    return c;
  };
  const visited = (c: PathController): number => Number(c.stats().find((s) => s.key === "Visited")!.value);

  it("counts a cell once even when both bidirectional frontiers touch it", () => {
    const c = load("bidir");
    const distinct = new Set(PATH_BY_ID.bidir.run({ ...c.snapshot() }).order.map((s) => `${s.r},${s.c}`));
    c.seekEnd(0);
    expect(visited(c)).toBe(distinct.size);
  });

  it("says so when there is no route, instead of repeating the last step", () => {
    const walls = makeGrid(9, 15, () => false);
    for (const row of walls) row[7] = true;
    for (const algo of Object.keys(PATH_BY_ID)) {
      const c = load(algo, walls);
      c.seekEnd(0);
      expect(c.narration(), algo).toMatch(/no route/i);
      expect(c.pseudocode()[c.activeLine()], algo).toContain("no path");
    }
  });

  it("only calls a route shortest when the algorithm guarantees it", () => {
    for (const algo of ["dfs", "greedy"]) {
      const label = load(algo).legend().find((l) => l.label.startsWith("Route") || l.label.includes("path"))!.label;
      expect(label, algo).toMatch(/not always shortest/);
    }
  });

  it("describes the route in the direction it is drawn", () => {
    const c = load("bfs");
    c.stepForward(c.total - 3, 0, false);
    expect(c.narration()).toMatch(/from start to goal/);
  });
});

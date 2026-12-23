import { describe, it, expect } from "vitest";
import type { ArrayOrder, Cell, PathProblem, SortOp } from "../src/core/types";
import { PATH_ALGOS, PATH_BY_ID } from "../src/algorithms/pathfinding";
import { SORT_ALGOS, SORT_BY_ID } from "../src/algorithms/sorting";
import { dirsFor, heuristic, makeGrid } from "../src/algorithms/pathfinding/util";
import { PathLane, routeCost } from "../src/controllers/lane";
import { SortController, countOps } from "../src/controllers/sort";
import { MinHeap } from "../src/core/util/heap";
import { ORDERS, makeArray } from "../src/core/util/arrays";
import { makeRng } from "../src/core/util/rng";

/** A messy board: random walls, random weights, random endpoints. */
function messy(seed: number, weighted = true, diagonal = seed % 3 === 0): PathProblem {
  const rng = makeRng(seed);
  const rows = 6 + rng.int(12);
  const cols = 8 + rng.int(16);
  const walls = makeGrid(rows, cols, () => rng.next() < 0.26);
  const weights = makeGrid(rows, cols, () => (weighted && rng.next() < 0.35 ? 6 : 1));
  const start = { r: rng.int(rows), c: rng.int(cols) };
  let end = { r: rng.int(rows), c: rng.int(cols) };
  if (end.r === start.r && end.c === start.c) end = { r: end.r, c: (end.c + 1) % cols };
  walls[start.r][start.c] = walls[end.r][end.c] = false;
  return { rows, cols, walls, weights, start, end, diagonal };
}

/** Independent answer to "what is the cheapest route": relax every edge until nothing changes. */
function cheapest(p: PathProblem, useWeights: boolean): number {
  const d = makeGrid(p.rows, p.cols, () => Infinity);
  d[p.start.r][p.start.c] = 0;
  for (let changed = true; changed; ) {
    changed = false;
    for (let r = 0; r < p.rows; r++)
      for (let c = 0; c < p.cols; c++) {
        if (d[r][c] === Infinity) continue;
        for (const [dr, dc] of dirsFor(p.diagonal)) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nc < 0 || nr >= p.rows || nc >= p.cols || p.walls[nr][nc]) continue;
          const nd = d[r][c] + (useWeights ? p.weights[nr][nc] : 1);
          if (nd < d[nr][nc]) {
            d[nr][nc] = nd;
            changed = true;
          }
        }
      }
  }
  return d[p.end.r][p.end.c];
}

function isRoute(p: PathProblem, path: Cell[]): boolean {
  const at = (c: Cell): string => `${c.r},${c.c}`;
  return (
    at(path[0]) === at(p.start) &&
    at(path[path.length - 1]) === at(p.end) &&
    path.every((c) => !p.walls[c.r][c.c]) &&
    path.every((c, i) => {
      if (!i) return true;
      const dr = Math.abs(c.r - path[i - 1].r);
      const dc = Math.abs(c.c - path[i - 1].c);
      return p.diagonal ? Math.max(dr, dc) === 1 : dr + dc === 1;
    })
  );
}

describe("pathfinding against an independent solver", () => {
  it("keeps every promise about its route on 300 messy boards", () => {
    let solvable = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const p = messy(seed);
      const cost = cheapest(p, true);
      const steps = cheapest(p, false);
      if (cost < Infinity) solvable++;
      for (const a of PATH_ALGOS) {
        const run = a.run(p);
        const tag = `${a.id} seed ${seed}`;
        expect(run.found, tag).toBe(cost < Infinity);
        if (!run.found) continue;
        expect(isRoute(p, run.path), tag).toBe(true);
        if (a.guarantee === "lowest-cost") expect(routeCost(p, run.path), tag).toBe(cost);
        if (a.guarantee === "fewest-cells") expect(run.path.length - 1, tag).toBe(steps);
      }
    }
    expect(solvable).toBeGreaterThan(150);
  });

  it("A* never explores more cells than Dijkstra", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const p = messy(seed);
      expect(PATH_BY_ID.astar.run(p).order.length, `seed ${seed}`).toBeLessThanOrEqual(PATH_BY_ID.dijkstra.run(p).order.length);
    }
  });

  it("the estimate never exceeds the real distance", () => {
    for (let seed = 1; seed <= 60; seed++) {
      const p = messy(seed);
      const real = cheapest(p, true);
      if (real < Infinity) expect(heuristic(p.diagonal, p.start.r, p.start.c, p.end)).toBeLessThanOrEqual(real);
    }
  });
});

describe("what the learning panel shows is what the algorithm does", () => {
  it("whatever is listed first is what comes out next, outdated copies included", () => {
    let dropped = 0;
    for (let seed = 1; seed <= 60; seed++) {
      for (const a of PATH_ALGOS) {
        const lane = new PathLane(a, messy(seed), true);
        while (!lane.done && lane.routeShown === 0) {
          const { takesNext, nextSide } = lane;
          const first = lane.contents(nextSide)[0];
          const old = first && lane.isOld(first);
          lane.advance(1, 0);
          const op = lane.lastOp!;
          if (!takesNext || lane.routeShown) continue;
          expect(first.i, `${a.id} seed ${seed} step ${lane.beat}`).toBe(lane.index(op));
          expect(old, `${a.id} seed ${seed} step ${lane.beat}`).toBe(op.t === "stale");
          if (op.t === "stale") dropped++;
        }
      }
    }
    expect(dropped).toBeGreaterThan(100);
  });

  it("DFS lists the real stack, duplicates and all", () => {
    const p = messy(12, false, false);
    const lane = new PathLane(PATH_BY_ID.dfs, p, true);
    const stack: number[] = [];
    while (!lane.done && lane.routeShown === 0) {
      lane.advance(1, 0);
      if (lane.routeShown) break;
      const op = lane.lastOp!;
      if (op.t === "push") stack.push(lane.index(op));
      else stack.pop();
      expect(lane.contents().map((e) => e.i)).toEqual([...stack].reverse());
    }
  });

  it("the waiting count matches the cells drawn as waiting", () => {
    for (const a of PATH_ALGOS) {
      const lane = new PathLane(a, messy(7), true);
      for (; !lane.done; lane.advance(1, 0)) {
        expect(lane.waiting, `${a.id} step ${lane.beat}`).toBe(lane.waitingCells(0).length + lane.waitingCells(1).length);
      }
    }
  });

  it("the cost shown in the goal cell is the cost of the route", () => {
    for (let seed = 1; seed <= 60; seed++) {
      for (const id of ["dijkstra", "astar"]) {
        const p = messy(seed);
        const lane = new PathLane(PATH_BY_ID[id], p, false);
        lane.advance(lane.total, 0);
        if (lane.run.found) expect(lane.g[lane.index(p.end)], `${id} seed ${seed}`).toBe(lane.cost);
      }
    }
  });

  it("every pseudocode line that can be reached lights up, and in range", () => {
    for (const a of PATH_ALGOS) {
      const lit = new Set<number>();
      for (let seed = 1; seed <= 40; seed++) {
        for (const op of a.run(messy(seed)).ops) {
          expect(op.line).toBeLessThan(a.pseudocode.length);
          expect(op.lineFrom ?? op.line).toBeLessThanOrEqual(op.line);
          for (let i = op.lineFrom ?? op.line; i <= op.line; i++) lit.add(i);
        }
      }
      // all but the title, "return no path", and (bidirectional) the final join
      expect(a.pseudocode.length - lit.size, `${a.id} lit ${[...lit].sort((x, y) => x - y)}`).toBeLessThanOrEqual(3);
    }
  });

  it("switching between fine and coarse steps keeps your place", () => {
    for (const a of PATH_ALGOS) {
      const lane = new PathLane(a, messy(11), false);
      lane.advance(Math.floor(lane.total / 2), 0);
      const { visited } = lane;
      lane.setFine(true);
      lane.advance(0, 0);
      expect(lane.visited, a.id).toBe(visited);
      lane.setFine(false);
      lane.advance(0, 0);
      expect(lane.visited, a.id).toBe(visited);
    }
  });
});

describe("heap", () => {
  it("pops in order, first-in first-out among equals when asked to", () => {
    const rng = makeRng(5);
    const heap = new MinHeap<{ k: number; seq: number }>((a, b) => a.k < b.k || (a.k === b.k && a.seq < b.seq));
    const items = Array.from({ length: 500 }, (_, seq) => ({ k: rng.int(20), seq }));
    items.forEach((x) => heap.push(x));
    const out = items.map(() => heap.pop()!);
    expect(out).toEqual([...items].sort((a, b) => a.k - b.k || a.seq - b.seq));
    expect(heap.pop()).toBeUndefined();
  });
});

describe("sorting", () => {
  it("nearly every pseudocode line lights up, and always in range", () => {
    for (const a of SORT_ALGOS) {
      const lit = new Set<number>();
      for (const { id } of ORDERS) {
        for (const op of a.gen(makeArray(40, 5, id))) {
          const [from, to] = [op.lineFrom ?? op.line, op.lineTo ?? op.line];
          expect(from).toBeGreaterThanOrEqual(0);
          expect(from).toBeLessThanOrEqual(op.line);
          expect(to).toBeGreaterThanOrEqual(op.line);
          expect(to).toBeLessThan(a.pseudocode.length);
          for (let i = from; i <= to; i++) lit.add(i);
        }
      }
      // lines about recursion bookkeeping or stopping early have no operation of their own
      expect(a.pseudocode.length - lit.size, `${a.id} lit ${[...lit].sort((x, y) => x - y)}`).toBeLessThanOrEqual(5);
    }
  });

  const play = (arr: number[], op: SortOp): void => {
    if (op.t === "swap") [arr[op.i], arr[op.j!]] = [arr[op.j!], arr[op.i]];
    if (op.t === "set") arr[op.i] = op.v!;
  };

  it("starting orders are reproducible and mean what they say", () => {
    for (const { id } of ORDERS) {
      for (const n of [8, 48, 160]) {
        const a = makeArray(n, 42, id);
        expect(a).toEqual(makeArray(n, 42, id));
        expect(a.length).toBe(n);
        expect(Math.min(...a)).toBeGreaterThanOrEqual(1);
        expect(Math.max(...a)).toBe(n);
        const inversions = a.reduce((s, x, i) => s + a.slice(i + 1).filter((y) => y < x).length, 0);
        const all = (n * (n - 1)) / 2;
        if (id === "reversed") expect(inversions).toBe(all);
        if (id === "nearly") {
          expect(inversions).toBeGreaterThan(0);
          expect(inversions / all).toBeLessThan(0.15);
        }
        if (id === "few") expect(new Set(a).size).toBeLessThanOrEqual(5);
      }
    }
  });

  it("every algorithm sorts every starting order", () => {
    for (const a of SORT_ALGOS) {
      for (const { id } of ORDERS) {
        const base = makeArray(60, 9, id);
        const arr = base.slice();
        for (const op of a.gen(base.slice())) play(arr, op);
        expect(arr, `${a.id} ${id}`).toEqual([...base].sort((x, y) => x - y));
      }
    }
  });

  it("the announced decision is the one the algorithm then makes", () => {
    for (const a of SORT_ALGOS) {
      if (!a.decide) continue;
      for (const { id } of ORDERS) {
        const base = makeArray(40, 3, id);
        const ops = a.gen(base.slice());
        const arr = base.slice();
        ops.forEach((op, k) => {
          if (op.t === "cmp") {
            const x = arr[op.i];
            const y = op.held ?? arr[op.j!];
            const d = a.decide!(op, x, y);
            const next = ops[k + 1];
            const yes = d.answer === 0;
            const where = `${a.id} ${id} op ${k}: ${d.ask}`;
            if (["bubble", "cocktail", "comb", "gnome"].includes(a.id)) expect(next?.t === "swap", where).toBe(yes);
            else if (a.id === "heap" && op.line === 10) expect(next?.line === 11, where).toBe(yes);
            else if (a.id === "heap") expect([next.i, next.j], where).toContain(yes ? op.i : op.j);
            else if (a.id === "insertion" || a.id === "shell") expect(next.held !== undefined && next.t === "set", where).toBe(yes);
            else if (a.id === "merge") expect(op.buffer!.at(-1), where).toBe(yes ? x : y);
            else if (a.id === "selection") {
              if (next?.t === "cmp" && next.span![0] === op.span![0]) expect(next.i === op.j, where).toBe(yes);
            } else if (a.id === "quick") expect(x < y, where).toBe(yes);
          }
          play(arr, op);
        });
      }
    }
  });

  it("the held value plus the array always hold the original values", () => {
    for (const id of ["insertion", "shell"]) {
      const base = makeArray(40, 8, "random");
      const arr = base.slice();
      for (const op of SORT_BY_ID[id].gen(base.slice())) {
        play(arr, op);
        if (op.hole === undefined) continue;
        const real = arr.slice();
        real[op.hole] = op.held!;
        expect([...real].sort((x, y) => x - y), id).toEqual([...base].sort((x, y) => x - y));
      }
    }
  });

  it("the pivot shown is the pivot value, even after it moves", () => {
    const c = new SortController();
    c.loadState(40, 4, "quick", "quick", false);
    c.prepare();
    let pivot = "";
    for (; !c.isComplete(); c.stepForward(1, 0, false)) {
      const shown = c.memory().find((m) => m.title === "Pivot")?.items[0].label ?? "";
      if (/becomes the pivot/.test(c.narration())) pivot = shown;
      else if (shown) expect(shown).toBe(pivot);
    }
    expect(pivot).not.toBe("");
  });

  it("the scoreboard agrees with what playback counts", () => {
    for (const order of ORDERS.map((o) => o.id) as ArrayOrder[]) {
      const c = new SortController();
      c.loadState(32, 6, "bubble", "bubble", false, order);
      for (const row of c.compareAll()) {
        c.setAlgoA(row.id);
        c.prepare();
        c.seekEnd(0);
        const s = Object.fromEntries(c.stats().map((x) => [x.key, x.value.replace(/,/g, "")]));
        expect([+s.Comparisons, +s["Swaps / writes"]], `${row.id} ${order}`).toEqual([row.comparisons, row.writes]);
      }
    }
    expect(countOps(SORT_BY_ID.radix, makeArray(32, 1, "random")).comparisons).toBe(0);
  });
});

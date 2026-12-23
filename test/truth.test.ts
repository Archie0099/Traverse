import { describe, it, expect } from "vitest";
import type { PathProblem } from "../src/core/types";
import { PATH_ALGOS, PATH_BY_ID } from "../src/algorithms/pathfinding";
import { SORT_ALGOS } from "../src/algorithms/sorting";
import { heuristic, makeGrid, neighbours } from "../src/algorithms/pathfinding/util";
import { MAZES } from "../src/algorithms/pathfinding/maze";
import { PathController } from "../src/controllers/path";
import { SortController } from "../src/controllers/sort";
import { ORDERS } from "../src/core/util/arrays";
import { makeRng } from "../src/core/util/rng";

/* This is a teaching tool, so a false sentence is the worst bug it can have.
 * These tests read the sentences and check them against separate calculations. */

const noctx = null as unknown as CanvasRenderingContext2D;
const ROWS = 12;
const COLS = 18;

function problem(seed: number, walledOff = false): PathProblem {
  const rng = makeRng(seed);
  const { walls } = MAZES.scatter.generate(ROWS, COLS, rng);
  const weights = makeGrid(ROWS, COLS, () => (rng.next() < 0.3 ? 6 : 1));
  const start = { r: 6, c: 3 };
  const end = { r: 6, c: 14 };
  walls[6][3] = walls[6][14] = false;
  if (walledOff) for (const [r, c] of [[5, 14], [7, 14], [6, 13], [6, 15], [5, 13], [5, 15], [7, 13], [7, 15]]) walls[r][c] = true;
  return { rows: ROWS, cols: COLS, walls, weights, start, end, diagonal: false };
}
function open(p: PathProblem, algo: string, versus?: string): PathController {
  const c = new PathController();
  c.setViewport(noctx, 640, 480);
  if (versus) c.setAlgoB(versus);
  c.loadBoard(p.rows, p.cols, p.start, p.end, p.walls, p.weights, algo, p.diagonal);
  c.setRace(!!versus);
  c.setFine(true);
  c.prepare();
  return c;
}
/** Distance of every cell from the start, by plain repeated relaxation. */
function distances(p: PathProblem, from: { r: number; c: number }, weighted: boolean): number[][] {
  const d = makeGrid(p.rows, p.cols, () => Infinity);
  d[from.r][from.c] = 0;
  for (let changed = true; changed; ) {
    changed = false;
    for (let r = 0; r < p.rows; r++)
      for (let c = 0; c < p.cols; c++)
        if (d[r][c] < Infinity)
          for (const n of neighbours(p, { r, c })) {
            const nd = d[r][c] + (weighted ? p.weights[n.r][n.c] : 1);
            if (nd < d[n.r][n.c]) {
              d[n.r][n.c] = nd;
              changed = true;
            }
          }
  }
  return d;
}
const cellIn = (s: string): { r: number; c: number } => {
  const m = /row (\d+), column (\d+)/i.exec(s)!;
  return { r: +m[1] - 1, c: +m[2] - 1 };
};
const num = (re: RegExp, s: string): number => +(re.exec(s)?.[1].replace(/,/g, "") ?? NaN);

describe("what the Explain panel says about a search", () => {
  it("every number belongs to the cell it is said about", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 25; seed++) {
      const p = problem(seed);
      const steps = distances(p, p.start, false);
      const fromGoal = distances(p, p.end, false);
      const cost = distances(p, p.start, true);
      for (const a of PATH_ALGOS) {
        const c = open(p, a.id);
        for (; !c.isComplete(); c.stepForward(1, 0, false)) {
          const s = c.narration();
          const tag = `${a.id} seed ${seed}: ${s}`;
          if (/^(Take|The (start|goal) side takes)/.test(s)) {
            const at = cellIn(s);
            seen.add(a.id);
            if (a.id === "bfs") expect(num(/is (\d+) steps? from the start/, s), tag).toBe(steps[at.r][at.c]);
            if (a.id === "bidir") expect(num(/, (\d+) steps? from/, s), tag).toBe((/goal side/.test(s) ? fromGoal : steps)[at.r][at.c]);
            if (a.id === "dijkstra") expect(num(/cost of (\d+) is now final/, s), tag).toBe(cost[at.r][at.c]);
            if (a.id === "greedy") expect(num(/at (\d+) steps? away/, s), tag).toBe(heuristic(false, at.r, at.c, p.end));
            if (a.id === "dfs") expect(s, tag).toMatch(/top of the stack/);
          }
          const sum = /(\d+) so far \+ (\d+) estimated = (\d+)/.exec(s);
          if (sum) {
            expect(+sum[1] + +sum[2], tag).toBe(+sum[3]);
            if (/^Take/.test(s)) {
              const at = cellIn(s);
              seen.add(a.id);
              expect(+sum[1], tag).toBe(cost[at.r][at.c]);
              expect(+sum[2], tag).toBe(heuristic(false, at.r, at.c, p.end));
            }
          }
        }
      }
    }
    expect([...seen].sort()).toEqual(PATH_ALGOS.map((a) => a.id).sort());
  });

  it("says exactly how many cells could be reached when there is no route", () => {
    for (let seed = 1; seed <= 15; seed++) {
      const p = problem(seed, true);
      const reachable = distances(p, p.start, false).flat().filter((d) => d < Infinity).length;
      for (const a of PATH_ALGOS) {
        const c = open(p, a.id);
        c.seekEnd(0);
        const s = c.narration();
        expect(s).toMatch(/^No route exists/);
        // a two-way search gives up as soon as one side is stuck, so it must not claim to have seen everything
        if (a.id === "bidir") expect(s).toMatch(/search from the goal has run out/);
        else expect(num(/All ([\d,]+) cells? that can be reached/, s), `${a.id} seed ${seed}`).toBe(reachable);
      }
    }
  });

  it("the notes sit next to the lines they explain", () => {
    for (const a of PATH_ALGOS) {
      a.pseudocode.forEach((line, i) => {
        const note = a.lineNotes[i];
        if (/return no path/.test(line)) expect(note, a.id).toMatch(/no path|cannot be reached/);
        if (/addLast|addOnTop|heap\.add/.test(line)) expect(note, a.id).toMatch(/^(Add|Put|Rank)/);
        if (/while .*(empty|have cells)/.test(line)) expect(note, a.id).toMatch(/^Keep going/);
        if (/= goal: return/.test(line)) expect(note, a.id).toMatch(/goal/);
        if (/take(First|Newest|Smallest)/.test(line)) expect(note, a.id).toMatch(/^Take/);
      });
    }
  });
});

describe("races", () => {
  it("the verdict names the right sides and the right numbers", () => {
    let cheaper = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const p = problem(seed);
      for (const [x, y] of [["bfs", "dijkstra"], ["astar", "greedy"], ["dfs", "bidir"]]) {
        const c = open(p, x, y);
        c.seekEnd(0);
        const s = c.narration();
        const cost = (id: string): number => PATH_BY_ID[id].run(p).path.slice(1).reduce((t, q) => t + p.weights[q.r][q.c], 0);
        if (!PATH_BY_ID.bfs.run(p).found) {
          expect(s).toMatch(/^No route exists/);
          expect(s).not.toMatch(/everything/);
          continue;
        }
        for (const id of [x, y]) {
          const name = PATH_BY_ID[id].name.replace("*", "\\*");
          expect(num(new RegExp(`${name} (?:explored )?([\\d,]+)`), s), `${x} vs ${y} seed ${seed}: ${s}`).toBe(PATH_BY_ID[id].run(p).order.length);
        }
        const m = /(\S+) found the cheaper route: ([\d,]+) against ([\d,]+)/.exec(s);
        const [cx, cy] = [cost(x), cost(y)];
        if (!m) expect(cx, s).toBe(cy);
        else {
          cheaper++;
          expect(m[1]).toBe(PATH_BY_ID[cx < cy ? x : y].name);
          expect([+m[2], +m[3]]).toEqual([Math.min(cx, cy), Math.max(cx, cy)]);
        }
      }
    }
    expect(cheaper).toBeGreaterThan(5);
  });

  it("pointing at board B describes what B's algorithm knows", () => {
    const p = problem(3);
    const c = open(p, "bfs", "astar");
    c.seekEnd(0);
    const visited = new Set(PATH_BY_ID.astar.run(p).order.map((o) => `${o.r},${o.c}`));
    const pushed = new Set(PATH_BY_ID.astar.run(p).ops.map((o) => `${o.r},${o.c}`));
    let checked = 0;
    for (let r = 0; r < ROWS; r++)
      for (let k = 0; k < COLS; k++) {
        if (p.walls[r][k] || (r === 6 && k === 3)) continue;
        const s = c.describe({ r, c: k, lane: 1 });
        expect(s).toMatch(/^A\*: row/);
        const want = visited.has(`${r},${k}`) ? /explored/ : pushed.has(`${r},${k}`) ? /waiting/ : /not reached yet/;
        expect(s).toMatch(want);
        checked++;
      }
    expect(checked).toBeGreaterThan(50);
  });
});

describe("legend", () => {
  it("explains both colors and both number meanings of a two-way search", () => {
    const c = open(problem(2), "bidir");
    c.numbers = true;
    const labels = c.legend().map((l) => l.label);
    expect(labels).toContain("Explored from the goal");
    expect(labels.find((l) => l.startsWith("Numbers"))).toMatch(/that side's end/);
    expect(open(problem(2), "bfs").legend().map((l) => l.label)).not.toContain("Explored from the goal");
  });
});

describe("quiz reasons", () => {
  it("give the true number, and the true story when DFS backs up", () => {
    let backedUp = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const p = problem(seed);
      for (const a of PATH_ALGOS) {
        const c = open(p, a.id);
        let last = "";
        for (; !c.isComplete(); c.stepForward(1, 0, false)) {
          const said = c.narration();
          if (/^Take/.test(said)) last = said;
          const q = c.question();
          if (q?.kind !== "cell") continue;
          const about = c.describe(q.answer);
          const tag = `${a.id} seed ${seed}: ${q.because} / ${about}`;
          if (a.id === "astar") expect(num(/waiting is (\d+)/, q.because), tag).toBe(num(/f = (\d+)/, about));
          if (a.id === "dijkstra") expect(num(/waiting is (\d+)/, q.because), tag).toBe(num(/cost so far (\d+)/, about));
          if (a.id === "greedy") expect(num(/smallest is (\d+)/, q.because), tag).toBe(num(/(\d+) estimated to go/, about));
          if (a.id === "bfs") expect(num(/first: (\d+) steps?/, q.because), tag).toBe(num(/(\d+) steps? from/, about));
          if (a.id === "dfs") {
            const cameFrom = cellIn(about.slice(about.indexOf("reached from")));
            const justLeft = cellIn(last);
            const carriesOn = cameFrom.r === justLeft.r && cameFrom.c === justLeft.c;
            expect(/carries on from the cell it just explored/.test(q.because), tag).toBe(carriesOn);
            if (!carriesOn) backedUp++;
          }
        }
      }
    }
    expect(backedUp).toBeGreaterThan(10);
  });
});

describe("what the Explain panel says about a sort", () => {
  it("every comparison it states is true, and so is what it says will happen", () => {
    for (const a of SORT_ALGOS) {
      for (const { id } of ORDERS) {
        const c = new SortController();
        c.loadState(26, 7, a.id, a.id, false, id);
        c.prepare();
        for (; !c.isComplete(); c.stepForward(1, 0, false)) {
          const s = c.narration();
          const tag = `${a.id} ${id}: ${s}`;
          for (const [, x, not, word, y] of s.matchAll(/(\d+) is (not )?(bigger|smaller) than (?:the pivot |its parent )?(\d+)/g)) {
            const holds = word === "bigger" ? +x > +y : +x < +y;
            expect(holds, tag).toBe(!not);
          }
          const pair = /^Compare (\d+) and (\d+)\./.exec(s);
          const child = /(\d+) is the bigger child/.exec(s);
          if (pair && child) {
            expect(+child[1], tag).toBe(Math.max(+pair[1], +pair[2]));
            expect(pair[1], tag).not.toBe(pair[2]); // a tie has no bigger child
          }
          // the conclusion has to follow from the comparison: only a bigger value slides or swaps
          if (/(slides|moves) .*right\./.test(s) && pair) expect(+pair[1], tag).toBeGreaterThan(+pair[2]);
          if (/so they swap/.test(s) && pair) expect(+pair[1] === +pair[2], tag).toBe(false);
          if (/becomes the new minimum/.test(s) && pair) expect(+pair[2], tag).toBeLessThan(+pair[1]);
        }
        expect(c.narration()).toMatch(/^Sorted\./);
      }
    }
  });
});

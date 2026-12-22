import { describe, it, expect } from "vitest";
import { Quiz } from "../src/learn/quiz";
import { PathController } from "../src/controllers/path";
import { SortController } from "../src/controllers/sort";
import { PATH_ALGOS } from "../src/algorithms/pathfinding";
import { SORT_ALGOS } from "../src/algorithms/sorting";
import { MAZES } from "../src/algorithms/pathfinding/maze";
import { makeGrid } from "../src/algorithms/pathfinding/util";
import { makeRng } from "../src/core/util/rng";

const noctx = null as unknown as CanvasRenderingContext2D;

function board(algo: string, seed = 4): PathController {
  const c = new PathController();
  c.setViewport(noctx, 640, 480);
  const { walls } = MAZES.scatter.generate(14, 22, makeRng(seed));
  walls[7][3] = walls[7][18] = false;
  c.loadBoard(14, 22, { r: 7, c: 3 }, { r: 7, c: 18 }, walls, makeGrid(14, 22, () => 1), algo, false);
  c.prepare();
  return c;
}

describe("board questions", () => {
  it("the stated answer is right, is on offer, and is what happens next", () => {
    for (const a of PATH_ALGOS) {
      let asked = 0;
      for (const fine of [false, true]) {
        const c = board(a.id);
        c.setFine(fine);
        for (; !c.isComplete(); ) {
          const q = c.question();
          if (q?.kind === "cell") {
            asked++;
            expect(q.isCandidate(q.answer), a.id).toBe(true);
            expect(q.isRight(q.answer), a.id).toBe(true);
            // at least one candidate has to be wrong, or there is nothing to get wrong
            let wrong = 0;
            for (let r = 0; r < 14; r++) for (let k = 0; k < 22; k++) if (q.isCandidate({ r, c: k }) && !q.isRight({ r, c: k })) wrong++;
            expect(wrong, a.id).toBeGreaterThan(0);
            const before = c.describe(q.answer);
            expect(before, a.id).toContain("waiting");
            while (c.describe(q.answer) === before) c.stepForward(1, 0, false);
            expect(c.describe(q.answer), a.id).toContain("explored");
          } else c.stepForward(1, 0, false);
        }
      }
      expect(asked, a.id).toBeGreaterThan(3);
    }
  });

  it("asks nothing during a race or once the search is over", () => {
    const c = board("bfs");
    c.seekEnd(0);
    expect(c.question()).toBeNull();
    c.setRace(true);
    c.prepare();
    c.stepForward(5, 0, false);
    expect(c.question()).toBeNull();
  });
});

describe("sorting questions", () => {
  it("every comparing sort has them, radix has none", () => {
    for (const a of SORT_ALGOS) {
      const c = new SortController();
      c.loadState(24, 3, a.id, a.id, false);
      c.prepare();
      let asked = 0;
      for (; !c.isComplete(); c.stepForward(1, 0, false)) if (c.question()) asked++;
      if (a.id === "radix") expect(asked).toBe(0);
      else expect(asked, a.id).toBeGreaterThan(10);
      expect(c.canAsk).toBe(a.id !== "radix");
    }
  });
});

describe("quiz flow", () => {
  /** Play until the quiz stops us or the run ends. */
  function run(q: Quiz, c: PathController | SortController): void {
    while (!c.isComplete() && !q.hold(c)) c.stepForward(1, 0, true);
  }

  it("stops, scores, and moves on", () => {
    const q = new Quiz(() => 0.5);
    const c = board("astar");
    q.toggle(true);
    let n = 0;
    for (run(q, c); q.current; run(q, c)) {
      n++;
      expect(q.hold(c)).toBe(true); // keeps holding while the question is open
      if (q.current.kind === "cell") q.answerCell(q.current.answer);
      expect(q.result?.right).toBe(true);
      q.answerCell({ r: 0, c: 0 }); // a second answer changes nothing
      expect(q.asked).toBe(n);
      q.proceed(c);
    }
    expect(n).toBeGreaterThan(2);
    expect(n).toBeLessThan(20);
    expect(q.right).toBe(n);
    expect(q.streak).toBe(n);
  });

  it("a slip on a wall or explored cell is not an answer, a wrong candidate is", () => {
    const q = new Quiz(() => 0.5);
    const c = board("astar");
    q.toggle(true);
    run(q, c);
    const ask = q.current!;
    if (ask.kind !== "cell") throw new Error("expected a cell question");
    q.answerCell({ r: 7, c: 3 }); // the start, long explored
    expect(q.result).toBeNull();
    for (let r = 0; r < 14 && !q.result; r++) for (let k = 0; k < 22; k++) if (ask.isCandidate({ r, c: k }) && !ask.isRight({ r, c: k })) q.answerCell({ r, c: k });
    expect(q.result).toMatchObject({ right: false });
    expect([q.asked, q.right, q.streak]).toEqual([1, 0, 0]);
  });

  it("drops a question that no longer applies after scrubbing", () => {
    const q = new Quiz(() => 0.5);
    const c = board("bfs");
    q.toggle(true);
    run(q, c);
    expect(q.current).not.toBeNull();
    c.seekStart();
    q.sync(c);
    expect(q.current).toBeNull();
    expect(q.asked).toBe(0);
  });

  it("scores two-way questions", () => {
    const q = new Quiz(() => 0.5);
    const c = new SortController();
    c.loadState(20, 2, "bubble", "bubble", false);
    c.prepare();
    q.toggle(true);
    run(q, c);
    if (q.current?.kind !== "choice") throw new Error("expected a two-way question");
    q.answerChoice(q.current.answer === 0 ? 1 : 0);
    expect(q.result?.right).toBe(false);
  });
});

import { describe, it, expect, beforeAll } from "vitest";
import { boot, type App } from "./harness";
import { PATH_ALGOS, PATH_BY_ID } from "../src/algorithms/pathfinding";
import { SORT_ALGOS } from "../src/algorithms/sorting";
import { decodeBoard } from "../src/url/state";
import { growth } from "../src/learn/growth";
import type { PathProblem } from "../src/core/types";

/* The side panels and the controls around the stage, on the same 24x18 grid as ui.test.ts. */
const at = (r: number, c: number): [number, number] => [(c + 0.5) * (640 / 24), (r + 0.5) * (640 / 24)];
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const text = (sel: string): string => document.querySelector(sel)?.textContent ?? "";

let app: App;
beforeAll(async () => {
  localStorage.clear();
  app = await boot();
});

/** The board on screen as a problem the algorithms can solve on their own. */
function current(): PathProblem {
  const q = app.shared();
  const pair = (k: string): [number, number] => q.get(k)!.split(".").map(Number) as [number, number];
  const [rows, cols] = pair("g");
  const { walls, weights } = decodeBoard(q.get("b")!, rows, cols)!;
  const [sr, sc] = pair("se");
  const [er, ec] = pair("en");
  return { rows, cols, walls, weights, start: { r: sr, c: sc }, end: { r: er, c: ec }, diagonal: q.get("dg") === "1" };
}
const costOf = (p: PathProblem, id: string): number => PATH_BY_ID[id].run(p).path.slice(1).reduce((t, c) => t + p.weights[c.r][c.c], 0);
function reset(algo = "BFS"): void {
  (document.activeElement as HTMLElement | null)?.blur();
  if (app.button("Instant").getAttribute("aria-checked") === "true") app.button("Instant").click();
  app.button("Pathfinding").click();
  app.button("Setup").click();
  if (app.button("Race two algorithms").getAttribute("aria-checked") === "true") app.button("Race two algorithms").click();
  app.button("Wall").click();
  app.button("Clear board").click();
  app.button(algo).click();
  app.key("r"); // an earlier test may have left it playing
  app.pointer("pointerleave", 0, 0, { buttons: 0 });
  app.advance(50);
}
const stroke = (a: [number, number], b: [number, number]): void => {
  app.pointer("pointerdown", ...at(...a));
  app.pointer("pointermove", ...at(...b));
  app.pointer("pointerup", ...at(...b));
};

describe("Explain", () => {
  it("highlights the line each step runs on, all the way to the end", () => {
    reset("A*");
    app.key("g");
    const p = current();
    const { ops } = PATH_BY_ID.astar.run(p);
    app.button("Explain").click();
    for (let k = 0; k < Math.min(40, ops.length); k++) {
      app.key("s");
      app.advance(20);
      const active = document.querySelectorAll(".pseudo-line.active");
      expect(active.length).toBe(1);
      expect(active[0].textContent).toBe(PATH_BY_ID.astar.pseudocode[ops[k].line].trimStart());
      expect(text(".line-note")).toBe(PATH_BY_ID.astar.lineNotes[ops[k].line]);
    }
    app.key("i");
    app.key(" ");
    app.advance(50);
    expect(text(".pseudo-line.active")).toContain("return path");
  });

  it("marks only the first queue entry as next, and only when it really is", () => {
    reset("Dijkstra");
    app.button("Explain").click();
    const p = current();
    const { ops } = PATH_BY_ID.dijkstra.run(p);
    for (let k = 0; k < 40; k++) {
      app.key("s");
      app.advance(20);
      const items = [...document.querySelectorAll(".mem-item")];
      const marked = items.map((el, i) => (el.classList.contains("next") ? i : -1)).filter((i) => i >= 0);
      const next = ops[k + 1];
      expect(marked, `step ${k + 1}`).toEqual(next.t === "visit" || next.t === "stale" ? [0] : []);
      if (marked.length) expect(items[0].querySelector("b")!.textContent).toBe(`r${next.r + 1} c${next.c + 1}`);
    }
  });

  it("does not show the answer while a board question is open", () => {
    reset("A*");
    app.key("g");
    app.button("Explain").click();
    app.key("q");
    app.key(" ");
    for (let i = 0; i < 400 && !/Which waiting cell/.test(text(".coach")); i++) app.advance(50);
    expect(document.querySelectorAll(".mem-item").length).toBe(0);
    app.button("Show me").click();
    app.advance(50);
    expect(document.querySelectorAll(".mem-item").length).toBeGreaterThan(0);
    app.key("q");
  });
});

describe("Compare", () => {
  const rows = (): { id: string; cells: number[]; best: boolean }[] =>
    [...document.querySelectorAll<HTMLElement>(".cmp-row")].map((el) => ({
      id: el.dataset.id!,
      cells: [...el.querySelectorAll(".cmp-bar b, .cmp-num")].map((x) => parseInt(x.textContent!.replace(/,/g, ""))),
      best: !!el.querySelector(".best"),
    }));

  it("lists what each algorithm really did on this board, and marks the cheapest", async () => {
    reset();
    app.key("g");
    app.button("Weight").click();
    for (let c = 1; c < 22; c += 2) stroke([8, c], [10, c]);
    app.button("Compare").click();
    await wait(120);
    const p = current();
    const cheapest = Math.min(...PATH_ALGOS.map((a) => costOf(p, a.id)));
    expect(rows().length).toBe(PATH_ALGOS.length);
    for (const r of rows()) {
      const run = PATH_BY_ID[r.id].run(p);
      expect(r.cells, r.id).toEqual([run.order.length, run.path.length - 1, costOf(p, r.id)]);
      expect(r.best, r.id).toBe(costOf(p, r.id) === cheapest);
    }
    const saved = Math.round((1 - PATH_BY_ID.astar.run(p).order.length / PATH_BY_ID.dijkstra.run(p).order.length) * 100);
    expect(text(".cmp-summary")).toMatch(saved > 0 ? new RegExp(`just as cheap as Dijkstra's while exploring ${saved}% fewer`) : /does not help/);
  });

  it("keeps comparisons and moves in their own columns, and quotes the measured growth", async () => {
    app.button("Sorting").click();
    app.button("Quick").click();
    app.button("Compare").click();
    await wait(400);
    const n = 48;
    const by = Object.fromEntries(rows().map((r) => [r.id, r.cells]));
    expect(rows().length).toBe(SORT_ALGOS.length);
    expect(by.selection[1]).toBe((n * (n - 1)) / 2); // selection sort always compares every pair
    expect(by.radix.slice(1)).toEqual([0, 96]); // two digit passes, no comparisons
    for (const [id, [total, compares, moves]] of Object.entries(by)) expect(total, id).toBe(compares + moves);
    const quick = growth("random").find((l) => l.id === "quick")!;
    expect(text(".growth-tip")).toContain(`Quick: each time the array doubles, the work grows about ${quick.doubling.toFixed(1)}×`);
    app.button("Pathfinding").click();
  });
});

describe("the line under the board", () => {
  it("keeps up with edits and playback while the mouse rests on a cell", () => {
    reset();
    app.pointer("pointermove", ...at(8, 5), { buttons: 0 });
    app.advance(50);
    expect(text(".hint")).toMatch(/Row 9, column 6: open, not reached yet/);
    app.$("#playBtn").click();
    app.advance(2500);
    expect(text(".hint")).toMatch(/explored/);
    app.key("r");
    app.pointer("pointerdown", ...at(8, 5));
    app.pointer("pointerup", ...at(8, 5));
    app.advance(50);
    expect(text(".hint")).toMatch(/a wall/);
  });
});

describe("races on the board", () => {
  it("either copy can be edited, and a stroke stays on the copy it began on", () => {
    reset();
    app.button("Race two algorithms").click();
    app.advance(50);
    const { cols, rows } = current();
    // two boards side by side in 640x480, each 312 wide under a 22px label
    const cell = Math.min(312 / cols, 458 / rows);
    const y = 22 + (458 - rows * cell) / 2 + 2.5 * cell;
    const right = 328 + (312 - cols * cell) / 2;
    app.pointer("pointerdown", right + 1.5 * cell, y);
    app.pointer("pointerup", right + 1.5 * cell, y);
    expect(app.wallCount()).toBe(1);
    expect(current().walls[2][1]).toBe(true);
    // from the last columns of A across the gap onto B: A's edge, not a wall through the whole row
    const left = (312 - cols * cell) / 2;
    app.pointer("pointerdown", left + (cols - 2.5) * cell, y);
    app.pointer("pointermove", right + 1.5 * cell, y);
    app.pointer("pointerup", right + 1.5 * cell, y);
    expect(app.wallCount()).toBe(1 + 3);
    reset();
  });
});

describe("undo, once more", () => {
  it("steps back one action at a time, and a new edit ends redo", () => {
    reset();
    const home = app.shared().get("se");
    const [r, c] = home!.split(".").map(Number);
    app.pointer("pointerdown", ...at(r, c));
    app.pointer("pointermove", ...at(r - 3, c));
    app.pointer("pointerup", ...at(r - 3, c));
    app.key("g");
    app.key("z", { ctrlKey: true });
    expect(app.wallCount()).toBe(0);
    expect(app.shared().get("se")).toBe(`${r - 3}.${c}`); // the move is still there
    app.key("z", { ctrlKey: true });
    expect(app.shared().get("se")).toBe(home);
    app.key("z", { ctrlKey: true, shiftKey: true });
    stroke([2, 2], [2, 4]);
    expect(app.button("Redo").disabled).toBe(true);
    app.key("z", { ctrlKey: true, shiftKey: true });
    expect(app.wallCount()).toBe(3);
  });

  it("replacing the board in the middle of a drag is safe", () => {
    app.resize(1200, 480);
    app.key("g");
    app.resize(400, 480);
    app.pointer("pointerdown", 395, 300);
    app.key("c");
    expect(() => app.pointer("pointermove", 200, 200)).not.toThrow();
    expect(app.wallCount()).toBe(0);
    app.resize(640, 480);
  });
});

describe("keyboard", () => {
  it("the arrows step the run after a mouse click on the board", () => {
    reset();
    app.pointer("pointerdown", ...at(2, 2));
    app.pointer("pointerup", ...at(2, 2));
    app.key("s");
    app.key("ArrowRight");
    app.key("ArrowRight");
    app.advance(50);
    expect(app.timeline()[0]).toBe(3);
  });

  it("Enter picks up the goal, the arrows carry it, Enter puts it down as one undo step", () => {
    reset();
    const [r, c] = app.shared().get("en")!.split(".").map(Number);
    const grid = app.$("#gridCanvas");
    grid.focus();
    const from = current().start;
    for (let i = from.c; i < c; i++) app.key("ArrowRight");
    for (let i = from.r; i < r; i++) app.key("ArrowDown");
    for (let i = from.r; i > r; i--) app.key("ArrowUp");
    app.key("Enter");
    for (let i = 0; i < 3; i++) app.key("ArrowUp");
    app.key("Enter");
    app.key("ArrowUp"); // the cursor moves on without it
    expect(app.shared().get("en")).toBe(`${r - 3}.${c}`);
    app.key("z", { ctrlKey: true });
    expect(app.shared().get("en")).toBe(`${r}.${c}`);
    grid.blur();
  });

  it("a cursor left outside by a smaller board does no harm", () => {
    reset();
    const grid = app.$("#gridCanvas");
    grid.focus();
    for (let i = 0; i < 30; i++) {
      app.key("ArrowDown");
      app.key("ArrowRight");
    }
    app.resize(300, 300);
    expect(() => app.key("Enter")).not.toThrow();
    grid.blur();
    app.resize(640, 480);
  });

  it("pressing a button does not lose your place", async () => {
    reset();
    const pick = app.button("Dijkstra");
    pick.focus();
    pick.click();
    expect(document.activeElement).toBe(pick);

    app.button("Compare").click();
    await wait(120);
    const row = app.$('.cmp-row[data-id="greedy"]');
    row.focus();
    row.click();
    await wait(120);
    expect((document.activeElement as HTMLElement).dataset.id).toBe("greedy");
    app.$('.cmp-row[data-id="greedy"]').blur();

    app.key("g");
    app.key("q");
    app.key(" ");
    for (let i = 0; i < 400 && !/Which waiting cell/.test(text(".coach")); i++) app.advance(50);
    const show = app.button("Show me");
    show.focus();
    show.click();
    expect(document.activeElement?.textContent).toBe("Continue");
    (document.activeElement as HTMLElement).click();
    expect(document.activeElement?.id).toBe("playBtn");
    app.key("q");
  });
});

describe("Instant", () => {
  it("finishes a run that is already playing", () => {
    reset();
    app.key(" ");
    app.advance(200);
    app.key("i");
    app.advance(50);
    const [cur, total] = app.timeline();
    expect(cur).toBe(total);
    app.key("i");
  });
});

describe("the address bar", () => {
  it("stops describing a race once the quiz has ended it", () => {
    reset();
    app.button("Race two algorithms").click();
    app.shared();
    expect(location.hash).toContain("a2=");
    app.key("q");
    expect(location.hash).not.toContain("a2=");
    app.key("q");
  });
});

import { describe, it, expect, vi, beforeAll } from "vitest";
import { PathController } from "../src/controllers/path";
import { SortController } from "../src/controllers/sort";
import { PATH_BY_ID } from "../src/algorithms/pathfinding";
import { heuristic, makeGrid } from "../src/algorithms/pathfinding/util";
import { Player } from "../src/core/player";
import { audio } from "../src/core/audio";
import type { Controller } from "../src/core/types";

interface Call {
  name: string;
  args: unknown[];
}
/** A 2D context that remembers what was asked of it. */
function recorder(): { ctx: CanvasRenderingContext2D; calls: Call[]; texts(): { s: string; x: number; y: number }[] } {
  const calls: Call[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => t[k] ?? ((...args: unknown[]) => void calls.push({ name: k, args })),
    set: (t, k: string, v) => ((t[k] = v), true),
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, texts: () => calls.filter((c) => c.name === "fillText").map((c) => ({ s: String(c.args[0]), x: c.args[1] as number, y: c.args[2] as number })) };
}
beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => recorder().ctx) as never;
});

describe("numbers on the board", () => {
  it("are the cost, the estimate or their sum, as the algorithm uses them", () => {
    const start = { r: 5, c: 3 };
    const end = { r: 2, c: 12 };
    const weights = makeGrid(10, 16, () => 1);
    weights[5][5] = weights[4][5] = 6;
    for (const id of ["bfs", "dijkstra", "astar", "greedy"]) {
      const rec = recorder();
      const c = new PathController();
      c.setViewport(rec.ctx, 640, 480);
      c.loadBoard(10, 16, start, end, makeGrid(10, 16, () => false), weights, id, false);
      c.numbers = true;
      c.prepare();
      c.stepForward(30, 0, false);
      rec.calls.length = 0;
      c.render(1e6);
      const run = PATH_BY_ID[id].run({ ...c.snapshot() });
      const visit = run.order.slice(1, 25);
      expect(rec.texts().length).toBeGreaterThan(20);
      for (const v of visit) {
        const g = run.ops.filter((o) => o.r === v.r && o.c === v.c && o.t === "visit")[0].g;
        const h = heuristic(false, v.r, v.c, end);
        const want = id === "greedy" ? h : id === "astar" ? g + h : g;
        const at = c.pointOf(v);
        const text = rec.texts().find((t) => Math.abs(t.x - at.x) < 2 && Math.abs(t.y - at.y) < 2);
        expect(text?.s, `${id} at ${v.r},${v.c}`).toBe(String(want));
      }
    }
  });
});

describe("the held value", () => {
  it("is drawn as a dashed outline with its own number, in place of the leftover", () => {
    const rec = recorder();
    const c = new SortController();
    c.setViewport(rec.ctx, 800, 400);
    c.loadState(12, 3, "insertion", "insertion", false, "reversed");
    c.numbers = true;
    c.prepare();
    c.stepForward(4, 0, false); // 12 slid right while 11 is in hand, and so on
    const held = c.memory().find((m) => m.title === "In hand")!.items[0].label;
    rec.calls.length = 0;
    c.render(1e6);
    expect(rec.calls.filter((k) => k.name === "setLineDash").length).toBe(1);
    const labels = rec.texts().map((t) => t.s);
    expect(labels.filter((s) => s === held).length).toBe(1);
    expect(new Set(labels).size).toBe(12); // every value exactly once, no duplicate from the leftover
  });
});

describe("sound", () => {
  it("plays only for live playback of a single sort", () => {
    const note = vi.spyOn(audio, "note").mockImplementation(() => {});
    const c = new SortController();
    c.loadState(20, 2, "bubble", "merge", false);
    c.prepare();
    c.seekEnd(0);
    c.seekStart();
    c.stepForward(50, 0, false);
    expect(note).not.toHaveBeenCalled();
    c.stepForward(50, 0, true);
    expect(note).toHaveBeenCalled();
    note.mockClear();
    c.setRace(true);
    c.prepare();
    c.stepForward(50, 0, true);
    expect(note).not.toHaveBeenCalled();
  });
});

describe("scrubbing", () => {
  it("shows a settled frame: no fades, no sound", () => {
    vi.stubGlobal("requestAnimationFrame", () => 1);
    const calls: [number, number, boolean][] = [];
    const c = {
      total: 100,
      cursor: 0,
      prepare() {},
      seekStart() {},
      isComplete: () => false,
      stepForward: (n: number, t: number, live: boolean) => void calls.push([n, t, live]),
    } as unknown as Controller;
    const player = new Player({ getController: () => c, getMsPerStep: () => 1, isInstant: () => false, onTick() {}, onPlayingChange() {} });
    player.seekTo(40);
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe(40);
    expect(performance.now() - calls[0][1]).toBeGreaterThan(60_000);
    expect(calls[0][2]).toBe(false);
    vi.unstubAllGlobals();
  });
});

import { describe, it, expect, beforeEach, vi } from "vitest";
import { boot, type App } from "./harness";

/* Closing, reopening, links and second tabs. Each boot() is a fresh page load over the same storage. */
const BOARD = "g=8.10&se=4.1&en=4.8&b=EgYWUgUAkgAAAGABAJBJVAhUQUE";
const LINK = `#m=p&th=paper&a=astar&${BOARD}`;
const at = (r: number, c: number): [number, number] => [(c + 0.5) * (640 / 24), (r + 0.5) * (640 / 24)];
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const stored = (): Record<string, string> => JSON.parse(localStorage.getItem("traverse.v1") ?? "{}");

function works(app: App): void {
  app.button("BFS").click();
  app.advance(50);
  expect(app.timeline()[1]).toBeGreaterThan(5);
  app.key("s");
  app.advance(50);
  expect(app.timeline()[0]).toBe(1);
}
/** Seven walls of my own on an otherwise empty board. */
function drawMine(app: App): void {
  app.button("Clear board").click();
  app.pointer("pointerdown", ...at(3, 3));
  app.pointer("pointermove", ...at(3, 9));
  app.pointer("pointerup", ...at(3, 9));
  expect(app.wallCount()).toBe(7);
}
beforeEach(() => localStorage.clear());

describe("hostile links", () => {
  for (const name of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
    it(`"${name}" as an algorithm is just a damaged link`, async () => {
      for (const hash of [`#m=p&a=${name}&${BOARD}`, `#m=s&a=${name}&sz=20&sd=5`]) {
        const app = await boot(hash);
        expect(app.$(".toast").textContent).toMatch(/damaged/);
        works(app);
        works(await boot());
      }
      works(await boot(`#m=p&a=bfs&a2=${name}&${BOARD}`));
      const sorting = await boot(`#m=s&a=quick&a2=${name}&rc=1&sz=20&sd=5`);
      expect(sorting.stats()).toHaveProperty("B · Quick");
    });
  }

  it("if a saved board ever cannot be shown, the app starts fresh instead of failing on every visit", async () => {
    localStorage.setItem("traverse.v1", JSON.stringify({ mode: "path", path: `m=p&a=greedy&${BOARD}` }));
    // stand-in for any future bug that throws while the saved board is being opened
    vi.doMock("../src/algorithms/pathfinding/greedy", async (original) => {
      const { greedy } = await original<typeof import("../src/algorithms/pathfinding/greedy")>();
      return { greedy: { ...greedy, run: () => { throw new Error("cannot run this board"); } } };
    });
    try {
      const app = await boot();
      expect(app.$(".toast").textContent).toMatch(/fresh start/);
      works(app);
    } finally {
      vi.doUnmock("../src/algorithms/pathfinding/greedy");
    }
  });
});

describe("whose board is it", () => {
  it("looking at a link never replaces your own saved board or theme", async () => {
    let app = await boot();
    drawMine(app);
    await wait(300);
    const mine = stored().path;
    app = await boot(LINK);
    expect(document.documentElement.dataset.theme).toBe("paper");
    app.$("#playBtn").click();
    app.button("Dijkstra").click();
    app.advance(500);
    await wait(300);
    app = await boot();
    expect(stored().path).toBe(mine);
    expect(app.wallCount()).toBe(7);
    expect(document.documentElement.dataset.theme).toBe("midnight");
  });

  it("undo on an opened link brings your own board back", async () => {
    let app = await boot();
    drawMine(app);
    await wait(300);
    app = await boot(LINK);
    expect(app.wallCount()).toBe(24);
    app.key("z", { ctrlKey: true });
    expect(app.wallCount()).toBe(7);
  });

  it("once you edit a linked board it is yours, and it is saved", async () => {
    let app = await boot(LINK);
    app.key("c");
    await wait(300);
    app = await boot();
    expect(app.wallCount()).toBe(0);
  });

  it("a tab nobody touched does not write anything when it closes", async () => {
    await boot();
    await wait(300);
    localStorage.setItem("traverse.v1", JSON.stringify({ mode: "path", theme: "aurora", path: "written by another tab" }));
    const before = localStorage.getItem("traverse.v1");
    window.dispatchEvent(new Event("pagehide"));
    expect(localStorage.getItem("traverse.v1")).toBe(before);
  });

  it("a tab that only changed the speed leaves the other tab's board alone", async () => {
    const app = await boot();
    await wait(300);
    localStorage.setItem("traverse.v1", JSON.stringify({ mode: "path", path: "written by another tab" }));
    const speed = app.$<HTMLInputElement>('input[aria-label="Animation speed"]');
    speed.value = "10";
    speed.dispatchEvent(new Event("input"));
    window.dispatchEvent(new Event("pagehide"));
    expect(stored()).toMatchObject({ path: "written by another tab", speed: 10 });
  });
});

describe("reduced motion", () => {
  it("starts with Instant on, and the quiz works without turning animation back on", async () => {
    const app = await boot("", { reducedMotion: true });
    const on = (): string | null => app.button("Instant").getAttribute("aria-checked");
    expect(on()).toBe("true");
    app.key("q");
    expect(on()).toBe("true");
    app.key(" ");
    app.advance(50);
    expect(app.$(".coach").textContent).toMatch(/Which waiting cell/);
    const [first, total] = app.timeline();
    expect(first).toBeLessThan(total);
    app.button("Show me").click();
    app.key(" ");
    app.advance(50);
    expect(app.timeline()[0]).toBeGreaterThan(first); // straight on to the next question
    app.key("q");
    expect(on()).toBe("true");
  });
});

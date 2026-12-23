import { describe, it, expect, beforeAll } from "vitest";
import { boot, type App } from "./harness";

/* Live editing, undo, saving and links, driven through the real page. Same 24x18 grid as ui.test.ts. */
const at = (r: number, c: number): [number, number] => [(c + 0.5) * (640 / 24), (r + 0.5) * (640 / 24)];
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/* A link made by the first released version. It must keep opening exactly the same board. */
const OLD_PATH = "m=p&th=aurora&a=astar&dg=1&g=8.10&se=4.1&en=4.8&b=EgYWUgUAkgAAAGABAJBJVAhUQUE";
const OLD_SORT = "m=s&th=paper&a=quick&a2=heap&rc=1&sz=12&sd=987654321";

let app: App;
beforeAll(async () => {
  app = await boot("#" + OLD_PATH);
});
const finished = (): boolean => app.timeline()[0] === app.timeline()[1];
const reset = (): void => {
  if (app.button("Instant").getAttribute("aria-checked") === "true") app.button("Instant").click();
  app.button("Pathfinding").click();
  const diagonal = app.button("Diagonal movement");
  if (diagonal.getAttribute("aria-checked") === "true") diagonal.click();
  app.button("Clear board").click();
  app.button("BFS").click();
  app.advance(50);
};
const drag = (a: [number, number], b: [number, number]): void => {
  app.pointer("pointerdown", ...at(...a));
  app.pointer("pointermove", ...at(...b));
};

describe("links from the first release", () => {
  it("open the same board", () => {
    const q = app.shared();
    expect(q.toString()).toBe(new URLSearchParams(OLD_PATH).toString());
    expect(app.wallCount()).toBe(24);
  });
  it("open the same race on the same array", async () => {
    location.hash = OLD_SORT;
    await wait(30);
    app.advance(50);
    expect(app.shared().toString()).toBe(new URLSearchParams(OLD_SORT).toString());
    expect(Object.keys(app.stats())).toEqual(["A · Quick", "B · Heap", "Result"]);
    app.button("Race two algorithms").click();
  });
  it("a damaged link changes nothing and says so", async () => {
    reset();
    app.pointer("pointerdown", ...at(2, 2));
    app.pointer("pointerup", ...at(2, 2));
    location.hash = "m=p&a=bfs&g=8.10&se=4.1&en=4.8&b=EgY";
    await wait(30);
    app.advance(50);
    expect(app.$(".toast").textContent).toMatch(/damaged/);
    expect(app.wallCount()).toBe(1);
  });
});

describe("live editing", () => {
  it("after a run finishes, the result follows the goal while it is being dragged", () => {
    reset();
    app.$("#playBtn").click();
    app.advance(20000);
    expect(finished()).toBe(true);
    const before = parseInt(app.stats().Length);
    const [r, c] = app.shared().get("en")!.split(".").map(Number);
    drag([r, c], [r + 3, c + 1]); // still holding the button
    app.advance(50);
    expect(finished()).toBe(true);
    expect(parseInt(app.stats().Length)).toBe(before + 4);
    app.pointer("pointerup", ...at(r + 3, c + 1));
    app.advance(50);
    expect(finished()).toBe(true);
  });

  it("before anything has run, editing does not give the answer away", () => {
    reset();
    drag([3, 3], [3, 8]);
    app.pointer("pointerup", ...at(3, 8));
    app.advance(50);
    expect(app.timeline()[0]).toBe(0);
    expect(app.stats().Length).toBe("-");
  });

  it("right-drag erases whatever brush is selected", () => {
    reset();
    drag([3, 3], [3, 8]);
    app.pointer("pointerup", ...at(3, 8));
    expect(app.wallCount()).toBe(6);
    app.pointer("pointerdown", ...at(3, 3), { button: 2, buttons: 2 });
    app.pointer("pointermove", ...at(3, 5), { buttons: 2 });
    app.pointer("pointerup", ...at(3, 5), { button: 2 });
    expect(app.wallCount()).toBe(3);
  });
});

describe("undo", () => {
  it("takes back a stroke, a maze and a cleared board, and redoes them", () => {
    reset();
    drag([3, 3], [3, 8]);
    app.pointer("pointerup", ...at(3, 8));
    app.key("g");
    const maze = app.wallCount();
    expect(maze).toBeGreaterThan(20);
    app.key("c");
    expect(app.wallCount()).toBe(0);
    app.key("z", { ctrlKey: true });
    expect(app.wallCount()).toBe(maze);
    app.key("z", { ctrlKey: true });
    expect(app.wallCount()).toBe(6);
    app.key("z", { ctrlKey: true, shiftKey: true });
    expect(app.wallCount()).toBe(maze);
    app.key("z", { ctrlKey: true });
    app.key("z", { ctrlKey: true });
    expect(app.wallCount()).toBe(0);
  });
});

describe("keyboard on the board", () => {
  it("arrows move a cursor, Enter paints and unpaints", () => {
    reset();
    const grid = app.$("#gridCanvas");
    grid.focus();
    const cursor = app.timeline();
    for (let i = 0; i < 3; i++) app.key("ArrowDown");
    app.key("Enter");
    expect(app.wallCount()).toBe(1);
    expect(app.$('.sr-only[aria-live="polite"]').textContent).toMatch(/a wall/);
    app.advance(20);
    expect(app.$(".hint").textContent).toMatch(/a wall/);
    app.key("Enter");
    app.advance(20);
    expect(app.wallCount()).toBe(0);
    expect(app.timeline()).toEqual(cursor); // the arrows did not scrub the timeline
    grid.blur();
  });
});

describe("quiz in the page", () => {
  it("pauses, takes an answer on the board, and carries on", () => {
    reset();
    app.key("g");
    app.key("q");
    app.key(" ");
    for (let i = 0; i < 400 && !/Which waiting cell/.test(app.$(".coach").textContent!); i++) app.advance(50);
    expect(app.$(".coach").textContent).toMatch(/Which waiting cell/);
    const walls = app.wallCount();
    const [stopped] = app.timeline();
    app.advance(2000);
    expect(app.timeline()[0]).toBe(stopped);
    app.pointer("pointerdown", ...at(0, 0)); // not a candidate: neither an answer nor a wall
    app.pointer("pointerup", ...at(0, 0));
    expect(app.wallCount()).toBe(walls);
    expect(app.$(".coach").textContent).toMatch(/Which waiting cell/);
    app.button("Show me").click();
    expect(app.$(".coach").textContent).toMatch(/0 of 1 right/);
    app.key(" ");
    app.advance(200);
    expect(app.timeline()[0]).toBeGreaterThan(stopped);
    app.key("q");
    expect(app.$(".coach").classList.contains("hidden")).toBe(true);
  });

  it("a race and the quiz switch each other off", () => {
    reset();
    app.button("Race two algorithms").click();
    app.key("q");
    expect(app.button("Race two algorithms").getAttribute("aria-checked")).toBe("false");
    app.button("Race two algorithms").click();
    expect(app.button("Quiz me").getAttribute("aria-pressed")).toBe("false");
    app.button("Race two algorithms").click();
  });
});

describe("quiz on the bars", () => {
  it("numbers answer, and giving up is not called a mistake", () => {
    reset();
    app.button("Sorting").click();
    app.button("Insertion").click();
    app.key("q");
    app.key(" ");
    const ask = (): void => {
      for (let i = 0; i < 400 && !/slide right/.test(app.$(".coach").textContent!); i++) app.advance(50);
    };
    ask();
    app.key("1");
    expect(app.$(".coach").textContent).toMatch(/Right\.|Not this time\./);
    app.key(" ");
    ask();
    app.button("Show me").click();
    expect(app.$(".coach").textContent).toMatch(/The answer: (Yes|No)\./);
    app.key("q");
    app.button("Pathfinding").click();
  });
});

describe("saving", () => {
  it("keeps the board, but never a tutorial's board", async () => {
    reset();
    drag([3, 3], [3, 8]);
    app.pointer("pointerup", ...at(3, 8));
    await wait(350);
    const saved = localStorage.getItem("traverse.v1")!;
    expect(new URLSearchParams(JSON.parse(saved).path).get("b")).toBe(app.shared().get("b"));
    app.button("Guide").click();
    app.$(".tut-card").click();
    app.advance(100);
    window.dispatchEvent(new Event("pagehide"));
    await wait(350);
    expect(localStorage.getItem("traverse.v1")).toBe(saved);
    app.$('button[aria-label="Exit tutorial"]').click();
  });

  it("a link in the address bar disappears once the board no longer matches it", () => {
    reset();
    app.shared();
    expect(location.hash).not.toBe("");
    app.key("g");
    expect(location.hash).toBe("");
  });
});

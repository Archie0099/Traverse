import { describe, it, expect, beforeAll } from "vitest";
import { boot, type App } from "./harness";

/* Everything here was a real bug someone could hit with a mouse, a keyboard or a phone.
 * 640x480 gives a 24x18 grid of 26.67px cells: cell (r, c) is centred at ((c+.5)*26.67, (r+.5)*26.67). */
const at = (r: number, c: number): [number, number] => [(c + 0.5) * (640 / 24), (r + 0.5) * (640 / 24)];

let app: App;
beforeAll(async () => {
  app = await boot();
});

function paintColumn(c: number, r0: number, r1: number, steps = 60): void {
  app.pointer("pointerdown", ...at(r0, c));
  for (let i = 1; i <= steps; i++) app.pointer("pointermove", ...at(r0 + ((r1 - r0) * i) / steps, c));
  app.pointer("pointerup", ...at(r1, c));
  app.advance(50);
}
function fresh(): void {
  if (app.button("Instant").getAttribute("aria-checked") === "true") app.button("Instant").click();
  app.button("Pathfinding").click();
  app.button("Clear board").click();
  app.button("BFS").click();
  app.$("#playBtn").focus();
  app.$("#playBtn").blur();
  app.advance(50);
}
const playing = (): boolean => app.$("#playBtn").getAttribute("aria-label") === "Pause";
function finishRun(): void {
  app.button("Instant").click();
  app.$("#playBtn").click();
  app.advance(50);
  const [cur, total] = app.timeline();
  expect(cur).toBe(total);
}

describe("the board survives", () => {
  it("a window resize", () => {
    fresh();
    paintColumn(12, 2, 9);
    expect(app.wallCount()).toBe(8);
    app.resize(540, 420);
    expect(app.wallCount()).toBe(8);
    app.resize(640, 480);
    expect(app.wallCount()).toBe(8);
  });

  it("a guided tutorial, including the array on the sorting side", () => {
    fresh();
    paintColumn(12, 2, 9);
    const before = app.shared().toString();
    app.button("Guide").click();
    app.$(".tut-card").click();
    app.advance(100);
    app.$('button[aria-label="Exit tutorial"]').click();
    app.advance(50);
    expect(app.shared().toString()).toBe(before);
  });

  it("and a tutorial puts you back in the mode and panel you came from", () => {
    fresh();
    app.button("Setup").click();
    app.button("Guide").click();
    app.button("Sorting showdown").click(); // switches to sorting and to the Explain panel
    app.advance(100);
    expect(app.button("Sorting").getAttribute("aria-pressed")).toBe("true");
    expect(app.button("Explain").getAttribute("aria-selected")).toBe("true");
    app.$('button[aria-label="Exit tutorial"]').click();
    app.advance(50);
    expect(app.button("Pathfinding").getAttribute("aria-pressed")).toBe("true");
    expect(app.button("Setup").getAttribute("aria-selected")).toBe("true");
  });
});

describe("playback", () => {
  it("does not stall when the window is resized mid-run", () => {
    fresh();
    app.$("#playBtn").click();
    app.advance(400);
    expect(playing()).toBe(true);
    app.resize(520, 400);
    app.advance(20000);
    const [cur, total] = app.timeline();
    expect(total).toBeGreaterThan(1);
    expect(cur).toBe(total);
    expect(playing()).toBe(false);
    app.resize(640, 480);
  });

  it("a click that changes nothing keeps the finished run", () => {
    fresh();
    finishRun();
    const [r, c] = app.shared().get("se")!.split(".").map(Number);
    const done = app.timeline();
    app.pointer("pointerdown", ...at(r, c));
    app.pointer("pointerup", ...at(r, c));
    app.advance(50);
    expect(app.timeline()).toEqual(done);
  });

  it("clicking the tab you are already on keeps the finished run", () => {
    fresh();
    finishRun();
    const done = app.timeline();
    app.button("Pathfinding").click();
    app.advance(50);
    expect(app.timeline()).toEqual(done);
  });
});

describe("painting", () => {
  it("a fast stroke leaves no gaps", () => {
    fresh();
    paintColumn(12, 1, 16, 3); // 3 pointer events for 16 cells
    expect(app.wallCount()).toBe(16);
  });

  it("only the main mouse button paints", () => {
    fresh();
    app.pointer("pointerdown", ...at(3, 3), { button: 2, buttons: 2 });
    app.pointer("pointerup", ...at(3, 3), { button: 2 });
    expect(app.wallCount()).toBe(0);
  });

  it("stops when the button was released outside the window", () => {
    fresh();
    app.pointer("pointerdown", ...at(3, 3));
    app.pointer("pointermove", ...at(3, 9), { buttons: 0 }); // no pointerup ever arrived
    app.pointer("pointermove", ...at(9, 9), { buttons: 0 });
    expect(app.wallCount()).toBe(1);
  });
});

describe("keyboard", () => {
  it("Space plays right after clicking an algorithm with the mouse", () => {
    fresh();
    app.mouseClick(app.button("Dijkstra"));
    app.key(" ");
    expect(playing()).toBe(true);
    app.key(" ");
  });

  it("Space plays while a slider has focus, and arrows still belong to the slider", () => {
    fresh();
    const speed = app.$<HTMLInputElement>('input[aria-label="Animation speed"]');
    speed.focus();
    expect(app.key("ArrowRight").defaultPrevented).toBe(false);
    app.key(" ");
    expect(playing()).toBe(true);
    app.key(" ");
    speed.blur();
  });

  it("Space on a control reached with Tab presses that control, not Play", () => {
    fresh();
    for (const el of [app.$("details.keys > summary"), app.button("Dijkstra")]) {
      el.focus();
      expect(app.key(" ").defaultPrevented).toBe(false);
      expect(playing()).toBe(false);
      el.blur();
    }
  });

  it("the guide takes focus when it opens", () => {
    fresh();
    app.button("Guide").click();
    expect(document.activeElement?.className).toContain("tut-card");
    app.$('button[aria-label="Close"]').click();
  });
});

describe("sharing", () => {
  it("the Copied label always turns back into Share", async () => {
    const btn = app.$<HTMLButtonElement>('button[aria-label^="Share"]');
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async () => {} } });
    btn.click();
    await new Promise((r) => setTimeout(r, 30));
    expect(btn.textContent).toBe("Copied!");
    btn.click();
    await new Promise((r) => setTimeout(r, 1700));
    expect(btn.textContent).toBe("Share");
  });

  it("a link opened in a tab that already runs the app is applied", async () => {
    location.hash = "m=s&th=paper&a=quick&a2=merge&sz=20&sd=5";
    await new Promise((r) => setTimeout(r, 30));
    app.advance(50);
    expect(app.button("Sorting").getAttribute("aria-pressed")).toBe("true");
    expect(document.documentElement.dataset.theme).toBe("paper");
    expect(app.stats().Array).toBe("20");
  });
});

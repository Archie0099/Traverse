import { describe, it, expect } from "vitest";
import { boot } from "./harness";

describe("coming back later", () => {
  it("restores the board, theme, speed, panel and mode", async () => {
    localStorage.setItem(
      "traverse.v1",
      JSON.stringify({
        mode: "sort",
        theme: "paper",
        speed: 20,
        tab: "compare",
        path: "m=p&th=aurora&a=astar&dg=1&g=8.10&se=4.1&en=4.8&b=EgYWUgUAkgAAAGABAJBJVAhUQUE",
        sort: "m=s&th=paper&a=quick&a2=quick&sz=30&sd=5&od=reversed",
      }),
    );
    const app = await boot();
    expect(document.documentElement.dataset.theme).toBe("paper");
    expect(app.button("Sorting").getAttribute("aria-pressed")).toBe("true");
    expect(app.button("Compare").getAttribute("aria-selected")).toBe("true");
    expect(app.$<HTMLInputElement>('input[aria-label="Animation speed"]').value).toBe("20");
    expect(app.shared().get("od")).toBe("reversed");
    app.button("Pathfinding").click();
    expect(app.wallCount()).toBe(24);
  });
});

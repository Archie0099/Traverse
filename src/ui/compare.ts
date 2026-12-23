import type { App } from "./app";
import { h, mount } from "../core/util/dom";
import { fmtInt } from "../core/util/format";
import { ORDERS } from "../core/util/arrays";
import { GROWTH_SIZES, growth, type GrowthLine } from "../learn/growth";

interface Row {
  id: string;
  name: string;
  value: number;
  /** Extra columns after the bar. */
  extra: string[];
  best: boolean;
}

/** The Compare tab: every algorithm on the board or array you have right now. */
export function createCompare(app: App) {
  const summary = h("p", { class: "cmp-summary", "aria-live": "polite" });
  const table = h("div", { class: "cmp-table" });
  const chart = h("div", { class: "growth" });
  const el = h("div", { class: "compare" }, summary, table, chart);
  let timer = 0;

  /** Recompute soon; edits come in bursts while dragging. */
  function schedule(): void {
    if (app.store.get().tab !== "compare") return;
    window.clearTimeout(timer);
    timer = window.setTimeout(build, 60);
  }

  function build(): void {
    if (app.store.get().tab !== "compare") return;
    if (app.store.get().mode === "path") buildPath();
    else buildSort();
  }

  function draw(heads: string[], rows: Row[], current: string[], pick: (id: string) => void): void {
    const focused = table.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.id : null;
    const max = Math.max(1, ...rows.map((r) => r.value));
    mount(
      table,
      h("div", { class: "cmp-head", "aria-hidden": "true" }, ...heads.map((t) => h("span", null, t))),
      ...rows.map((r) =>
        h(
          "button",
          {
            class: "cmp-row",
            dataset: { id: r.id },
            "aria-pressed": String(current.includes(r.id)),
            onclick: () => pick(r.id),
          },
          h("span", { class: "cmp-name" }, r.name),
          h("span", { class: "cmp-bar" }, h("i", { style: { width: `${(r.value / max) * 100}%` } }), h("b", null, fmtInt(r.value), unit(heads[1]))),
          ...r.extra.map((x, i) => h("span", { class: r.best && i === r.extra.length - 1 ? "cmp-num best" : "cmp-num" }, x, unit(heads[i + 2]))),
        ),
      ),
    );
    if (focused) table.querySelector<HTMLElement>(`[data-id="${focused}"]`)?.focus({ preventScroll: true });
  }

  function buildPath(): void {
    const { path } = app;
    const rows = path.compareAll();
    const found = rows.some((r) => r.found);
    const cheapest = Math.min(...rows.map((r) => (r.found ? r.cost : Infinity)));
    const by = Object.fromEntries(rows.map((r) => [r.id, r]));
    const saved = Math.round((1 - by.astar.visited / Math.max(1, by.dijkstra.visited)) * 100);
    summary.textContent = !found
      ? "There is no route on this board. Each algorithm stops when it runs out of cells to try."
      : saved > 0
        ? `Here A* finds a route just as cheap as Dijkstra's while exploring ${saved}% fewer cells.`
        : "On this board the estimate does not help: A* explores as much as Dijkstra.";
    draw(
      ["Algorithm", "Cells explored", "Steps", "Cost"],
      rows
        .map((r) => ({ id: r.id, name: r.name, value: r.visited, extra: r.found ? [fmtInt(r.steps), fmtInt(r.cost)] : ["-", "-"], best: r.found && r.cost === cheapest }))
        .sort((a, b) => a.value - b.value),
      path.race ? [path.algoId, path.algoBId] : [path.algoId],
      (id) => {
        path.setAlgo(id);
        app.rerun();
      },
    );
    mount(chart, h("p", { class: "cmp-foot" }, "Highlighted costs are the cheapest possible. Edit the board and this updates."));
  }

  function buildSort(): void {
    const { sort } = app;
    const rows = sort
      .compareAll()
      .map((r) => ({ id: r.id, name: r.name, value: r.comparisons + r.writes, extra: [fmtInt(r.comparisons), fmtInt(r.writes)], best: false }))
      .sort((a, b) => a.value - b.value);
    const first = rows[0];
    const last = rows[rows.length - 1];
    summary.textContent = `On these ${sort.size} values ${first.name} needs the fewest operations. ${last.name} needs ${(last.value / Math.max(1, first.value)).toFixed(1)}× as many.`;
    draw(["Algorithm", "Operations", "Compares", "Moves"], rows, sort.race ? [sort.algoAId, sort.algoBId] : [sort.algoAId], (id) => {
      sort.setAlgoA(id);
      app.rerun();
    });
    buildGrowth();
  }

  function buildGrowth(): void {
    const { sort } = app;
    const lines = growth(sort.order);
    const a = lines.find((l) => l.id === sort.algoAId)!;
    const b = sort.race && sort.algoBId !== sort.algoAId ? lines.find((l) => l.id === sort.algoBId)! : null;
    const orderName = ORDERS.find((o) => o.id === sort.order)!.name.toLowerCase();
    const say = (l: GrowthLine): string => `${l.name}: each time the array doubles, the work grows about ${l.doubling.toFixed(1)}×.`;
    const tip = h("p", { class: "growth-tip" });
    const rest = (): void => {
      tip.textContent = say(a) + (b ? ` ${say(b)}` : "");
    };
    rest();
    mount(
      chart,
      h("p", { class: "cmp-foot" }, "A move is one swap or one value written."),
      h("h2", { class: "eyebrow" }, h("span", null, "How the work grows"), h("span", { class: "mem-note" }, orderName)),
      plot(lines, a.id, b?.id ?? null, (l) => (l ? (tip.textContent = say(l)) : rest())),
      tip,
    );
  }

  return { el, build, schedule };
}

/** The column heading repeated for screen readers, which read each row on its own. */
const unit = (head: string): HTMLElement => h("span", { class: "sr-only" }, ` ${head.toLowerCase()}, `);

const NS = "http://www.w3.org/2000/svg";
function s(tag: string, attrs: Record<string, string | number>, text?: string): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Operations against array size on log scales, where a steeper line means a worse complexity. */
function plot(lines: GrowthLine[], a: string, b: string | null, onhover: (l: GrowthLine | null) => void): SVGElement {
  const W = 320;
  const H = 210;
  const box = { l: 38, r: 66, t: 8, b: 26 };
  const all = lines.flatMap((l) => l.ops);
  const lo = Math.log10(Math.max(1, Math.min(...all)));
  const hi = Math.log10(Math.max(...all));
  const x = (i: number): number => box.l + (i / (GROWTH_SIZES.length - 1)) * (W - box.l - box.r);
  const y = (v: number): number => H - box.b - ((Math.log10(Math.max(1, v)) - lo) / (hi - lo)) * (H - box.t - box.b);
  const svg = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "growth-plot", role: "img", "aria-label": "Operations needed as the array grows, on logarithmic scales" });

  for (let p = Math.ceil(lo); p <= hi; p++) {
    svg.append(s("line", { x1: box.l, x2: W - box.r, y1: y(10 ** p), y2: y(10 ** p), class: "gridline" }));
    svg.append(s("text", { x: box.l - 6, y: y(10 ** p) + 3, class: "tick-label", "text-anchor": "end" }, p >= 3 ? `${10 ** (p - 3)}k` : String(10 ** p)));
  }
  GROWTH_SIZES.forEach((n, i) => svg.append(s("text", { x: x(i), y: H - 10, class: "tick-label", "text-anchor": "middle" }, String(n))));

  const draw = (l: GrowthLine, cls: string): SVGElement => {
    const p = s("polyline", { points: l.ops.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" "), class: `curve ${cls}`, "data-id": l.id });
    svg.append(p);
    return p;
  };
  const curves = new Map<string, SVGElement>();
  for (const l of lines) if (l.id !== a && l.id !== b) curves.set(l.id, draw(l, "curve-other"));
  const ends: { l: GrowthLine; y: number }[] = [];
  for (const [id, cls] of [[b, "curve-b"], [a, "curve-a"]] as const) {
    const l = lines.find((k) => k.id === id);
    if (!l) continue;
    curves.set(l.id, draw(l, cls));
    ends.push({ l, y: y(l.ops[l.ops.length - 1]) });
    svg.append(s("circle", { cx: x(GROWTH_SIZES.length - 1), cy: y(l.ops[l.ops.length - 1]), r: 4, class: `dot ${cls}` }));
  }
  // names sit at the ends of their lines, nudged apart when they would overlap
  ends.sort((p, q) => p.y - q.y);
  if (ends.length === 2 && ends[1].y - ends[0].y < 13) ends[1].y = ends[0].y + 13;
  for (const e of ends) svg.append(s("text", { x: W - box.r + 9, y: e.y + 4, class: "curve-name" }, e.l.name.replace(" (LSD)", "")));

  svg.addEventListener("pointermove", (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    const py = ((ev.clientY - r.top) / r.height) * H;
    const f = Math.min(GROWTH_SIZES.length - 1, Math.max(0, ((px - box.l) / (W - box.l - box.r)) * (GROWTH_SIZES.length - 1)));
    const i = Math.min(GROWTH_SIZES.length - 2, Math.floor(f));
    let hit: GrowthLine | null = null;
    let near = 14;
    for (const l of lines) {
      const d = Math.abs(y(l.ops[i]) + (y(l.ops[i + 1]) - y(l.ops[i])) * (f - i) - py);
      if (d < near) {
        near = d;
        hit = l;
      }
    }
    for (const [id, c] of curves) c.classList.toggle("hovered", id === hit?.id);
    onhover(hit);
  });
  svg.addEventListener("pointerleave", () => {
    for (const c of curves.values()) c.classList.remove("hovered");
    onhover(null);
  });
  return svg;
}

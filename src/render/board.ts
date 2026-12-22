import type { Cell } from "../core/types";
import type { Board } from "../controllers/board";
import type { PathLane } from "../controllers/lane";
import { COLORMAPS, INFERNO, rgb, rgba, sample, type RGB } from "../core/util/color";
import { clamp01, easeOut } from "../core/util/easing";
import { css, cssRGB, paletteVersion } from "../core/util/palette";
import { pixelRatio, roundRect } from "../core/util/dom";

/** Where a board sits on the canvas: top-left corner and cell size, in CSS pixels. */
export interface Placement {
  x: number;
  y: number;
  cell: number;
}

export interface BoardMarks {
  /** Print the deciding number inside explored and waiting cells. */
  numbers: boolean;
  hover: Cell | null;
  /** Quiz feedback: the right cell and the user's wrong pick. */
  right: Cell | null;
  wrong: Cell | null;
  /** Durations in ms, already zeroed when animation is off. */
  fade: number;
  pop: number;
}

/** Below this cell size the numbers would be unreadable, so they are left out. */
export const MIN_NUMBER_CELL = 15;

const HEAT_STEPS = 64;
const heat = (map: RGB[]): { fill: string; ink: string; rgb: RGB }[] =>
  Array.from({ length: HEAT_STEPS }, (_, i) => {
    const c = sample(i / (HEAT_STEPS - 1), map);
    const bright = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
    return { fill: rgba(c, 0.92), ink: bright > 130 ? "rgba(12,10,20,0.92)" : "rgba(255,255,255,0.92)", rgb: c };
  });
/** Explored cells are tinted by visit order; the goal side of a two-way search uses its own ramp. */
const HEAT = [heat(INFERNO), heat(COLORMAPS.ice.slice(0, 4))];

/**
 * Draws lanes onto the stage. Grid lines, weights and walls only change when the
 * board does, so they are rendered once to off-screen layers and stamped each frame.
 */
export class BoardView {
  private under = document.createElement("canvas");
  private over = document.createElement("canvas");
  private key = "";

  private layers(b: Board, cell: number, version: number): void {
    const dpr = pixelRatio();
    const key = [version, cell, dpr, paletteVersion(), b.rows, b.cols].join("|");
    if (key === this.key) return;
    this.key = key;
    const w = b.cols * cell + 2;
    const h = b.rows * cell + 2;
    const rad = corner(cell);
    const ctxs = [this.under, this.over].map((layer) => {
      layer.width = Math.ceil(w * dpr);
      layer.height = Math.ceil(h * dpr);
      const ctx = layer.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, dpr, dpr); // 1px margin so edge lines are not clipped
      return ctx;
    });

    const under = ctxs[0];
    under.strokeStyle = css("--grid-line");
    under.lineWidth = 1;
    under.beginPath();
    for (let c = 0; c <= b.cols; c++) {
      under.moveTo(c * cell, 0);
      under.lineTo(c * cell, b.rows * cell);
    }
    for (let r = 0; r <= b.rows; r++) {
      under.moveTo(0, r * cell);
      under.lineTo(b.cols * cell, r * cell);
    }
    under.stroke();

    const over = ctxs[1];
    const weight = cssRGB("--weight");
    for (let r = 0; r < b.rows; r++) {
      for (let c = 0; c < b.cols; c++) {
        const x = c * cell;
        const y = r * cell;
        if (b.walls[r][c]) {
          over.fillStyle = css("--wall");
          roundRect(over, x + 0.5, y + 0.5, cell - 1, cell - 1, rad);
          over.fill();
          over.fillStyle = "rgba(255,255,255,0.07)";
          over.fillRect(x + 1.5, y + 1.5, cell - 3, Math.max(1, cell * 0.14));
        } else if (b.weights[r][c] > 1) {
          under.fillStyle = rgba(weight, 0.2);
          roundRect(under, x + 1, y + 1, cell - 2, cell - 2, rad);
          under.fill();
          // the corner mark stays visible on top of explored cells
          over.fillStyle = rgba(weight, 0.95);
          over.beginPath();
          over.moveTo(x + cell - 1, y + 1);
          over.lineTo(x + cell - 1, y + 1 + cell * 0.34);
          over.lineTo(x + cell - 1 - cell * 0.34, y + 1);
          over.closePath();
          over.fill();
        }
      }
    }
  }

  draw(ctx: CanvasRenderingContext2D, b: Board, at: Placement, lane: PathLane | null, version: number, marks: BoardMarks, t: number): void {
    const { cell } = at;
    this.layers(b, cell, version);
    const stamp = (layer: HTMLCanvasElement): void => {
      ctx.drawImage(layer, at.x - 1, at.y - 1, layer.width / pixelRatio(), layer.height / pixelRatio());
    };
    stamp(this.under);
    if (lane) this.explored(ctx, at, lane, marks, t);
    stamp(this.over);
    if (lane) {
      this.route(ctx, at, lane, marks, t);
      if (marks.hover) this.trail(ctx, at, lane, marks.hover);
    }
    if (marks.hover) this.ring(ctx, at, marks.hover, rgba(cssRGB("--mist"), 0.6), 1.5);
    this.node(ctx, at, b.start, "start", t);
    this.node(ctx, at, b.end, "end", t);
    if (marks.right) this.ring(ctx, at, marks.right, css("--good"), 3);
    if (marks.wrong) this.ring(ctx, at, marks.wrong, css("--bad"), 3);
  }

  private explored(ctx: CanvasRenderingContext2D, at: Placement, lane: PathLane, marks: BoardMarks, t: number): void {
    const { cell } = at;
    const { cols } = lane.problem;
    const rad = corner(cell);
    const beam = cssRGB("--beam");
    const waitingFill = rgba(beam, 0.16);
    const waitingLine = rgba(beam, 0.75);
    const waitingInk = css("--mist");
    const numbers = marks.numbers && cell >= MIN_NUMBER_CELL;
    const denom = Math.max(1, lane.totalVisits - 1);
    const { key } = lane.algo.frontier;
    if (numbers) {
      ctx.font = `600 ${Math.min(13, cell * 0.44).toFixed(1)}px ${css("--mono")}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
    }
    ctx.lineWidth = 1.5;
    for (let i = 0; i < lane.visitT.length; i++) {
      const vt = lane.visitT[i];
      const ot = lane.openT[i];
      const seen = vt === vt; // NaN never equals itself
      if (!seen && ot !== ot) continue;
      const x = at.x + (i % cols) * cell + 1;
      const y = at.y + Math.floor(i / cols) * cell + 1;
      const s = cell - 2;
      let ink = waitingInk;
      if (seen) {
        const shade = HEAT[lane.sideOf[i]][Math.floor(((lane.visitNo[i] - 1) / denom) * (HEAT_STEPS - 1))];
        const a = marks.fade ? clamp01((t - vt) / marks.fade) : 1;
        ink = shade.ink;
        if (a < 1) {
          const size = s * (0.55 + 0.45 * easeOut(a));
          ctx.fillStyle = rgba(shade.rgb, 0.3 + 0.62 * a);
          roundRect(ctx, x + (s - size) / 2, y + (s - size) / 2, size, size, rad);
          ctx.fill();
        } else {
          ctx.fillStyle = shade.fill;
          if (cell > 14) {
            roundRect(ctx, x, y, s, s, rad);
            ctx.fill();
          } else ctx.fillRect(x, y, s, s);
        }
      } else {
        ctx.fillStyle = waitingFill;
        ctx.strokeStyle = waitingLine;
        roundRect(ctx, x + 0.75, y + 0.75, s - 1.5, s - 1.5, rad);
        ctx.fill();
        ctx.stroke();
      }
      if (numbers) {
        const n = key === "h" ? lane.h[i] : key === "f" ? lane.g[i] + lane.h[i] : lane.g[i];
        ctx.fillStyle = ink;
        ctx.fillText(String(n), x + s / 2, y + s / 2 + 0.5);
      }
    }
    // the cell being worked on right now
    if (lane.current >= 0 && !lane.done && lane.routeShown === 0) {
      this.ring(ctx, at, lane.cellOf(lane.current), css("--flash"), Math.max(1.5, cell * 0.1));
    }
  }

  private route(ctx: CanvasRenderingContext2D, at: Placement, lane: PathLane, marks: BoardMarks, t: number): void {
    const shown = lane.pathT.length;
    if (!shown) return;
    const pts = lane.run.path.slice(0, shown).map((c) => centre(at, c));
    // the newest segment grows out of the previous cell
    if (shown > 1 && marks.pop) {
      const a = easeOut(clamp01((t - lane.pathT[shown - 1]) / marks.pop));
      const p = pts[shown - 2];
      const q = pts[shown - 1];
      pts[shown - 1] = { x: p.x + (q.x - p.x) * a, y: p.y + (q.y - p.y) * a };
    }
    const beam = cssRGB("--beam");
    const width = Math.max(2.5, at.cell * 0.28);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
    // a glow made of wide, faint strokes costs far less than a canvas shadow
    for (const [w, a] of [[2.6, 0.12], [1.8, 0.22]]) {
      ctx.lineWidth = width * w;
      ctx.strokeStyle = rgba(beam, a);
      ctx.stroke();
    }
    ctx.lineWidth = width + 2;
    ctx.strokeStyle = rgba(cssRGB("--ink"), 0.55);
    ctx.stroke();
    ctx.lineWidth = width;
    ctx.strokeStyle = rgb(beam);
    ctx.stroke();
  }

  /** How the search reached the cell under the pointer. */
  private trail(ctx: CanvasRenderingContext2D, at: Placement, lane: PathLane, hover: Cell): void {
    const i = lane.index(hover);
    if (Number.isNaN(lane.visitT[i]) && Number.isNaN(lane.openT[i])) return;
    const pts = lane.trail(i).map((k) => centre(at, lane.cellOf(k)));
    if (pts.length < 2) return;
    ctx.save();
    ctx.setLineDash([at.cell * 0.18, at.cell * 0.2]);
    ctx.lineWidth = Math.max(1.5, at.cell * 0.1);
    ctx.strokeStyle = css("--flash");
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.restore();
  }

  private ring(ctx: CanvasRenderingContext2D, at: Placement, c: Cell, color: string, width: number): void {
    const inset = width / 2 + 0.5;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    roundRect(ctx, at.x + c.c * at.cell + inset, at.y + c.r * at.cell + inset, at.cell - 2 * inset, at.cell - 2 * inset, corner(at.cell));
    ctx.stroke();
  }

  private node(ctx: CanvasRenderingContext2D, at: Placement, c: Cell, kind: "start" | "end", t: number): void {
    const { cell } = at;
    const { x, y } = centre(at, c);
    const half = cell * 0.5;
    const color = cssRGB(kind === "start" ? "--mint" : "--beam");
    const pulse = (t % 1700) / 1700;
    ctx.strokeStyle = rgba(color, (1 - pulse) * 0.45);
    ctx.lineWidth = Math.max(1, cell * 0.06);
    ctx.beginPath();
    ctx.arc(x, y, half * (0.55 + pulse * 0.85), 0, Math.PI * 2);
    ctx.stroke();
    if (kind === "start") {
      ctx.fillStyle = rgb(color);
      roundRect(ctx, x - half * 0.78, y - half * 0.78, half * 1.56, half * 1.56, cell > 14 ? 4 : 1.5);
      ctx.fill();
      ctx.fillStyle = css("--on-accent");
      ctx.beginPath();
      ctx.moveTo(x - half * 0.24, y - half * 0.38);
      ctx.lineTo(x + half * 0.42, y);
      ctx.lineTo(x - half * 0.24, y + half * 0.38);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = css("--inset");
      ctx.beginPath();
      ctx.arc(x, y, half * 0.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgb(color);
      ctx.lineWidth = Math.max(2, cell * 0.15);
      ctx.beginPath();
      ctx.arc(x, y, half * 0.7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = rgb(color);
      ctx.beginPath();
      ctx.arc(x, y, half * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

const corner = (cell: number): number => (cell > 14 ? Math.min(4, cell * 0.12) : 0);

export function centre(at: Placement, c: Cell): { x: number; y: number } {
  return { x: at.x + (c.c + 0.5) * at.cell, y: at.y + (c.r + 0.5) * at.cell };
}

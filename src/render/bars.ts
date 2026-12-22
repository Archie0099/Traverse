import type { SortOp } from "../core/types";
import { dim, mix, rgb, rgba, sample, type RGB } from "../core/util/color";
import { clamp01, easeOut } from "../core/util/easing";
import { css, cssRGB } from "../core/util/palette";
import type { Rect } from "./lanes";

export interface BarsState {
  arr: number[];
  /** Largest value the axis allows for. */
  max: number;
  tint: RGB | null;
  /** When each slot was last written; NaN if never. */
  flash: Float64Array;
  /** Slots nothing will touch again. */
  settled: (i: number) => boolean;
  /** The step being shown: its slots, range, held value. */
  op: SortOp | null;
  pivot: number;
  /** When the track finished, or NaN while it is still going. */
  doneAt: number;
}
export interface BarsStyle {
  values: boolean;
  flash: number;
  confirm: number;
}

const FOOT = 7; // room under the bars for the "in place" strip

export function drawBars(ctx: CanvasRenderingContext2D, s: BarsState, rect: Rect, style: BarsStyle, t: number): void {
  const n = s.arr.length;
  if (!n) return;
  const bw = rect.w / n;
  const gap = bw > 3 ? Math.min(3, bw * 0.12) : 0;
  const width = Math.max(1, bw - gap);
  const labels = style.values && bw >= 17;
  const head = labels ? 18 : 6;
  const base = rect.y + rect.h - FOOT;
  const scale = (rect.h - FOOT - head) / s.max;
  const white = cssRGB("--flash");
  const { op } = s;
  const pair = op?.t === "cmp" || op?.t === "swap" ? [op.i, op.j ?? op.i] : op ? [op.i] : [];
  const sinceDone = t - s.doneAt; // NaN while running, which makes the test below false
  const wave = sinceDone < style.confirm ? (sinceDone / style.confirm) * (rect.w * 1.14) : -1;

  if (labels) {
    ctx.font = `600 ${Math.min(12, Math.round(bw * 0.46))}px ${css("--mono")}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
  }
  const mist = css("--mist");
  const fog = css("--fog");
  const mint = css("--mint");

  for (let i = 0; i < n; i++) {
    const x = rect.x + i * bw;
    const hole = op?.hole === i && op.held !== undefined;
    const v = hole ? op.held! : s.arr[i];
    const rank = (v - 1) / Math.max(1, s.max - 1);
    let color: RGB = s.tint ? dim(s.tint, 0.34 + 0.66 * rank) : sample(0.12 + 0.88 * rank);
    const ft = s.flash[i];
    if (style.flash && t - ft < style.flash) color = mix(color, white, (1 - easeOut(clamp01((t - ft) / style.flash))) * 0.9);
    const behind = wave - (i + 0.5) * bw;
    if (wave >= 0 && behind >= 0 && behind < rect.w * 0.14) color = mix(color, white, (1 - behind / (rect.w * 0.14)) * 0.85);

    const bh = Math.max(1, v * scale);
    const outside = op?.span && (i < op.span[0] || i > op.span[1]);
    const active = pair.includes(i);
    const r = bw > 6 ? Math.min(3, width / 2, bh) : 0;
    ctx.beginPath();
    if (r) ctx.roundRect(x, base - bh, width, bh, [r, r, 0, 0]);
    else ctx.rect(x, base - bh, width, bh);
    if (hole) {
      // the held value is not in the array right now, so draw it as an outline over its empty slot
      ctx.fillStyle = rgba(cssRGB("--beam"), 0.14);
      ctx.fill();
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = css("--beam");
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = outside ? rgba(color, 0.32) : rgb(color);
      ctx.fill();
    }
    if (active && !hole) {
      ctx.strokeStyle = mist;
      ctx.lineWidth = Math.min(2, Math.max(1, bw * 0.2));
      if (bw >= 5) ctx.stroke();
      else ctx.fillRect(x, base - bh - 3, width, 2);
    }
    if (i === s.pivot) {
      ctx.fillStyle = css("--beam");
      ctx.fillRect(x, base - bh, width, Math.max(3, rect.h * 0.012));
    }
    if (labels) {
      ctx.fillStyle = active || hole ? mist : fog;
      ctx.fillText(String(v), x + width / 2, base - bh - 3);
    }
    if (s.settled(i)) {
      ctx.fillStyle = mint;
      ctx.fillRect(x, base + 3, width + (gap ? 0 : 0.5), 3);
    }
  }
}

import { css } from "../core/util/palette";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Room kept free above each side of a race for its name. */
export const RACE_HEAD = 22;

/** "A  Dijkstra" above one side of a race, in that side's color. */
export function laneLabel(ctx: CanvasRenderingContext2D, lane: number, name: string, x: number, y: number): void {
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.font = `700 13px ${css("--mono")}`;
  ctx.fillStyle = css(lane === 0 ? "--beam" : "--rose");
  ctx.fillText(lane === 0 ? "A" : "B", x + 2, y + RACE_HEAD / 2);
  ctx.font = `600 13px ${css("--sans")}`;
  ctx.fillStyle = css("--mist");
  ctx.fillText(name, x + 18, y + RACE_HEAD / 2);
}

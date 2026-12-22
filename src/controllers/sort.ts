import type {
  AlgorithmInfo,
  ArrayOrder,
  Controller,
  LegendItem,
  MemoryView,
  Question,
  SortOp,
  SortingAlgorithm,
  Stat,
} from "../core/types";
import { DURATIONS } from "../core/constants";
import { INFERNO, gradientCss, rgb, type RGB } from "../core/util/color";
import { cssRGB } from "../core/util/palette";
import { fmtInt } from "../core/util/format";
import { makeArray } from "../core/util/arrays";
import { randomSeed } from "../core/util/rng";
import { audio } from "../core/audio";
import { SORT_ALGOS, SORT_BY_ID } from "../algorithms/sorting";
import { Particles } from "../render/effects";
import { drawBars } from "../render/bars";
import { RACE_HEAD, laneLabel, type Rect } from "../render/lanes";

export const COLOR_A: RGB = [95, 227, 240];
export const COLOR_B: RGB = [255, 106, 139];

const DIGITS: Record<number, string> = { 1: "ones", 10: "tens", 100: "hundreds" };

/** Pivot marks are bookkeeping: the scoreboard does not count them as operations. */
const isCounted = (op: SortOp): boolean => op.t !== "pivot" && op.t !== "unpivot";

export interface SortCompareRow {
  id: string;
  name: string;
  comparisons: number;
  writes: number;
}

/** One algorithm playing back on its own copy of the array. */
class Track {
  readonly ops: SortOp[];
  /** Op index after k timeline steps. */
  private readonly stops: number[] = [0];
  /** Last op that reads or writes each slot, after which the slot is final. */
  private readonly lastTouch: Int32Array;
  arr: number[] = [];
  beat = 0;
  played = 0;
  comparisons = 0;
  writes = 0;
  flash: Float64Array;
  pivot = -1;
  doneAt = NaN;

  constructor(
    readonly algo: SortingAlgorithm,
    private readonly baseline: number[],
    readonly tint: RGB | null,
    racing: boolean,
  ) {
    this.ops = algo.gen(baseline.slice());
    this.flash = new Float64Array(baseline.length);
    this.lastTouch = new Int32Array(baseline.length).fill(-1);
    this.ops.forEach((op, k) => {
      if (isCounted(op)) {
        this.lastTouch[op.i] = k;
        if (op.j !== undefined) this.lastTouch[op.j] = k;
      }
      // Both racers may only spend time on operations the scoreboard counts, otherwise the
      // one that finishes first on screen could be declared the loser.
      if (!racing || isCounted(op)) this.stops.push(k + 1);
    });
    if (this.stops.length > 1) this.stops[this.stops.length - 1] = this.ops.length;
    this.rewind();
  }

  get total(): number {
    return this.stops.length - 1;
  }
  get done(): boolean {
    return this.beat >= this.total;
  }
  get op(): SortOp | null {
    return this.ops[this.played - 1] ?? null;
  }
  get next(): SortOp | null {
    return this.ops[this.played] ?? null;
  }
  get spent(): number {
    return this.comparisons + this.writes;
  }
  settled = (i: number): boolean => this.played > 0 && this.lastTouch[i] < this.played;

  rewind(): void {
    this.arr = this.baseline.slice();
    this.beat = this.played = this.comparisons = this.writes = 0;
    this.flash.fill(NaN);
    this.pivot = -1;
    this.doneAt = NaN;
  }

  /** Play `n` more steps. Returns true if that finished the sort. */
  advance(n: number, t: number, live: boolean): boolean {
    if (this.done) {
      if (Number.isNaN(this.doneAt)) this.doneAt = t;
      return false;
    }
    this.beat = Math.min(this.total, this.beat + n);
    for (const until = this.stops[this.beat]; this.played < until; this.played++) this.apply(this.ops[this.played], t, live);
    if (this.done) this.doneAt = t;
    return this.done;
  }

  private apply(op: SortOp, t: number, live: boolean): void {
    const { arr } = this;
    // sound belongs to live playback of a single sort, never to scrubbing or a race
    const sing = (v: number): void => {
      if (live && !this.tint) audio.note(v, arr.length);
    };
    if (op.t === "cmp") this.comparisons++;
    else if (op.t === "pivot") this.pivot = op.i;
    else if (op.t === "unpivot") this.pivot = -1;
    else {
      this.writes++;
      this.flash[op.i] = t;
      if (op.t === "set") arr[op.i] = op.v ?? 0;
      else {
        const j = op.j ?? op.i;
        [arr[op.i], arr[j]] = [arr[j], arr[op.i]];
        this.flash[j] = t;
        // the marker belongs to the pivot value, so it moves when that value does
        if (this.pivot === j) this.pivot = op.i;
        else if (this.pivot === op.i) this.pivot = j;
      }
      sing(arr[op.i]);
    }
  }
}

export class SortController implements Controller {
  private ctx: CanvasRenderingContext2D | null = null;
  private cssW = 0;
  private cssH = 0;

  size = 48;
  order: ArrayOrder = "random";
  race = false;
  algoAId = "bubble";
  algoBId = "merge";
  /** Quiz mode: point at the comparison being asked about, which has not been played yet. */
  showNext = false;
  /** Set by the app: print values on the bars, and skip animation. */
  numbers = false;
  instant = false;

  private seed = randomSeed();
  private tracks: Track[] = [];
  private _cursor = 0;
  private particles = new Particles();
  private bursts: number[] = [];

  get total(): number {
    return this.tracks.reduce((m, tk) => Math.max(m, tk.total), 0);
  }
  get cursor(): number {
    return this._cursor;
  }
  private get algoA(): SortingAlgorithm {
    return SORT_BY_ID[this.algoAId] ?? SORT_ALGOS[0];
  }
  private get algoB(): SortingAlgorithm {
    return SORT_BY_ID[this.algoBId] ?? SORT_ALGOS[0];
  }

  setViewport(ctx: CanvasRenderingContext2D, cssW: number, cssH: number): void {
    this.ctx = ctx;
    this.cssW = cssW;
    this.cssH = cssH;
  }

  invalidate(): void {
    this.tracks = [];
    this._cursor = 0;
  }
  shuffle(): void {
    this.seed = randomSeed();
    this.invalidate();
  }
  setSize(n: number): void {
    this.size = n;
    this.invalidate();
  }
  setOrder(o: ArrayOrder): void {
    this.order = o;
    this.invalidate();
  }
  setAlgoA(id: string): void {
    this.algoAId = id;
    this.invalidate();
  }
  setAlgoB(id: string): void {
    this.algoBId = id;
    this.invalidate();
  }
  setRace(on: boolean): void {
    this.race = on;
    this.invalidate();
  }
  /** Sorting steps are single operations already. */
  setFine(): void {}

  snapshot(): { algoA: string; algoB: string; race: boolean; size: number; seed: number; order: ArrayOrder } {
    return { algoA: this.algoAId, algoB: this.algoBId, race: this.race, size: this.size, seed: this.seed, order: this.order };
  }
  loadState(size: number, seed: number, algoA: string, algoB: string, race: boolean, order: ArrayOrder = "random"): void {
    Object.assign(this, { size, seed: seed >>> 0, algoAId: algoA, algoBId: algoB, race, order });
    this.invalidate();
  }

  prepare(): void {
    if (this.tracks.length) return;
    const base = makeArray(this.size, this.seed, this.order);
    this.tracks = this.race
      ? [new Track(this.algoA, base, COLOR_A, true), new Track(this.algoB, base, COLOR_B, true)]
      : [new Track(this.algoA, base, null, false)];
  }

  seekStart(): void {
    for (const tk of this.tracks) tk.rewind();
    this._cursor = 0;
    this.particles.clear();
    this.bursts.length = 0;
  }
  seekEnd(t: number): void {
    this.stepForward(this.total - this._cursor, t, false);
  }
  isComplete(): boolean {
    return this.tracks.length > 0 && this.tracks.every((tk) => tk.done);
  }
  stepForward(n: number, t: number, live: boolean): void {
    this.tracks.forEach((tk, i) => {
      if (tk.advance(n, t, live) && live) this.bursts.push(i);
    });
    this._cursor = this.tracks.reduce((m, tk) => Math.max(m, tk.beat), 0);
  }

  /** Every algorithm on the current array, for the scoreboard. */
  compareAll(): SortCompareRow[] {
    const base = makeArray(this.size, this.seed, this.order);
    return SORT_ALGOS.map((a) => ({ id: a.id, name: a.name, ...countOps(a, base) }));
  }

  /* ---------- learning surface ---------- */

  activeLine(): number {
    return this._cursor > 0 ? (this.tracks[0]?.op?.line ?? -1) : -1;
  }
  activeSpan(): [number, number] {
    const line = this.activeLine();
    const op = line < 0 ? null : this.tracks[0]?.op;
    return [op?.lineFrom ?? line, op?.lineTo ?? line];
  }

  narration(): string {
    const tk = this.tracks[0];
    if (this.race) {
      return this.isComplete() ? this.verdict() : `Racing ${this.algoA.name} (A) against ${this.algoB.name} (B) on the same array.`;
    }
    if (!tk || this._cursor <= 0 || !tk.op) return "Press play, step, or scrub to watch the sort unfold.";
    if (tk.done) return `Sorted. ${fmtInt(tk.comparisons)} comparisons and ${fmtInt(tk.writes)} swaps or writes.`;
    const { op, arr } = tk;
    const slot = `slot ${op.i + 1}`;
    switch (op.t) {
      case "cmp": {
        const [x, y] = operands(op, arr);
        return `Compare ${x} and ${y}. ${this.algoA.decide?.(op, x, y).because ?? ""}`;
      }
      case "swap":
        return `Swap: ${arr[op.i]} is now in ${slot} and ${arr[op.j ?? op.i]} in slot ${(op.j ?? op.i) + 1}.`;
      case "set":
        if (op.held !== undefined) return `${op.v} slides into ${slot}. ${op.held} is still in hand.`;
        if (op.digit) return `Write ${op.v} into ${slot}. This pass orders values by their ${DIGITS[op.digit] ?? "next"} digit, ${Math.floor((op.v ?? 0) / op.digit) % 10}.`;
        return op.buffer ? `Copy ${op.v} from the buffer into ${slot}.` : `${op.v} drops into ${slot}.`;
      case "pivot":
        return `The last value in this range, ${arr[op.i]}, becomes the pivot.`;
      case "unpivot":
        return "The pivot is now in its final place. Next, sort each side of it the same way.";
    }
  }

  lineNote(): string {
    return this.race ? "" : (this.algoA.lineNotes[this.activeLine()] ?? "");
  }
  /** Whether quiz mode has anything to ask about this algorithm. */
  get canAsk(): boolean {
    return !!this.algoA.decide;
  }

  info(): AlgorithmInfo {
    return this.algoA.info;
  }
  pseudocode(): string[] {
    return this.algoA.pseudocode;
  }

  memory(): MemoryView[] {
    const tk = this.tracks[0];
    if (!tk?.op || this.race) return [];
    const { op } = tk;
    const views: MemoryView[] = [];
    if (op.held !== undefined) views.push({ title: "In hand", note: "waiting for its slot", items: [{ label: String(op.held), next: true }], more: 0 });
    if (tk.pivot >= 0) views.push({ title: "Pivot", note: "smaller values go to its left", items: [{ label: String(tk.arr[tk.pivot]), next: true }], more: 0 });
    if (op.buffer) {
      const items = op.buffer.slice(0, 16).map((v) => ({ label: String(v) }));
      views.push({ title: `Merge buffer (${op.buffer.length})`, note: "merged so far, copied back when complete", items, more: Math.max(0, op.buffer.length - 16) });
    }
    if (op.digit) views.push({ title: "This pass", note: "sorting by one digit", items: [{ label: `${DIGITS[op.digit] ?? op.digit} digit`, next: true }], more: 0 });
    return views;
  }

  question(): Question | null {
    const tk = this.tracks[0];
    const op = tk?.next;
    if (this.race || !tk || !op || op.t !== "cmp" || !this.algoA.decide) return null;
    const [x, y] = operands(op, tk.arr);
    if (x === y) return null; // equal values make for trick questions
    const d = this.algoA.decide(op, x, y);
    return { kind: "choice", prompt: d.ask, options: d.options, answer: d.answer, because: d.because };
  }

  private verdict(): string {
    const [a, b] = this.tracks;
    if (a.spent === b.spent) return `Tie - both in ${fmtInt(a.spent)} ops.`;
    const [win, lose] = a.spent < b.spent ? [a, b] : [b, a];
    return `${win.algo.name} won - ${fmtInt(win.spent)} vs ${fmtInt(lose.spent)} ops.`;
  }

  stats(): Stat[] {
    if (!this.race) {
      const tk = this.tracks[0];
      return [
        { key: "Comparisons", value: fmtInt(tk?.comparisons ?? 0) },
        { key: "Swaps / writes", value: fmtInt(tk?.writes ?? 0) },
        { key: "Array", value: fmtInt(this.size) },
      ];
    }
    const stat = (tk: Track | undefined): string => (tk ? `${fmtInt(tk.spent)} ops${tk.done ? " · done" : ""}` : "-");
    return [
      { key: `A · ${this.algoA.name}`, value: stat(this.tracks[0]) },
      { key: `B · ${this.algoB.name}`, value: stat(this.tracks[1]) },
      { key: "Result", value: this.isComplete() ? this.verdict() : this._cursor > 0 ? "Racing…" : "Race ready - press play." },
    ];
  }

  legend(): LegendItem[] {
    if (this.race) {
      return [
        { kind: "square", color: rgb(COLOR_A), label: `A · ${this.algoA.name}` },
        { kind: "square", color: rgb(COLOR_B), label: `B · ${this.algoB.name}` },
        { kind: "square", color: "var(--mint)", label: "In its final place" },
        { kind: "text", color: "", label: "Same speed, so fewer operations wins." },
      ];
    }
    return [
      { kind: "gradient", color: gradientCss(INFERNO), label: "Value (small to large)" },
      { kind: "outline", color: "var(--mist)", label: "Comparing" },
      { kind: "square", color: "var(--flash)", label: "Swap / write" },
      { kind: "square", color: "var(--mint)", label: "In its final place" },
    ];
  }

  hint(): string {
    return "Press play or drag the timeline. Setup has other starting orders.";
  }

  /* ---------- render ---------- */

  render(t: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    this.prepare();
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    const style = { values: this.numbers, flash: this.instant ? 0 : DURATIONS.flash, confirm: this.instant ? 0 : DURATIONS.confirm };
    this.tracks.forEach((tk, i) => {
      const state = { arr: tk.arr, max: this.size, tint: tk.tint, flash: tk.flash, settled: tk.settled, op: tk.done ? null : this.showNext ? tk.next : tk.op, pivot: tk.pivot, doneAt: tk.doneAt };
      const rect = this.rectOf(i);
      drawBars(ctx, state, rect, style, t);
      if (this.race) laneLabel(ctx, i, tk.algo.name, rect.x, rect.y - RACE_HEAD);
    });
    for (const i of this.bursts) {
      const rect = this.rectOf(i);
      this.particles.sweep(rect.x, rect.y + rect.h * 0.62, rect.w, this.tracks[i].tint ?? cssRGB("--beam"), 34, rect.h * 0.9, t);
    }
    this.bursts.length = 0;
    this.particles.draw(ctx, t);
  }

  private rectOf(i: number): Rect {
    if (!this.race) return { x: 0, y: 0, w: this.cssW, h: this.cssH };
    const h = this.cssH / 2 - RACE_HEAD;
    return { x: 0, y: RACE_HEAD + i * (h + RACE_HEAD), w: this.cssW, h };
  }
}

/** The two values a comparison is about. The second may be held outside the array. */
function operands(op: SortOp, arr: number[]): [number, number] {
  return [arr[op.i], op.held ?? arr[op.j ?? op.i]];
}

/** Comparisons and writes an algorithm needs for an array, without playing it. */
export function countOps(a: SortingAlgorithm, arr: number[]): { comparisons: number; writes: number } {
  let comparisons = 0;
  let writes = 0;
  for (const op of a.gen(arr.slice())) {
    if (op.t === "cmp") comparisons++;
    else if (isCounted(op)) writes++;
  }
  return { comparisons, writes };
}

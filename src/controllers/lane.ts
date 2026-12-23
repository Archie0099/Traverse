import type { Cell, PathOp, PathProblem, PathRun, PathfindingAlgorithm } from "../core/types";

/** One entry in the queue, stack or heap. The same cell can be in there more than once. */
export interface Entry {
  i: number;
  g: number;
  h: number;
  /** Order of arrival. */
  seq: number;
}

/**
 * One algorithm playing back on the board. A normal run has one lane, a race has two.
 *
 * The run is a list of recorded ops followed by the cells of the route. A timeline
 * step ("beat") covers either a single op, or one visit together with everything
 * that visit caused; `stops[k]` is how much of the run has played after k beats.
 */
export class PathLane {
  readonly run: PathRun;
  readonly cost: number;
  readonly totalVisits: number;
  private stops: number[] = [0];

  beat = 0;
  /** Ops plus route cells played so far. */
  private played = 0;

  /* per-cell state, indexed r * cols + c */
  readonly visitT: Float64Array;
  readonly visitNo: Int32Array;
  /** When the cell joined the frontier; NaN when it is not waiting. */
  readonly openT: Float64Array;
  readonly g: Float64Array;
  readonly h: Float64Array;
  readonly parent: Int32Array;
  readonly sideOf: Int8Array;
  private readonly seq: Int32Array;
  readonly pathT: number[] = [];
  /** What is really in memory, per side, in order of arrival. */
  private store: [Entry[], Entry[]] = [[], []];

  current = -1;
  visited = 0;
  waiting = 0;

  constructor(
    readonly algo: PathfindingAlgorithm,
    readonly problem: PathProblem,
    fine: boolean,
  ) {
    const cells = problem.rows * problem.cols;
    this.run = algo.run(problem);
    this.cost = routeCost(problem, this.run.path);
    this.totalVisits = this.run.order.length;
    this.visitT = new Float64Array(cells);
    this.visitNo = new Int32Array(cells);
    this.openT = new Float64Array(cells);
    this.g = new Float64Array(cells);
    this.h = new Float64Array(cells);
    this.parent = new Int32Array(cells);
    this.sideOf = new Int8Array(cells);
    this.seq = new Int32Array(cells);
    this.setFine(fine);
    this.rewind();
  }

  get total(): number {
    return this.stops.length - 1;
  }
  get done(): boolean {
    return this.beat >= this.total;
  }
  get length(): number {
    return this.run.ops.length + this.run.path.length;
  }
  /** Moves in the finished route, or -1 when there is none. */
  get steps(): number {
    return this.run.path.length - 1;
  }
  index(cell: Cell): number {
    return cell.r * this.problem.cols + cell.c;
  }
  cellOf(i: number): Cell {
    return { r: Math.floor(i / this.problem.cols), c: i % this.problem.cols };
  }

  /** Switch how much one beat covers, staying at (or just past) the same moment. */
  setFine(fine: boolean): void {
    const { ops } = this.run;
    const stops = [0];
    let visits = 0;
    for (let i = 0; i < ops.length; i++) {
      // a beat starts at the visit, or at the stale copies thrown away just before it
      const opens = ops[i].t === "visit" || ops[i].t === "stale";
      if (i > 0 && (fine || (opens && ops[i - 1].t !== "stale" && visits > 0))) stops.push(i);
      if (ops[i].t === "visit") visits++;
    }
    for (let i = ops.length; i <= this.length; i++) stops.push(i);
    this.stops = stops;
    this.beat = stops.findIndex((s) => s >= this.played);
  }

  rewind(): void {
    this.beat = 0;
    this.played = 0;
    this.visitT.fill(NaN);
    this.openT.fill(NaN);
    this.g.fill(Infinity);
    this.parent.fill(-1);
    this.sideOf.fill(0);
    this.pathT.length = 0;
    this.store = [[], []];
    this.current = -1;
    this.visited = 0;
    this.waiting = 0;
  }

  /** Play `n` more beats, stamping their animations at time t. */
  advance(n: number, t: number): void {
    this.beat = Math.min(this.total, this.beat + n);
    const until = this.stops[this.beat];
    const { ops } = this.run;
    for (; this.played < until; this.played++) {
      if (this.played < ops.length) this.apply(ops[this.played], this.played, t);
      else this.pathT.push(t);
    }
  }

  private apply(op: PathOp, k: number, t: number): void {
    const i = this.index(op);
    const store = this.store[op.side ?? 0];
    if (op.t === "visit" || op.t === "stale") store.splice(this.nextOut(store), 1);
    else store.push({ i, g: op.g, h: op.h, seq: k });
    if (op.t === "stale") return;
    if (op.t === "visit") {
      if (!Number.isNaN(this.openT[i])) this.waiting--;
      if (Number.isNaN(this.visitT[i])) this.visited++;
      this.openT[i] = NaN;
      this.visitT[i] = t;
      this.visitNo[i] = this.visited;
      this.current = i;
      return;
    }
    // where two searches meet, the cell keeps belonging to whichever side had it first
    if (!Number.isNaN(this.visitT[i])) return;
    if (Number.isNaN(this.openT[i])) {
      this.waiting++;
      this.openT[i] = t;
    } else if (this.sideOf[i] !== (op.side ?? 0)) return;
    this.g[i] = op.g;
    this.h[i] = op.h;
    this.parent[i] = op.from ? this.index(op.from) : -1;
    this.sideOf[i] = op.side ?? 0;
    this.seq[i] = k;
  }

  /** The op or route cell played last. */
  get lastOp(): PathOp | null {
    return this.run.ops[Math.min(this.played, this.run.ops.length) - 1] ?? null;
  }
  /** How many route cells are drawn. */
  get routeShown(): number {
    return Math.max(0, this.played - this.run.ops.length);
  }
  /** Whether the next recorded step takes something out (rather than adding more first). */
  get takesNext(): boolean {
    const t = this.run.ops[this.played]?.t;
    return t === "visit" || t === "stale";
  }
  get nextSide(): 0 | 1 {
    return this.run.ops[this.played]?.side ?? 0;
  }

  /** Does entry a come out before entry b? */
  private before(a: Entry, b: Entry): boolean {
    const { key } = this.algo.frontier;
    if (key === "newest") return a.seq > b.seq;
    const p = (e: Entry): number => (key === "g" ? e.g : key === "h" ? e.h : e.g + e.h);
    return p(a) < p(b) || (p(a) === p(b) && (key === "f" && a.h !== b.h ? a.h < b.h : a.seq < b.seq));
  }
  private nextOut(store: Entry[]): number {
    if (this.algo.frontier.key === "newest") return store.length - 1;
    let best = 0;
    for (let k = 1; k < store.length; k++) if (this.before(store[k], store[best])) best = k;
    return best;
  }

  /** Everything in the queue, stack or heap right now, in the order it would come out. */
  contents(side: 0 | 1 = 0): Entry[] {
    return this.store[side].slice().sort((a, b) => (this.before(a, b) ? -1 : 1));
  }
  /** An outdated copy: its cell is finished, or was added again since. It will be thrown away. */
  isOld(e: Entry): boolean {
    return this.algo.frontier.name !== "Queue" && (!Number.isNaN(this.visitT[e.i]) || this.seq[e.i] !== e.seq);
  }

  /** The cell about to be taken from the frontier, or null if something else happens first. */
  upNext(): PathOp | null {
    const { ops } = this.run;
    let k = this.played;
    while (ops[k]?.t === "stale") k++;
    return ops[k]?.t === "visit" ? ops[k] : null;
  }

  /** The number that decides a waiting cell's turn (smaller goes first). */
  priority(i: number): number {
    const { key } = this.algo.frontier;
    return key === "g" ? this.g[i] : key === "h" ? this.h[i] : key === "f" ? this.g[i] + this.h[i] : -this.seq[i];
  }

  /** Waiting cells, each listed once, in the order they would come out. */
  waitingCells(side: 0 | 1 = 0): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.openT.length; i++) if (!Number.isNaN(this.openT[i]) && this.sideOf[i] === side) out.push(i);
    const { key } = this.algo.frontier;
    return out.sort((a, b) => this.priority(a) - this.priority(b) || (key === "f" ? this.h[a] - this.h[b] : 0) || this.seq[a] - this.seq[b]);
  }

  /** Cells from this one back to where its search began. */
  trail(i: number): number[] {
    const out: number[] = [];
    for (let cur = i; cur >= 0 && out.length <= this.parent.length; cur = this.parent[cur]) out.push(cur);
    return out;
  }
}

export function routeCost(p: Pick<PathProblem, "weights">, path: Cell[]): number {
  let cost = 0;
  for (let i = 1; i < path.length; i++) cost += p.weights[path[i].r][path[i].c];
  return cost;
}

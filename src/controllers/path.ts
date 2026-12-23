import type {
  AlgorithmInfo,
  Cell,
  Controller,
  LegendItem,
  MemoryView,
  PathProblem,
  PathfindingAlgorithm,
  Question,
  Stat,
} from "../core/types";
import { DURATIONS, WEIGHT } from "../core/constants";
import { clamp } from "../core/util/easing";
import { cssRGB } from "../core/util/palette";
import { GOAL_SIDE, INFERNO, gradientCss } from "../core/util/color";
import { fmtInt } from "../core/util/format";
import { makeRng, randomSeed } from "../core/util/rng";
import { PATH_ALGOS, PATH_BY_ID } from "../algorithms/pathfinding";
import { MAZES } from "../algorithms/pathfinding/maze";
import { count, dirsFor, makeGrid, place } from "../algorithms/pathfinding/util";
import { Particles } from "../render/effects";
import { BoardView, MIN_NUMBER_CELL, centre, type Placement } from "../render/board";
import { RACE_HEAD, laneLabel } from "../render/lanes";
import { History, cellsBetween, copyBoard, defaultEnds, emptyBoard, hasPaint, scaleEnds, type Board } from "./board";
import { PathLane, type Entry } from "./lane";

export { cellsBetween } from "./board";

export type Brush = "wall" | "weight" | "erase" | "inspect";
type Drag = "start" | "end" | "paint" | null;

const ROUTE_LABEL: Record<PathfindingAlgorithm["guarantee"], string> = {
  "fewest-cells": "Route (fewest cells)",
  "lowest-cost": "Route (lowest cost)",
  none: "Route found (not always shortest)",
};

const KEY_LABEL = { g: "", h: "distance left", f: "f", newest: "" } as const;
const SETTLED = -1e9; // a timestamp so old that every animation started then is over

/** A cell plus which copy of the board it is on (0 = A, 1 = B). */
export interface BoardCell extends Cell {
  lane?: number;
}

export interface CompareRow {
  id: string;
  name: string;
  found: boolean;
  visited: number;
  steps: number;
  cost: number;
}

export class PathController implements Controller {
  private ctx: CanvasRenderingContext2D | null = null;
  private cssW = 0;
  private cssH = 0;
  private places: Placement[] = [{ x: 0, y: 0, cell: 0 }];

  private board: Board = { rows: 0, cols: 0, walls: [], weights: [], start: { r: 0, c: 0 }, end: { r: 0, c: 0 } };
  /** Bumped on every change to the board, so cached drawings know when they are stale. */
  private version = 0;
  private history = new History();
  private fixedDims = false;

  algoId = "bfs";
  algoBId = "astar";
  race = false;
  brush: Brush = "wall";
  diagonal = false;
  mazeId = "division";
  /** Set by the app: draw numbers in cells, and skip animation. */
  numbers = false;
  instant = false;
  private fine = false;
  private seed = randomSeed();

  private lanes: PathLane[] = [];
  private _cursor = 0;
  /** After an edit to a finished run, show the new result straight away instead of rewinding. */
  private keepFinished = false;

  private drag: Drag = null;
  private dragErases = false;
  private lastCell: Cell | null = null;
  /** In a race, the copy of the board the drag began on. */
  private dragLane = 0;
  private beforeDrag: Board | null = null;
  private dragChanged = false;
  /** Cell under the pointer or keyboard cursor, and in a race, on which copy of the board. */
  hover: BoardCell | null = null;
  /** Quiz feedback painted on the board. */
  marks: { right: Cell | null; wrong: Cell | null } = { right: null, wrong: null };

  private view = new BoardView();
  private particles = new Particles();
  private bursts: number[] = [];

  get rows(): number {
    return this.board.rows;
  }
  get cols(): number {
    return this.board.cols;
  }
  get total(): number {
    return this.lanes.reduce((m, l) => Math.max(m, l.total), 0);
  }
  get cursor(): number {
    return this._cursor;
  }
  get algo(): PathfindingAlgorithm {
    return PATH_BY_ID[this.algoId] ?? PATH_ALGOS[0];
  }
  private get algoB(): PathfindingAlgorithm {
    return PATH_BY_ID[this.algoBId] ?? PATH_ALGOS[0];
  }
  private get lane(): PathLane | undefined {
    return this.lanes[0];
  }

  /* ---------- layout ---------- */

  setViewport(ctx: CanvasRenderingContext2D, cssW: number, cssH: number): void {
    this.ctx = ctx;
    this.cssW = cssW;
    this.cssH = cssH;
    this.layout();
  }

  /**
   * Fit the grid to the canvas. A shared board, a painted board or a run in progress
   * must survive a resize, so those keep their dimensions and only change cell size.
   */
  private layout(): void {
    const b = this.board;
    if (!b.rows || !(this.fixedDims || hasPaint(b) || this._cursor > 0)) {
      const { rows, cols } = this.naturalDims();
      if (rows !== b.rows || cols !== b.cols) {
        const ends = b.rows ? scaleEnds(b, rows, cols) : defaultEnds(rows, cols);
        this.board = { ...emptyBoard(rows, cols), ...ends };
        this.invalidate();
      }
    }
    this.place();
  }

  private place(): void {
    this.places = this.arrange(this.rows, this.cols);
    if (this.hover && (this.hover.r >= this.rows || this.hover.c >= this.cols)) this.hover = null;
  }

  private naturalDims(): { rows: number; cols: number } {
    const target = this.cssW < 480 ? 23 : 26;
    // a race shows two boards, so aim for the shape that gives each of them the most room
    const boxes = this.race ? [this.half(true), this.half(false)] : [{ w: this.cssW, h: this.cssH }];
    const box = boxes.reduce((a, c) => (Math.min(c.w, c.h) > Math.min(a.w, a.h) ? c : a));
    return { cols: clamp(Math.floor(box.w / target), 8, 60), rows: clamp(Math.floor(box.h / target), 6, 40) };
  }

  private half(sideBySide: boolean): { w: number; h: number } {
    const gap = 16;
    return sideBySide ? { w: (this.cssW - gap) / 2, h: this.cssH - RACE_HEAD } : { w: this.cssW, h: this.cssH / 2 - RACE_HEAD };
  }

  private arrange(rows: number, cols: number): Placement[] {
    const fit = (w: number, h: number, x0: number, y0: number): Placement => {
      const cell = Math.min(w / cols, h / rows);
      return { cell, x: x0 + (w - cols * cell) / 2, y: y0 + (h - rows * cell) / 2 };
    };
    if (!this.race) return [fit(this.cssW, this.cssH, 0, 0)];
    const wide = this.half(true);
    const tall = this.half(false);
    const a = fit(wide.w, wide.h, 0, RACE_HEAD);
    const b = fit(tall.w, tall.h, 0, RACE_HEAD);
    return a.cell >= b.cell
      ? [a, fit(wide.w, wide.h, this.cssW - wide.w, RACE_HEAD)]
      : [b, fit(tall.w, tall.h, 0, this.cssH - tall.h)];
  }

  /** Size of one cell on screen, in CSS pixels. */
  get cellSize(): number {
    return this.places[0].cell;
  }

  /** Canvas position of the middle of a cell, for tests and tooltips. */
  pointOf(cell: Cell): { x: number; y: number } {
    return centre(this.places[0], cell);
  }

  /* ---------- options ---------- */

  setAlgo(id: string): void {
    this.algoId = id;
    this.drop();
  }
  setAlgoB(id: string): void {
    this.algoBId = id;
    this.drop();
  }
  setRace(on: boolean): void {
    this.race = on;
    this.drop();
    this.layout();
  }
  setBrush(b: Brush): void {
    this.brush = b;
  }
  setDiagonal(on: boolean): void {
    this.diagonal = on;
    this.edited();
  }
  setMaze(id: string): void {
    this.mazeId = id;
  }
  setFine(on: boolean): void {
    if (this.fine === on) return;
    this.fine = on;
    if (this.race) return; // races always move one cell at a time so both sides stay comparable
    for (const l of this.lanes) {
      l.setFine(on);
      l.advance(0, SETTLED);
      this._cursor = l.beat;
    }
  }

  /** Forget the current run (another algorithm, another mode of comparison). */
  private drop(): void {
    this.lanes = [];
    this._cursor = 0;
    this.keepFinished = false;
    this.marks = { right: null, wrong: null };
  }

  /** The board changed: drop the run, but if it had finished, show the new result at once. */
  private edited(): void {
    const finished = this.keepFinished || (this.isComplete() && this.total > 0);
    this.version++;
    this.drop();
    this.keepFinished = finished;
  }

  invalidate(): void {
    this.version++;
    this.drop();
  }

  /* ---------- engine ---------- */

  private problem(): PathProblem {
    return { ...this.board, diagonal: this.diagonal };
  }

  prepare(): void {
    if (this.rows < 1 || this.cols < 1 || this.lanes.length) return;
    const p = this.problem();
    const fine = this.fine && !this.race;
    this.lanes = (this.race ? [this.algo, this.algoB] : [this.algo]).map((a) => new PathLane(a, p, fine));
    if (this.keepFinished) this.seekEnd(SETTLED);
    this.keepFinished = false;
  }

  seekStart(): void {
    this._cursor = 0;
    for (const l of this.lanes) l.rewind();
    this.particles.clear();
    this.bursts.length = 0;
    this.marks = { right: null, wrong: null };
  }

  seekEnd(t: number): void {
    this.stepForward(this.total - this._cursor, t, false);
  }

  isComplete(): boolean {
    return this.lanes.length > 0 && this.lanes.every((l) => l.done);
  }

  stepForward(n: number, t: number, live: boolean): void {
    this.lanes.forEach((l, i) => {
      const wasDone = l.done;
      l.advance(n, t);
      if (live && !wasDone && l.done && l.run.found) this.bursts.push(i);
    });
    this._cursor = this.lanes.reduce((m, l) => Math.max(m, l.beat), 0);
    this.marks = { right: null, wrong: null };
  }

  /** Every algorithm on the current board, for the scoreboard. */
  compareAll(): CompareRow[] {
    const p = this.problem();
    return PATH_ALGOS.map((a) => {
      const l = new PathLane(a, p, false);
      return { id: a.id, name: a.name, found: l.run.found, visited: l.totalVisits, steps: l.steps, cost: l.cost };
    });
  }

  /* ---------- learning surface ---------- */

  info(): AlgorithmInfo {
    return this.algo.info;
  }
  pseudocode(): string[] {
    return this.algo.pseudocode;
  }

  private noRoute(): boolean {
    return !!this.lane?.done && !this.lane.run.found;
  }

  activeLine(): number {
    const l = this.lane;
    if (!l || this._cursor <= 0 || !l.lastOp) return -1;
    if (this.noRoute()) return this.algo.pseudocode.length - 1; // "return no path"
    if (l.routeShown > 0) return this.algo.pseudocode.findIndex((s) => s.includes("return path"));
    return l.lastOp.line;
  }
  activeSpan(): [number, number] {
    const l = this.lane;
    const line = this.activeLine();
    const whole = !l || line < 0 || this.noRoute() || l.routeShown > 0;
    return [whole ? line : (l.lastOp?.lineFrom ?? line), line];
  }

  narration(): string {
    const l = this.lane;
    if (!l || this._cursor <= 0) return "Press play, step, or scrub to watch the search unfold.";
    if (this.race) return this.raceNarration();
    if (this.noRoute()) {
      if (this.algoId === "bidir") {
        const stuck = l.contents(0).length ? "goal" : "start";
        return `No route exists. The search from the ${stuck} has run out of new cells, so the two sides can never meet.`;
      }
      return `No route exists. All ${count(l.visited, "cell")} that can be reached from the start have been explored, and the goal is not one of them.`;
    }
    if (l.routeShown > 0) {
      const end = l.done ? ` The route takes ${count(l.steps, "step")} and costs ${fmtInt(l.cost)}.` : "";
      return `Follow the parent links, and the route from start to goal appears.${end}`;
    }
    const op = l.lastOp;
    if (!op) return "";
    if (this.fine) return this.algo.say(op);
    // one beat covers a whole visit, so describe the visit and sum up what it caused
    const { ops } = l.run;
    let k = ops.indexOf(op);
    let added = 0;
    let improved = 0;
    for (; k > 0 && ops[k].t !== "visit"; k--) {
      if (ops[k].t === "push") added++;
      if (ops[k].t === "improve") improved++;
    }
    const grew = [added && `${count(added, "new cell")} now waiting`, improved && `${count(improved, "cell")} got cheaper`].filter(Boolean).join(", ");
    return this.algo.say(ops[k]) + (grew ? ` ${grew[0].toUpperCase()}${grew.slice(1)}.` : "");
  }

  lineNote(): string {
    return this.race ? "" : (this.algo.lineNotes[this.activeLine()] ?? "");
  }

  private raceNarration(): string {
    const [a, b] = this.lanes;
    if (!this.isComplete()) return `${a.algo.name} and ${b.algo.name} each explore one cell per step on the same board.`;
    return this.verdict();
  }

  private verdict(): string {
    const [a, b] = this.lanes;
    if (!a.run.found) return `No route exists. ${a.algo.name} gave up after ${count(a.visited, "cell")}, ${b.algo.name} after ${count(b.visited, "cell")}.`;
    const [few, many] = a.visited <= b.visited ? [a, b] : [b, a];
    const effort =
      few.visited === many.visited
        ? `Both explored ${count(few.visited, "cell")}.`
        : `${few.algo.name} explored ${fmtInt(few.visited)} cells, ${many.algo.name} ${fmtInt(many.visited)}.`;
    if (a.cost === b.cost) return `${effort} Both routes cost ${fmtInt(a.cost)}.`;
    const [cheap, dear] = a.cost < b.cost ? [a, b] : [b, a];
    return `${effort} ${cheap.algo.name} found the cheaper route: ${fmtInt(cheap.cost)} against ${fmtInt(dear.cost)}.`;
  }

  memory(): MemoryView[] {
    const l = this.lane;
    if (!l || this.race) return [];
    const { name, key } = this.algo.frontier;
    const sides: (0 | 1)[] = this.algoId === "bidir" ? [0, 1] : [0];
    return sides.map((s) => {
      const all = l.contents(s);
      const title = sides.length > 1 ? `${name} ${s ? "B, from the goal" : "A, from the start"}` : name;
      const order = key === "newest" ? "newest on top" : key === "g" && !this.algo.usesWeights ? "first in, first out" : "smallest comes out first";
      const value = (e: Entry): string => {
        if (key === "f") return `${e.g}+${e.h}=${e.g + e.h}`;
        if (key === "h") return `${e.h} away`;
        return this.algo.usesWeights ? `cost ${e.g}` : count(e.g, "step");
      };
      const items = all.slice(0, 8).map((e, n) => {
        const cell = l.cellOf(e.i);
        return { label: `r${cell.r + 1} c${cell.c + 1}`, value: value(e), cell, next: n === 0 && l.takesNext && l.nextSide === s, old: l.isOld(e) };
      });
      return { title: `${title} (${fmtInt(all.length)})`, note: items.some((it) => it.old) ? `${order}, struck out if outdated` : order, items, more: Math.max(0, all.length - items.length) };
    });
  }

  /** What the search knows about one cell, for the inspector line under the board. */
  describe(cell: BoardCell): string {
    const { walls, weights } = this.board;
    const l = this.lanes[cell.lane ?? 0];
    const algo = l?.algo ?? this.algo;
    const at = `${this.race && l ? `${algo.name}: r` : "R"}ow ${cell.r + 1}, column ${cell.c + 1}`;
    if (this.isStart(cell.r, cell.c)) return `${at}: the start.`;
    if (walls[cell.r]?.[cell.c]) return `${at}: a wall.`;
    const i = l ? l.index(cell) : -1;
    const what = this.isEnd(cell.r, cell.c) ? "the goal" : weights[cell.r][cell.c] > 1 ? `costs ${WEIGHT} to enter` : "open";
    if (!l || (Number.isNaN(l.visitT[i]) && Number.isNaN(l.openT[i]))) return `${at}: ${what}, not reached yet.`;
    const { key } = algo.frontier;
    const known: string[] = [algo.usesWeights ? `cost so far ${l.g[i]}` : `${count(l.g[i], "step")} from the ${l.sideOf[i] ? "goal" : "start"}`];
    if (key === "h" || key === "f") known.push(`${l.h[i]} estimated to go`);
    if (key === "f") known.push(`f = ${l.g[i] + l.h[i]}`);
    if (l.parent[i] >= 0) known.push(`reached from ${place(l.cellOf(l.parent[i]))}`);
    const state = Number.isNaN(l.visitT[i]) ? "waiting" : `explored ${ordinal(l.visitNo[i])}`;
    return `${at}: ${what}, ${state}. ${known.join(", ")}.`;
  }

  question(): Question | null {
    const l = this.lane;
    if (!l || this.race) return null;
    const next = l.upNext();
    if (!next || this._cursor === 0) return null;
    const waiting = l.waitingCells(next.side ?? 0);
    const answer = l.index(next);
    const { key } = this.algo.frontier;
    // cells that tie on the number shown are all fair answers, because nothing on screen tells them apart
    const right =
      key === "newest"
        ? waiting.filter((i) => l.parent[i] === l.parent[answer] && l.g[i] === l.g[answer])
        : waiting.filter((i) => l.priority(i) === l.priority(answer));
    if (right.length === waiting.length) return null; // any click would be right
    const n = l.priority(answer);
    const whose = this.algoId === "bidir" ? `It is the ${next.side ? "goal" : "start"} side's turn. ` : "";
    const rule = {
      g: this.algo.usesWeights
        ? `Dijkstra always takes the cheapest waiting cell. The smallest cost waiting is ${n}.`
        : `The queue is first in, first out, so the nearest ring goes first: ${count(n, "step")} away.`,
      h: `Greedy only looks at the distance left. The smallest is ${n}.`,
      f: `A* takes the smallest f = g + h. The smallest waiting is ${n}.`,
      newest:
        l.parent[answer] === l.current
          ? "A stack gives back whatever was added last, so DFS carries on from the cell it just explored."
          : `The cell it just explored led nowhere new, so DFS falls back to the newest cell still on the stack, next to ${place(l.cellOf(l.parent[answer]))}.`,
    }[key];
    return {
      kind: "cell",
      prompt: `${whose}Which waiting cell does ${this.algo.name} take next? Pick one of the outlined cells.`,
      isRight: (c) => right.includes(l.index(c)),
      isCandidate: (c) => !Number.isNaN(l.openT[l.index(c)]),
      answer: { r: next.r, c: next.c },
      because: rule,
    };
  }

  stats(): Stat[] {
    if (this.race) return this.raceStats();
    const l = this.lane;
    const done = !!l?.done;
    return [
      { key: "Visited", value: l ? fmtInt(l.visited) : "0" },
      { key: "Waiting", value: l ? fmtInt(l.waiting) : "0" },
      { key: "Length", value: l && done ? (l.run.found ? count(l.steps, "step") : "none") : "-" },
      { key: "Cost", value: l && done && l.run.found ? fmtInt(l.cost) : "-" },
    ];
  }

  private raceStats(): Stat[] {
    const stat = (l: PathLane | undefined): string =>
      !l ? "-" : `${fmtInt(l.visited)} visited${l.done ? (l.run.found ? ` · cost ${fmtInt(l.cost)}` : " · no route") : ""}`;
    return [
      { key: `A · ${this.algo.name}`, value: stat(this.lanes[0]) },
      { key: `B · ${this.algoB.name}`, value: stat(this.lanes[1]) },
      { key: "Result", value: this.isComplete() ? this.verdict() : this._cursor > 0 ? "Racing…" : "Race ready - press play." },
    ];
  }

  legend(): LegendItem[] {
    const { key } = this.algo.frontier;
    const twoSided = this.algoId === "bidir" || (this.race && this.algoBId === "bidir");
    const items: LegendItem[] = [
      { kind: "dot", color: "var(--mint)", label: "Start" },
      { kind: "dot", color: "var(--beam)", label: "Goal" },
      { kind: "square", color: "var(--wall)", label: "Wall" },
      { kind: "square", color: "var(--weight)", label: `Weight ×${WEIGHT}` },
      { kind: "gradient", color: gradientCss(INFERNO), label: twoSided ? "Explored from the start (by order)" : "Explored (by order)" },
      ...(twoSided ? [{ kind: "gradient" as const, color: gradientCss(GOAL_SIDE), label: "Explored from the goal" }] : []),
      { kind: "outline", color: "var(--beam)", label: "Waiting" },
      { kind: "line", color: "var(--beam)", label: this.race ? "Route found" : ROUTE_LABEL[this.algo.guarantee] },
    ];
    if (this.numbers && !this.race && this.cellSize >= MIN_NUMBER_CELL) {
      const plain = twoSided ? "steps from that side's end" : this.algo.usesWeights ? "cost from start" : "steps from start";
      items.push({ kind: "text", color: "", label: `Numbers: ${KEY_LABEL[key] || plain}` });
    }
    return items;
  }

  hint(): string {
    return matchMedia("(pointer: coarse)").matches
      ? "Drag to paint. Drag the start or goal to move it."
      : "Drag to paint, right-drag to erase, and drag the start or goal to move them. Space plays.";
  }

  /* ---------- interaction ---------- */

  /** Cell under a canvas point. In a race either copy of the board can be pointed at. */
  cellAt(px: number, py: number): BoardCell | null {
    for (const [lane, p] of this.places.entries()) {
      const { r, c } = under(p, px, py);
      if (r >= 0 && c >= 0 && r < this.rows && c < this.cols) return { r, c, lane };
    }
    return null;
  }
  /** Like cellAt during a drag: stays on the board the drag began on, snapping to its edge outside it. */
  dragCellAt(px: number, py: number): BoardCell {
    const { r, c } = under(this.places[this.dragLane] ?? this.places[0], px, py);
    return { r: clamp(r, 0, this.rows - 1), c: clamp(c, 0, this.cols - 1), lane: this.dragLane };
  }
  isStart(r: number, c: number): boolean {
    return this.board.start.r === r && this.board.start.c === c;
  }
  isEnd(r: number, c: number): boolean {
    return this.board.end.r === r && this.board.end.c === c;
  }

  /** Begin a drag. `erase` paints with the eraser whatever brush is selected. Returns true if the board changed. */
  pointerDown(cell: BoardCell, erase = false): boolean {
    this.dragLane = cell.lane ?? 0;
    this.beforeDrag = copyBoard(this.board);
    this.dragErases = erase;
    if (this.isStart(cell.r, cell.c) && !erase) this.drag = "start";
    else if (this.isEnd(cell.r, cell.c) && !erase) this.drag = "end";
    else if (this.brush === "inspect" && !erase) return false;
    else this.drag = "paint";
    this.lastCell = cell;
    this.dragChanged = this.applyDrag(cell);
    return this.dragChanged;
  }

  private applyDrag({ r, c }: Cell): boolean {
    const b = this.board;
    const onEnd = this.isStart(r, c) || this.isEnd(r, c);
    let changed = false;
    if (this.drag === "start" || this.drag === "end") {
      if (!b.walls[r][c] && !onEnd) {
        b[this.drag] = { r, c };
        changed = true;
      }
    } else if (this.drag === "paint" && !onEnd) {
      const brush = this.dragErases ? "erase" : this.brush;
      const wall = brush === "wall" ? true : brush === "erase" ? false : b.walls[r][c];
      const weight = brush === "weight" && !wall ? WEIGHT : brush === "weight" ? b.weights[r][c] : 1;
      changed = wall !== b.walls[r][c] || weight !== b.weights[r][c];
      b.walls[r][c] = wall;
      b.weights[r][c] = weight;
    }
    if (changed) this.edited();
    return changed;
  }

  isDragging(): boolean {
    return this.drag !== null;
  }
  /** Ends the drag. Returns true if anything on the board changed during it. */
  pointerUp(): boolean {
    const changed = this.dragChanged;
    if (changed && this.beforeDrag) this.history.record(this.beforeDrag);
    this.drag = null;
    this.lastCell = null;
    this.beforeDrag = null;
    this.dragChanged = false;
    return changed;
  }
  moveTo(cell: Cell): boolean {
    if (!this.drag) return false;
    const from = this.lastCell ?? cell;
    if (from.r === cell.r && from.c === cell.c) return false;
    this.lastCell = cell;
    let changed = false;
    // a fast pointer skips cells between events, so fill in the line it travelled
    const route = this.drag === "paint" ? cellsBetween(from, cell) : [cell];
    for (const step of route) changed = this.applyDrag(step) || changed;
    this.dragChanged ||= changed;
    return changed;
  }

  /* ---------- board ops ---------- */

  get canUndo(): boolean {
    return this.history.canUndo;
  }
  get canRedo(): boolean {
    return this.history.canRedo;
  }
  undo(): boolean {
    return this.swapBoard(this.history.undo(this.board));
  }
  redo(): boolean {
    return this.swapBoard(this.history.redo(this.board));
  }
  /** Let undo come back to the board as it is now, before something replaces it. */
  checkpoint(): void {
    if (this.rows) this.history.record(copyBoard(this.board));
  }
  private swapBoard(b: Board | null): boolean {
    if (!b) return false;
    this.pointerUp();
    this.board = b;
    this.edited();
    this.layout();
    return true;
  }

  /** Re-enable viewport auto-fit (after a shared link or tutorial fixed the dimensions). */
  unlockDims(): void {
    this.fixedDims = false;
  }

  /** Start over from an empty grid that fits the stage, keeping the endpoints roughly where they were. */
  private freshGrid(): void {
    this.pointerUp(); // the board is about to be replaced under a drag that may still be going
    this.fixedDims = false;
    const { rows, cols } = this.naturalDims();
    const sameSize = rows === this.rows && cols === this.cols;
    const ends = sameSize ? { start: this.board.start, end: this.board.end } : scaleEnds(this.board, rows, cols);
    this.board = { ...emptyBoard(rows, cols), ...ends };
    this.place();
  }

  generateMaze(): void {
    this.pointerUp();
    this.checkpoint();
    this.freshGrid();
    const b = this.board;
    const gen = MAZES[this.mazeId] ?? MAZES.division;
    const { walls, weights } = gen.generate(b.rows, b.cols, makeRng(this.seed));
    b.walls = walls;
    b.weights = weights ?? makeGrid(b.rows, b.cols, () => 1);
    // keep start/end and their neighbours open
    for (const nd of [b.start, b.end]) {
      for (const [dr, dc] of [[0, 0], ...dirsFor(true)]) {
        const r = nd.r + dr;
        const c = nd.c + dc;
        if (r >= 0 && c >= 0 && r < b.rows && c < b.cols) {
          b.walls[r][c] = false;
          b.weights[r][c] = 1;
        }
      }
    }
    this.seed = randomSeed();
    this.invalidate();
  }

  clearBoard(): void {
    this.pointerUp();
    if (hasPaint(this.board)) this.checkpoint();
    this.freshGrid();
    this.invalidate();
  }

  /* ---------- share state ---------- */

  snapshot(): Board & { algo: string; algoB: string; race: boolean; diagonal: boolean } {
    return { ...this.board, algo: this.algoId, algoB: this.algoBId, race: this.race, diagonal: this.diagonal };
  }

  /** Full copy of the board and its settings, for restoring them later (a tutorial borrows the grid). */
  saveBoard(): () => void {
    const board = copyBoard(this.board);
    const { algoId, algoBId, race, diagonal, fixedDims, history } = this;
    this.history = new History();
    return () => {
      this.history = history;
      if (!board.rows) return;
      this.algoBId = algoBId;
      this.race = race;
      this.loadBoard(board.rows, board.cols, board.start, board.end, board.walls, board.weights, algoId, diagonal);
      this.fixedDims = fixedDims;
    };
  }

  loadBoard(
    rows: number,
    cols: number,
    start: Cell,
    end: Cell,
    walls: boolean[][],
    weights: number[][],
    algo: string,
    diagonal: boolean,
  ): void {
    const inside = (n: Cell): Cell => ({ r: clamp(n.r, 0, rows - 1), c: clamp(n.c, 0, cols - 1) });
    this.pointerUp();
    this.fixedDims = true;
    this.board = { rows, cols, walls, weights, start: inside(start), end: inside(end) };
    this.algoId = algo;
    this.diagonal = diagonal;
    this.invalidate();
    this.place();
  }

  /* ---------- render ---------- */

  render(t: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.rows) return;
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    const marks = {
      numbers: this.numbers && !this.race,
      hover: this.drag ? null : this.hover,
      ...this.marks,
      fade: this.instant ? 0 : DURATIONS.fade,
      pop: this.instant ? 0 : DURATIONS.pop,
    };
    this.places.forEach((at, i) => {
      this.view.draw(ctx, this.board, at, this.lanes[i] ?? null, this.version, marks, t);
      if (this.race) laneLabel(ctx, i, (i ? this.algoB : this.algo).name, at.x, at.y - RACE_HEAD);
    });

    // celebratory burst when a live run reaches the goal
    for (const i of this.bursts) {
      const p = centre(this.places[i], this.board.end);
      this.particles.burst(p.x, p.y, cssRGB("--beam"), 28, Math.max(70, this.places[i].cell * 4), t);
    }
    this.bursts.length = 0;
    this.particles.draw(ctx, t);
  }
}

const under = (p: Placement, px: number, py: number): Cell => ({ r: Math.floor((py - p.y) / p.cell), c: Math.floor((px - p.x) / p.cell) });

function ordinal(n: number): string {
  const tail = n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${fmtInt(n)}${tail}`;
}

import type { Cell, Controller, Question } from "../core/types";
import { clamp } from "../core/util/easing";

/**
 * Quiz mode: playback stops every so often just before a decision and asks what the
 * algorithm does next. This class only decides when to ask and keeps score; the
 * questions come from the active controller and the card from ui/coach.ts.
 */
export class Quiz {
  on = false;
  asked = 0;
  right = 0;
  streak = 0;
  current: Question | null = null;
  /** Set once the current question has been answered. */
  result: { right: boolean; pick: Cell | null; gaveUp?: boolean } | null = null;

  private askedAt = 0;
  private nextAt = 0;
  private lastCursor = 0;

  constructor(private random: () => number = Math.random) {}

  toggle(on: boolean): void {
    this.on = on;
    this.asked = this.right = this.streak = 0;
    this.clear();
    this.nextAt = 3; // let the run get going before the first question
    this.lastCursor = 0;
  }

  /** Called before each live step. True means "stop here, there is a question". */
  hold(c: Controller): boolean {
    if (!this.on) return false;
    this.sync(c);
    if (this.current) return true;
    if (c.cursor < this.nextAt) return false;
    const q = c.question();
    if (!q) return false;
    this.current = q;
    this.askedAt = c.cursor;
    return true;
  }

  /** Notice when the user has scrubbed, reset or edited, and drop a question that no longer applies. */
  sync(c: Controller): void {
    if (this.current && c.cursor !== this.askedAt) this.clear();
    if (c.cursor < this.lastCursor) this.nextAt = c.cursor + this.gap(c) / 2;
    this.lastCursor = c.cursor;
  }

  answerCell(cell: Cell): void {
    const q = this.current;
    // tapping something that is not even waiting is a slip, not an answer
    if (q?.kind !== "cell" || this.result || !q.isCandidate(cell)) return;
    this.settle(q.isRight(cell), cell);
  }
  answerChoice(i: 0 | 1): void {
    const q = this.current;
    if (q?.kind !== "choice" || this.result) return;
    this.settle(q.answer === i, null);
  }
  /** Give up on this one and see the answer. */
  reveal(): void {
    if (!this.current || this.result) return;
    this.settle(false, null);
    this.result = { right: false, pick: null, gaveUp: true };
  }

  private settle(right: boolean, pick: Cell | null): void {
    this.result = { right, pick };
    this.asked++;
    if (right) this.right++;
    this.streak = right ? this.streak + 1 : 0;
  }

  /** Done reading: let playback go on until the next question. */
  proceed(c: Controller): void {
    this.clear();
    this.nextAt = c.cursor + this.gap(c);
  }

  private clear(): void {
    this.current = null;
    this.result = null;
  }

  /** Steps until the next question: about nine questions per run, unevenly spaced. */
  private gap(c: Controller): number {
    return Math.max(2, Math.round(clamp(c.total / 9, 3, 60) * (0.6 + 0.8 * this.random())));
  }
}

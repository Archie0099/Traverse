import type { App } from "./app";
import type { Cell } from "../core/types";
import { clamp } from "../core/util/easing";

/** Mouse, touch and keyboard on the grid: painting, moving the endpoints, answering the quiz. */
export function wireBoard(app: App, canvas: HTMLCanvasElement, answer: (cell: Cell) => void, say: (text: string | null) => void): void {
  const { path, player } = app;
  let byPointer = false; // focus that came from a click needs no focus ring
  let owner: number | null = null; // the pointer that began the drag; other fingers are ignored

  const cellUnder = (e: PointerEvent, clampToGrid = false): Cell | null => {
    const r = canvas.getBoundingClientRect();
    return path.cellAt(e.clientX - r.left, e.clientY - r.top, clampToGrid);
  };
  function point(cell: Cell | null): void {
    const { hover } = path;
    if (hover?.r === cell?.r && hover?.c === cell?.c) return;
    path.hover = cell;
    say(cell ? path.describe(cell) : null);
    player.requestRender();
  }
  const asking = (): boolean => app.quiz.current?.kind === "cell" && !app.quiz.result;

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  canvas.addEventListener("pointerdown", (e) => {
    const erase = e.button === 2;
    if (!e.isPrimary || (e.button !== 0 && !erase)) return;
    const cell = cellUnder(e);
    if (!cell) return;
    e.preventDefault();
    byPointer = true;
    canvas.focus({ preventScroll: true });
    byPointer = false;
    canvas.classList.remove("keyboard");
    if (asking()) return answer(cell);
    if (path.brush === "inspect" && !erase) point(cell);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer may already be gone */
    }
    owner = e.pointerId;
    if (path.pointerDown(cell, erase)) app.boardEdited();
    player.requestRender();
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!path.isDragging()) {
      if (e.pointerType !== "touch" || path.brush === "inspect") point(cellUnder(e));
      return;
    }
    if (owner !== null && e.pointerId !== owner) return;
    if (e.buttons === 0) return end(e); // the release happened somewhere we could not see
    const cell = cellUnder(e, true);
    if (cell && path.moveTo(cell)) app.boardEdited();
  });

  const end = (e: PointerEvent): void => {
    if (owner !== null && e.pointerId !== owner) return;
    // a click that changed nothing must not throw away a finished run
    if (path.isDragging() && path.pointerUp()) app.boardEdited();
    owner = null;
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("pointerleave", (e) => {
    if (!path.isDragging() && e.pointerType !== "touch") point(null);
  });
  canvas.addEventListener("focus", () => {
    if (!byPointer) canvas.classList.add("keyboard");
  });
  canvas.addEventListener("blur", () => {
    if (canvas.classList.contains("keyboard")) point(null);
    canvas.classList.remove("keyboard");
  });

  // with the board focused, the arrow keys walk a cursor and Enter does what a click would
  canvas.addEventListener("keydown", (e) => {
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (step && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      canvas.classList.add("keyboard");
      const at = path.hover ?? path.snapshot().start;
      point({ r: clamp(at.r + step[0], 0, path.rows - 1), c: clamp(at.c + step[1], 0, path.cols - 1) });
    } else if (e.key === "Enter" && path.hover) {
      e.preventDefault();
      if (asking()) return answer(path.hover);
      const cell = path.hover;
      if (path.brush === "inspect") return;
      // painting the same cell again takes the paint off, since there is no second button to erase with
      const { walls, weights } = path.snapshot();
      const painted = path.brush === "wall" ? walls[cell.r][cell.c] : weights[cell.r][cell.c] > 1;
      if (path.isStart(cell.r, cell.c) || path.isEnd(cell.r, cell.c)) return;
      path.pointerDown(cell, painted);
      if (path.pointerUp()) app.boardEdited();
      say(path.describe(cell));
    }
  });
}

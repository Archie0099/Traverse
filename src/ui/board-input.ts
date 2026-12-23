import type { App } from "./app";
import type { Cell } from "../core/types";
import type { BoardCell } from "../controllers/path";
import { clamp } from "../core/util/easing";

/** Mouse, touch and keyboard on the grid: painting, moving the endpoints, answering the quiz. */
export function wireBoard(app: App, canvas: HTMLCanvasElement, answer: (cell: Cell) => void, announce: (text: string) => void): void {
  const { path, player } = app;
  let owner: number | null = null; // the pointer that began the drag; other fingers are ignored

  const spot = (e: PointerEvent): [number, number] => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  function point(cell: BoardCell | null): void {
    path.hover = cell;
    player.requestRender(); // the line under the board is refreshed with the frame
  }
  const asking = (): boolean => app.quiz.current?.kind === "cell" && !app.quiz.result;

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  canvas.addEventListener("pointerdown", (e) => {
    const erase = e.button === 2;
    if (!e.isPrimary || (e.button !== 0 && !erase)) return;
    const cell = path.cellAt(...spot(e));
    if (!cell) return;
    e.preventDefault();
    // give the keyboard back to the page, so the arrow keys step the run and not a cell cursor or slider
    (document.activeElement as HTMLElement | null)?.blur();
    if (asking()) return answer(cell);
    point(cell);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* the pointer may already be gone */
    }
    owner = e.pointerId;
    if (path.pointerDown(cell, erase)) app.boardEdited();
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!path.isDragging()) {
      if (e.pointerType !== "touch" || path.brush === "inspect") point(path.cellAt(...spot(e)));
      return;
    }
    if (owner !== null && e.pointerId !== owner) return;
    if (e.buttons === 0) return end(e); // the release happened somewhere we could not see
    const cell = path.dragCellAt(...spot(e));
    path.hover = cell;
    if (path.moveTo(cell)) app.boardEdited();
  });

  const end = (e: PointerEvent): void => {
    if (owner !== null && e.pointerId !== owner) return;
    // a click that changed nothing must not throw away a finished run
    if (path.isDragging() && path.pointerUp()) app.boardEdited();
    if (e.pointerType === "touch" && path.brush !== "inspect") point(null);
    owner = null;
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("pointerleave", (e) => {
    if (!path.isDragging() && e.pointerType !== "touch") point(null);
  });

  /* With the board focused by keyboard, the arrow keys walk a cursor and Enter does what a
   * click would. Enter on the start or goal picks it up, and Enter again puts it down. */
  let carrying = "";
  function putDown(): void {
    carrying = "";
    if (path.pointerUp()) app.boardEdited();
  }
  canvas.addEventListener("focus", () => canvas.classList.add("keyboard"));
  canvas.addEventListener("blur", () => {
    if (carrying) putDown();
    canvas.classList.remove("keyboard");
    point(null);
  });
  canvas.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!path.isDragging()) carrying = ""; // the board was replaced while something was picked up
    const step = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (step) {
      e.preventDefault();
      e.stopPropagation();
      const at = path.hover ?? path.snapshot().start;
      const to = { r: clamp(at.r + step[0], 0, path.rows - 1), c: clamp(at.c + step[1], 0, path.cols - 1) };
      if (carrying && path.moveTo(to)) app.boardEdited();
      point(to);
      announce(carrying ? `Moving the ${carrying}. ${path.describe(to)}` : path.describe(to));
    } else if (e.key === "Enter" && path.hover) {
      e.preventDefault();
      const cell = path.hover;
      if (asking()) return answer(cell);
      if (carrying) {
        announce(`Put the ${carrying} down.`);
        return putDown();
      }
      if (path.isStart(cell.r, cell.c) || path.isEnd(cell.r, cell.c)) {
        carrying = path.isStart(cell.r, cell.c) ? "start" : "goal";
        path.pointerDown(cell);
        return announce(`Picked up the ${carrying}. Arrow keys move it, Enter puts it down.`);
      }
      if (path.brush === "inspect") return;
      // painting the same cell again takes the paint off, since there is no second button to erase with
      const { walls, weights } = path.snapshot();
      path.pointerDown(cell, path.brush === "wall" ? walls[cell.r][cell.c] : weights[cell.r][cell.c] > 1);
      if (path.pointerUp()) app.boardEdited();
      announce(path.describe(cell));
    }
  });
}

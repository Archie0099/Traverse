import type { App } from "./app";
import type { Brush } from "../controllers/path";
import { h, mount } from "../core/util/dom";
import { ORDERS } from "../core/util/arrays";
import { MAZE_LIST } from "../algorithms/pathfinding/maze";
import { audio } from "../core/audio";
import { choice, group, icon, select, slider, toggle } from "./widgets";
import { icons } from "./icons";

const BRUSHES: { id: Brush; name: string }[] = [
  { id: "wall", name: "Wall" },
  { id: "weight", name: "Weight" },
  { id: "erase", name: "Erase" },
  { id: "inspect", name: "Inspect" },
];

/** The Setup tab: everything about the board or the array itself. */
export function createSetup(app: App) {
  const { path, sort, store } = app;
  const el = h("div", { class: "setup" });

  /* ----- pathfinding ----- */
  const brush = choice<Brush>("modes sm", "Brush", BRUSHES, (id) => {
    path.setBrush(id);
    brush.set(id);
  });
  const undo = h("button", { class: "btn", title: "Ctrl+Z", onclick: () => path.undo() && app.boardEdited() }, icon(icons.undo), "Undo");
  const redo = h("button", { class: "btn", title: "Ctrl+Shift+Z", onclick: () => path.redo() && app.boardEdited() }, icon(icons.redo), "Redo");
  const maze = select("mini-select", "Maze type", MAZE_LIST.map((m) => ({ id: m.id, name: m.name })), (id) => path.setMaze(id));
  const diagonal = toggle("Diagonal movement", () => {
    path.setDiagonal(!path.diagonal);
    app.boardEdited();
  }, "full");
  const racePath = toggle("Race two algorithms", () => app.setRace(!path.race), "full");
  const pathGroups = [
    group("Brush", null, brush.el),
    group("Board", null, h("div", { class: "grid2" }, undo, redo), h("button", { class: "btn full", onclick: () => { path.clearBoard(); app.boardEdited(); } }, "Clear board")),
    group("Maze", null, maze, h("button", { class: "btn full", onclick: () => { path.generateMaze(); app.boardEdited(); } }, "Generate maze")),
    group("Options", null, diagonal.el, racePath.el),
  ];

  /* ----- sorting ----- */
  const sizeVal = h("span", { class: "val" });
  const size = slider("Array size", 8, 160, sort.size, (v) => {
    sort.setSize(v);
    app.rerun();
  });
  const order = select("mini-select", "Starting order", ORDERS, (id) => {
    sort.setOrder(id);
    app.rerun();
  });
  const sound = toggle("Sound", () => {
    store.set({ sound: audio.toggle() });
    sync();
  }, "full");
  const raceSort = toggle("Race two algorithms", () => app.setRace(!sort.race), "full");
  const sortGroups = [
    group("Array size", sizeVal, size),
    group("Starting order", null, order, h("button", { class: "btn full", onclick: () => { sort.shuffle(); app.rerun(); } }, "Shuffle")),
    group("Options", null, raceSort.el, sound.el),
  ];

  let built = "";
  /** Show the current mode's controls with their current values. */
  function sync(): void {
    const { mode } = store.get();
    if (built !== mode) {
      built = mode;
      mount(el, ...(mode === "path" ? pathGroups : sortGroups));
    }
    brush.set(path.brush);
    undo.disabled = !path.canUndo;
    redo.disabled = !path.canRedo;
    maze.value = path.mazeId;
    diagonal.set(path.diagonal);
    racePath.set(path.race);
    size.value = String(sort.size);
    sizeVal.textContent = String(sort.size);
    size.setAttribute("aria-valuetext", `${sort.size} values`);
    order.value = sort.order;
    raceSort.set(sort.race);
    sound.set(store.get().sound);
  }
  return { el, sync };
}

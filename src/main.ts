import "./style.css";
import type { Controller, LegendItem } from "./core/types";
import { createStore } from "./core/store";
import { Player } from "./core/player";
import { msPerStep, stepsPerSec } from "./core/constants";
import * as persist from "./core/persist";
import { h, mount, sizeCanvas } from "./core/util/dom";
import { refreshPalette } from "./core/util/palette";
import { clamp } from "./core/util/easing";
import { PathController } from "./controllers/path";
import { SortController } from "./controllers/sort";
import { defaultEnds } from "./controllers/board";
import { PATH_ALGOS, PATH_BY_ID } from "./algorithms/pathfinding";
import { SORT_ALGOS, SORT_BY_ID } from "./algorithms/sorting";
import { TUTORIALS, type Director, type Tutorial } from "./learn/tutorials";
import { Quiz } from "./learn/quiz";
import * as share from "./url/state";
import type { App, AppState, Mode, Tab } from "./ui/app";
import { icons } from "./ui/icons";
import { choice, icon, select, slider, toggle } from "./ui/widgets";
import { createSetup } from "./ui/setup";
import { createExplain } from "./ui/explain";
import { createCompare } from "./ui/compare";
import { createCoach } from "./ui/coach";
import { wireBoard } from "./ui/board-input";

const THEMES = ["midnight", "aurora", "paper"];
const TABS: { id: Tab; name: string }[] = [
  { id: "setup", name: "Setup" },
  { id: "explain", name: "Explain" },
  { id: "compare", name: "Compare" },
];

/* ===== state ===== */
const saved = persist.load();
const store = createStore<AppState>({
  mode: "path",
  instant: false,
  sound: false,
  theme: THEMES.includes(saved.theme ?? "") ? saved.theme! : "midnight",
  speed: typeof saved.speed === "number" && saved.speed >= 0 && saved.speed <= 100 ? saved.speed : 62,
  tab: TABS.some((t) => t.id === saved.tab) ? (saved.tab as Tab) : "setup",
});
const path = new PathController();
const sort = new SortController();
const quiz = new Quiz();
const ctrl = (): Controller => (store.get().mode === "path" ? path : sort);

const player = new Player({
  getController: ctrl,
  getMsPerStep: () => msPerStep(store.get().speed),
  isInstant: () => store.get().instant,
  hold: (c) => quiz.hold(c),
  onTick: () => {
    updateReadout();
    updateSeek();
    updateHint();
    if (store.get().tab === "explain") explain.update();
    coach.update();
  },
  onPlayingChange: (playing) => {
    showPlaying(playing);
    // keep rendering briefly after a stop so bursts and the confirm sweep finish
    if (!playing) player.requestRender(1500);
  },
});

/* ===== actions ===== */
const app: App = {
  store,
  player,
  path,
  sort,
  quiz,
  ctrl,
  rerun() {
    const { mode } = store.get();
    describe();
    player.refresh();
    if (mode === "sort") borrowed.delete("sort");
    changed(mode);
  },
  boardEdited() {
    path.prepare();
    player.requestRender();
    setup.sync();
    borrowed.delete("path"); // it was someone else's board until the user changed it
    changed("path");
  },
  showMode,
  setTab,
  setRace(on) {
    if (on) app.setQuiz(false);
    (store.get().mode === "path" ? path : sort).setRace(on);
    app.rerun();
  },
  setQuiz(on) {
    if (quiz.on === on) return;
    quiz.toggle(on);
    quizBtn.setAttribute("aria-pressed", String(on));
    path.marks = { right: null, wrong: null };
    if (on) {
      coach.exit();
      // questions are about one algorithm at a time
      path.setRace(false);
      sort.setRace(false);
      describe();
      player.reset();
      changed(store.get().mode);
    }
    showNumbers();
    coach.update();
    player.requestRender();
  },
  setInstant(on) {
    store.set({ instant: on });
    path.instant = on;
    sort.instant = on;
    instant.set(on);
    if (on && player.isPlaying) player.play(); // jump ahead now, not at the next Play
    player.requestRender();
  },
  toast(text) {
    window.clearTimeout(toastTimer);
    toastEl.textContent = text;
    toastEl.classList.add("shown");
    toastTimer = window.setTimeout(() => toastEl.classList.remove("shown"), 2600);
  },
};
let toastTimer = 0;

/** Play, unless a quiz question is open: then Space and the play button mean "go on". */
function togglePlay(): void {
  if (quiz.current) coach.proceed();
  else player.toggle();
}

/* ===== guided tutorials ===== */
const director: Director = {
  show: (tab) => setTab(tab),
  loadPath(o) {
    path.race = !!o.versus;
    if (o.versus) path.algoBId = o.versus;
    path.loadBoard(o.rows, o.cols, { r: o.start[0], c: o.start[1] }, { r: o.end[0], c: o.end[1] }, o.walls, o.weights, o.algo, o.diagonal ?? false);
    showMode("path");
  },
  loadSort(o) {
    sort.loadState(o.size, o.seed, o.algoA, o.versus ?? o.algoA, !!o.versus, o.order);
    showMode("sort");
  },
  play: () => player.play(),
};

function startTutorial(t: Tutorial): void {
  app.setQuiz(false);
  coach.exit(); // hands back the board first if another tutorial is still open
  guide.close();
  const { mode, tab } = store.get();
  const putBoardBack = path.saveBoard();
  const s = sort.snapshot();
  coach.start(t, () => {
    putBoardBack();
    sort.loadState(s.size, s.seed, s.algoA, s.algoB, s.race, s.order);
    setTab(tab);
    showMode(mode);
  });
}

/* ===== shell ===== */
const setup = createSetup(app);
const explain = createExplain(app);
const compare = createCompare(app);
const coach = createCoach(app, director);

const modes = choice<Mode>("modes", "Mode", [{ id: "path", name: "Pathfinding" }, { id: "sort", name: "Sorting" }], (m) => {
  // the tab you are already on should not reset your run
  if (m !== store.get().mode) {
    coach.exit();
    showMode(m);
    changed("settings");
  }
});

const pill = (label: string, art: string, attrs: Record<string, unknown>): HTMLButtonElement =>
  h("button", { class: "switch pill", ...attrs }, icon(art), h("span", { class: "pill-text" }, label));
const guideBtn = pill("Guide", icons.guide, { "aria-label": "Guide: open the tutorials", onclick: () => guide.open() });
const quizBtn = pill("Quiz me", icons.quiz, { "aria-label": "Quiz me", "aria-pressed": "false", onclick: () => app.setQuiz(!quiz.on) });
const shareBtn = pill("Share", icons.share, { "aria-label": "Share: copy a link to this", onclick: () => void shareNow() });
const instant = toggle("Instant", () => app.setInstant(!store.get().instant), "full");
const themeSel = select("theme-select", "Theme", THEMES.map((t) => ({ id: t, name: t[0].toUpperCase() + t.slice(1) })), (t) => {
  setTheme(t);
  themeIsLinks = false;
  changed("settings");
});
const KEYS: [string, string][] = [
  ["Space", "Play / pause"],
  ["← →", "One step back / forward"],
  ["S", "Step once"],
  ["R", "Back to the start"],
  ["M", "Switch mode"],
  ["G", "New maze / shuffle"],
  ["C", "Clear board"],
  ["Ctrl Z", "Undo (add Shift to redo)"],
  ["L", "Explain panel"],
  ["Q", "Quiz me"],
  ["I", "Instant"],
];
const menu = h(
  "details",
  { class: "keys" },
  h("summary", { "aria-label": "Settings and keyboard shortcuts" }, icon(icons.menu)),
  h(
    "div",
    { class: "keys-panel" },
    h("label", { class: "menu-row" }, h("span", null, "Theme"), themeSel),
    instant.el,
    h("dl", null, ...KEYS.flatMap(([k, what]) => [h("dt", null, ...k.split(" ").filter((p) => p !== "/").map((p) => h("kbd", null, p))), h("dd", null, what)])),
  ),
);

/* algorithm pickers: one row, or an A and a B row in a race */
const pickers = {
  path: [
    choice("algos-row", "Algorithm", PATH_ALGOS, (id) => { path.setAlgo(id); app.rerun(); }, "algo"),
    choice("algos-row", "Algorithm B", PATH_ALGOS, (id) => { path.setAlgoB(id); app.rerun(); }, "algo b"),
  ],
  sort: [
    choice("algos-row", "Algorithm", SORT_ALGOS, (id) => { sort.setAlgoA(id); app.rerun(); }, "algo"),
    choice("algos-row", "Algorithm B", SORT_ALGOS, (id) => { sort.setAlgoB(id); app.rerun(); }, "algo b"),
  ],
};
const algosEl = h("div", { class: "algos" });

const gridCanvas = h("canvas", { id: "gridCanvas", tabIndex: 0, role: "application", "aria-label": "Board. Arrow keys move the cursor, Enter paints with the selected brush." });
const sortCanvas = h("canvas", { id: "sortCanvas", class: "hidden", role: "img", "aria-label": "Bars being sorted. The Explain panel describes each step in words." });
const stage = h("div", { class: "stage", id: "stage" }, gridCanvas, sortCanvas);
const hintEl = h("p", { class: "hint" });
/** Spoken by screen readers. Only keyboard use writes here, so sweeping the mouse stays silent. */
const spokenEl = h("p", { class: "sr-only", "aria-live": "polite" });

const playBtn = h("button", { class: "btn primary", id: "playBtn", "aria-label": "Play", onclick: togglePlay });
const control = (label: string, art: string, onclick: () => void): HTMLButtonElement => h("button", { class: "btn round", "aria-label": label, title: label, onclick }, icon(art));
const seekInput = slider("Scrub timeline", 0, 1, 0, (v) => player.seekTo(v));
const seekVal = h("span", { class: "val" });
const speedVal = h("span", { class: "val" });
const speedInput = slider("Animation speed", 0, 100, store.get().speed, (v) => {
  store.set({ speed: v });
  showSpeed();
  changed("settings");
});
function showSpeed(): void {
  const n = stepsPerSec(store.get().speed);
  speedVal.textContent = `${n}/s`;
  speedInput.setAttribute("aria-valuetext", `${n} steps per second`);
}
showSpeed();
const playerBar = h(
  "div",
  { class: "player" },
  h(
    "div",
    { class: "transport" },
    control("Reset", icons.reset, () => player.reset()),
    control("Step back", icons.back, () => player.seekTo(ctrl().cursor - 1)),
    playBtn,
    control("Step once", icons.step, () => player.step()),
  ),
  h("div", { class: "timeline" }, seekInput, seekVal),
  h("div", { class: "speed" }, h("span", { class: "speed-label" }, "Speed"), speedInput, speedVal),
);

const readoutEl = h("div", { class: "readout" });
const legendEl = h("div", { class: "legend" });

const tabButtons = TABS.map((t) =>
  h("button", { class: "tab", role: "tab", id: `tab-${t.id}`, "aria-controls": "tabpanel", "aria-selected": "false", onclick: () => setTab(t.id) }, t.name),
);
const tabPanel = h("div", { class: "tabpanel", id: "tabpanel", role: "tabpanel", tabIndex: 0 });
const tablist = h("div", { class: "tabs", role: "tablist", "aria-label": "Panels" }, ...tabButtons);
tablist.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  e.preventDefault();
  e.stopPropagation();
  const at = TABS.findIndex((t) => t.id === store.get().tab);
  const to = (at + (e.key === "ArrowRight" ? 1 : -1) + TABS.length) % TABS.length;
  setTab(TABS[to].id);
  tabButtons[to].focus();
});

const layout = h(
  "main",
  { class: "layout" },
  algosEl,
  h("section", { class: "viewer", "aria-label": "Visualization" }, stage, hintEl, spokenEl, playerBar),
  coach.el,
  h("section", { class: "facts", "aria-label": "Results" }, readoutEl, legendEl),
  h("aside", { class: "side" }, tablist, tabPanel),
);

const guide = createGuide();
const toastEl = h("div", { class: "toast", role: "status" });
mount(
  document.getElementById("app")!,
  h(
    "header",
    { class: "appbar" },
    h("h1", { class: "wordmark" }, "Traverse"),
    modes.el,
    h("div", { class: "bar-right" }, guideBtn, quizBtn, shareBtn, menu),
  ),
  layout,
  guide.el,
  toastEl,
);

function createGuide() {
  const list = h(
    "div",
    { class: "tut-list" },
    ...TUTORIALS.map((t) =>
      h("button", { class: "tut-card", onclick: () => startTutorial(t) }, h("span", { class: "tut-card-title" }, t.title), h("span", { class: "tut-card-blurb" }, t.blurb)),
    ),
  );
  const el = h(
    "dialog",
    { class: "modal", "aria-label": "Guided tutorials" },
    h("div", { class: "modal-head" }, h("h2", null, "Guided tutorials"), h("button", { class: "coach-x", "aria-label": "Close", onclick: () => close() }, icon(icons.cross))),
    list,
  );
  el.addEventListener("click", (e) => {
    if (e.target === el) close(); // the backdrop belongs to the dialog element itself
  });
  function open(): void {
    if (el.open) return;
    // the native modal traps focus, closes on Escape and makes the page behind it inert
    if (el.showModal) el.showModal();
    else el.setAttribute("open", "");
    list.querySelector("button")?.focus();
  }
  function close(): void {
    if (!el.open) return;
    if (el.close) el.close();
    else el.removeAttribute("open");
  }
  return { el, open, close, isOpen: () => el.open };
}

/* ===== keeping the page in step with the state ===== */
/** Rebuild everything that depends on which algorithm or mode is showing. */
function describe(): void {
  const { mode } = store.get();
  const racing = mode === "path" ? path.race : sort.race;
  const [a, b] = pickers[mode];
  a.set(mode === "path" ? path.algoId : sort.algoAId);
  b.set(mode === "path" ? path.algoBId : sort.algoBId);
  // rebuilding the rows would drop the keyboard focus from the button just pressed
  const rows = `${mode}|${racing}`;
  if (algosEl.dataset.rows !== rows) mount(algosEl, ...(racing ? [h("span", { class: "lane-tag a" }, "A"), a.el, h("span", { class: "lane-tag b" }, "B"), b.el] : [a.el]));
  algosEl.dataset.rows = rows;
  algosEl.classList.toggle("racing", racing);
  // on a phone the row scrolls sideways, so bring the current pick into view
  for (const row of [a.el, b.el]) {
    const on = row.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }
  modes.set(mode);
  setup.sync();
  explain.build();
  updateHint();
  buildLegend();
}

/** What is under the pointer right now, or how to use the stage. Kept fresh while the run moves on. */
function updateHint(): void {
  const { hover } = path;
  const text = store.get().mode === "path" && hover ? path.describe(hover) : ctrl().hint();
  if (hintEl.textContent !== text) hintEl.textContent = text;
}

function updateReadout(): void {
  const stats = ctrl().stats();
  const cells = readoutEl.children;
  if (cells.length !== stats.length) {
    mount(readoutEl, ...stats.map(() => h("div", { class: "chip" }, h("div", { class: "k" }), h("div", { class: "v" }))));
  }
  stats.forEach((s, i) => {
    const [k, v] = cells[i].children;
    if (k.textContent !== s.key) k.textContent = s.key;
    if (v.textContent !== s.value) v.textContent = s.value;
    cells[i].classList.toggle("wide", s.key === "Result");
  });
}

function buildLegend(): void {
  mount(legendEl, ...ctrl().legend().map(legendItem));
}
function legendItem(it: LegendItem): HTMLElement {
  if (it.kind === "text") return h("span", null, it.label);
  const swatch = h("i", { class: `swatch ${it.kind}` });
  if (it.kind === "outline") swatch.style.borderColor = it.color;
  else swatch.style.background = it.color;
  return h("span", null, swatch, it.label);
}

function updateSeek(): void {
  const { total, cursor } = ctrl();
  const max = String(Math.max(1, total));
  if (seekInput.max !== max) seekInput.max = max;
  if (+seekInput.value !== cursor) seekInput.value = String(cursor);
  const text = `${cursor} / ${total}`;
  if (seekVal.textContent !== text) {
    seekVal.textContent = text;
    seekInput.setAttribute("aria-valuetext", `step ${cursor} of ${total}`);
  }
}

function showPlaying(playing: boolean): void {
  mount(playBtn, icon(playing ? icons.pause : icons.play), h("span", null, playing ? "Pause" : "Play"));
  playBtn.setAttribute("aria-label", playing ? "Pause" : "Play");
}

/** Numbers in the cells and on the bars belong to the Explain panel and the quiz. */
function showNumbers(): void {
  const on = store.get().tab === "explain" || quiz.on;
  path.numbers = on;
  sort.numbers = on;
  path.setFine(store.get().tab === "explain" && !quiz.on);
  buildLegend();
}

function resizeActive(): void {
  const canvas = store.get().mode === "path" ? gridCanvas : sortCanvas;
  const w = canvas.clientWidth;
  const ht = canvas.clientHeight;
  if (w === 0 || ht === 0) return;
  const { rows, cols } = path;
  ctrl().setViewport(sizeCanvas(canvas, w, ht), w, ht);
  if (path.rows !== rows || path.cols !== cols) path.prepare();
  buildLegend(); // whether numbers fit depends on the cell size
  ctrl().render(performance.now()); // resizing wiped the canvas; waiting for the next frame would flicker
  player.requestRender();
}

function showMode(mode: Mode): void {
  player.pause();
  store.set({ mode });
  gridCanvas.classList.toggle("hidden", mode !== "path");
  sortCanvas.classList.toggle("hidden", mode !== "sort");
  describe();
  resizeActive();
  showNumbers();
  showPlaying(false);
  player.refresh();
  updateReadout();
  compare.schedule();
}

function setTab(tab: Tab): void {
  store.set({ tab });
  TABS.forEach((t, i) => {
    tabButtons[i].setAttribute("aria-selected", String(t.id === tab));
    tabButtons[i].tabIndex = t.id === tab ? 0 : -1;
  });
  tabPanel.setAttribute("aria-labelledby", `tab-${tab}`);
  mount(tabPanel, { setup, explain, compare }[tab].el);
  showNumbers();
  if (tab === "explain") explain.build();
  compare.schedule();
  player.requestRender();
  remember("settings");
}

function setTheme(name: string): void {
  store.set({ theme: name });
  document.documentElement.setAttribute("data-theme", name);
  refreshPalette();
  themeSel.value = name;
  const ink = getComputedStyle(document.documentElement).getPropertyValue("--ink").trim();
  if (ink) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", ink);
  player.requestRender();
}

/* ===== remembering and sharing ===== */
type Part = Mode | "settings";
/** What this tab has changed and not written yet. A tab nobody touched must never overwrite another one's work. */
const unsaved = new Set<Part>();
/** Modes showing someone else's link. Those stay out of storage until the user edits them. */
const borrowed = new Set<Mode>();
let themeIsLinks = false;
let started = false;

/** Something worth keeping changed: update the scoreboard, save, and drop a link that no longer matches. */
function changed(part: Part): void {
  compare.schedule();
  remember(part);
  if (location.hash && location.hash.slice(1) !== describeState()) history.replaceState(null, "", location.pathname + location.search);
}

let saveTimer = 0;
function remember(part: Part): void {
  if (!started) return;
  unsaved.add(part);
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveNow, 250);
}
function saveNow(): void {
  // a tutorial only borrows the board, so there is nothing of the user's to save until it ends
  if (coach.inTutorial() || !path.rows || !unsaved.size) return;
  const { mode, theme, speed, tab } = store.get();
  const s = persist.load();
  if (unsaved.has("settings")) {
    Object.assign(s, { speed, tab });
    if (!themeIsLinks) s.theme = theme;
    if (!borrowed.has(mode)) s.mode = mode;
  }
  for (const m of ["path", "sort"] as const) if (unsaved.has(m) && !borrowed.has(m)) s[m] = describeState(m);
  unsaved.clear();
  persist.save(s);
}

function describeState(mode: Mode = store.get().mode): string {
  const { theme } = store.get();
  if (mode === "path") {
    const s = path.snapshot();
    return share.serialize({
      mode,
      theme,
      path: {
        algo: s.algo,
        ...(s.race ? { algoB: s.algoB } : {}),
        diagonal: s.diagonal,
        rows: s.rows,
        cols: s.cols,
        start: [s.start.r, s.start.c],
        end: [s.end.r, s.end.c],
        board: share.encodeBoard(s.walls, s.weights, s.rows, s.cols),
      },
    });
  }
  return share.serialize({ mode, theme, sort: sort.snapshot() });
}

let shareTimer = 0;
async function shareNow(): Promise<void> {
  history.replaceState(null, "", `#${describeState()}`);
  const label = shareBtn.querySelector<HTMLElement>(".pill-text")!;
  try {
    await navigator.clipboard.writeText(location.href);
    label.textContent = "Copied!";
    app.toast("Link copied. It opens exactly this board.");
  } catch {
    label.textContent = "Link in URL";
    app.toast("Copy the link from the address bar.");
  }
  window.clearTimeout(shareTimer);
  shareTimer = window.setTimeout(() => (label.textContent = "Share"), 1500);
}

/** Load a share link (or a saved state in the same form). Returns the mode it was for, or null if it is unusable. */
function applyState(hash: string, isLink: boolean): Mode | null {
  const s = share.parse(hash);
  if (!s) return null;
  const accept = (mode: Mode): void => {
    if (!isLink) return;
    borrowed.add(mode);
    if (mode === "path") path.checkpoint(); // undo brings the user's own board back
    if (THEMES.includes(s.theme) && s.theme !== store.get().theme) {
      store.set({ theme: s.theme });
      themeIsLinks = true;
    }
  };
  if (s.path) {
    const p = s.path;
    const inRange = (n: number, lo: number, hi: number): boolean => Number.isInteger(n) && n >= lo && n <= hi;
    if (!PATH_BY_ID[p.algo] || !inRange(p.rows, 6, 40) || !inRange(p.cols, 8, 60)) return null;
    const decoded = share.decodeBoard(p.board, p.rows, p.cols);
    if (!decoded) return null;
    const { walls, weights } = decoded;
    let start = { r: p.start[0], c: p.start[1] };
    let end = { r: p.end[0], c: p.end[1] };
    const usable = (n: { r: number; c: number }): boolean => inRange(n.r, 0, p.rows - 1) && inRange(n.c, 0, p.cols - 1) && !walls[n.r][n.c];
    if (!usable(start) || !usable(end) || (start.r === end.r && start.c === end.c)) {
      ({ start, end } = defaultEnds(p.rows, p.cols));
      walls[start.r][start.c] = walls[end.r][end.c] = false;
    }
    accept("path");
    path.race = !!p.algoB && !!PATH_BY_ID[p.algoB];
    if (path.race) path.algoBId = p.algoB!;
    path.loadBoard(p.rows, p.cols, start, end, walls, weights, p.algo, p.diagonal);
    return "path";
  }
  if (s.sort) {
    const o = s.sort;
    if (!SORT_BY_ID[o.algoA]) return null;
    accept("sort");
    sort.loadState(clamp(o.size, 8, 160), o.seed, o.algoA, SORT_BY_ID[o.algoB] ? o.algoB : o.algoA, o.race, o.order);
    return "sort";
  }
  return null;
}

/** Like applyState, but a broken link must never break the app. */
function tryState(hash: string, isLink: boolean): Mode | null {
  try {
    return applyState(hash, isLink);
  } catch {
    return null;
  }
}

/* ===== keyboard ===== */
/** Tags that need Space for themselves when reached with the keyboard. */
const SPACE_OWNERS = ["BUTTON", "SUMMARY", "SELECT", "TEXTAREA"];
const SLIDER_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"];

function undo(redo: boolean): void {
  if (store.get().mode === "path" && !path.isDragging() && (redo ? path.redo() : path.undo())) app.boardEdited();
}

const shortcuts: Record<string, () => void> = {
  s: () => player.step(),
  r: () => player.reset(),
  ArrowLeft: () => player.seekTo(ctrl().cursor - 1),
  ArrowRight: () => player.seekTo(ctrl().cursor + 1),
  m: () => modes.el.querySelector<HTMLElement>('[aria-pressed="false"]')?.click(),
  g: () => {
    if (store.get().mode === "path") {
      path.generateMaze();
      app.boardEdited();
    } else {
      sort.shuffle();
      app.rerun();
    }
  },
  c: () => {
    if (store.get().mode !== "path") return;
    path.clearBoard();
    app.boardEdited();
  },
  i: () => app.setInstant(!store.get().instant),
  l: () => setTab(store.get().tab === "explain" ? "setup" : "explain"),
  q: () => app.setQuiz(!quiz.on),
};

function onKey(e: KeyboardEvent): void {
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (guide.isOpen()) {
    if (k === "Escape") guide.close();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (k === "z" || k === "y")) {
    e.preventDefault();
    return undo(k === "y" || e.shiftKey);
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === "Escape" && menu.open) {
    menu.open = false;
    return;
  }
  const tag = (e.target as HTMLElement | null)?.tagName ?? "";
  if (k === " ") {
    if (SPACE_OWNERS.includes(tag)) return;
    e.preventDefault();
    if (!e.repeat) togglePlay();
    return;
  }
  // sliders only need the arrow family; every other shortcut still works on them
  if (tag === "TEXTAREA" || tag === "SELECT" || (tag === "INPUT" && SLIDER_KEYS.includes(k))) return;
  // number keys answer a two-way quiz question
  if (quiz.current?.kind === "choice" && !quiz.result && (k === "1" || k === "2")) {
    e.preventDefault();
    return coach.answered(() => quiz.answerChoice(k === "1" ? 0 : 1));
  }
  const act = shortcuts[k];
  if (!act) return;
  e.preventDefault();
  act();
}

/* ===== start ===== */
function init(): void {
  wireBoard(
    app,
    gridCanvas,
    (cell) => coach.answered(() => quiz.answerCell(cell)),
    (text) => (spokenEl.textContent = text),
  );
  window.addEventListener("keydown", onKey);
  // a mouse click should not leave a button holding the keyboard, or Space would
  // press that button again instead of playing
  document.addEventListener("click", (e) => {
    const target = e.target as HTMLElement | null;
    if (e.detail > 0) target?.closest<HTMLElement>("button, summary")?.blur();
    if (menu.open && target && !menu.contains(target)) menu.open = false;
  });
  window.addEventListener("hashchange", () => {
    if (!location.hash) return;
    coach.exit();
    app.setQuiz(false);
    const mode = tryState(location.hash, true);
    if (!mode) return app.toast("That link is damaged, so nothing was changed.");
    setTheme(store.get().theme);
    showMode(mode);
  });
  window.addEventListener("pagehide", saveNow);

  // what you had last time first, then a share link on top of it
  if (saved.path) tryState(saved.path, false);
  path.unlockDims(); // an empty board should still fit whatever screen this is
  if (saved.sort) tryState(saved.sort, false);
  let mode: Mode = saved.mode === "sort" ? "sort" : "path";
  if (location.hash.length > 1) {
    const linked = tryState(location.hash, true);
    if (linked) mode = linked;
    else app.toast("That link is damaged, so it could not be opened.");
  }
  const firstVisit = !saved.path && !location.hash;

  setTheme(store.get().theme);
  setTab(store.get().tab);
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) app.setInstant(true);
  try {
    showMode(mode);
  } catch {
    // whatever was saved or linked cannot be shown; without this it would fail again on every visit
    persist.clear();
    history.replaceState(null, "", location.pathname + location.search);
    path.setRace(false);
    path.setAlgo(PATH_ALGOS[0].id);
    path.clearBoard();
    sort.loadState(48, 1, "bubble", "merge", false);
    showMode("path");
    app.toast("The last board could not be opened, so this is a fresh start.");
  }
  started = true;
  if (firstVisit) {
    // give newcomers something worth pressing Play on
    path.generateMaze();
    app.boardEdited();
  }

  if (window.ResizeObserver) {
    let pending = false;
    new ResizeObserver(() => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => {
        pending = false;
        resizeActive();
      });
    }).observe(stage);
  }
}

init();

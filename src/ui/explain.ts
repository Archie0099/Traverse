import type { App } from "./app";
import type { MemoryView } from "../core/types";
import { h, mount } from "../core/util/dom";

/** The Explain tab: what just happened, where that is in the code, and what the algorithm remembers. */
export function createExplain(app: App) {
  const said = h("p", { class: "narration" });
  const note = h("p", { class: "line-note" });
  const code = h("ol", { class: "pseudo-code" });
  const memory = h("div", { class: "memory" });
  const about = h("div", { class: "about" });
  const el = h(
    "div",
    { class: "explain" },
    h("section", { class: "now", "aria-label": "Current step" }, said, note),
    h("section", { "aria-label": "Pseudocode" }, h("h2", { class: "eyebrow" }, "Pseudocode"), code),
    memory,
    about,
  );

  let codeFor = "";
  let lines: HTMLElement[] = [];
  let shown = "";

  function build(): void {
    const c = app.ctrl();
    const info = c.info();
    shown = "";
    if (codeFor !== info.id) {
      codeFor = info.id;
      lines = c.pseudocode().map((text) => {
        const indent = text.length - text.trimStart().length;
        return h("li", { class: "pseudo-line", style: { paddingLeft: `${10 + indent * 7}px` } }, text.trimStart());
      });
      mount(code, ...lines);
    }
    mount(
      about,
      h("h2", { class: "a-name" }, info.name),
      h("p", { class: "a-cx" }, info.complexity),
      h("p", { class: "a-desc" }, info.description),
      h("div", { class: "tags" }, ...info.tags.map((t) => h("span", { class: "tag" }, t))),
    );
    update();
  }

  function update(): void {
    const c = app.ctrl();
    const text = c.narration();
    const line = c.activeLine();
    // the queue lists what comes next, which is exactly what an open question is asking
    const secret = app.quiz.current?.kind === "cell" && !app.quiz.result;
    const sig = `${c.cursor}|${line}|${text}|${secret}`;
    if (sig === shown) return; // nothing moved since the last frame
    shown = sig;
    said.textContent = text;
    note.textContent = c.lineNote();
    const [from, to] = c.activeSpan();
    lines.forEach((li, i) => {
      li.classList.toggle("active", i === line);
      li.classList.toggle("passed", i >= from && i <= to && i !== line);
      if (i === line) li.setAttribute("aria-current", "step");
      else li.removeAttribute("aria-current");
    });
    mount(memory, ...(secret ? [h("p", { class: "mem-more" }, "This list is hidden until you answer.")] : c.memory().map((m) => memoryView(app, m))));
  }

  return { el, build, update };
}

function memoryView(app: App, m: MemoryView): HTMLElement {
  return h(
    "section",
    { class: "mem" },
    h("h2", { class: "eyebrow" }, h("span", null, m.title), h("span", { class: "mem-note" }, m.note)),
    h(
      "div",
      { class: "mem-items" },
      ...m.items.map((it) => {
        const chip = h("span", { class: `mem-item${it.next ? " next" : ""}${it.old ? " old" : ""}`, title: it.old ? "Outdated copy, will be skipped" : null }, h("b", null, it.label), it.value ? h("i", null, it.value) : null);
        if (it.cell) {
          // pointing at an entry shows where that cell is on the board
          chip.onpointerenter = () => {
            app.path.hover = it.cell!;
            app.player.requestRender();
          };
          chip.onpointerleave = () => {
            app.path.hover = null;
            app.player.requestRender();
          };
        }
        return chip;
      }),
      m.more ? h("span", { class: "mem-more" }, `+${m.more} more`) : null,
      m.items.length ? null : h("span", { class: "mem-more" }, "empty"),
    ),
  );
}

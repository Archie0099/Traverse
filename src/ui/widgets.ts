import { h, type Child } from "../core/util/dom";

export const icon = (html: string): HTMLElement => h("span", { class: "icon", html });

/** A labelled block in the side panel. `value` sits at the right end of the label. */
export function group(label: string, value: HTMLElement | null, ...body: Child[]): HTMLElement {
  return h("div", { class: "group" }, label || value ? h("p", { class: "eyebrow" }, h("span", null, label), value) : null, ...body);
}

export interface Toggle {
  el: HTMLButtonElement;
  set(on: boolean): void;
}
export function toggle(label: string, onclick: () => void, extra = ""): Toggle {
  const el = h(
    "button",
    { class: `switch ${extra}`, role: "switch", "aria-checked": "false", onclick },
    h("span", { class: "track" }, h("span", { class: "knob" })),
    h("span", null, label),
  );
  return { el, set: (on) => el.setAttribute("aria-checked", String(on)) };
}

export interface Choice<T extends string> {
  el: HTMLElement;
  set(id: T): void;
}
/** A row of buttons where exactly one is pressed. */
export function choice<T extends string>(cls: string, label: string, options: { id: T; name: string }[], onpick: (id: T) => void, btnClass = "seg"): Choice<T> {
  const buttons = options.map((o) => h("button", { class: btnClass, "aria-pressed": "false", dataset: { id: o.id }, onclick: () => onpick(o.id) }, o.name));
  return {
    el: h("div", { class: cls, role: "group", "aria-label": label }, ...buttons),
    set(id) {
      options.forEach((o, i) => buttons[i].setAttribute("aria-pressed", String(o.id === id)));
    },
  };
}

export function select<T extends string>(cls: string, label: string, options: { id: T; name: string }[], onpick: (id: T) => void): HTMLSelectElement {
  let byMouse = false;
  const el: HTMLSelectElement = h(
    "select",
    {
      class: cls,
      "aria-label": label,
      onpointerdown: () => (byMouse = true),
      onkeydown: () => (byMouse = false),
      onchange: () => {
        onpick(el.value as T);
        if (byMouse) el.blur(); // otherwise the list would keep swallowing the keyboard shortcuts
      },
    },
    ...options.map((o) => h("option", { value: o.id }, o.name)),
  );
  return el;
}

export function slider(label: string, min: number, max: number, value: number, oninput: (v: number) => void): HTMLInputElement {
  const el: HTMLInputElement = h("input", { type: "range", min: String(min), max: String(max), "aria-label": label, oninput: () => oninput(+el.value) });
  el.value = String(value);
  return el;
}
